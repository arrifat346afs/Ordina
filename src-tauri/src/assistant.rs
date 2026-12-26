use keyring::{Entry, Error as KeyError};
use serde_json::{Value, json};
use std::{
    net::{IpAddr, Ipv4Addr, SocketAddr},
    time::Duration,
};
use tauri_plugin_http::reqwest::{Client, RequestBuilder, Url, redirect};

#[derive(Clone, Copy, PartialEq, Eq)]
enum Provider {
    Ollama,
    LmStudio,
    Cloud,
}

impl Provider {
    fn parse(value: &str) -> Result<Self, String> {
        match value {
            "ollama" => Ok(Self::Ollama),
            "lmstudio" => Ok(Self::LmStudio),
            "cloud" => Ok(Self::Cloud),
            _ => Err("Unknown AI provider.".into()),
        }
    }
}

fn endpoint(provider: Provider, value: &str) -> Result<Url, String> {
    let mut url = Url::parse(value.trim()).map_err(|_| "Enter a valid provider URL.")?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(
            "Use an HTTP or HTTPS base URL without credentials, query parameters, or a fragment."
                .into(),
        );
    }
    let host = url
        .host_str()
        .ok_or("Provider URL needs a hostname.")?
        .trim_matches(['[', ']']);
    if provider == Provider::Cloud {
        if url.scheme() != "https" {
            return Err("Cloud providers require HTTPS.".into());
        }
    } else if host != "localhost"
        && !host
            .parse::<IpAddr>()
            .is_ok_and(|address| address.is_loopback())
    {
        return Err("A local provider must use a loopback address such as localhost.".into());
    }
    let path = url.path().trim_end_matches('/');
    let base = match provider {
        Provider::Ollama if !path.ends_with("/api") => format!("{path}/api/"),
        Provider::LmStudio | Provider::Cloud if path.is_empty() => "/v1/".into(),
        _ => format!("{path}/"),
    };
    url.set_path(&base);
    Ok(url)
}

fn public_ip(address: IpAddr) -> bool {
    match address {
        IpAddr::V4(ip) => {
            let [a, b, c, _] = ip.octets();
            !(a == 0
                || a == 10
                || a == 127
                || a >= 224
                || (a == 100 && (64..=127).contains(&b))
                || (a == 169 && b == 254)
                || (a == 172 && (16..=31).contains(&b))
                || (a == 192
                    && (b == 168 || (b == 0 && (c == 0 || c == 2)) || (b == 88 && c == 99)))
                || (a == 198 && (b == 18 || b == 19 || (b == 51 && c == 100)))
                || (a == 203 && b == 0 && c == 113))
        }
        IpAddr::V6(ip) => {
            let [a, b, ..] = ip.segments();
            (0x2000..=0x3fff).contains(&a)
                && !(a == 0x2001 && (b < 0x0200 || b == 0x0db8))
                && a != 0x2002
                && a != 0x3fff
        }
    }
}

async fn client(provider: Provider, base: &Url) -> Result<Client, String> {
    let mut builder = Client::builder()
        .no_proxy()
        .redirect(redirect::Policy::none())
        .timeout(Duration::from_secs(45));
    let host = base
        .host_str()
        .ok_or("Invalid provider host.")?
        .trim_matches(['[', ']']);
    let port = base
        .port_or_known_default()
        .ok_or("Invalid provider port.")?;
    if provider == Provider::Cloud {
        let addresses: Vec<SocketAddr> = if let Ok(ip) = host.parse::<IpAddr>() {
            vec![SocketAddr::new(ip, port)]
        } else {
            tokio::time::timeout(
                Duration::from_secs(8),
                tokio::net::lookup_host((host, port)),
            )
            .await
            .map_err(|_| "Provider hostname lookup timed out.")?
            .map_err(|_| "Could not resolve the provider hostname.")?
            .collect()
        };
        if addresses.is_empty() || addresses.iter().any(|address| !public_ip(address.ip())) {
            return Err("A cloud endpoint must resolve only to public addresses.".into());
        }
        if host.parse::<IpAddr>().is_err() {
            builder = builder.resolve_to_addrs(host, &addresses);
        }
    } else if host == "localhost" {
        builder = builder.resolve(host, SocketAddr::new(Ipv4Addr::LOCALHOST.into(), port));
    }
    builder
        .build()
        .map_err(|_| "Could not initialize the AI connection.".into())
}

async fn credential(
    provider: Provider,
    base: Url,
    operation: impl FnOnce(Entry) -> Result<Option<String>, KeyError> + Send + 'static,
) -> Result<Option<String>, String> {
    if provider != Provider::Cloud {
        return Ok(None);
    }
    if !cfg!(any(
        target_os = "linux",
        target_os = "macos",
        target_os = "windows"
    )) {
        return Err("This platform has no configured OS credential store.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let entry = Entry::new("com.rifat.ordina.ai", base.as_str())
            .map_err(|_| "The OS credential store is unavailable.")?;
        match operation(entry) {
            Ok(value) => Ok(value),
            Err(KeyError::NoEntry) => Ok(None),
            Err(_) => Err("Could not access the OS credential store. Unlock it and try again."),
        }
    })
    .await
    .map_err(|_| "Credential operation was interrupted.".to_string())?
    .map_err(str::to_string)
}

