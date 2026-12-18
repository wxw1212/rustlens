use crate::error::{AppError, AppResult};
use crate::kube::client::get_client;
use crate::state::AppState;
use futures::AsyncBufReadExt;
use futures::StreamExt;
use k8s_openapi::api::core::v1::Pod;
use kube::api::{Api, LogParams};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogStreamPayload {
    pub chunk: String,
    pub done: bool,
    pub error: Option<String>,
}

#[tauri::command]
pub async fn start_pod_logs(
    app: AppHandle,
    state: State<'_, AppState>,
    cluster_id: String,
    namespace: String,
    pod_name: String,
    container: Option<String>,
    tail_lines: Option<i64>,
    timestamps: bool,
    previous: bool,
) -> AppResult<String> {
    let client = get_client(&state, &cluster_id).await?;
    let pods: Api<Pod> = Api::namespaced(client, &namespace);
    let session_id = Uuid::new_v4().to_string();
    let event_name = format!("pod-log://{}", session_id);

    let params = LogParams {
        container,
        follow: true,
        previous,
        tail_lines: tail_lines.or(Some(500)),
        timestamps,
        ..Default::default()
    };

    let stream = pods.log_stream(&pod_name, &params).await.map_err(|e| {
        AppError::KubeError(format!("无法拉取 Pod 日志: {}", e))
    })?;

    let app_handle = app.clone();
    let sid_clone = session_id.clone();

    let join_handle = tokio::spawn(async move {
        let mut lines = stream.lines();
        while let Some(item) = lines.next().await {
            match item {
                Ok(line) => {
                    let _ = app_handle.emit(
                        &event_name,
                        LogStreamPayload {
                            chunk: format!("{}\n", line),
                            done: false,
                            error: None,
                        },
                    );
                }
                Err(e) => {
                    let _ = app_handle.emit(
                        &event_name,
                        LogStreamPayload {
                            chunk: String::new(),
                            done: true,
                            error: Some(e.to_string()),
                        },
                    );
                    return;
                }
            }
        }
        let _ = app_handle.emit(
            &event_name,
            LogStreamPayload {
                chunk: String::new(),
                done: true,
                error: None,
            },
        );
    });

    state
        .log_tasks
        .lock()
        .await
        .insert(sid_clone, join_handle.abort_handle());

    Ok(session_id)
}

#[tauri::command]
pub async fn stop_pod_logs(state: State<'_, AppState>, session_id: String) -> AppResult<()> {
    if let Some(handle) = state.log_tasks.lock().await.remove(&session_id) {
        handle.abort();
    }
    Ok(())
}
