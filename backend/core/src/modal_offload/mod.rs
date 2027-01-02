//! Running simulations in the user's own Modal account. See `docs/modal-simulation-handoff.md`.

pub mod budget;
pub mod client;
pub mod connection;
pub mod coordinator;
pub mod history;
pub mod learned;
pub mod run;
pub mod setup;
pub mod simc_versions;
pub mod this_pc;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::future::Future;

/// One SimC run on a remote worker: the equipped baseline and some of the candidates.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct BatchRequest {
    /// The worker starts a batch once per key, so sending it again never pays twice.
    pub key: String,
    pub speed: budget::Speed,
    /// The SimC commit to run.
    pub revision: String,
    pub input: String,
    pub options: Vec<String>,
    pub timeout_seconds: u32,
    pub full_report: bool,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct BatchOutput {
    pub elapsed_seconds: f64,
    #[serde(default)]
    pub report: Option<Value>,
    /// What SimC said when it failed.
    #[serde(default)]
    pub error: Option<String>,
    #[serde(default)]
    pub exit_code: Option<i32>,
    #[serde(default)]
    pub notes: Vec<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum BatchStatus {
    Pending,
    Done(Box<BatchOutput>),
    /// The worker itself failed. Another try can work.
    Failed(String),
}

#[derive(Debug, Clone, PartialEq, thiserror::Error)]
pub enum TransportError {
    /// Such as a lost connection. The batch may be running.
    #[error("{0}")]
    Temporary(String),
    /// Such as a refused token. Trying again gives the same answer.
    #[error("{0}")]
    Permanent(String),
}

/// How batches reach the workers.
pub trait Transport: Send + Sync {
    fn submit(
        &self,
        batch: &BatchRequest,
    ) -> impl Future<Output = Result<String, TransportError>> + Send;
    fn poll(
        &self,
        call_id: &str,
    ) -> impl Future<Output = Result<BatchStatus, TransportError>> + Send;
    fn cancel(&self, call_id: &str) -> impl Future<Output = Result<(), TransportError>> + Send;
}
