//! HTTPS calls to the worker in the user's Modal account.

use super::{BatchRequest, BatchStatus, Transport, TransportError};
use reqwest::{Client, Method, RequestBuilder, StatusCode, Url};
use serde_json::Value;
use std::time::Duration;

/// Must match `PROTOCOL` in `backend/modal/whylowdps_modal.py`.
const PROTOCOL: u64 = 3;

#[derive(Debug, Clone, PartialEq)]
pub enum Preparing {
    Ready {
        revision: String,
        /// How long the build took, if it was a recent one. 0 for a download.
        seconds: Option<f64>,
    },
    Working,
    /// The release has no file for this revision, so Modal has to build it.
    NoDownload,
    Failed(String),
}

pub struct ModalClient {
    http: Client,
    base: Url,
    key: String,
    secret: String,
}

/// How Modal refuses work once the account reached the limit that the user set there.
pub(crate) const ACCOUNT_LIMIT: &str = "Your Modal account reached its own limit.";

pub(crate) const TOKEN_REFUSED: &str = "The token was refused. Check that it is complete, and \
    that Modal allows it in the environment of your worker.";

fn is_account_limit(answer: &str) -> bool {
    let answer = answer.to_lowercase();
    ["spend limit", "spending limit", "usage limit", "budget"]
        .iter()
        .any(|phrase| answer.contains(phrase))
}

fn is_local(url: &Url) -> bool {
    matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"))
}

impl ModalClient {
    pub fn new(url: &str, key: &str, secret: &str) -> Result<Self, String> {
        let base = Url::parse(url.trim()).map_err(|_| "The Modal address is not valid")?;
        // The token goes with every request.
        if base.scheme() != "https" && !is_local(&base) {
            return Err("The Modal address must start with https://".into());
        }
        let http = Client::builder()
            .connect_timeout(Duration::from_secs(15))
            .timeout(Duration::from_secs(90))
            // A redirect could take the token to another host.
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|error| error.to_string())?;
        Ok(Self {
            http,
            base,
            key: key.trim().to_string(),
            secret: secret.trim().to_string(),
        })
    }

    fn request(&self, method: Method, path: &[&str]) -> RequestBuilder {
        let mut url = self.base.clone();
        if let Ok(mut segments) = url.path_segments_mut() {
            segments.pop_if_empty().extend(path);
        }
        self.http
            .request(method, url)
            .header("Modal-Key", &self.key)
            .header("Modal-Secret", &self.secret)
    }

    async fn send(request: RequestBuilder) -> Result<Value, TransportError> {
        let temporary =
            |error: reqwest::Error| TransportError::Temporary(error.without_url().to_string());
        let response = request.send().await.map_err(temporary)?;
        let status = response.status();
        let body = response.text().await.map_err(temporary)?;
        if status.is_success() {
            return serde_json::from_str(&body)
                .map_err(|_| TransportError::Temporary("Modal sent an unreadable answer".into()));
        }
        let detail: String = body.chars().take(300).collect();
        if status == StatusCode::PAYMENT_REQUIRED || is_account_limit(&detail) {
            return Err(TransportError::Permanent(ACCOUNT_LIMIT.into()));
        }
        Err(match status {
            StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => {
                TransportError::Permanent(TOKEN_REFUSED.into())
            }
            StatusCode::REQUEST_TIMEOUT | StatusCode::TOO_MANY_REQUESTS => {
                TransportError::Temporary(format!("{status}: {detail}"))
            }
            _ if status.is_client_error() => {
                TransportError::Permanent(format!("{status}: {detail}"))
            }
            _ => TransportError::Temporary(format!("{status}: {detail}")),
        })
    }

    /// Checks the connection, the token and that the deployed worker fits this app.
    /// Returns the SimC revisions it has, newest first.
    pub async fn check(&self) -> Result<Vec<String>, TransportError> {
        let answer = Self::send(self.request(Method::GET, &["version"])).await?;
        if answer["protocol"].as_u64() != Some(PROTOCOL) {
            return Err(TransportError::Permanent(
                "The worker on Modal is from another WhyLowDps version. Set up Modal again in the settings.".into(),
            ));
        }
        serde_json::from_value(answer["simc_revisions"].clone())
            .map_err(|_| TransportError::Temporary("Modal sent an unreadable answer".into()))
    }

    /// Has the worker get a SimC revision if it is missing: from a release, or without one by
    /// building it. Asking again never does it twice.
    pub async fn prepare(
        &self,
        revision: &str,
        release: Option<&str>,
    ) -> Result<Preparing, TransportError> {
        let mut request = self.request(Method::POST, &["simc", revision]);
        if let Some(release) = release {
            request = request.query(&[("release", release)]);
        }
        let answer = Self::send(request).await?;
        let text = |key: &str| answer[key].as_str().unwrap_or_default().to_string();
        match answer["status"].as_str() {
            Some("ready") => Ok(Preparing::Ready {
                revision: text("revision"),
                seconds: answer["seconds"].as_f64(),
            }),
            Some("working") => Ok(Preparing::Working),
            Some("no_download") => Ok(Preparing::NoDownload),
            Some("failed") if is_account_limit(&text("error")) => {
                Err(TransportError::Permanent(ACCOUNT_LIMIT.into()))
            }
            Some("failed") => Ok(Preparing::Failed(text("error"))),
            _ => Err(TransportError::Temporary(
                "Modal sent an unknown status".into(),
            )),
        }
    }
}

