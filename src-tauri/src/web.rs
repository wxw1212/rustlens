use crate::error::AppError;
use crate::kube::client::{
    disconnect_cluster_core, get_client, test_cluster_connection_core,
};
use crate::kube::config::{
    add_kubeconfig_file_core, add_kubeconfig_yaml_core, discover_external_clusters_core,
    import_clusters_core, list_clusters_core, load_persisted_clusters, remove_cluster_core,
    update_cluster_core, ImportClusterInput,
};
use crate::kube::exec::ExecStreamPayload;
use crate::kube::logs::LogStreamPayload;
use crate::kube::portforward::{
    list_port_forwards_core, start_port_forward_core, stop_port_forward_core,
};
use crate::kube::resources::{
    apply_resource_yaml_core, delete_resource_core, get_cluster_overview_core,
    get_resource_yaml_core, list_configmaps_core, list_events_core, list_ingresses_core,
    list_namespaces_core, list_nodes_core, list_pods_core, list_pvcs_core, list_pvs_core,
    list_secrets_core, list_services_core, list_storageclasses_core, list_workloads_core,
    restart_workload_core, scale_workload_core,
};
use crate::state::AppState;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, patch, post};
use axum::{Json, Router};
use futures::{AsyncBufReadExt, SinkExt, StreamExt};
use k8s_openapi::api::core::v1::Pod;
use kube::api::{Api, AttachParams, LogParams, TerminalSize};
use serde::Deserialize;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tower_http::cors::CorsLayer;
use tower_http::services::{ServeDir, ServeFile};

pub struct WebError(pub AppError);

impl From<AppError> for WebError {
    fn from(e: AppError) -> Self {
        Self(e)
    }
}

impl IntoResponse for WebError {
    fn into_response(self) -> Response {
        let status = match &self.0 {
            AppError::ClusterNotFound(_) | AppError::SessionNotFound(_) => StatusCode::NOT_FOUND,
            AppError::ConfigError(_) | AppError::YamlError(_) | AppError::UnsupportedResource(_) => {
                StatusCode::BAD_REQUEST
            }
            _ => StatusCode::INTERNAL_SERVER_ERROR,
        };
        (status, self.0.to_string()).into_response()
    }
}

