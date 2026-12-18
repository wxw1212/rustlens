use crate::error::{AppError, AppResult};
use crate::kube::config::save_persisted_clusters;
use crate::state::AppState;
use k8s_openapi::api::core::v1::Node;
use kube::api::{Api, ListParams};
use kube::config::{KubeConfigOptions, Kubeconfig};
use kube::{Client, Config};
use serde::Serialize;
use tauri::State;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClusterConnectionResult {
    pub connected: bool,
    pub version: String,
    pub node_count: usize,
    pub server: String,
}

pub async fn get_client(state: &AppState, cluster_id: &str) -> AppResult<Client> {
    if let Some(client) = state.clients.read().await.get(cluster_id).cloned() {
        return Ok(client);
    }

    let cluster = {
        let clusters = state.clusters.read().await;
        clusters
            .iter()
            .find(|c| c.id == cluster_id)
            .cloned()
            .ok_or_else(|| AppError::ClusterNotFound(cluster_id.to_string()))?
    };

    let raw_yaml = std::fs::read_to_string(&cluster.kubeconfig_path).map_err(|e| {
        AppError::ConfigError(format!(
            "无法读取 kubeconfig ({}): {}",
            cluster.kubeconfig_path, e
        ))
    })?;

    let kubeconfig = Kubeconfig::from_yaml(&raw_yaml)?;
    let options = KubeConfigOptions {
        context: Some(cluster.context_name.clone()),
        ..Default::default()
    };
    let mut config = Config::from_custom_kubeconfig(kubeconfig, &options).await?;
    config.proxy_url = None;
    config.connect_timeout = Some(std::time::Duration::from_secs(10));
    config.read_timeout = Some(std::time::Duration::from_secs(30));

    let client = Client::try_from(config)?;
    state
        .clients
        .write()
        .await
        .insert(cluster_id.to_string(), client.clone());

    Ok(client)
}

pub async fn test_cluster_connection_core(
    state: &AppState,
    cluster_id: String,
) -> AppResult<ClusterConnectionResult> {
    state.clients.write().await.remove(&cluster_id);
    let client = get_client(state, &cluster_id).await?;
    let version_info = client.apiserver_version().await?;
    let nodes_api: Api<Node> = Api::all(client);
    let nodes = nodes_api.list(&ListParams::default()).await?;

    let mut server = String::new();
    {
        let mut clusters = state.clusters.write().await;
        if let Some(c) = clusters.iter_mut().find(|c| c.id == cluster_id) {
            c.version = Some(version_info.git_version.clone());
            server = c.server.clone();
            let _ = save_persisted_clusters(&clusters);
        }
    }

    Ok(ClusterConnectionResult {
        connected: true,
        version: version_info.git_version,
        node_count: nodes.items.len(),
        server,
    })
}

#[tauri::command]
pub async fn test_cluster_connection(
    state: State<'_, AppState>,
    cluster_id: String,
) -> AppResult<ClusterConnectionResult> {
    test_cluster_connection_core(&state, cluster_id).await
}

pub async fn disconnect_cluster_core(state: &AppState, cluster_id: String) -> AppResult<()> {
    state.clients.write().await.remove(&cluster_id);
    Ok(())
}

#[tauri::command]
pub async fn disconnect_cluster(state: State<'_, AppState>, cluster_id: String) -> AppResult<()> {
    disconnect_cluster_core(&state, cluster_id).await
}