impl Transport for ModalClient {
    async fn submit(&self, batch: &BatchRequest) -> Result<String, TransportError> {
        let answer = Self::send(self.request(Method::POST, &["batches"]).json(batch)).await?;
        answer["call_id"]
            .as_str()
            .map(str::to_string)
            .ok_or_else(|| TransportError::Temporary("Modal did not start the batch".into()))
    }

    async fn poll(&self, call_id: &str) -> Result<BatchStatus, TransportError> {
        let mut answer = Self::send(self.request(Method::GET, &["batches", call_id])).await?;
        match answer["status"].as_str() {
            Some("pending") => Ok(BatchStatus::Pending),
            Some("done") => serde_json::from_value(answer["output"].take())
                .map(|output| BatchStatus::Done(Box::new(output)))
                .or_else(|error| Ok(BatchStatus::Failed(format!("Unreadable result: {error}")))),
            Some("failed") => {
                let error = answer["error"]
                    .as_str()
                    .unwrap_or("The Modal worker failed");
                if is_account_limit(error) {
                    return Err(TransportError::Permanent(ACCOUNT_LIMIT.into()));
                }
                Ok(BatchStatus::Failed(error.to_string()))
            }
            Some("lost") => Ok(BatchStatus::Failed("Modal no longer has the result".into())),
            _ => Err(TransportError::Temporary(
                "Modal sent an unknown status".into(),
            )),
        }
    }

    async fn cancel(&self, call_id: &str) -> Result<(), TransportError> {
        Self::send(self.request(Method::DELETE, &["batches", call_id]))
            .await
            .map(|_| ())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_the_limit_of_the_account() {
        assert!(is_account_limit("Workspace exceeded its spend limit"));
        assert!(!is_account_limit("429: too many requests, rate limited"));
    }

    #[test]
    fn the_token_only_travels_encrypted() {
        assert!(ModalClient::new("http://example.modal.run", "k", "s").is_err());
        assert!(ModalClient::new("http://localhost.example.com", "k", "s").is_err());
        assert!(ModalClient::new("nonsense", "k", "s").is_err());
        assert!(ModalClient::new("https://example.modal.run", "k", "s").is_ok());
        assert!(ModalClient::new("http://127.0.0.1:8123", "k", "s").is_ok());
    }
}
