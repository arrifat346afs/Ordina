use keyring::{Entry, Error as KeyError};
use serde_json::{Value, json};
use std::{
    net::{IpAddr, Ipv4Addr, SocketAddr},
    time::Duration,
};
use tauri::ipc::Channel;
use tauri_plugin_http::reqwest::{Client, RequestBuilder, Response, Url, redirect};

const MAX_PROVIDER_RESPONSE_BYTES: usize = 2 * 1024 * 1024;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Provider {
    Ollama,
    LmStudio,
    Cloud,
    ChatGpt,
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

async fn client(provider: Provider, base: &Url, stream: bool) -> Result<Client, String> {
    let timeout = Duration::from_secs(45);
    let mut builder = Client::builder()
        .no_proxy()
        .redirect(redirect::Policy::none());
    builder = if stream {
        builder.connect_timeout(timeout).read_timeout(timeout)
    } else {
        builder.timeout(timeout)
    };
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

async fn send_provider_request(request: RequestBuilder) -> Result<Response, String> {
    let response = request.send().await.map_err(|error| {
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
    Ok(response)
}

pub(crate) async fn request_json(
    request: RequestBuilder,
    key: Option<String>,
) -> Result<Value, String> {
    let request = match key {
        Some(key) => request.bearer_auth(key),
        None => request,
    };
    read_json(send_provider_request(request).await?).await
}

pub(crate) async fn read_json(mut response: Response) -> Result<Value, String> {
    let mut body = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "Could not read the provider response.")?
    {
        if body.len() + chunk.len() > MAX_PROVIDER_RESPONSE_BYTES {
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
    let request = client(provider, &base, false).await?.get(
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

pub(crate) fn validate_completion(model: &str, prompt: &str) -> Result<(), String> {
    if prompt.trim().is_empty()
        || prompt.len() > 128 * 1024
        || model.trim().is_empty()
        || model.len() > 256
    {
        return Err("Choose a model and provide a request no larger than 128 KB.".into());
    }
    Ok(())
}

async fn chat_request(
    provider: Provider,
    base: &Url,
    model: &str,
    prompt: &str,
    stream: bool,
) -> Result<RequestBuilder, String> {
    let path = if provider == Provider::Ollama {
        "chat"
    } else {
        "chat/completions"
    };
    let url = base.join(path).map_err(|_| "Invalid chat URL.")?;
    Ok(client(provider, base, stream)
        .await?
        .post(url)
        .json(&json!({ "model": model, "stream": stream, "messages": [{ "role": "user", "content": prompt }] })))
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
    validate_completion(&model, &prompt)?;
    let base = self::endpoint(provider, &endpoint)?;
    let local = provider == Provider::Ollama;
    let request = chat_request(provider, &base, &model, &prompt, false).await?;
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

#[tauri::command]
pub async fn ai_chat_stream(
    provider: String,
    endpoint: String,
    model: String,
    prompt: String,
    on_delta: Channel<String>,
) -> Result<String, String> {
    let provider = Provider::parse(&provider)?;
    if provider == Provider::Cloud {
        return Err("Workspace chat requires a local AI provider.".into());
    }
    validate_completion(&model, &prompt)?;
    let base = self::endpoint(provider, &endpoint)?;
    let request = chat_request(provider, &base, &model, &prompt, true).await?;
    stream_reply(
        send_provider_request(request).await?,
        provider,
        Some(on_delta),
    )
    .await
}

pub(crate) async fn stream_chatgpt_reply(
    response: Response,
    on_delta: Option<Channel<String>>,
) -> Result<String, String> {
    stream_reply(response, Provider::ChatGpt, on_delta).await
}

async fn stream_reply(
    mut response: Response,
    provider: Provider,
    on_delta: Option<Channel<String>>,
) -> Result<String, String> {
    let mut decoder = ChatStream::new(provider);
    let mut emit = |text: &str| {
        if let Some(channel) = &on_delta {
            channel
                .send(text.to_owned())
                .map_err(|_| "Could not deliver the provider response.")?;
        }
        Ok(())
    };
    while let Some(chunk) = response.chunk().await.map_err(|error| {
        if error.is_timeout() {
            "The AI provider timed out."
        } else {
            "Could not read the provider response."
        }
    })? {
        if decoder.push(&chunk, &mut emit)? {
            return decoder.reply();
        }
    }
    decoder.end(&mut emit)
}

struct ChatStream {
    provider: Provider,
    bytes: usize,
    line: Vec<u8>,
    event: Vec<u8>,
    has_data: bool,
    text: String,
}

impl ChatStream {
    fn new(provider: Provider) -> Self {
        Self {
            provider,
            bytes: 0,
            line: Vec::new(),
            event: Vec::new(),
            has_data: false,
            text: String::new(),
        }
    }

    fn push(
        &mut self,
        chunk: &[u8],
        emit: &mut impl FnMut(&str) -> Result<(), String>,
    ) -> Result<bool, String> {
        if chunk.len() > MAX_PROVIDER_RESPONSE_BYTES - self.bytes {
            return Err("The AI provider response is too large.".into());
        }
        self.bytes += chunk.len();

        let mut lines = chunk.split_inclusive(|byte| *byte == b'\n');
        for line in &mut lines {
            let Some(line) = line.strip_suffix(b"\n") else {
                self.line.extend_from_slice(line);
                break;
            };
            let done = if self.line.is_empty() {
                self.read_line(line, emit)?
            } else {
                let mut buffered = std::mem::take(&mut self.line);
                buffered.extend_from_slice(line);
                let done = self.read_line(&buffered, emit)?;
                buffered.clear();
                self.line = buffered;
                done
            };
            if done {
                return Ok(true);
            }
        }
        Ok(false)
    }

    fn read_line(
        &mut self,
        line: &[u8],
        emit: &mut impl FnMut(&str) -> Result<(), String>,
    ) -> Result<bool, String> {
        let line = line.strip_suffix(b"\r").unwrap_or(line);
        if self.provider == Provider::Ollama {
            if line.iter().all(u8::is_ascii_whitespace) {
                return Ok(false);
            }
            return Self::read_frame(self.provider, line, &mut self.text, emit);
        }

        if let Some(data) = line.strip_prefix(b"data:") {
            if self.has_data {
                self.event.push(b'\n');
            }
            self.event
                .extend_from_slice(data.strip_prefix(b" ").unwrap_or(data));
            self.has_data = true;
        } else if line.is_empty() && self.has_data {
            if self.provider == Provider::LmStudio && self.event == b"[DONE]" {
                return Ok(true);
            }
            let done = Self::read_frame(self.provider, &self.event, &mut self.text, emit)?;
            self.event.clear();
            self.has_data = false;
            return Ok(done);
        }
        Ok(false)
    }

    fn read_frame(
        provider: Provider,
        data: &[u8],
        text: &mut String,
        emit: &mut impl FnMut(&str) -> Result<(), String>,
    ) -> Result<bool, String> {
        let value: Value =
            serde_json::from_slice(data).map_err(|_| "The AI provider returned invalid JSON.")?;
        if provider == Provider::ChatGpt {
            match value["type"].as_str() {
                Some("response.completed") => return Ok(true),
                Some("response.failed" | "response.incomplete" | "error") => {
                    let code = value["response"]["error"]["code"]
                        .as_str()
                        .or_else(|| value["code"].as_str());
                    return Err(match code {
                        Some("subscription_sharing_usage_limit_exceeded" | "subscription_sharing_usage_unavailable") => "ChatGPT plan usage is unavailable or has reached a limit. Check Manage usage.",
                        _ => "ChatGPT did not complete the reply. Try again.",
                    }.into());
                }
                Some("response.output_text.delta") => {}
                _ => return Ok(false),
            }
        }
        if !value["error"].is_null() {
            return Err("The AI provider reported an error while streaming.".into());
        }
        let content = match provider {
            Provider::Ollama => &value["message"]["content"],
            Provider::ChatGpt => &value["delta"],
            _ => &value["choices"][0]["delta"]["content"],
        };
        if let Some(fragment) = content.as_str().filter(|fragment| !fragment.is_empty()) {
            emit(fragment)?;
            text.push_str(fragment);
        }
        Ok(provider == Provider::Ollama && value["done"].as_bool() == Some(true))
    }

    fn end(mut self, emit: &mut impl FnMut(&str) -> Result<(), String>) -> Result<String, String> {
        if self.provider == Provider::Ollama {
            let last = std::mem::take(&mut self.line);
            if self.read_line(&last, emit)? {
                return self.reply();
            }
        }
        Err("The AI provider stream ended before the reply was complete.".into())
    }

    fn reply(self) -> Result<String, String> {
        if self.text.trim().is_empty() {
            return Err("The provider returned no text.".into());
        }
        Ok(self.text)
    }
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

    #[test]
    fn chat_command_delivers_text_before_the_provider_finishes() {
        use std::{
            io::{BufRead, BufReader, Read, Write},
            net::TcpListener,
            sync::mpsc,
            thread,
        };

        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let endpoint = format!("http://{}", listener.local_addr().unwrap());
        let (send_delta, receive_delta) = mpsc::channel();
        let provider = thread::spawn(move || {
            let (mut socket, _) = listener.accept().unwrap();
            let timeout = Duration::from_secs(5);
            socket.set_read_timeout(Some(timeout)).unwrap();
            let mut request = BufReader::new(&mut socket);
            let mut request_line = String::new();
            request.read_line(&mut request_line).unwrap();
            assert_eq!(request_line, "POST /api/chat HTTP/1.1\r\n");
            let mut length = None;
            for line in request.by_ref().lines().map(Result::unwrap) {
                if line.is_empty() {
                    break;
                }
                if let Some(value) = line.strip_prefix("content-length: ") {
                    length = Some(value.parse::<usize>().unwrap());
                }
            }
            let mut body = vec![0; length.unwrap()];
            request.read_exact(&mut body).unwrap();
            let body: Value = serde_json::from_slice(&body).unwrap();
            assert_eq!(body["stream"], true);

            let first = "{\"message\":{\"content\":\"First\"},\"done\":false}\n";
            let last = "{\"message\":{\"content\":\" reply\"},\"done\":true}\n";
            write!(
                socket,
                "HTTP/1.1 200 OK\r\nContent-Type: application/x-ndjson\r\nTransfer-Encoding: chunked\r\n\r\n{:x}\r\n{first}\r\n",
                first.len()
            )
            .unwrap();
            // A client that buffers the body cannot acknowledge the first piece.
            assert_eq!(receive_delta.recv_timeout(timeout).unwrap(), "First");
            write!(socket, "{:x}\r\n{last}\r\n0\r\n\r\n", last.len()).unwrap();
            assert_eq!(receive_delta.recv_timeout(timeout).unwrap(), " reply");
        });

        let channel = Channel::new(move |body| {
            send_delta.send(body.deserialize::<String>()?).unwrap();
            Ok(())
        });
        let reply = tauri::async_runtime::block_on(ai_chat_stream(
            "ollama".into(),
            endpoint,
            "test-model".into(),
            "Hello".into(),
            channel,
        ));
        provider.join().unwrap();
        assert_eq!(reply.unwrap(), "First reply");
    }

    #[test]
    fn ollama_stream_emits_split_utf8_and_retains_unterminated_terminal_line() {
        let mut stream = ChatStream::new(Provider::Ollama);
        let mut received = Vec::new();
        let mut emit = |text: &str| {
            received.push(text.to_owned());
            Ok(())
        };
        assert!(
            !stream
                .push(b"\n{\"message\":{\"content\":\"caf\xc3", &mut emit)
                .unwrap()
        );
        assert!(
            !stream
                .push(b"\xa9\"},\"done\":false}\r\n", &mut emit)
                .unwrap()
        );
        assert_eq!(received, ["café"]);

        let mut emit = |text: &str| {
            received.push(text.to_owned());
            Ok(())
        };
        assert!(
            !stream
                .push(
                    br#"{"message":{"content":" ready"},"done":true}"#,
                    &mut emit
                )
                .unwrap()
        );
        assert_eq!(stream.end(&mut emit).unwrap(), "café ready");
        assert_eq!(received, ["café", " ready"]);
    }

    #[test]
    fn lm_studio_stream_dispatches_complete_sse_events_and_stops_at_done() {
        let mut stream = ChatStream::new(Provider::LmStudio);
        let mut received = Vec::new();
        let mut emit = |text: &str| {
            received.push(text.to_owned());
            Ok(())
        };
        assert!(
            !stream
                .push(
                    b": heartbeat\r\nevent: reply\r\ndata: {\"choices\": [\r",
                    &mut emit
                )
                .unwrap()
        );
        assert!(
            !stream
                .push(
                    b"\ndata:{\"delta\":{\"role\":\"assistant\",\"content\":\"first\"}}]}\r\n\r",
                    &mut emit
                )
                .unwrap()
        );
        assert!(received.is_empty());

        let mut emit = |text: &str| {
            received.push(text.to_owned());
            Ok(())
        };
        assert!(!stream.push(b"\ndata: {\"usage\":{}}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\" second\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DO", &mut emit).unwrap());
        assert_eq!(received, ["first", " second"]);
        assert!(
            stream
                .push(b"NE]\r\n\r\ndata: invalid\n\n", &mut |_| panic!(
                    "unexpected delta"
                ))
                .unwrap()
        );
        assert_eq!(stream.reply().unwrap(), "first second");
    }

    #[test]
    fn stream_requires_terminal_frame_even_after_readable_text() {
        for (provider, bytes) in [
            (Provider::Ollama, b"{\"message\":{\"content\":\"partial\"}}\n".as_slice()),
            (Provider::LmStudio, b"data: {\"choices\":[{\"delta\":{\"content\":\"partial\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n".as_slice()),
        ] {
            let mut stream = ChatStream::new(provider);
            assert!(!stream.push(bytes, &mut |text| {
                assert_eq!(text, "partial");
                Ok(())
            }).unwrap());
            assert_eq!(
                stream.end(&mut |_| panic!("unexpected delta")).unwrap_err(),
                "The AI provider stream ended before the reply was complete."
            );
        }
    }

    #[test]
    fn stream_rejects_invalid_json_provider_errors_and_blank_replies() {
        let mut emit = |_: &str| Ok(());
        for (bytes, expected) in [
            (
                b"data: {invalid}\n\n".as_slice(),
                "The AI provider returned invalid JSON.",
            ),
            (
                b"data: {\"error\":{\"message\":\"failed\"}}\n\n".as_slice(),
                "The AI provider reported an error while streaming.",
            ),
        ] {
            let mut stream = ChatStream::new(Provider::LmStudio);
            assert_eq!(stream.push(bytes, &mut emit).unwrap_err(), expected);
        }

        let mut stream = ChatStream::new(Provider::Ollama);
        assert!(
            stream
                .push(
                    b"{\"message\":{\"content\":\" \"},\"done\":true}\n",
                    &mut emit
                )
                .unwrap()
        );
        assert_eq!(
            stream.reply().unwrap_err(),
            "The provider returned no text."
        );
    }

    #[test]
    fn stream_counts_metadata_toward_the_cumulative_byte_limit() {
        let mut stream = ChatStream::new(Provider::LmStudio);
        let mut metadata = vec![b' '; MAX_PROVIDER_RESPONSE_BYTES];
        metadata[0] = b':';
        metadata[MAX_PROVIDER_RESPONSE_BYTES - 1] = b'\n';
        let mut emit = |_: &str| panic!("unexpected delta");
        assert!(!stream.push(&metadata, &mut emit).unwrap());
        assert_eq!(
            stream.push(b"\n", &mut emit).unwrap_err(),
            "The AI provider response is too large."
        );
    }

    #[test]
    fn stream_stops_when_delta_delivery_fails() {
        let mut stream = ChatStream::new(Provider::Ollama);
        assert_eq!(
            stream
                .push(
                    b"{\"message\":{\"content\":\"text\"},\"done\":true}\n",
                    &mut |_| { Err("Could not deliver the provider response.".into()) }
                )
                .unwrap_err(),
            "Could not deliver the provider response."
        );
    }

    #[test]
    fn chatgpt_requires_a_completed_response_event() {
        let mut stream = ChatStream::new(Provider::ChatGpt);
        let mut delta = String::new();
        let first = b"event: response.output_text.delta\ndata: {\"type\":\"response.output_text.delta\",\"delta\":\"Hello\"}\n\n";
        assert!(
            !stream
                .push(first, &mut |text| {
                    delta.push_str(text);
                    Ok(())
                })
                .unwrap()
        );
        assert_eq!(delta, "Hello");
        let mut ignore = |_: &str| panic!("unexpected text delta");
        assert!(
            stream
                .push(b"data: {\"type\":\"response.completed\"}\n\n", &mut ignore)
                .unwrap()
        );
        assert_eq!(stream.reply().unwrap(), "Hello");

        let mut failed = ChatStream::new(Provider::ChatGpt);
        assert!(failed.push(b"data: {\"type\":\"response.failed\",\"response\":{\"error\":{\"code\":\"subscription_sharing_usage_limit_exceeded\"}}}\n\n", &mut ignore)
            .unwrap_err().contains("Manage usage"));
    }
}
