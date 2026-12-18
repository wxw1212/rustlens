use crate::error::{AppError, AppResult};
use crate::kube::client::get_client;
use crate::state::{AppState, ExecSessionHandle};
use futures::SinkExt;
use k8s_openapi::api::core::v1::Pod;
use kube::api::{Api, AttachParams, TerminalSize};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::mpsc;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecStreamPayload {
    pub data: String,
    pub closed: bool,
    pub error: Option<String>,
}

#[tauri::command]
pub async fn start_pod_exec(
    app: AppHandle,
    state: State<'_, AppState>,
    cluster_id: String,
    namespace: String,
    pod_name: String,
    container: Option<String>,
    shell: Option<String>,
    cols: Option<u16>,
    rows: Option<u16>,
) -> AppResult<String> {
    let client = get_client(&state, &cluster_id).await?;
    let pods: Api<Pod> = Api::namespaced(client, &namespace);
    let session_id = Uuid::new_v4().to_string();
    let event_name = format!("pod-exec://{}", session_id);

    let cmd = shell.unwrap_or_else(|| "/bin/sh".to_string());
    let attach_params = AttachParams {
        container,
        stdin: true,
        stdout: true,
        stderr: false,
        tty: true,
        ..Default::default()
    };

    let mut attached = pods
        .exec(&pod_name, vec![cmd], &attach_params)
        .await
        .map_err(|e| AppError::KubeError(format!("无法建立容器终端连接: {}", e)))?;

    let mut stdout = attached
        .stdout()
        .ok_or_else(|| AppError::KubeError("容器未返回 stdout 流".to_string()))?;
    let mut stdin = attached
        .stdin()
        .ok_or_else(|| AppError::KubeError("容器未返回 stdin 流".to_string()))?;
    let mut term_size_tx = attached.terminal_size();

    if let Some(ref mut tx) = term_size_tx {
        let _ = tx
            .send(TerminalSize {
                width: cols.unwrap_or(100),
                height: rows.unwrap_or(28),
            })
            .await;
    }

    let (stdin_tx, mut stdin_rx) = mpsc::unbounded_channel::<Vec<u8>>();
    let (resize_tx, mut resize_rx) = mpsc::unbounded_channel::<(u16, u16)>();

    let app_handle = app.clone();
    let join_handle = tokio::spawn(async move {
        let read_fut = async {
            let mut buf = [0u8; 4096];
            loop {
                match stdout.read(&mut buf).await {
                    Ok(0) => {
                        let _ = app_handle.emit(
                            &event_name,
                            ExecStreamPayload {
                                data: String::new(),
                                closed: true,
                                error: None,
                            },
                        );
                        break;
                    }
                    Ok(n) => {
                        let text = String::from_utf8_lossy(&buf[..n]).to_string();
                        let _ = app_handle.emit(
                            &event_name,
                            ExecStreamPayload {
                                data: text,
                                closed: false,
                                error: None,
                            },
                        );
                    }
                    Err(e) => {
                        let _ = app_handle.emit(
                            &event_name,
                            ExecStreamPayload {
                                data: String::new(),
                                closed: true,
                                error: Some(e.to_string()),
                            },
                        );
                        break;
                    }
                }
            }
        };

        let write_fut = async {
            while let Some(bytes) = stdin_rx.recv().await {
                if stdin.write_all(&bytes).await.is_err() {
                    break;
                }
                let _ = stdin.flush().await;
            }
        };

        let resize_fut = async {
            while let Some((width, height)) = resize_rx.recv().await {
                if let Some(ref mut tx) = term_size_tx {
                    let _ = tx.send(TerminalSize { width, height }).await;
                }
            }
        };

        tokio::select! {
            _ = read_fut => {},
            _ = write_fut => {},
            _ = resize_fut => {},
        }
    });

    state.exec_sessions.lock().await.insert(
        session_id.clone(),
        ExecSessionHandle {
            stdin_tx,
            resize_tx,
            abort_handle: join_handle.abort_handle(),
        },
    );

    Ok(session_id)
}

#[tauri::command]
pub async fn exec_write(
    state: State<'_, AppState>,
    session_id: String,
    data: String,
) -> AppResult<()> {
    let sessions = state.exec_sessions.lock().await;
    let handle = sessions
        .get(&session_id)
        .ok_or_else(|| AppError::SessionNotFound(session_id.clone()))?;
    handle
        .stdin_tx
        .send(data.into_bytes())
        .map_err(|e| AppError::KubeError(e.to_string()))?;
    Ok(())
}

#[tauri::command]
pub async fn exec_resize(
    state: State<'_, AppState>,
    session_id: String,
    cols: u16,
    rows: u16,
) -> AppResult<()> {
    let sessions = state.exec_sessions.lock().await;
    if let Some(handle) = sessions.get(&session_id) {
        let _ = handle.resize_tx.send((cols, rows));
    }
    Ok(())
}

#[tauri::command]
pub async fn stop_pod_exec(state: State<'_, AppState>, session_id: String) -> AppResult<()> {
    if let Some(handle) = state.exec_sessions.lock().await.remove(&session_id) {
        handle.abort_handle.abort();
    }
    Ok(())
}
