use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header, jwk::JwkSet};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    path::{Path, PathBuf},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager, ipc::Channel};
use tauri_plugin_http::reqwest::{Client, Response, Url, redirect};
use tauri_plugin_opener::OpenerExt;
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    net::{TcpListener, TcpStream},
    time::{sleep, timeout},
};
use uuid::Uuid;

use crate::{assistant, workspace::atomic_write};

const ISSUER: &str = "https://auth.openai.com";
const AUTHORIZE: &str = "https://auth.openai.com/api/accounts/authorize";
const TOKEN: &str = "https://auth.openai.com/api/accounts/oauth/token";
const DISCOVERY: &str = "https://auth.openai.com/.well-known/openid-configuration";
const JWKS: &str = "https://auth.openai.com/.well-known/jwks.json";
const RESOURCE: &str = "https://api.openai.com/v1";
const CALLBACK: &str = "/auth/callback";
const PLAN: &str = "chatgpt.tokens.use.direct";
const SCOPES: &str =
    "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
const STORAGE_ERROR: &str = "Could not access the local ChatGPT account store.";
const RECONNECT: &str = "Reconnect your ChatGPT account in Settings → AI assistant.";

#[derive(Serialize, Deserialize)]
struct Accounts {
    host_id: String,
    registrations: Vec<Registration>,
}

#[derive(Serialize, Deserialize)]
struct Registration {
    client_id: String,
    subject: String,
    email: Option<String>,
    used_plan: bool,
    session: Option<Session>,
}