#[tauri::command]
pub async fn ai_set_key(provider: String, endpoint: String, key: String) -> Result<(), String> {
    let provider = Provider::parse(&provider)?;
    let base = self::endpoint(provider, &endpoint)?;
    let key = key.trim().to_string();
    if provider != Provider::Cloud
        || key.is_empty()
        || key.len() > 4096
        || key.chars().any(char::is_control)
    {
        return Err("Enter a valid cloud provider API key.".into());
    }
    credential(provider, base, move |entry| {
        entry.set_password(&key)?;
        Ok(None)
    })
    .await?;
    Ok(())
}

#[tauri::command]
pub async fn ai_has_key(provider: String, endpoint: String) -> Result<bool, String> {
    let provider = Provider::parse(&provider)?;
    let base = self::endpoint(provider, &endpoint)?;
    Ok(
        credential(provider, base, |entry| entry.get_password().map(Some))
            .await?
            .is_some(),
    )
}

#[tauri::command]
pub async fn ai_clear_key(provider: String, endpoint: String) -> Result<(), String> {
    let provider = Provider::parse(&provider)?;
    let base = self::endpoint(provider, &endpoint)?;
    credential(provider, base, |entry| {
        entry.delete_credential()?;
        Ok(None)
    })
    .await?;
    Ok(())
}

async fn request_json(request: RequestBuilder, key: Option<String>) -> Result<Value, String> {
    let request = match key {
        Some(key) => request.bearer_auth(key),
        None => request,
    };
    let mut response = request.send().await.map_err(|error| {
        if error.is_timeout() {
            "The AI provider timed out."
        } else {
            "Could not connect to the AI provider."
        }
    })?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!(
            "The AI provider returned HTTP {}.",
            status.as_u16()
        ));
    }
    let mut body = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "Could not read the provider response.")?
    {
        if body.len() + chunk.len() > 2 * 1024 * 1024 {
            return Err("The AI provider response is too large.".into());
        }
        body.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&body).map_err(|_| "The AI provider returned invalid JSON.".into())
}

#[tauri::command]
pub async fn ai_models(provider: String, endpoint: String) -> Result<Vec<String>, String> {
    let provider = Provider::parse(&provider)?;
    let base = self::endpoint(provider, &endpoint)?;
    let local = provider == Provider::Ollama;
    let request = client(provider, &base).await?.get(
        base.join(if local { "tags" } else { "models" })
            .map_err(|_| "Invalid models URL.")?,
    );
    let key = credential(provider, base, |entry| entry.get_password().map(Some)).await?;
    let value = request_json(request, key).await?;
    let models = value[if local { "models" } else { "data" }]
        .as_array()
        .ok_or("The provider did not return a model list.")?;
    Ok(models
        .iter()
        .filter_map(|model| model[if local { "name" } else { "id" }].as_str())
        .map(str::to_string)
        .collect())
}

#[tauri::command]
pub async fn ai_complete(
    provider: String,
    endpoint: String,
    model: String,
    prompt: String,
    consent: bool,
) -> Result<String, String> {
    let provider = Provider::parse(&provider)?;
    if provider == Provider::Cloud && !consent {
        return Err("Approve sending this content before using a cloud provider.".into());
    }
    if prompt.trim().is_empty()
        || prompt.len() > 128 * 1024
        || model.trim().is_empty()
        || model.len() > 256
    {
        return Err("Choose a model and provide a request no larger than 128 KB.".into());
    }
    let base = self::endpoint(provider, &endpoint)?;
    let local = provider == Provider::Ollama;
    let request = client(provider, &base).await?.post(base.join(if local { "chat" } else { "chat/completions" }).map_err(|_| "Invalid chat URL.")?)
        .json(&json!({ "model": model, "stream": false, "messages": [{ "role": "user", "content": prompt }] }));
    let key = credential(provider, base, |entry| entry.get_password().map(Some)).await?;
    let value = request_json(request, key).await?;
    let answer = if local {
        &value["message"]["content"]
    } else {
        &value["choices"][0]["message"]["content"]
    };
    answer
        .as_str()
        .filter(|text| !text.trim().is_empty())
        .map(str::to_string)
        .ok_or_else(|| "The provider returned no text.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn provider_base_urls_enforce_network_boundaries() {
        assert_eq!(
            endpoint(Provider::Ollama, "http://127.0.0.1:11434")
                .unwrap()
                .as_str(),
            "http://127.0.0.1:11434/api/"
        );
        assert_eq!(
            endpoint(Provider::LmStudio, "http://[::1]:1234/v1")
                .unwrap()
                .as_str(),
            "http://[::1]:1234/v1/"
        );
        assert!(endpoint(Provider::Ollama, "http://192.168.1.1:11434").is_err());
        assert!(endpoint(Provider::Cloud, "http://api.example.com").is_err());
        assert!(endpoint(Provider::Cloud, "https://key@api.example.com/v1").is_err());
        assert!(!public_ip("::ffff:127.0.0.1".parse().unwrap()));
        assert!(!public_ip("169.254.169.254".parse().unwrap()));
        assert!(public_ip("1.1.1.1".parse().unwrap()));
    }

    #[test]
    fn cloud_completion_requires_consent_before_connecting() {
        let error = tauri::async_runtime::block_on(ai_complete(
            "cloud".into(),
            "https://api.example.invalid".into(),
            "test".into(),
            "private workspace content".into(),
            false,
        ))
        .unwrap_err();
        assert!(error.contains("Approve sending"));
    }
}
