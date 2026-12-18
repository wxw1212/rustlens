use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use tokio::sync::{mpsc, Mutex, RwLock};
use tokio::task::AbortHandle;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClusterConfig {
    pub id: String,
    pub name: String,
    pub context_name: String,
    pub kubeconfig_path: String,
    pub server: String,
    pub source: String,
    pub avatar_text: String,
    pub avatar_color: String,
    pub default_namespace: Option<String>,
    pub pinned: bool,
    pub version: Option<String>,
    pub distribution: Option<String>,
}

pub struct ExecSessionHandle {
    pub stdin_tx: mpsc::UnboundedSender<Vec<u8>>,
    pub resize_tx: mpsc::UnboundedSender<(u16, u16)>,
    pub abort_handle: AbortHandle,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PortForwardInfo {
    pub id: String,
    pub cluster_id: String,
    pub namespace: String,
    pub pod_name: String,
    pub local_port: u16,
    pub remote_port: u16,
}

pub struct PortForwardEntry {
    pub info: PortForwardInfo,
    pub abort_handle: AbortHandle,
}

pub struct AppState {
    pub clusters: RwLock<Vec<ClusterConfig>>,
    pub clients: RwLock<HashMap<String, kube::Client>>,
    pub log_tasks: Mutex<HashMap<String, AbortHandle>>,
    pub exec_sessions: Mutex<HashMap<String, ExecSessionHandle>>,
    pub port_forwards: Mutex<HashMap<String, PortForwardEntry>>,
}

impl AppState {
    pub fn new(initial_clusters: Vec<ClusterConfig>) -> Self {
        Self {
            clusters: RwLock::new(initial_clusters),
            clients: RwLock::new(HashMap::new()),
            log_tasks: Mutex::new(HashMap::new()),
            exec_sessions: Mutex::new(HashMap::new()),
            port_forwards: Mutex::new(HashMap::new()),
        }
    }
}
