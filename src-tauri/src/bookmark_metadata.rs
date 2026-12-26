use std::{
    io::Cursor,
    net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr},
    time::Duration,
};

use base64::{Engine as _, engine::general_purpose::STANDARD};
use image::{ImageEncoder, ImageFormat, ImageReader, Limits, codecs::{jpeg::JpegEncoder, webp::WebPEncoder}};
use scraper::{Html, Selector};
use serde::Serialize;
use tauri_plugin_http::reqwest::{Client, Response, Url, header, redirect::Policy};
use tokio::{net::lookup_host, time::timeout};

const MAX_HTML: usize = 640 * 1024;
const MAX_RASTER: usize = 2 * 1024 * 1024;
const MAX_REDIRECTS: usize = 4;
const MAX_URL_LENGTH: usize = 4096;
const PAGE_BUDGET: Duration = Duration::from_secs(6);
const ASSET_BUDGET: Duration = Duration::from_secs(4);
const PAGE_ACCEPT: &str = "text/html, application/xhtml+xml";
const RASTER_ACCEPT: &str = "image/webp, image/png, image/jpeg, image/gif, image/x-icon";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkMetadata {
    title: Option<String>,
    description: Option<String>,
    image_data_url: Option<String>,
    favicon_data_url: Option<String>,
}

struct PageMetadata {
    title: Option<String>,
    description: Option<String>,
    images: Vec<Url>,
    favicons: Vec<Url>,
}

#[tauri::command]
pub async fn fetch_bookmark_metadata(url: String) -> Result<BookmarkMetadata, String> {
    let url = Url::parse(&url).map_err(|_| "Invalid bookmark URL.")?;
    let (page, body) = timeout(PAGE_BUDGET, async {
        let (page, response) = request(url, PAGE_ACCEPT).await?;
        if let Some(content_type) = response.headers().get(header::CONTENT_TYPE) {
            let kind = content_type.to_str().unwrap_or_default().split(';').next().unwrap_or_default().trim();
            if !kind.eq_ignore_ascii_case("text/html") && !kind.eq_ignore_ascii_case("application/xhtml+xml") {
                return Err("This link did not return a webpage.");
            }
        }
        Ok((page, bounded_body(response, MAX_HTML, true).await?))
    })
    .await
    .map_err(|_| "The webpage took too long to respond.")??;
    let parsed = parse_metadata(&page, &String::from_utf8_lossy(&body));
    let favicon_data_url = timeout(ASSET_BUDGET, cached_image(parsed.favicons, true)).await.ok().flatten();
    let image_data_url = timeout(ASSET_BUDGET, cached_image(parsed.images, false)).await.ok().flatten();
    Ok(BookmarkMetadata {
        title: parsed.title,
        description: parsed.description,
        image_data_url,
        favicon_data_url,
    })
}

fn checked_host(url: &Url) -> Result<(&str, u16), &'static str> {
    let port = match url.scheme() {
        "http" => 80,
        "https" => 443,
        _ => return Err("Only public HTTP and HTTPS webpages can provide metadata."),
    };
    if !url.username().is_empty() || url.password().is_some() || url.port_or_known_default() != Some(port)
        || url.as_str().len() > MAX_URL_LENGTH
    {
        return Err("Only public HTTP(S) URLs without credentials and with standard ports can provide metadata.");
    }
    let host = url.host_str().ok_or("The URL is missing a hostname.")?;
    if url.domain().is_some() && !host.trim_end_matches('.').contains('.') {
        return Err("Only publicly routable hosts can provide metadata.");
    }
    Ok((host, port))
}

fn public_ipv4(ip: Ipv4Addr) -> bool {
    !matches!(ip.octets(),
        [0 | 10 | 127 | 224..=255, ..]
        | [100, 64..=127, ..]
        | [169, 254, ..]
        | [172, 16..=31, ..]
        | [192, 0, 0 | 2, _]
        | [192, 88, 99, _]
        | [192, 168, ..]
        | [198, 18 | 19, ..]
        | [198, 51, 100, _]
        | [203, 0, 113, _]
    )
}

fn public_ipv6(ip: Ipv6Addr) -> bool {
    let [first, second, ..] = ip.segments();
    // Use only assigned global unicast space, excluding protocol assignments,
    // documentation ranges and IPv4 transition addresses.
    matches!(first, 0x2000..=0x3fff)
        && !matches!((first, second), (0x2001, 0..=0x1ff | 0xdb8) | (0x2002, _) | (0x3fff, 0..=0xfff))
}

fn public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => public_ipv4(ip),
        IpAddr::V6(ip) => public_ipv6(ip),
    }
}