type WebResult<T> = Result<Json<T>, WebError>;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NsQuery {
    namespace: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AddFileBody {
    path: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AddYamlBody {
    name: Option<String>,
    yaml_content: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateClusterBody {
    name: Option<String>,
    default_namespace: Option<String>,
    pinned: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct YamlQuery {
    api_version: String,
    kind: String,
    namespace: Option<String>,
    name: String,
    include_managed_fields: Option<bool>,
    sort_keys: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ApplyYamlBody {
    api_version: String,
    kind: String,
    namespace: Option<String>,
    name: String,
    yaml_content: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeleteResourceQuery {
    api_version: String,
    kind: String,
    namespace: Option<String>,
    name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ScaleBody {
    kind: String,
    namespace: String,
    name: String,
    replicas: i32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RestartBody {
    kind: String,
    namespace: String,
    name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PortForwardQuery {
    cluster_id: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct StartPortForwardBody {
    cluster_id: String,
    namespace: String,
    pod_name: String,
    remote_port: u16,
    local_port: u16,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LogsWsQuery {
    cluster_id: String,
    namespace: String,
    pod_name: String,
    container: Option<String>,
    tail_lines: Option<i64>,
    timestamps: Option<bool>,
    previous: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExecWsQuery {
    cluster_id: String,
    namespace: String,
    pod_name: String,
    container: Option<String>,
    shell: Option<String>,
    cols: Option<u16>,
    rows: Option<u16>,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum ExecClientMsg {
    Input { data: String },
    Resize { cols: u16, rows: u16 },
}

async fn health() -> &'static str {
    "ok"
}

async fn api_list_clusters(
    State(state): State<Arc<AppState>>,
) -> WebResult<Vec<crate::state::ClusterConfig>> {
    Ok(Json(list_clusters_core(&state).await?))
}

async fn api_discover_clusters(
    State(state): State<Arc<AppState>>,
) -> WebResult<Vec<crate::kube::config::DiscoveredCluster>> {
    Ok(Json(discover_external_clusters_core(&state).await?))
}

async fn api_import_clusters(
    State(state): State<Arc<AppState>>,
    Json(entries): Json<Vec<ImportClusterInput>>,
) -> WebResult<Vec<crate::state::ClusterConfig>> {
    Ok(Json(import_clusters_core(&state, entries).await?))
}

async fn api_add_file(
    State(state): State<Arc<AppState>>,
    Json(body): Json<AddFileBody>,
) -> WebResult<Vec<crate::state::ClusterConfig>> {
    Ok(Json(add_kubeconfig_file_core(&state, body.path).await?))
}

async fn api_add_yaml(
    State(state): State<Arc<AppState>>,
    Json(body): Json<AddYamlBody>,
) -> WebResult<Vec<crate::state::ClusterConfig>> {
    Ok(Json(
        add_kubeconfig_yaml_core(&state, body.name, body.yaml_content).await?,
    ))
}

async fn api_update_cluster(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Json(body): Json<UpdateClusterBody>,
) -> WebResult<Vec<crate::state::ClusterConfig>> {
    Ok(Json(
        update_cluster_core(&state, id, body.name, body.default_namespace, body.pinned).await?,
    ))
}

async fn api_remove_cluster(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> WebResult<Vec<crate::state::ClusterConfig>> {
    Ok(Json(remove_cluster_core(&state, id).await?))
}

async fn api_test_cluster(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> WebResult<crate::kube::client::ClusterConnectionResult> {
    Ok(Json(test_cluster_connection_core(&state, id).await?))
}

async fn api_disconnect_cluster(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> Result<StatusCode, WebError> {
    disconnect_cluster_core(&state, id).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn api_overview(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> WebResult<crate::kube::resources::ClusterOverviewDto> {
    Ok(Json(get_cluster_overview_core(&state, id).await?))
}

async fn api_namespaces(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> WebResult<Vec<crate::kube::resources::NamespaceSummaryDto>> {
    Ok(Json(list_namespaces_core(&state, id).await?))
}

async fn api_nodes(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> WebResult<Vec<crate::kube::resources::NodeSummaryDto>> {
    Ok(Json(list_nodes_core(&state, id).await?))
}

async fn api_pods(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Query(q): Query<NsQuery>,
) -> WebResult<Vec<crate::kube::resources::PodSummaryDto>> {
    Ok(Json(list_pods_core(&state, id, q.namespace).await?))
}

async fn api_workloads(
    State(state): State<Arc<AppState>>,
    Path((id, kind)): Path<(String, String)>,
    Query(q): Query<NsQuery>,
) -> WebResult<Vec<crate::kube::resources::WorkloadSummaryDto>> {
    Ok(Json(
        list_workloads_core(&state, id, kind, q.namespace).await?,
    ))
}

async fn api_services(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Query(q): Query<NsQuery>,
) -> WebResult<Vec<crate::kube::resources::ServiceSummaryDto>> {
    Ok(Json(list_services_core(&state, id, q.namespace).await?))
}

async fn api_ingresses(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Query(q): Query<NsQuery>,
) -> WebResult<Vec<crate::kube::resources::IngressSummaryDto>> {
    Ok(Json(list_ingresses_core(&state, id, q.namespace).await?))
}

async fn api_configmaps(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Query(q): Query<NsQuery>,
) -> WebResult<Vec<crate::kube::resources::ConfigMapSummaryDto>> {
    Ok(Json(list_configmaps_core(&state, id, q.namespace).await?))
}

async fn api_secrets(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Query(q): Query<NsQuery>,
) -> WebResult<Vec<crate::kube::resources::SecretSummaryDto>> {
    Ok(Json(list_secrets_core(&state, id, q.namespace).await?))
}

async fn api_pvcs(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Query(q): Query<NsQuery>,
) -> WebResult<Vec<crate::kube::resources::PvcSummaryDto>> {
    Ok(Json(list_pvcs_core(&state, id, q.namespace).await?))
}

async fn api_pvs(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> WebResult<Vec<crate::kube::resources::PvSummaryDto>> {
    Ok(Json(list_pvs_core(&state, id).await?))
}

async fn api_storageclasses(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> WebResult<Vec<crate::kube::resources::StorageClassSummaryDto>> {
    Ok(Json(list_storageclasses_core(&state, id).await?))
}

async fn api_events(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Query(q): Query<NsQuery>,
) -> WebResult<Vec<crate::kube::resources::EventSummaryDto>> {
    Ok(Json(list_events_core(&state, id, q.namespace).await?))
}

async fn api_get_yaml(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Query(q): Query<YamlQuery>,
) -> WebResult<crate::kube::resources::ResourceYamlDto> {
    Ok(Json(
        get_resource_yaml_core(
            &state,
            id,
            q.api_version,
            q.kind,
            q.namespace,
            q.name,
            q.include_managed_fields.unwrap_or(false),
            q.sort_keys.unwrap_or(false),
        )
        .await?,
    ))
}

async fn api_apply_yaml(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Json(body): Json<ApplyYamlBody>,
) -> WebResult<String> {
    Ok(Json(
        apply_resource_yaml_core(
            &state,
            id,
            body.api_version,
            body.kind,
            body.namespace,
            body.name,
            body.yaml_content,
        )
        .await?,
    ))
}

async fn api_delete_resource(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Query(q): Query<DeleteResourceQuery>,
) -> Result<StatusCode, WebError> {
    delete_resource_core(&state, id, q.api_version, q.kind, q.namespace, q.name).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn api_scale(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Json(body): Json<ScaleBody>,
) -> Result<StatusCode, WebError> {
    scale_workload_core(&state, id, body.kind, body.namespace, body.name, body.replicas).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn api_restart(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Json(body): Json<RestartBody>,
) -> Result<StatusCode, WebError> {
    restart_workload_core(&state, id, body.kind, body.namespace, body.name).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn api_list_port_forwards(
    State(state): State<Arc<AppState>>,
    Query(q): Query<PortForwardQuery>,
) -> WebResult<Vec<crate::state::PortForwardInfo>> {
    Ok(Json(list_port_forwards_core(&state, q.cluster_id).await?))
}

async fn api_start_port_forward(
    State(state): State<Arc<AppState>>,
    Json(body): Json<StartPortForwardBody>,
) -> WebResult<crate::state::PortForwardInfo> {
    Ok(Json(
        start_port_forward_core(
            &state,
            body.cluster_id,
            body.namespace,
            body.pod_name,
            body.remote_port,
            body.local_port,
        )
        .await?,
    ))
}

async fn api_stop_port_forward(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> Result<StatusCode, WebError> {
    stop_port_forward_core(&state, id).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn ws_pod_logs(
    ws: WebSocketUpgrade,
    State(state): State<Arc<AppState>>,
    Query(q): Query<LogsWsQuery>,
) -> Response {
    ws.on_upgrade(move |socket| handle_logs_socket(socket, state, q))
}

async fn handle_logs_socket(mut socket: WebSocket, state: Arc<AppState>, q: LogsWsQuery) {
    let client = match get_client(&state, &q.cluster_id).await {
        Ok(c) => c,
        Err(e) => {
            let payload = serde_json::to_string(&LogStreamPayload {
                chunk: String::new(),
                done: true,
                error: Some(e.to_string()),
            })
            .unwrap_or_default();
            let _ = socket.send(Message::Text(payload.into())).await;
            return;
        }
    };

    let pods: Api<Pod> = Api::namespaced(client, &q.namespace);
    let params = LogParams {
        container: q.container.filter(|s| !s.is_empty()),
        follow: true,
        previous: q.previous.unwrap_or(false),
        tail_lines: q.tail_lines.or(Some(500)),
        timestamps: q.timestamps.unwrap_or(false),
        ..Default::default()
    };

    let stream = match pods.log_stream(&q.pod_name, &params).await {
        Ok(s) => s,
        Err(e) => {
            let payload = serde_json::to_string(&LogStreamPayload {
                chunk: String::new(),
                done: true,
                error: Some(e.to_string()),
            })
            .unwrap_or_default();
            let _ = socket.send(Message::Text(payload.into())).await;
            return;
        }
    };

    let mut lines = stream.lines();
    loop {
        tokio::select! {
            line_item = lines.next() => {
                match line_item {
                    Some(Ok(line)) => {
                        let payload = serde_json::to_string(&LogStreamPayload {
                            chunk: format!("{}\n", line),
                            done: false,
                            error: None,
                        }).unwrap_or_default();
                        if socket.send(Message::Text(payload.into())).await.is_err() {
                            break;
                        }
                    }
                    Some(Err(e)) => {
                        let payload = serde_json::to_string(&LogStreamPayload {
                            chunk: String::new(),
                            done: true,
                            error: Some(e.to_string()),
                        }).unwrap_or_default();
                        let _ = socket.send(Message::Text(payload.into())).await;
                        break;
                    }
                    None => {
                        let payload = serde_json::to_string(&LogStreamPayload {
                            chunk: String::new(),
                            done: true,
                            error: None,
                        }).unwrap_or_default();
                        let _ = socket.send(Message::Text(payload.into())).await;
                        break;
                    }
                }
            }
            ws_msg = socket.recv() => {
                match ws_msg {
                    Some(Ok(Message::Close(_))) | None => break,
                    _ => {}
                }
            }
        }
    }
}

async fn ws_pod_exec(
    ws: WebSocketUpgrade,
    State(state): State<Arc<AppState>>,
    Query(q): Query<ExecWsQuery>,
) -> Response {
    ws.on_upgrade(move |socket| handle_exec_socket(socket, state, q))
}

async fn handle_exec_socket(mut socket: WebSocket, state: Arc<AppState>, q: ExecWsQuery) {
    let client = match get_client(&state, &q.cluster_id).await {
        Ok(c) => c,
        Err(e) => {
            let payload = serde_json::to_string(&ExecStreamPayload {
                data: String::new(),
                closed: true,
                error: Some(e.to_string()),
            })
            .unwrap_or_default();
            let _ = socket.send(Message::Text(payload.into())).await;
            return;
        }
    };

    let pods: Api<Pod> = Api::namespaced(client, &q.namespace);
    let cmd = q.shell.unwrap_or_else(|| "/bin/sh".to_string());
    let attach_params = AttachParams {
        container: q.container.filter(|s| !s.is_empty()),
        stdin: true,
        stdout: true,
        stderr: false,
        tty: true,
        ..Default::default()
    };

    let mut attached = match pods.exec(&q.pod_name, vec![cmd], &attach_params).await {
        Ok(a) => a,
        Err(e) => {
            let payload = serde_json::to_string(&ExecStreamPayload {
                data: String::new(),
                closed: true,
                error: Some(e.to_string()),
            })
            .unwrap_or_default();
            let _ = socket.send(Message::Text(payload.into())).await;
            return;
        }
    };

    let (Some(mut stdout), Some(mut stdin)) = (attached.stdout(), attached.stdin()) else {
        return;
    };
    let mut term_size_tx = attached.terminal_size();
    if let Some(ref mut tx) = term_size_tx {
        let _ = tx
            .send(TerminalSize {
                width: q.cols.unwrap_or(100),
                height: q.rows.unwrap_or(28),
            })
            .await;
    }

    let (mut ws_tx, mut ws_rx) = socket.split();
    let mut buf = [0u8; 4096];

    loop {
        tokio::select! {
            read_res = stdout.read(&mut buf) => {
                match read_res {
                    Ok(0) => {
                        let payload = serde_json::to_string(&ExecStreamPayload {
                            data: String::new(),
                            closed: true,
                            error: None,
                        }).unwrap_or_default();
                        let _ = ws_tx.send(Message::Text(payload.into())).await;
                        break;
                    }
                    Ok(n) => {
                        let text = String::from_utf8_lossy(&buf[..n]).to_string();
                        let payload = serde_json::to_string(&ExecStreamPayload {
                            data: text,
                            closed: false,
                            error: None,
                        }).unwrap_or_default();
                        if ws_tx.send(Message::Text(payload.into())).await.is_err() {
                            break;
                        }
                    }
                    Err(e) => {
                        let payload = serde_json::to_string(&ExecStreamPayload {
                            data: String::new(),
                            closed: true,
                            error: Some(e.to_string()),
                        }).unwrap_or_default();
                        let _ = ws_tx.send(Message::Text(payload.into())).await;
                        break;
                    }
                }
            }
            ws_msg = ws_rx.next() => {
                match ws_msg {
                    Some(Ok(Message::Text(txt))) => {
                        if let Ok(msg) = serde_json::from_str::<ExecClientMsg>(&txt) {
                            match msg {
                                ExecClientMsg::Input { data } => {
                                    if stdin.write_all(data.as_bytes()).await.is_err() {
                                        break;
                                    }
                                    let _ = stdin.flush().await;
                                }
                                ExecClientMsg::Resize { cols, rows } => {
                                    if let Some(ref mut tx) = term_size_tx {
                                        let _ = tx.send(TerminalSize { width: cols, height: rows }).await;
                                    }
                                }
                            }
                        }
                    }
                    Some(Ok(Message::Close(_))) | None => break,
                    _ => {}
                }
            }
        }
    }
}

pub fn build_router(state: Arc<AppState>, dist_dir: PathBuf) -> Router {
    let api_routes = Router::new()
        .route("/health", get(health))
        .route("/clusters", get(api_list_clusters))
        .route("/clusters/discover", get(api_discover_clusters))
        .route("/clusters/import", post(api_import_clusters))
        .route("/clusters/file", post(api_add_file))
        .route("/clusters/yaml", post(api_add_yaml))
        .route(
            "/clusters/{id}",
            patch(api_update_cluster).delete(api_remove_cluster),
        )
        .route("/clusters/{id}/test", post(api_test_cluster))
        .route("/clusters/{id}/disconnect", post(api_disconnect_cluster))
        .route("/clusters/{id}/overview", get(api_overview))
        .route("/clusters/{id}/namespaces", get(api_namespaces))
        .route("/clusters/{id}/nodes", get(api_nodes))
        .route("/clusters/{id}/pods", get(api_pods))
        .route("/clusters/{id}/workloads/{kind}", get(api_workloads))
        .route("/clusters/{id}/services", get(api_services))
        .route("/clusters/{id}/ingresses", get(api_ingresses))
        .route("/clusters/{id}/configmaps", get(api_configmaps))
        .route("/clusters/{id}/secrets", get(api_secrets))
        .route("/clusters/{id}/pvcs", get(api_pvcs))
        .route("/clusters/{id}/pvs", get(api_pvs))
        .route("/clusters/{id}/storageclasses", get(api_storageclasses))
        .route("/clusters/{id}/events", get(api_events))
        .route("/clusters/{id}/yaml", get(api_get_yaml).put(api_apply_yaml))
        .route("/clusters/{id}/resource", delete(api_delete_resource))
        .route("/clusters/{id}/scale", post(api_scale))
        .route("/clusters/{id}/restart", post(api_restart))
        .route(
            "/port-forwards",
            get(api_list_port_forwards).post(api_start_port_forward),
        )
        .route("/port-forwards/{id}", delete(api_stop_port_forward));

    let index_file = dist_dir.join("index.html");
    let static_service = ServeDir::new(&dist_dir).not_found_service(ServeFile::new(index_file));

    Router::new()
        .nest("/api", api_routes)
        .route("/ws/logs", get(ws_pod_logs))
        .route("/ws/exec", get(ws_pod_exec))
        .fallback_service(static_service)
        .layer(CorsLayer::permissive())
        .with_state(state)
}

pub async fn run_web_server(host: String, port: u16, dist_dir: PathBuf) -> std::io::Result<()> {
    let initial_clusters = load_persisted_clusters();
    let state = Arc::new(AppState::new(initial_clusters));
    let app = build_router(state, dist_dir);
    let addr = format!("{}:{}", host, port);
    let listener = tokio::net::TcpListener::bind(&addr).await?;
    println!("RustLens Web server listening at http://{}", addr);
    axum::serve(listener, app).await
}
