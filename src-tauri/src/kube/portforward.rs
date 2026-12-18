use crate::error::{AppError, AppResult};
use crate::kube::client::get_client;
use crate::state::{AppState, PortForwardEntry, PortForwardInfo};
use k8s_openapi::api::core::v1::Pod;
use kube::api::Api;
use tauri::State;
use tokio::net::TcpListener;
use uuid::Uuid;

pub async fn start_port_forward_core(
    state: &AppState,
    cluster_id: String,
    namespace: String,
    pod_name: String,
    remote_port: u16,
    local_port: u16,
) -> AppResult<PortForwardInfo> {
    let client = get_client(state, &cluster_id).await?;
    let listener = TcpListener::bind(("127.0.0.1", local_port))
        .await
        .map_err(|e| AppError::ConfigError(format!("本地端口 {} 绑定失败: {}", local_port, e)))?;
    let actual_local_port = listener.local_addr()?.port();

    let id = Uuid::new_v4().to_string();
    let info = PortForwardInfo {
        id: id.clone(),
        cluster_id: cluster_id.clone(),
        namespace: namespace.clone(),
        pod_name: pod_name.clone(),
        local_port: actual_local_port,
        remote_port,
    };

    let pods: Api<Pod> = Api::namespaced(client, &namespace);
    let join_handle = tokio::spawn(async move {
        loop {
            let Ok((mut tcp_stream, _)) = listener.accept().await else {
                break;
            };
            let pods_clone = pods.clone();
            let pod_clone = pod_name.clone();
            tokio::spawn(async move {
                if let Ok(mut pf) = pods_clone.portforward(&pod_clone, &[remote_port]).await {
                    if let Some(mut pf_stream) = pf.take_stream(remote_port) {
                        let _ = tokio::io::copy_bidirectional(&mut tcp_stream, &mut pf_stream)
                            .await;
                    }
                }
            });
        }
    });

    state.port_forwards.lock().await.insert(
        id,
        PortForwardEntry {
            info: info.clone(),
            abort_handle: join_handle.abort_handle(),
        },
    );

    Ok(info)
}

#[tauri::command]
pub async fn start_port_forward(
    state: State<'_, AppState>,
    cluster_id: String,
    namespace: String,
    pod_name: String,
    remote_port: u16,
    local_port: u16,
) -> AppResult<PortForwardInfo> {
    start_port_forward_core(&state, cluster_id, namespace, pod_name, remote_port, local_port).await
}

pub async fn list_port_forwards_core(
    state: &AppState,
    cluster_id: Option<String>,
) -> AppResult<Vec<PortForwardInfo>> {
    let guard = state.port_forwards.lock().await;
    let list = guard
        .values()
        .filter(|e| match &cluster_id {
            Some(cid) => &e.info.cluster_id == cid,
            None => true,
        })
        .map(|e| e.info.clone())
        .collect();
    Ok(list)
}

#[tauri::command]
pub async fn list_port_forwards(
    state: State<'_, AppState>,
    cluster_id: Option<String>,
) -> AppResult<Vec<PortForwardInfo>> {
    list_port_forwards_core(&state, cluster_id).await
}

pub async fn stop_port_forward_core(state: &AppState, id: String) -> AppResult<()> {
    if let Some(entry) = state.port_forwards.lock().await.remove(&id) {
        entry.abort_handle.abort();
    }
    Ok(())
}

#[tauri::command]
pub async fn stop_port_forward(state: State<'_, AppState>, id: String) -> AppResult<()> {
    stop_port_forward_core(&state, id).await
}