async fn request(mut url: Url, accept: &'static str) -> Result<(Url, Response), &'static str> {
    for hop in 0..=MAX_REDIRECTS {
        url.set_fragment(None);
        let (host, port) = checked_host(&url)?;
        let mut builder = Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .referer(false)
            .no_gzip().no_brotli().no_deflate().no_zstd()
            .connect_timeout(Duration::from_secs(2))
            .timeout(Duration::from_secs(4));
        if let Some(domain) = url.domain() {
            // Force an absolute DNS lookup, then pin every vetted address to the original
            // request's host so TLS still checks its hostname and DNS cannot be resolved again.
            let absolute = format!("{}.", domain.trim_end_matches('.'));
            let resolved = timeout(Duration::from_secs(2), lookup_host((absolute.as_str(), port)))
                .await.map_err(|_| "Hostname lookup timed out.")?
                .map_err(|_| "The hostname could not be resolved.")?;
            let mut addresses = Vec::new();
            for address in resolved {
                if !public_ip(address.ip()) {
                    return Err("Only publicly routable hosts can provide metadata.");
                }
                if addresses.len() < 16 && !addresses.contains(&address) {
                    addresses.push(address);
                }
            }
            if addresses.is_empty() {
                return Err("The hostname could not be resolved.");
            }
            builder = builder.resolve_to_addrs(domain, &addresses);
        } else {
            let address: SocketAddr = format!("{host}:{port}").parse().map_err(|_| "Invalid IP address.")?;
            if !public_ip(address.ip()) {
                return Err("Only publicly routable hosts can provide metadata.");
            }
        }
        let response = builder.build().map_err(|_| "The metadata client could not be started.")?
            .get(url.clone())
            .header(header::ACCEPT, accept)
            .header(header::ACCEPT_ENCODING, "identity")
            .header(header::USER_AGENT, "Ordina Bookmarks")
            .send().await.map_err(|_| "The webpage could not be reached.")?;
        if response.status().is_success() {
            return Ok((url, response));
        }
        if matches!(response.status().as_u16(), 301 | 302 | 303 | 307 | 308) && hop < MAX_REDIRECTS {
            let target = response.headers().get(header::LOCATION)
                .and_then(|location| location.to_str().ok()).ok_or("The webpage returned an invalid redirect.")?;
            url = url.join(target).map_err(|_| "The webpage returned an invalid redirect.")?;
        } else {
            return Err("The webpage returned an error or redirected too many times.");
        }
    }
    Err("The webpage redirected too many times.")
}

async fn bounded_body(mut response: Response, limit: usize, truncate: bool) -> Result<Vec<u8>, &'static str> {
    if !truncate && response.content_length().is_some_and(|length| length > limit as u64) {
        return Err("The image is too large to cache.");
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "The webpage could not be read.")? {
        let remaining = limit - bytes.len();
        if chunk.len() > remaining && !truncate {
            return Err("The image is too large to cache.");
        }
        bytes.extend_from_slice(&chunk[..remaining.min(chunk.len())]);
        if bytes.len() == limit && truncate {
            break;
        }
    }
    Ok(bytes)
}

fn text(value: &str, limit: usize) -> Option<String> {
    let mut result = String::new();
    let mut space = false;
    let mut size = 0;
    for ch in value.chars() {
        if ch.is_whitespace() || ch.is_control() {
            space = !result.is_empty();
        } else {
            size += ch.len_utf16() + usize::from(space);
            if size > limit {
                break;
            }
            if space {
                result.push(' ');
                space = false;
            }
            result.push(ch);
        }
    }
    (!result.is_empty()).then_some(result)
}

fn push_candidate(output: &mut Vec<Url>, base: &Url, value: &str, limit: usize) {
    if output.len() >= limit || value.len() > MAX_URL_LENGTH {
        return;
    }
    if let Ok(url) = base.join(value.trim()) {
        if checked_host(&url).is_ok() && !output.contains(&url) {
            output.push(url);
        }
    }
}

fn parse_metadata(page: &Url, source: &str) -> PageMetadata {
    let document = Html::parse_document(source);
    let metadata = Selector::parse("meta[content]").expect("literal selector");
    let links = Selector::parse("link[rel][href]").expect("literal selector");
    let title_selector = Selector::parse("title").expect("literal selector");
    let base_selector = Selector::parse("base[href]").expect("literal selector");
    let base = document.select(&base_selector).next().and_then(|node| page.join(node.attr("href")?).ok())
        .filter(|url| checked_host(url).is_ok()).as_ref().unwrap_or(page).clone();
    let meta = |key: &str| document.select(&metadata).find_map(|node| {
        let matches = [node.attr("property"), node.attr("name")].into_iter().flatten().any(|value| value.eq_ignore_ascii_case(key));
        node.attr("content").map(str::trim).filter(|value| matches && !value.is_empty())
    });
    let first_text = |keys: &[&str], limit| keys.iter().find_map(|key| meta(key).and_then(|value| text(value, limit)));
    let title = first_text(&["og:title", "twitter:title"], 300)
        .or_else(|| document.select(&title_selector).next().and_then(|node| text(&node.text().collect::<String>(), 300)));
    let description = first_text(&["og:description", "twitter:description", "description"], 2000);
    let mut images = Vec::new();
    for key in ["og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src"] {
        if let Some(value) = meta(key) {
            push_candidate(&mut images, &base, value, 5);
        }
    }
    let mut favicons = Vec::new();
    for node in document.select(&links) {
        if node.attr("rel").is_some_and(|rel| rel.split_ascii_whitespace().any(|part| part.eq_ignore_ascii_case("icon") || part.eq_ignore_ascii_case("apple-touch-icon"))) {
            if let Some(href) = node.attr("href") {
                push_candidate(&mut favicons, &base, href, 3);
            }
        }
    }
    push_candidate(&mut favicons, page, "/favicon.ico", 4);
    PageMetadata { title, description, images, favicons }
}