#[derive(Serialize, Deserialize)]
struct Session {
    access_token: String,
    refresh_token: String,
    id_token: Option<String>,
    scope: String,
    expires_at: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Account {
    client_id: String,
    email: Option<String>,
    connected: bool,
}

impl From<&Registration> for Account {
    fn from(value: &Registration) -> Self {
        Self {
            client_id: value.client_id.clone(),
            email: value.email.clone(),
            connected: value.session.is_some(),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SignIn {
    account: Account,
    first_plan_use: bool,
}

struct AccountFile {
    path: PathBuf,
    _lock: File,
    accounts: Accounts,
}

impl AccountFile {
    fn open(app: &AppHandle) -> Result<Self, String> {
        let dir = app
            .path()
            .app_local_data_dir()
            .map_err(|_| STORAGE_ERROR)?
            .join("chatgpt");
        Self::open_dir(&dir)
    }

    fn open_dir(dir: &Path) -> Result<Self, String> {
        let mut builder = fs::DirBuilder::new();
        builder.recursive(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            builder.mode(0o700);
        }
        builder.create(dir).map_err(|_| STORAGE_ERROR)?;
        let lock = File::options()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(dir.join("accounts.lock"))
            .map_err(|_| STORAGE_ERROR)?;
        lock.try_lock()
            .map_err(|_| "Another ChatGPT account operation is in progress. Try again shortly.")?;
        let path = dir.join("accounts.json");
        let accounts = match fs::read(&path) {
            Ok(raw) => serde_json::from_slice(&raw).map_err(|_| STORAGE_ERROR)?,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Accounts {
                host_id: format!("urn:uuid:{}", Uuid::new_v4()),
                registrations: Vec::new(),
            },
            Err(_) => return Err(STORAGE_ERROR.into()),
        };
        Ok(Self {
            path,
            _lock: lock,
            accounts,
        })
    }

    fn save(&self) -> Result<(), String> {
        // The temporary credential file is owner-only on Unix and inherits LocalAppData permissions on Windows.
        let bytes = serde_json::to_vec(&self.accounts).map_err(|_| STORAGE_ERROR)?;
        atomic_write(&self.path, &bytes).map_err(|_| STORAGE_ERROR.into())
    }

    fn index(&self, client_id: &str) -> Result<usize, String> {
        self.accounts
            .registrations
            .iter()
            .position(|entry| entry.client_id == client_id)
            .ok_or_else(|| RECONNECT.into())
    }
}

fn client(streaming: bool) -> Result<Client, String> {
    let builder = Client::builder()
        .no_proxy()
        .redirect(redirect::Policy::none());
    let builder = if streaming {
        builder
            .timeout(Duration::from_secs(300))
            .connect_timeout(Duration::from_secs(15))
            .read_timeout(Duration::from_secs(90))
    } else {
        builder.timeout(Duration::from_secs(15))
    };
    builder
        .build()
        .map_err(|_| "Could not initialize the ChatGPT connection.".into())
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn has_plan(scope: &str) -> bool {
    scope.split_ascii_whitespace().any(|entry| entry == PLAN)
        && scope
            .split_ascii_whitespace()
            .any(|entry| entry == "resource.invoke")
}

fn valid_client_id(value: &str) -> bool {
    value.starts_with("oaiapp_")
        && value.len() > "oaiapp_".len()
        && value.len() <= 200
        && value
            .bytes()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == b'_' || ch == b'-')
}

#[derive(Deserialize)]
struct Tokens {
    access_token: String,
    refresh_token: Option<String>,
    id_token: Option<String>,
    token_type: String,
    expires_in: u64,
    scope: Option<String>,
}

impl Tokens {
    fn session(self, previous: Option<&Session>) -> Result<Option<Session>, String> {
        let scope = self
            .scope
            .or_else(|| previous.map(|session| session.scope.clone()))
            .unwrap_or_default();
        if !has_plan(&scope) {
            return Ok(None);
        }
        let refresh_token = self
            .refresh_token
            .filter(|token| !token.is_empty())
            .ok_or("OpenAI did not return a renewable ChatGPT session.")?;
        if !self.token_type.eq_ignore_ascii_case("bearer")
            || self.access_token.is_empty()
            || self.expires_in == 0
        {
            return Err("OpenAI returned an invalid ChatGPT session.".into());
        }
        Ok(Some(Session {
            access_token: self.access_token,
            refresh_token,
            id_token: match previous {
                Some(session) => session.id_token.clone(),
                None => self.id_token,
            },
            scope,
            expires_at: now().saturating_add(self.expires_in),
        }))
    }
}

fn form(
    client: &Client,
    url: &str,
    fields: &[(&str, &str)],
) -> tauri_plugin_http::reqwest::RequestBuilder {
    let body = form_urlencoded::Serializer::new(String::new())
        .extend_pairs(fields)
        .finish();
    client
        .post(url)
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(body)
}

async fn token_exchange(client: &Client, fields: &[(&str, &str)]) -> Result<Tokens, TokenError> {
    let response = form(client, TOKEN, fields)
        .send()
        .await
        .map_err(|_| TokenError::Temporary)?;
    let status = response.status();
    let value = assistant::read_json(response)
        .await
        .map_err(|_| TokenError::Temporary)?;
    if !status.is_success() {
        return Err(match value["error"].as_str() {
            Some(
                "invalid_grant"
                | "invalid_refresh_token"
                | "token_expired"
                | "refresh_token_expired"
                | "refresh_token_invalidated"
                | "refresh_token_reused",
            ) => TokenError::Expired,
            Some("invalid_client") => TokenError::Client,
            _ => TokenError::Temporary,
        });
    }
    serde_json::from_value(value).map_err(|_| TokenError::Temporary)
}

enum TokenError {
    Expired,
    Client,
    Temporary,
}

impl TokenError {
    fn message(self) -> String {
        match self {
            Self::Expired => RECONNECT,
            Self::Client => "OpenAI did not accept this ChatGPT registration.",
            Self::Temporary => "Could not complete the ChatGPT connection. Try again shortly.",
        }
        .into()
    }
}

#[derive(Deserialize)]
struct Identity {
    sub: String,
    nonce: String,
    iat: u64,
    aud: Audience,
    azp: Option<String>,
    email: Option<String>,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum Audience {
    Single(String),
    Multiple(Vec<String>),
}

async fn verify_identity(
    client: &Client,
    token: &str,
    client_id: &str,
    nonce: &str,
) -> Result<Identity, String> {
    let invalid = "Could not verify the ChatGPT account.";
    let header = decode_header(token).map_err(|_| invalid)?;
    let key_id = header
        .kid
        .filter(|id| header.alg == Algorithm::RS256 && !id.is_empty())
        .ok_or(invalid)?;
    let keys: JwkSet =
        serde_json::from_value(assistant::request_json(client.get(JWKS), None).await?)
            .map_err(|_| invalid)?;
    let key = DecodingKey::from_jwk(keys.find(&key_id).ok_or(invalid)?).map_err(|_| invalid)?;
    let mut validation = Validation::new(Algorithm::RS256);
    validation.set_issuer(&[ISSUER]);
    validation.set_audience(&[client_id]);
    validation.set_required_spec_claims(&["iss", "aud", "exp", "sub"]);
    validation.leeway = 5;
    validation.validate_nbf = true;
    let identity = decode::<Identity>(token, &key, &validation)
        .map_err(|_| invalid)?
        .claims;
    let audience_matches = match &identity.aud {
        Audience::Single(value) => value == client_id,
        Audience::Multiple(values) => {
            values.iter().any(|value| value == client_id)
                && (values.len() == 1 || identity.azp.as_deref() == Some(client_id))
        }
    };
    if !audience_matches
        || identity.azp.as_deref().is_some_and(|azp| azp != client_id)
        || identity.nonce != nonce
        || identity.sub.trim().is_empty()
        || identity.iat > now().saturating_add(5)
    {
        return Err(invalid.into());
    }
    Ok(identity)
}

fn callback_target(
    target: &str,
    state: &str,
    registered: Option<&str>,
) -> Option<Result<(String, String), String>> {
    if !target.starts_with("/auth/callback?") {
        return None;
    }
    let url = Url::parse(&format!("http://127.0.0.1{target}")).ok()?;
    let mut fields = std::collections::HashMap::new();
    for (key, value) in url.query_pairs() {
        if fields.insert(key, value).is_some() {
            return None;
        }
    }
    if fields.get("state")?.as_ref() != state {
        return None;
    }
    if fields
        .get("iss")
        .is_some_and(|issuer| issuer.as_ref() != ISSUER)
    {
        return Some(Err(
            "The ChatGPT sign-in callback had an unexpected issuer.".into(),
        ));
    }
    if fields.contains_key("error") {
        return Some(Err(
            "ChatGPT sign-in was declined or could not be completed.".into(),
        ));
    }
    let client_id = fields
        .get("client_id")
        .map(|value| value.as_ref())
        .or(registered);
    let code = fields.get("code").filter(|value| !value.is_empty());
    match (client_id, code) {
        (Some(id), Some(code))
            if valid_client_id(id) && registered.is_none_or(|expected| expected == id) =>
        {
            Some(Ok((id.to_owned(), code.to_string())))
        }
        _ => Some(Err("ChatGPT did not return a valid registration.".into())),
    }
}

async fn callback_request(socket: &mut TcpStream) -> Option<String> {
    let mut request = BufReader::new(socket.take(16_384));
    let mut line = String::new();
    request.read_line(&mut line).await.ok()?;
    let mut parts = line.split_ascii_whitespace();
    if parts.next()? != "GET" {
        return None;
    }
    let target = parts.next()?.to_owned();
    if !matches!(parts.next(), Some("HTTP/1.1" | "HTTP/1.0")) || parts.next().is_some() {
        return None;
    }
    loop {
        line.clear();
        if request.read_line(&mut line).await.ok()? == 0 {
            return None;
        }
        if line == "\r\n" {
            return Some(target);
        }
    }
}

async fn wait_for_callback(
    listener: TcpListener,
    state: &str,
    registered: Option<&str>,
) -> Result<(String, String), String> {
    timeout(Duration::from_secs(180), async {
        loop {
            let (mut socket, _) = listener.accept().await.map_err(|_| "Could not receive the ChatGPT sign-in.")?;
            let target = timeout(Duration::from_secs(2), callback_request(&mut socket)).await.ok().flatten();
            let result = target.as_deref().and_then(|target| callback_target(target, state, registered));
            let (status, message) = match &result {
                Some(Ok(_)) => ("200 OK", "Return to Ordina to finish connecting your ChatGPT account."),
                Some(Err(_)) => ("400 Bad Request", "ChatGPT sign-in did not complete. Return to Ordina."),
                None => ("404 Not Found", "No pending sign-in matches this request."),
            };
            let response = format!("HTTP/1.1 {status}\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{message}", message.len());
            let _ = timeout(Duration::from_secs(2), socket.write_all(response.as_bytes())).await;
            if let Some(result) = result {
                return result;
            }
        }
    }).await.map_err(|_| "ChatGPT sign-in timed out. Try again.")?
}

#[tauri::command]
pub(crate) fn chatgpt_accounts(app: AppHandle) -> Result<Vec<Account>, String> {
    let store = AccountFile::open(&app)?;
    Ok(store
        .accounts
        .registrations
        .iter()
        .map(Account::from)
        .collect())
}

#[tauri::command]
pub(crate) async fn chatgpt_sign_in(
    app: AppHandle,
    client_id: Option<String>,
    consent: bool,
) -> Result<SignIn, String> {
    let mut store = AccountFile::open(&app)?;
    let saved = client_id
        .as_deref()
        .map(|id| store.index(id))
        .transpose()?
        .map(|index| &store.accounts.registrations[index]);
    store.save()?;
    let listener = TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0))
        .await
        .map_err(|_| "Could not start the local ChatGPT sign-in callback.")?;
    let port = listener
        .local_addr()
        .map_err(|_| "Could not determine the callback port.")?
        .port();
    let redirect = format!("http://127.0.0.1:{port}{CALLBACK}");
    let state = Uuid::new_v4().to_string();
    let nonce = Uuid::new_v4().to_string();
    let verifier = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(&verifier));
    let mut url = Url::parse_with_params(
        AUTHORIZE,
        [
            (
                "client_id",
                client_id.as_deref().unwrap_or("dynamic_agent_client"),
            ),
            ("ext_agent_host_id", store.accounts.host_id.as_str()),
            ("response_type", "code"),
            ("redirect_uri", &redirect),
            ("scope", SCOPES),
            ("resource", RESOURCE),
            ("state", &state),
            ("nonce", &nonce),
            ("code_challenge_method", "S256"),
            ("code_challenge", &challenge),
        ],
    )
    .expect("constant authorization URL");
    if let Some(entry) = saved {
        if consent {
            url.query_pairs_mut().append_pair("prompt", "consent");
        } else if let Some(hint) = entry
            .session
            .as_ref()
            .and_then(|session| session.id_token.as_deref())
        {
            url.query_pairs_mut().append_pair("id_token_hint", hint);
        }
        if let Some(email) = &entry.email {
            url.query_pairs_mut().append_pair("login_hint", email);
        }
    } else {
        url.query_pairs_mut()
            .append_pair("agent_name_hint", "Ordina");
    }
    app.opener()
        .open_url(url.as_str(), None::<&str>)
        .map_err(|_| "Could not open the browser for ChatGPT sign-in.")?;
    let (issued, code) = wait_for_callback(listener, &state, client_id.as_deref()).await?;
    let http = client(false)?;
    let tokens = token_exchange(
        &http,
        &[
            ("grant_type", "authorization_code"),
            ("client_id", &issued),
            ("code", &code),
            ("code_verifier", &verifier),
            ("redirect_uri", &redirect),
            ("resource", RESOURCE),
        ],
    )
    .await
    .map_err(TokenError::message)?;
    let id_token = tokens
        .id_token
        .as_deref()
        .ok_or("OpenAI did not return the ChatGPT identity.")?;
    let identity = verify_identity(&http, id_token, &issued, &nonce).await?;
    let index = store
        .accounts
        .registrations
        .iter()
        .position(|entry| entry.client_id == issued);
    let existing = index.map(|index| &store.accounts.registrations[index]);
    if existing.is_some_and(|entry| entry.subject != identity.sub) {
        return Err("The signed-in ChatGPT account does not match this registration.".into());
    }
    let session = tokens.session(None)?;
    let used_plan = existing.is_some_and(|entry| entry.used_plan);
    let first_plan_use = session.is_some() && !used_plan;
    let entry = Registration {
        client_id: issued,
        subject: identity.sub,
        email: identity.email,
        used_plan: used_plan || session.is_some(),
        session,
    };
    let account = Account::from(&entry);
    match index {
        Some(index) => store.accounts.registrations[index] = entry,
        None => store.accounts.registrations.push(entry),
    }
    store.save()?;
    Ok(SignIn {
        account,
        first_plan_use,
    })
}

async fn access_token(app: &AppHandle, client_id: &str) -> Result<String, String> {
    let mut store = AccountFile::open(app)?;
    let index = store.index(client_id)?;
    let session = store.accounts.registrations[index]
        .session
        .as_ref()
        .ok_or(RECONNECT)?;
    if session.expires_at > now().saturating_add(60) {
        return Ok(session.access_token.clone());
    }
    let http = client(false)?;
    let tokens = token_exchange(
        &http,
        &[
            ("grant_type", "refresh_token"),
            ("client_id", client_id),
            ("refresh_token", &session.refresh_token),
            ("resource", RESOURCE),
        ],
    )
    .await;
    let replacement = match tokens {
        Ok(tokens) => tokens.session(Some(session))?,
        Err(TokenError::Expired) => None,
        Err(error) => return Err(error.message()),
    };
    let access = replacement
        .as_ref()
        .map(|session| session.access_token.clone());
    store.accounts.registrations[index].session = replacement;
    store.save()?;
    access.ok_or_else(|| RECONNECT.into())
}

#[tauri::command]
pub(crate) async fn chatgpt_sign_out(app: AppHandle, client_id: String) -> Result<bool, String> {
    let mut store = AccountFile::open(&app)?;
    let index = store.index(&client_id)?;
    let Some(session) = store.accounts.registrations[index].session.take() else {
        return Ok(true);
    };
    let revoked = revoke(&client_id, &session.refresh_token)
        .await
        .unwrap_or(false);
    store.save()?;
    Ok(revoked)
}

async fn revoke(client_id: &str, refresh_token: &str) -> Result<bool, String> {
    let http = client(false)?;
    let discovery = assistant::request_json(http.get(DISCOVERY), None).await?;
    let url = discovery["revocation_endpoint"]
        .as_str()
        .and_then(|value| Url::parse(value).ok())
        .filter(|url| {
            url.origin().ascii_serialization() == ISSUER
                && url.username().is_empty()
                && url.password().is_none()
                && url.fragment().is_none()
                && url.query().is_none()
        })
        .ok_or("OpenAI did not provide a valid revocation endpoint.")?;
    let fields = [
        ("token", refresh_token),
        ("token_type_hint", "refresh_token"),
        ("client_id", client_id),
    ];
    for attempt in 0..2 {
        if attempt > 0 {
            sleep(Duration::from_millis(300)).await;
        }
        match form(&http, url.as_str(), &fields).send().await {
            Ok(response) if response.status().as_u16() == 200 => return Ok(true),
            Ok(response) if !response.status().is_server_error() => break,
            _ => {}
        }
    }
    Ok(false)
}

async fn api_response(
    request: tauri_plugin_http::reqwest::RequestBuilder,
) -> Result<Response, String> {
    let response = request
        .header("User-Agent", concat!("Ordina/", env!("CARGO_PKG_VERSION")))
        .send()
        .await
        .map_err(|_| "Could not reach ChatGPT. Try again shortly.")?;
    let status = response.status();
    if status.is_success() {
        return Ok(response);
    }
    let error = assistant::read_json(response).await.unwrap_or(Value::Null);
    let reason = match (error["error"]["code"].as_str(), status.as_u16()) {
        (Some("subscription_sharing_user_not_eligible"), _) => {
            "This ChatGPT account or workspace is not eligible to use its plan in Ordina."
        }
        (
            Some(
                "subscription_sharing_usage_limit_exceeded"
                | "subscription_sharing_usage_unavailable",
            ),
            _,
        )
        | (_, 429) => {
            "ChatGPT plan usage is unavailable or has reached a limit. Check Manage usage."
        }
        (_, 401) => RECONNECT,
        (_, 403) => "OpenAI did not allow this request for the selected ChatGPT account.",
        (_, 503) => "ChatGPT plan usage is temporarily unavailable. Try again shortly.",
        _ => return Err(format!("ChatGPT returned HTTP {}.", status.as_u16())),
    };
    Err(reason.into())
}

#[derive(Deserialize, Serialize)]
pub(crate) struct Model {
    slug: String,
    display_name: String,
}

#[tauri::command]
pub(crate) async fn chatgpt_models(
    app: AppHandle,
    client_id: String,
) -> Result<Vec<Model>, String> {
    let token = access_token(&app, &client_id).await?;
    let response = api_response(
        client(false)?
            .get(format!("{RESOURCE}/models"))
            .bearer_auth(token),
    )
    .await?;
    let value = assistant::read_json(response).await?;
    let models = value["models"]
        .as_array()
        .ok_or("ChatGPT did not return a model catalog.")?;
    Ok(models
        .iter()
        .filter(|model| model["visibility"] == "list")
        .filter_map(|model| Model::deserialize(model).ok())
        .collect())
}

#[tauri::command]
pub(crate) async fn chatgpt_complete(
    app: AppHandle,
    client_id: String,
    model: String,
    prompt: String,
    consent: bool,
    preview: bool,
    on_delta: Channel<String>,
) -> Result<String, String> {
    if !consent {
        return Err("Approve sending this content before using ChatGPT.".into());
    }
    assistant::validate_completion(&model, &prompt)?;
    let token = access_token(&app, &client_id).await?;
    let response = api_response(
        client(true)?
            .post(format!("{RESOURCE}/responses"))
            .bearer_auth(token)
            .json(&json!({
                "model": model,
                "input": [{ "role": "user", "content": prompt }],
                "store": false,
                "stream": true
            })),
    )
    .await?;
    assistant::stream_chatgpt_reply(response, preview.then_some(on_delta)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn callback_requires_the_original_state_and_expected_registration() {
        let callback = "/auth/callback?state=original&code=one%2Btwo&client_id=oaiapp_new";
        assert_eq!(
            callback_target(callback, "original", None)
                .unwrap()
                .unwrap(),
            ("oaiapp_new".to_owned(), "one+two".to_owned())
        );
        assert!(callback_target(callback, "different", None).is_none());
        assert!(
            callback_target(callback, "original", Some("oaiapp_expected"))
                .unwrap()
                .is_err()
        );
        assert!(callback_target(&format!("{callback}&state=original"), "original", None).is_none());
        assert!(
            callback_target(
                "/auth/callback?state=original&error=access_denied",
                "original",
                None
            )
            .unwrap()
            .is_err()
        );
        assert_eq!(
            callback_target(
                "/auth/callback?state=original&code=returning",
                "original",
                Some("oaiapp_expected")
            )
            .unwrap()
            .unwrap(),
            ("oaiapp_expected".to_owned(), "returning".to_owned())
        );
    }

    #[test]
    fn loopback_callback_ignores_unrelated_requests_and_accepts_the_browser_redirect() {
        tauri::async_runtime::block_on(async {
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let origin = format!("http://{}", listener.local_addr().unwrap());
            let pending =
                tauri::async_runtime::spawn(wait_for_callback(listener, "original", None));
            let browser = client(false).unwrap();
            let stray = browser
                .get(format!("{origin}/favicon.ico"))
                .send()
                .await
                .unwrap();
            assert_eq!(stray.status().as_u16(), 404);
            let redirect = browser
                .get(format!(
                    "{origin}{CALLBACK}?state=original&code=sample&client_id=oaiapp_new"
                ))
                .send()
                .await
                .unwrap();
            assert_eq!(redirect.status().as_u16(), 200);
            assert_eq!(
                pending.await.unwrap().unwrap(),
                ("oaiapp_new".into(), "sample".into())
            );
        });
    }

    #[test]
    fn credential_store_persists_host_id_and_locks_updates() {
        let dir = tempfile::tempdir().unwrap();
        let store = AccountFile::open_dir(dir.path()).unwrap();
        let id = store.accounts.host_id.clone();
        store.save().unwrap();
        assert!(AccountFile::open_dir(dir.path()).is_err());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(
                fs::metadata(&store.path).unwrap().permissions().mode() & 0o777,
                0o600
            );
        }
        drop(store);
        assert_eq!(
            AccountFile::open_dir(dir.path()).unwrap().accounts.host_id,
            id
        );
    }

    #[test]
    fn identity_without_plan_permission_cannot_create_an_inference_session() {
        let tokens = |scope: &str| Tokens {
            access_token: "example-access".into(),
            refresh_token: Some("example-refresh".into()),
            id_token: None,
            token_type: "Bearer".into(),
            expires_in: 3600,
            scope: Some(scope.into()),
        };
        assert!(
            tokens("openid profile chatgpt.tokens.use.directly resource.invoke")
                .session(None)
                .unwrap()
                .is_none()
        );
        let session = tokens(SCOPES).session(None).unwrap().unwrap();
        assert_eq!(session.refresh_token, "example-refresh");
    }
}