async fn cached_image(candidates: Vec<Url>, favicon: bool) -> Option<String> {
    for url in candidates {
        if let Ok((_, response)) = request(url, RASTER_ACCEPT).await {
            if let Ok(bytes) = bounded_body(response, MAX_RASTER, false).await {
                if let Ok(Some(image)) = tauri::async_runtime::spawn_blocking(move || encode_raster(&bytes, favicon)).await {
                    return Some(image);
                }
            }
        }
    }
    None
}

fn encode_raster(bytes: &[u8], favicon: bool) -> Option<String> {
    let format = image::guess_format(bytes).ok()?;
    if !matches!(format, ImageFormat::Png | ImageFormat::Jpeg | ImageFormat::WebP | ImageFormat::Gif | ImageFormat::Ico) {
        return None;
    }
    let mut reader = ImageReader::with_format(Cursor::new(bytes), format);
    let mut limits = Limits::default();
    limits.max_image_width = Some(4096);
    limits.max_image_height = Some(4096);
    limits.max_alloc = Some(32 * 1024 * 1024);
    reader.limits(limits);
    let image = reader.decode().ok()?;
    let mut output = Vec::new();
    if favicon {
        let icon = image.thumbnail(48, 48).to_rgba8();
        WebPEncoder::new_lossless(&mut output).write_image(icon.as_raw(), icon.width(), icon.height(), image::ExtendedColorType::Rgba8).ok()?;
        let result = format!("data:image/webp;base64,{}", STANDARD.encode(output));
        return (result.len() <= 12 * 1024).then_some(result);
    }
    let prefix = "data:image/jpeg;base64,";
    for width in [540, 400, 280] {
        output.clear();
        let preview = image.thumbnail(width, width * 2 / 3).to_rgb8();
        JpegEncoder::new_with_quality(&mut output, 70).encode_image(&preview).ok()?;
        if prefix.len() + output.len().div_ceil(3) * 4 <= 64 * 1024 {
            return Some(format!("{prefix}{}", STANDARD.encode(output)));
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn excludes_non_public_targets_and_unsafe_schemes() {
        for addr in ["0.1.2.3", "127.0.0.1", "100.100.100.200", "169.254.169.254", "224.0.0.1", "10.2.3.4", "192.168.1.2", "198.19.0.1", "::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1", "2002:7f00:1::", "2001:db8::1", "3fff:0001::"] {
            assert!(!public_ip(addr.parse().unwrap()), "{addr}");
        }
        for addr in ["8.8.8.8", "1.1.1.1", "2606:4700::1111"] {
            assert!(public_ip(addr.parse().unwrap()), "{addr}");
        }
        for url in ["https://user:secret@example.org/", "http://localhost/", "https://example.org:8080/", "file:///etc/passwd"] {
            assert!(checked_host(&Url::parse(url).unwrap()).is_err(), "{url}");
        }
    }

    #[test]
    fn parses_open_graph_and_resolves_twitter_and_favicon_fallbacks() {
        let page = Url::parse("https://example.org/articles/one").unwrap();
        let metadata = parse_metadata(&page, r#"<title>Fallback</title>
          <meta property="og:title" content=" An &amp; B ">
          <meta name="twitter:title" content="Ignored">
          <meta name="description" content="Fallback description">
          <meta name="twitter:description" content="Card description">
          <meta property="og:image" content="file:///tmp/image.png">
          <meta name="twitter:image" content="card.png">
          <link rel="shortcut ICON" href="/icons/site.ico">"#);
        assert_eq!(metadata.title.as_deref(), Some("An & B"));
        assert_eq!(metadata.description.as_deref(), Some("Card description"));
        assert_eq!(metadata.images.iter().map(Url::as_str).collect::<Vec<_>>(), ["https://example.org/articles/card.png"]);
        assert_eq!(metadata.favicons.iter().map(Url::as_str).collect::<Vec<_>>(), ["https://example.org/icons/site.ico", "https://example.org/favicon.ico"]);
        assert!(encode_raster(b"<svg xmlns='http://www.w3.org/2000/svg'/>", false).is_none());
    }
}
