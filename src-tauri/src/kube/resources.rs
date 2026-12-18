use crate::error::{AppError, AppResult};
use crate::kube::client::get_client;
use crate::state::AppState;
use chrono::{DateTime, Utc};
use k8s_openapi::api::apps::v1::{DaemonSet, Deployment, ReplicaSet, StatefulSet};
use k8s_openapi::api::batch::v1::{CronJob, Job};
use k8s_openapi::api::core::v1::{
    ConfigMap, Event, Namespace, Node, PersistentVolume, PersistentVolumeClaim, Pod, Secret,
    Service,
};
use k8s_openapi::api::networking::v1::Ingress;
use k8s_openapi::api::storage::v1::StorageClass;
use k8s_openapi::apimachinery::pkg::apis::meta::v1::Time;
use kube::api::{
    Api, ApiResource, DeleteParams, DynamicObject, GroupVersionKind, ListParams, Patch,
    PatchParams, PostParams,
};
use serde::Serialize;
use serde_json::{Map, Value};
use std::collections::{BTreeMap, HashMap};
use tauri::State;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContainerStatusDto {
    pub name: String,
    pub ready: bool,
    pub state: String,
    pub reason: Option<String>,
    pub restarts: i32,
    pub image: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PodSummaryDto {
    pub name: String,
    pub namespace: String,
    pub containers: Vec<ContainerStatusDto>,
    pub ports: String,
    pub cpu_display: String,
    pub memory_display: String,
    pub restarts: i32,
    pub controlled_by_kind: String,
    pub controlled_by_name: String,
    pub age: String,
    pub created_at: String,
    pub status: String,
    pub node_name: String,
    pub pod_ip: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkloadSummaryDto {
    pub kind: String,
    pub api_version: String,
    pub name: String,
    pub namespace: String,
    pub ready: String,
    pub desired: i32,
    pub available: i32,
    pub age: String,
    pub status: String,
    pub images: Vec<String>,
    pub extra: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NodeSummaryDto {
    pub name: String,
    pub roles: String,
    pub status: String,
    pub version: String,
    pub cpu_capacity: String,
    pub memory_capacity: String,
    pub internal_ip: String,
    pub os_image: String,
    pub age: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceSummaryDto {
    pub name: String,
    pub namespace: String,
    pub service_type: String,
    pub cluster_ip: String,
    pub external_ip: String,
    pub ports: String,
    pub age: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IngressSummaryDto {
    pub name: String,
    pub namespace: String,
    pub class_name: String,
    pub hosts: String,
    pub address: String,
    pub age: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigMapSummaryDto {
    pub name: String,
    pub namespace: String,
    pub keys_count: usize,
    pub keys_preview: String,
    pub age: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecretSummaryDto {
    pub name: String,
    pub namespace: String,
    pub secret_type: String,
    pub keys_count: usize,
    pub age: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PvcSummaryDto {
    pub name: String,
    pub namespace: String,
    pub status: String,
    pub volume: String,
    pub capacity: String,
    pub access_modes: String,
    pub storage_class: String,
    pub age: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PvSummaryDto {
    pub name: String,
    pub capacity: String,
    pub access_modes: String,
    pub reclaim_policy: String,
    pub status: String,
    pub claim: String,
    pub storage_class: String,
    pub age: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageClassSummaryDto {
    pub name: String,
    pub provisioner: String,
    pub reclaim_policy: String,
    pub volume_binding_mode: String,
    pub is_default: bool,
    pub age: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NamespaceSummaryDto {
    pub name: String,
    pub status: String,
    pub age: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EventSummaryDto {
    pub name: String,
    pub namespace: String,
    pub event_type: String,
    pub reason: String,
    pub object: String,
    pub message: String,
    pub count: i32,
    pub age: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClusterOverviewDto {
    pub node_total: usize,
    pub node_ready: usize,
    pub pod_total: usize,
    pub pod_running: usize,
    pub pod_pending: usize,
    pub pod_failed: usize,
    pub deployment_total: usize,
    pub deployment_ready: usize,
    pub cpu_capacity_cores: f64,
    pub memory_capacity_gi: f64,
    pub warning_events: Vec<EventSummaryDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResourceYamlDto {
    pub yaml: String,
    pub resource_version: Option<String>,
}

fn format_age(ts: Option<&Time>) -> String {
    let Some(t) = ts else {
        return "-".to_string();
    };
    let created: DateTime<Utc> = t.0;
    let secs = (Utc::now() - created).num_seconds().max(0);
    if secs < 60 {
        format!("{}s", secs)
    } else if secs < 3600 {
        format!("{}m", secs / 60)
    } else if secs < 86400 {
        let h = secs / 3600;
        let m = (secs % 3600) / 60;
        if m > 0 && h < 12 {
            format!("{}h{}m", h, m)
        } else {
            format!("{}h", h)
        }
    } else {
        let d = secs / 86400;
        let h = (secs % 86400) / 3600;
        if h > 0 && d < 7 {
            format!("{}d{}h", d, h)
        } else {
            format!("{}d", d)
        }
    }
}

fn parse_cpu_to_millicores(s: &str) -> f64 {
    let s = s.trim();
    if let Some(v) = s.strip_suffix('n') {
        v.parse::<f64>().unwrap_or(0.0) / 1_000_000.0
    } else if let Some(v) = s.strip_suffix('u') {
        v.parse::<f64>().unwrap_or(0.0) / 1_000.0
    } else if let Some(v) = s.strip_suffix('m') {
        v.parse::<f64>().unwrap_or(0.0)
    } else {
        s.parse::<f64>().unwrap_or(0.0) * 1000.0
    }
}

fn parse_memory_to_bytes(s: &str) -> f64 {
    let s = s.trim();
    let units: &[(&str, f64)] = &[
        ("Ki", 1024.0),
        ("Mi", 1024.0 * 1024.0),
        ("Gi", 1024.0 * 1024.0 * 1024.0),
        ("Ti", 1024.0 * 1024.0 * 1024.0 * 1024.0),
        ("K", 1000.0),
        ("M", 1000.0 * 1000.0),
        ("G", 1000.0 * 1000.0 * 1000.0),
    ];
    for (suffix, mult) in units {
        if let Some(v) = s.strip_suffix(suffix) {
            return v.parse::<f64>().unwrap_or(0.0) * mult;
        }
    }
    s.parse::<f64>().unwrap_or(0.0)
}

fn format_cpu_cores(millicores: f64) -> String {
    format!("{:.3}", millicores / 1000.0)
}

fn format_memory_mi(bytes: f64) -> String {
    let mi = bytes / (1024.0 * 1024.0);
    if mi >= 1024.0 {
        format!("{:.1}Gi", mi / 1024.0)
    } else {
        format!("{:.1}Mi", mi)
    }
}

fn pod_display_status(pod: &Pod) -> String {
    if pod.metadata.deletion_timestamp.is_some() {
        return "Terminating".to_string();
    }
    let Some(status) = &pod.status else {
        return "Unknown".to_string();
    };
    if let Some(c_statuses) = &status.container_statuses {
        for cs in c_statuses {
            if let Some(waiting) = cs.state.as_ref().and_then(|s| s.waiting.as_ref()) {
                if let Some(reason) = &waiting.reason {
                    return reason.clone();
                }
            }
            if let Some(terminated) = cs.state.as_ref().and_then(|s| s.terminated.as_ref()) {
                if terminated.exit_code != 0 {
                    if let Some(reason) = &terminated.reason {
                        return reason.clone();
                    }
                }
            }
        }
    }
    status
        .phase
        .clone()
        .unwrap_or_else(|| "Unknown".to_string())
}

async fn fetch_pod_metrics_map(
    client: &kube::Client,
    namespace: Option<&str>,
) -> HashMap<(String, String), (String, String)> {
    let gvk = GroupVersionKind::gvk("metrics.k8s.io", "v1beta1", "PodMetrics");
    let mut ar = ApiResource::from_gvk(&gvk);
    ar.plural = "pods".to_string();

    let api: Api<DynamicObject> = match namespace {
        Some(ns) if !ns.is_empty() => Api::namespaced_with(client.clone(), ns, &ar),
        _ => Api::all_with(client.clone(), &ar),
    };

    let Ok(list) = api.list(&ListParams::default()).await else {
        return HashMap::new();
    };

    let mut map = HashMap::new();
    for item in list.items {
        let name = item.metadata.name.unwrap_or_default();
        let ns = item.metadata.namespace.unwrap_or_default();
        let mut cpu_m = 0.0;
        let mut mem_b = 0.0;
        if let Some(containers) = item.data.get("containers").and_then(|v| v.as_array()) {
            for c in containers {
                if let Some(usage) = c.get("usage") {
                    if let Some(cpu) = usage.get("cpu").and_then(|v| v.as_str()) {
                        cpu_m += parse_cpu_to_millicores(cpu);
                    }
                    if let Some(mem) = usage.get("memory").and_then(|v| v.as_str()) {
                        mem_b += parse_memory_to_bytes(mem);
                    }
                }
            }
        }
        map.insert(
            (ns, name),
            (format_cpu_cores(cpu_m), format_memory_mi(mem_b)),
        );
    }
    map
}

fn ns_filter(namespace: Option<String>) -> Option<String> {
    namespace.filter(|s| !s.is_empty() && s != "__all__")
}

#[tauri::command]
pub async fn get_cluster_overview(
    state: State<'_, AppState>,
    cluster_id: String,
) -> AppResult<ClusterOverviewDto> {
    get_cluster_overview_core(&state, cluster_id).await
}

pub async fn get_cluster_overview_core(
    state: &AppState,
    cluster_id: String,
) -> AppResult<ClusterOverviewDto> {
    let client = get_client(state, &cluster_id).await?;
    let nodes_api: Api<Node> = Api::all(client.clone());
    let pods_api: Api<Pod> = Api::all(client.clone());
    let deps_api: Api<Deployment> = Api::all(client.clone());
    let events_api: Api<Event> = Api::all(client);

    let lp = ListParams::default();
    let (nodes_res, pods_res, deps_res, events_res) = tokio::join!(
        nodes_api.list(&lp),
        pods_api.list(&lp),
        deps_api.list(&lp),
        events_api.list(&lp),
    );

    let nodes = nodes_res?;
    let pods = pods_res?;
    let deps = deps_res?;
    let events = events_res.map(|l| l.items).unwrap_or_default();

    let mut node_ready = 0usize;
    let mut cpu_capacity_cores = 0.0;
    let mut memory_capacity_gi = 0.0;
    for n in &nodes.items {
        if let Some(status) = &n.status {
            if let Some(conds) = &status.conditions {
                if conds.iter().any(|c| c.type_ == "Ready" && c.status == "True") {
                    node_ready += 1;
                }
            }
            if let Some(cap) = &status.capacity {
                if let Some(cpu) = cap.get("cpu") {
                    cpu_capacity_cores += parse_cpu_to_millicores(&cpu.0) / 1000.0;
                }
                if let Some(mem) = cap.get("memory") {
                    memory_capacity_gi += parse_memory_to_bytes(&mem.0) / (1024.0 * 1024.0 * 1024.0);
                }
            }
        }
    }

    let mut pod_running = 0usize;
    let mut pod_pending = 0usize;
    let mut pod_failed = 0usize;
    for p in &pods.items {
        match p.status.as_ref().and_then(|s| s.phase.as_deref()) {
            Some("Running") => pod_running += 1,
            Some("Pending") => pod_pending += 1,
            Some("Failed") => pod_failed += 1,
            _ => {}
        }
    }

    let mut deployment_ready = 0usize;
    for d in &deps.items {
        let desired = d.spec.as_ref().and_then(|s| s.replicas).unwrap_or(1);
        let ready = d.status.as_ref().and_then(|s| s.ready_replicas).unwrap_or(0);
        if ready >= desired {
            deployment_ready += 1;
        }
    }

    let mut warning_events: Vec<EventSummaryDto> = events
        .into_iter()
        .filter(|e| e.type_.as_deref() == Some("Warning"))
        .take(20)
        .map(map_event_dto)
        .collect();
    warning_events.truncate(15);

    Ok(ClusterOverviewDto {
        node_total: nodes.items.len(),
        node_ready,
        pod_total: pods.items.len(),
        pod_running,
        pod_pending,
        pod_failed,
        deployment_total: deps.items.len(),
        deployment_ready,
        cpu_capacity_cores,
        memory_capacity_gi,
        warning_events,
    })
}

#[tauri::command]
pub async fn list_namespaces(
    state: State<'_, AppState>,
    cluster_id: String,
) -> AppResult<Vec<NamespaceSummaryDto>> {
    list_namespaces_core(&state, cluster_id).await
}

pub async fn list_namespaces_core(
    state: &AppState,
    cluster_id: String,
) -> AppResult<Vec<NamespaceSummaryDto>> {
    let client = get_client(state, &cluster_id).await?;
    let api: Api<Namespace> = Api::all(client);
    let list = api.list(&ListParams::default()).await?;
    let items = list
        .items
        .into_iter()
        .map(|ns| NamespaceSummaryDto {
            name: ns.metadata.name.unwrap_or_default(),
            status: ns
                .status
                .and_then(|s| s.phase)
                .unwrap_or_else(|| "Active".to_string()),
            age: format_age(ns.metadata.creation_timestamp.as_ref()),
        })
        .collect();
    Ok(items)
}

#[tauri::command]
pub async fn list_nodes(
    state: State<'_, AppState>,
    cluster_id: String,
) -> AppResult<Vec<NodeSummaryDto>> {
    list_nodes_core(&state, cluster_id).await
}

pub async fn list_nodes_core(
    state: &AppState,
    cluster_id: String,
) -> AppResult<Vec<NodeSummaryDto>> {
    let client = get_client(state, &cluster_id).await?;
    let api: Api<Node> = Api::all(client);
    let list = api.list(&ListParams::default()).await?;
    let items = list
        .items
        .into_iter()
        .map(|node| {
            let name = node.metadata.name.unwrap_or_default();
            let labels = node.metadata.labels.unwrap_or_default();
            let mut roles: Vec<String> = labels
                .keys()
                .filter_map(|k| k.strip_prefix("node-role.kubernetes.io/"))
                .filter(|r| !r.is_empty())
                .map(|r| r.to_string())
                .collect();
            if roles.is_empty() {
                roles.push("worker".to_string());
            }
            let status = node
                .status
                .as_ref()
                .and_then(|s| s.conditions.as_ref())
                .and_then(|conds| conds.iter().find(|c| c.type_ == "Ready"))
                .map(|c| {
                    if c.status == "True" {
                        "Ready".to_string()
                    } else {
                        "NotReady".to_string()
                    }
                })
                .unwrap_or_else(|| "Unknown".to_string());

            let node_info = node.status.as_ref().and_then(|s| s.node_info.as_ref());
            let version = node_info
                .map(|i| i.kubelet_version.clone())
                .unwrap_or_default();
            let os_image = node_info.map(|i| i.os_image.clone()).unwrap_or_default();

            let cap = node.status.as_ref().and_then(|s| s.capacity.as_ref());
            let cpu_capacity = cap
                .and_then(|c| c.get("cpu"))
                .map(|q| q.0.clone())
                .unwrap_or_else(|| "-".to_string());
            let memory_capacity = cap
                .and_then(|c| c.get("memory"))
                .map(|q| format_memory_mi(parse_memory_to_bytes(&q.0)))
                .unwrap_or_else(|| "-".to_string());

            let internal_ip = node
                .status
                .as_ref()
                .and_then(|s| s.addresses.as_ref())
                .and_then(|addrs| addrs.iter().find(|a| a.type_ == "InternalIP"))
                .map(|a| a.address.clone())
                .unwrap_or_else(|| "-".to_string());

            NodeSummaryDto {
                name,
                roles: roles.join(", "),
                status,
                version,
                cpu_capacity,
                memory_capacity,
                internal_ip,
                os_image,
                age: format_age(node.metadata.creation_timestamp.as_ref()),
            }
        })
        .collect();
    Ok(items)
}

#[tauri::command]
pub async fn list_pods(
    state: State<'_, AppState>,
    cluster_id: String,
    namespace: Option<String>,
) -> AppResult<Vec<PodSummaryDto>> {
    list_pods_core(&state, cluster_id, namespace).await
}

pub async fn list_pods_core(
    state: &AppState,
    cluster_id: String,
    namespace: Option<String>,
) -> AppResult<Vec<PodSummaryDto>> {
    let client = get_client(state, &cluster_id).await?;
    let ns = ns_filter(namespace);
    let api: Api<Pod> = match &ns {
        Some(n) => Api::namespaced(client.clone(), n),
        None => Api::all(client.clone()),
    };

    let lp = ListParams::default();
    let (pods_res, metrics_map) = tokio::join!(
        api.list(&lp),
        fetch_pod_metrics_map(&client, ns.as_deref())
    );
    let pods = pods_res?;

    let items = pods
        .items
        .into_iter()
        .map(|pod| {
            let status_str = pod_display_status(&pod);
            let name = pod.metadata.name.unwrap_or_default();
            let ns_name = pod.metadata.namespace.unwrap_or_default();
            let age = format_age(pod.metadata.creation_timestamp.as_ref());
            let created_at = pod
                .metadata
                .creation_timestamp
                .as_ref()
                .map(|t| t.0.to_rfc3339())
                .unwrap_or_default();

            let owner = pod
                .metadata
                .owner_references
                .as_ref()
                .and_then(|refs| refs.first());
            let controlled_by_kind = owner.map(|o| o.kind.clone()).unwrap_or_else(|| "-".to_string());
            let controlled_by_name = owner.map(|o| o.name.clone()).unwrap_or_default();

            let mut ports_vec = Vec::new();
            if let Some(spec) = &pod.spec {
                for c in &spec.containers {
                    if let Some(c_ports) = &c.ports {
                        for p in c_ports {
                            ports_vec.push(p.container_port.to_string());
                        }
                    }
                }
            }

            let mut containers = Vec::new();
            let mut total_restarts = 0i32;
            if let Some(c_statuses) = pod.status.as_ref().and_then(|s| s.container_statuses.as_ref())
            {
                for cs in c_statuses {
                    total_restarts += cs.restart_count;
                    let (c_state, reason) = if let Some(st) = &cs.state {
                        if st.running.is_some() {
                            ("running".to_string(), None)
                        } else if let Some(w) = &st.waiting {
                            ("waiting".to_string(), w.reason.clone())
                        } else if let Some(t) = &st.terminated {
                            ("terminated".to_string(), t.reason.clone())
                        } else {
                            ("unknown".to_string(), None)
                        }
                    } else {
                        ("unknown".to_string(), None)
                    };
                    containers.push(ContainerStatusDto {
                        name: cs.name.clone(),
                        ready: cs.ready,
                        state: c_state,
                        reason,
                        restarts: cs.restart_count,
                        image: cs.image.clone(),
                    });
                }
            } else if let Some(spec) = &pod.spec {
                for c in &spec.containers {
                    containers.push(ContainerStatusDto {
                        name: c.name.clone(),
                        ready: false,
                        state: "waiting".to_string(),
                        reason: None,
                        restarts: 0,
                        image: c.image.clone().unwrap_or_default(),
                    });
                }
            }

            let (cpu_display, memory_display) = metrics_map
                .get(&(ns_name.clone(), name.clone()))
                .cloned()
                .unwrap_or_else(|| ("-".to_string(), "-".to_string()));

            let node_name = pod
                .spec
                .as_ref()
                .and_then(|s| s.node_name.clone())
                .unwrap_or_else(|| "-".to_string());
            let pod_ip = pod
                .status
                .as_ref()
                .and_then(|s| s.pod_ip.clone())
                .unwrap_or_else(|| "-".to_string());

            PodSummaryDto {
                name,
                namespace: ns_name,
                containers,
                ports: if ports_vec.is_empty() {
                    "-".to_string()
                } else {
                    ports_vec.join(", ")
                },
                cpu_display,
                memory_display,
                restarts: total_restarts,
                controlled_by_kind,
                controlled_by_name,
                age,
                created_at,
                status: status_str,
                node_name,
                pod_ip,
            }
        })
        .collect();

    Ok(items)
}

#[tauri::command]
pub async fn list_workloads(
    state: State<'_, AppState>,
    cluster_id: String,
    kind: String,
    namespace: Option<String>,
) -> AppResult<Vec<WorkloadSummaryDto>> {
    list_workloads_core(&state, cluster_id, kind, namespace).await
}

pub async fn list_workloads_core(
    state: &AppState,
    cluster_id: String,
    kind: String,
    namespace: Option<String>,
) -> AppResult<Vec<WorkloadSummaryDto>> {
    let client = get_client(state, &cluster_id).await?;
    let ns = ns_filter(namespace);

    match kind.as_str() {
        "Deployment" => {
            let api: Api<Deployment> = match &ns {
                Some(n) => Api::namespaced(client, n),
                None => Api::all(client),
            };
            let list = api.list(&ListParams::default()).await?;
            Ok(list
                .items
                .into_iter()
                .map(|d| {
                    let desired = d.spec.as_ref().and_then(|s| s.replicas).unwrap_or(1);
                    let ready = d.status.as_ref().and_then(|s| s.ready_replicas).unwrap_or(0);
                    let avail = d
                        .status
                        .as_ref()
                        .and_then(|s| s.available_replicas)
                        .unwrap_or(0);
                    let images = d
                        .spec
                        .as_ref()
                        .and_then(|s| s.template.spec.as_ref())
                        .map(|ps| {
                            ps.containers
                                .iter()
                                .filter_map(|c| c.image.clone())
                                .collect()
                        })
                        .unwrap_or_default();
                    WorkloadSummaryDto {
                        kind: "Deployment".to_string(),
                        api_version: "apps/v1".to_string(),
                        name: d.metadata.name.unwrap_or_default(),
                        namespace: d.metadata.namespace.unwrap_or_default(),
                        ready: format!("{}/{}", ready, desired),
                        desired,
                        available: avail,
                        age: format_age(d.metadata.creation_timestamp.as_ref()),
                        status: if ready >= desired {
                            "Available".to_string()
                        } else {
                            "Progressing".to_string()
                        },
                        images,
                        extra: format!("Up-to-date: {}", d.status.as_ref().and_then(|s| s.updated_replicas).unwrap_or(0)),
                    }
                })
                .collect())
        }
        "StatefulSet" => {
            let api: Api<StatefulSet> = match &ns {
                Some(n) => Api::namespaced(client, n),
                None => Api::all(client),
            };
            let list = api.list(&ListParams::default()).await?;
            Ok(list
                .items
                .into_iter()
                .map(|s| {
                    let desired = s.spec.as_ref().and_then(|sp| sp.replicas).unwrap_or(1);
                    let ready = s.status.as_ref().map(|st| st.ready_replicas.unwrap_or(0)).unwrap_or(0);
                    let images = s
                        .spec
                        .as_ref()
                        .and_then(|sp| sp.template.spec.as_ref())
                        .map(|ps| ps.containers.iter().filter_map(|c| c.image.clone()).collect())
                        .unwrap_or_default();
                    WorkloadSummaryDto {
                        kind: "StatefulSet".to_string(),
                        api_version: "apps/v1".to_string(),
                        name: s.metadata.name.unwrap_or_default(),
                        namespace: s.metadata.namespace.unwrap_or_default(),
                        ready: format!("{}/{}", ready, desired),
                        desired,
                        available: ready,
                        age: format_age(s.metadata.creation_timestamp.as_ref()),
                        status: if ready >= desired { "Ready" } else { "Updating" }.to_string(),
                        images,
                        extra: s
                            .spec
                            .as_ref()
                            .map(|sp| format!("Service: {}", sp.service_name))
                            .unwrap_or_default(),
                    }
                })
                .collect())
        }
        "DaemonSet" => {
            let api: Api<DaemonSet> = match &ns {
                Some(n) => Api::namespaced(client, n),
                None => Api::all(client),
            };
            let list = api.list(&ListParams::default()).await?;
            Ok(list
                .items
                .into_iter()
                .map(|ds| {
                    let desired = ds.status.as_ref().map(|s| s.desired_number_scheduled).unwrap_or(0);
                    let ready = ds.status.as_ref().map(|s| s.number_ready).unwrap_or(0);
                    let avail = ds.status.as_ref().and_then(|s| s.number_available).unwrap_or(0);
                    let images = ds
                        .spec
                        .as_ref()
                        .and_then(|sp| sp.template.spec.as_ref())
                        .map(|ps| ps.containers.iter().filter_map(|c| c.image.clone()).collect())
                        .unwrap_or_default();
                    WorkloadSummaryDto {
                        kind: "DaemonSet".to_string(),
                        api_version: "apps/v1".to_string(),
                        name: ds.metadata.name.unwrap_or_default(),
                        namespace: ds.metadata.namespace.unwrap_or_default(),
                        ready: format!("{}/{}", ready, desired),
                        desired,
                        available: avail,
                        age: format_age(ds.metadata.creation_timestamp.as_ref()),
                        status: if ready >= desired { "Ready" } else { "Progressing" }.to_string(),
                        images,
                        extra: format!("Current: {}", ds.status.as_ref().map(|s| s.current_number_scheduled).unwrap_or(0)),
                    }
                })
                .collect())
        }
        "ReplicaSet" => {
            let api: Api<ReplicaSet> = match &ns {
                Some(n) => Api::namespaced(client, n),
                None => Api::all(client),
            };
            let list = api.list(&ListParams::default()).await?;
            Ok(list
                .items
                .into_iter()
                .map(|rs| {
                    let desired = rs.spec.as_ref().and_then(|s| s.replicas).unwrap_or(0);
                    let ready = rs.status.as_ref().and_then(|s| s.ready_replicas).unwrap_or(0);
                    let avail = rs.status.as_ref().and_then(|s| s.available_replicas).unwrap_or(0);
                    WorkloadSummaryDto {
                        kind: "ReplicaSet".to_string(),
                        api_version: "apps/v1".to_string(),
                        name: rs.metadata.name.unwrap_or_default(),
                        namespace: rs.metadata.namespace.unwrap_or_default(),
                        ready: format!("{}/{}", ready, desired),
                        desired,
                        available: avail,
                        age: format_age(rs.metadata.creation_timestamp.as_ref()),
                        status: if ready >= desired { "Ready" } else { "Scaling" }.to_string(),
                        images: vec![],
                        extra: format!("Current: {}", rs.status.as_ref().map(|s| s.replicas).unwrap_or(0)),
                    }
                })
                .collect())
        }
        "Job" => {
            let api: Api<Job> = match &ns {
                Some(n) => Api::namespaced(client, n),
                None => Api::all(client),
            };
            let list = api.list(&ListParams::default()).await?;
            Ok(list
                .items
                .into_iter()
                .map(|j| {
                    let desired = j.spec.as_ref().and_then(|s| s.completions).unwrap_or(1);
                    let succeeded = j.status.as_ref().and_then(|s| s.succeeded).unwrap_or(0);
                    let active = j.status.as_ref().and_then(|s| s.active).unwrap_or(0);
                    let status = if succeeded >= desired {
                        "Complete"
                    } else if active > 0 {
                        "Running"
                    } else {
                        "Pending"
                    };
                    WorkloadSummaryDto {
                        kind: "Job".to_string(),
                        api_version: "batch/v1".to_string(),
                        name: j.metadata.name.unwrap_or_default(),
                        namespace: j.metadata.namespace.unwrap_or_default(),
                        ready: format!("{}/{}", succeeded, desired),
                        desired,
                        available: succeeded,
                        age: format_age(j.metadata.creation_timestamp.as_ref()),
                        status: status.to_string(),
                        images: vec![],
                        extra: format!("Active: {}", active),
                    }
                })
                .collect())
        }
        "CronJob" => {
            let api: Api<CronJob> = match &ns {
                Some(n) => Api::namespaced(client, n),
                None => Api::all(client),
            };
            let list = api.list(&ListParams::default()).await?;
            Ok(list
                .items
                .into_iter()
                .map(|cj| {
                    let schedule = cj
                        .spec
                        .as_ref()
                        .map(|s| s.schedule.clone())
                        .unwrap_or_default();
                    let suspend = cj.spec.as_ref().and_then(|s| s.suspend).unwrap_or(false);
                    let active = cj
                        .status
                        .as_ref()
                        .and_then(|s| s.active.as_ref())
                        .map(|a| a.len() as i32)
                        .unwrap_or(0);
                    WorkloadSummaryDto {
                        kind: "CronJob".to_string(),
                        api_version: "batch/v1".to_string(),
                        name: cj.metadata.name.unwrap_or_default(),
                        namespace: cj.metadata.namespace.unwrap_or_default(),
                        ready: format!("Active: {}", active),
                        desired: 0,
                        available: active,
                        age: format_age(cj.metadata.creation_timestamp.as_ref()),
                        status: if suspend { "Suspended" } else { "Active" }.to_string(),
                        images: vec![],
                        extra: schedule,
                    }
                })
                .collect())
        }
        other => Err(AppError::UnsupportedResource(other.to_string())),
    }
}

#[tauri::command]
pub async fn list_services(
    state: State<'_, AppState>,
    cluster_id: String,
    namespace: Option<String>,
) -> AppResult<Vec<ServiceSummaryDto>> {
    list_services_core(&state, cluster_id, namespace).await
}

pub async fn list_services_core(
    state: &AppState,
    cluster_id: String,
    namespace: Option<String>,
) -> AppResult<Vec<ServiceSummaryDto>> {
    let client = get_client(state, &cluster_id).await?;
    let ns = ns_filter(namespace);
    let api: Api<Service> = match &ns {
        Some(n) => Api::namespaced(client, n),
        None => Api::all(client),
    };
    let list = api.list(&ListParams::default()).await?;
    Ok(list
        .items
        .into_iter()
        .map(|svc| {
            let spec = svc.spec.as_ref();
            let svc_type = spec
                .and_then(|s| s.type_.clone())
                .unwrap_or_else(|| "ClusterIP".to_string());
            let cluster_ip = spec
                .and_then(|s| s.cluster_ip.clone())
                .unwrap_or_else(|| "-".to_string());
            let external_ip = svc
                .status
                .as_ref()
                .and_then(|s| s.load_balancer.as_ref())
                .and_then(|lb| lb.ingress.as_ref())
                .map(|ings| {
                    ings.iter()
                        .filter_map(|i| i.ip.clone().or_else(|| i.hostname.clone()))
                        .collect::<Vec<_>>()
                        .join(", ")
                })
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "-".to_string());
            let ports = spec
                .and_then(|s| s.ports.as_ref())
                .map(|ps| {
                    ps.iter()
                        .map(|p| {
                            let proto = p.protocol.as_deref().unwrap_or("TCP");
                            if let Some(np) = p.node_port {
                                format!("{}:{}/{}", p.port, np, proto)
                            } else {
                                format!("{}/{}", p.port, proto)
                            }
                        })
                        .collect::<Vec<_>>()
                        .join(", ")
                })
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "-".to_string());

            ServiceSummaryDto {
                name: svc.metadata.name.unwrap_or_default(),
                namespace: svc.metadata.namespace.unwrap_or_default(),
                service_type: svc_type,
                cluster_ip,
                external_ip,
                ports,
                age: format_age(svc.metadata.creation_timestamp.as_ref()),
            }
        })
        .collect())
}

#[tauri::command]
pub async fn list_ingresses(
    state: State<'_, AppState>,
    cluster_id: String,
    namespace: Option<String>,
) -> AppResult<Vec<IngressSummaryDto>> {
    list_ingresses_core(&state, cluster_id, namespace).await
}

pub async fn list_ingresses_core(
    state: &AppState,
    cluster_id: String,
    namespace: Option<String>,
) -> AppResult<Vec<IngressSummaryDto>> {
    let client = get_client(state, &cluster_id).await?;
    let ns = ns_filter(namespace);
    let api: Api<Ingress> = match &ns {
        Some(n) => Api::namespaced(client, n),
        None => Api::all(client),
    };
    let list = api.list(&ListParams::default()).await?;
    Ok(list
        .items
        .into_iter()
        .map(|ing| {
            let class_name = ing
                .spec
                .as_ref()
                .and_then(|s| s.ingress_class_name.clone())
                .unwrap_or_else(|| "-".to_string());
            let hosts = ing
                .spec
                .as_ref()
                .and_then(|s| s.rules.as_ref())
                .map(|rules| {
                    rules
                        .iter()
                        .filter_map(|r| r.host.clone())
                        .collect::<Vec<_>>()
                        .join(", ")
                })
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "*".to_string());
            let address = ing
                .status
                .as_ref()
                .and_then(|s| s.load_balancer.as_ref())
                .and_then(|lb| lb.ingress.as_ref())
                .map(|ings| {
                    ings.iter()
                        .filter_map(|i| i.ip.clone().or_else(|| i.hostname.clone()))
                        .collect::<Vec<_>>()
                        .join(", ")
                })
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "-".to_string());

            IngressSummaryDto {
                name: ing.metadata.name.unwrap_or_default(),
                namespace: ing.metadata.namespace.unwrap_or_default(),
                class_name,
                hosts,
                address,
                age: format_age(ing.metadata.creation_timestamp.as_ref()),
            }
        })
        .collect())
}

#[tauri::command]
pub async fn list_configmaps(
    state: State<'_, AppState>,
    cluster_id: String,
    namespace: Option<String>,
) -> AppResult<Vec<ConfigMapSummaryDto>> {
    list_configmaps_core(&state, cluster_id, namespace).await
}

pub async fn list_configmaps_core(
    state: &AppState,
    cluster_id: String,
    namespace: Option<String>,
) -> AppResult<Vec<ConfigMapSummaryDto>> {
    let client = get_client(state, &cluster_id).await?;
    let ns = ns_filter(namespace);
    let api: Api<ConfigMap> = match &ns {
        Some(n) => Api::namespaced(client, n),
        None => Api::all(client),
    };
    let list = api.list(&ListParams::default()).await?;
    Ok(list
        .items
        .into_iter()
        .map(|cm| {
            let keys: Vec<String> = cm
                .data
                .as_ref()
                .map(|d| d.keys().cloned().collect())
                .unwrap_or_default();
            let preview = keys.iter().take(4).cloned().collect::<Vec<_>>().join(", ");
            ConfigMapSummaryDto {
                name: cm.metadata.name.unwrap_or_default(),
                namespace: cm.metadata.namespace.unwrap_or_default(),
                keys_count: keys.len(),
                keys_preview: if preview.is_empty() { "-".to_string() } else { preview },
                age: format_age(cm.metadata.creation_timestamp.as_ref()),
            }
        })
        .collect())
}

#[tauri::command]
pub async fn list_secrets(
    state: State<'_, AppState>,
    cluster_id: String,
    namespace: Option<String>,
) -> AppResult<Vec<SecretSummaryDto>> {
    list_secrets_core(&state, cluster_id, namespace).await
}

pub async fn list_secrets_core(
    state: &AppState,
    cluster_id: String,
    namespace: Option<String>,
) -> AppResult<Vec<SecretSummaryDto>> {
    let client = get_client(state, &cluster_id).await?;
    let ns = ns_filter(namespace);
    let api: Api<Secret> = match &ns {
        Some(n) => Api::namespaced(client, n),
        None => Api::all(client),
    };
    let list = api.list(&ListParams::default()).await?;
    Ok(list
        .items
        .into_iter()
        .map(|sec| SecretSummaryDto {
            name: sec.metadata.name.unwrap_or_default(),
            namespace: sec.metadata.namespace.unwrap_or_default(),
            secret_type: sec.type_.unwrap_or_else(|| "Opaque".to_string()),
            keys_count: sec.data.map(|d| d.len()).unwrap_or(0),
            age: format_age(sec.metadata.creation_timestamp.as_ref()),
        })
        .collect())
}

#[tauri::command]
pub async fn list_pvcs(
    state: State<'_, AppState>,
    cluster_id: String,
    namespace: Option<String>,
) -> AppResult<Vec<PvcSummaryDto>> {
    list_pvcs_core(&state, cluster_id, namespace).await
}

pub async fn list_pvcs_core(
    state: &AppState,
    cluster_id: String,
    namespace: Option<String>,
) -> AppResult<Vec<PvcSummaryDto>> {
    let client = get_client(state, &cluster_id).await?;
    let ns = ns_filter(namespace);
    let api: Api<PersistentVolumeClaim> = match &ns {
        Some(n) => Api::namespaced(client, n),
        None => Api::all(client),
    };
    let list = api.list(&ListParams::default()).await?;
    Ok(list
        .items
        .into_iter()
        .map(|pvc| {
            let status = pvc
                .status
                .as_ref()
                .and_then(|s| s.phase.clone())
                .unwrap_or_else(|| "Pending".to_string());
            let capacity = pvc
                .status
                .as_ref()
                .and_then(|s| s.capacity.as_ref())
                .and_then(|c| c.get("storage"))
                .map(|q| q.0.clone())
                .unwrap_or_else(|| "-".to_string());
            let access_modes = pvc
                .spec
                .as_ref()
                .and_then(|s| s.access_modes.as_ref())
                .map(|m| m.join(", "))
                .unwrap_or_else(|| "-".to_string());
            PvcSummaryDto {
                name: pvc.metadata.name.unwrap_or_default(),
                namespace: pvc.metadata.namespace.unwrap_or_default(),
                status,
                volume: pvc
                    .spec
                    .as_ref()
                    .and_then(|s| s.volume_name.clone())
                    .unwrap_or_else(|| "-".to_string()),
                capacity,
                access_modes,
                storage_class: pvc
                    .spec
                    .as_ref()
                    .and_then(|s| s.storage_class_name.clone())
                    .unwrap_or_else(|| "-".to_string()),
                age: format_age(pvc.metadata.creation_timestamp.as_ref()),
            }
        })
        .collect())
}

#[tauri::command]
pub async fn list_pvs(
    state: State<'_, AppState>,
    cluster_id: String,
) -> AppResult<Vec<PvSummaryDto>> {
    list_pvs_core(&state, cluster_id).await
}

pub async fn list_pvs_core(
    state: &AppState,
    cluster_id: String,
) -> AppResult<Vec<PvSummaryDto>> {
    let client = get_client(state, &cluster_id).await?;
    let api: Api<PersistentVolume> = Api::all(client);
    let list = api.list(&ListParams::default()).await?;
    Ok(list
        .items
        .into_iter()
        .map(|pv| {
            let capacity = pv
                .spec
                .as_ref()
                .and_then(|s| s.capacity.as_ref())
                .and_then(|c| c.get("storage"))
                .map(|q| q.0.clone())
                .unwrap_or_else(|| "-".to_string());
            let access_modes = pv
                .spec
                .as_ref()
                .and_then(|s| s.access_modes.as_ref())
                .map(|m| m.join(", "))
                .unwrap_or_else(|| "-".to_string());
            let reclaim_policy = pv
                .spec
                .as_ref()
                .and_then(|s| s.persistent_volume_reclaim_policy.clone())
                .unwrap_or_else(|| "-".to_string());
            let claim = pv
                .spec
                .as_ref()
                .and_then(|s| s.claim_ref.as_ref())
                .map(|c| {
                    format!(
                        "{}/{}",
                        c.namespace.as_deref().unwrap_or(""),
                        c.name.as_deref().unwrap_or("")
                    )
                })
                .unwrap_or_else(|| "-".to_string());
            PvSummaryDto {
                name: pv.metadata.name.unwrap_or_default(),
                capacity,
                access_modes,
                reclaim_policy,
                status: pv
                    .status
                    .as_ref()
                    .and_then(|s| s.phase.clone())
                    .unwrap_or_else(|| "Unknown".to_string()),
                claim,
                storage_class: pv
                    .spec
                    .as_ref()
                    .and_then(|s| s.storage_class_name.clone())
                    .unwrap_or_else(|| "-".to_string()),
                age: format_age(pv.metadata.creation_timestamp.as_ref()),
            }
        })
        .collect())
}

#[tauri::command]
pub async fn list_storageclasses(
    state: State<'_, AppState>,
    cluster_id: String,
) -> AppResult<Vec<StorageClassSummaryDto>> {
    list_storageclasses_core(&state, cluster_id).await
}

pub async fn list_storageclasses_core(
    state: &AppState,
    cluster_id: String,
) -> AppResult<Vec<StorageClassSummaryDto>> {
    let client = get_client(state, &cluster_id).await?;
    let api: Api<StorageClass> = Api::all(client);
    let list = api.list(&ListParams::default()).await?;
    Ok(list
        .items
        .into_iter()
        .map(|sc| {
            let is_default = sc
                .metadata
                .annotations
                .as_ref()
                .and_then(|a| a.get("storageclass.kubernetes.io/is-default-class"))
                .map(|v| v == "true")
                .unwrap_or(false);
            StorageClassSummaryDto {
                name: sc.metadata.name.unwrap_or_default(),
                provisioner: sc.provisioner,
                reclaim_policy: sc.reclaim_policy.unwrap_or_else(|| "Delete".to_string()),
                volume_binding_mode: sc
                    .volume_binding_mode
                    .unwrap_or_else(|| "Immediate".to_string()),
                is_default,
                age: format_age(sc.metadata.creation_timestamp.as_ref()),
            }
        })
        .collect())
}

fn map_event_dto(e: Event) -> EventSummaryDto {
    let object = format!(
        "{}/{}",
        e.involved_object.kind.as_deref().unwrap_or(""),
        e.involved_object.name.as_deref().unwrap_or("")
    );
    EventSummaryDto {
        name: e.metadata.name.unwrap_or_default(),
        namespace: e.metadata.namespace.unwrap_or_default(),
        event_type: e.type_.unwrap_or_else(|| "Normal".to_string()),
        reason: e.reason.unwrap_or_default(),
        object,
        message: e.message.unwrap_or_default(),
        count: e.count.unwrap_or(1),
        age: format_age(
            e.last_timestamp
                .as_ref()
                .or(e.metadata.creation_timestamp.as_ref()),
        ),
    }
}

#[tauri::command]
pub async fn list_events(
    state: State<'_, AppState>,
    cluster_id: String,
    namespace: Option<String>,
) -> AppResult<Vec<EventSummaryDto>> {
    list_events_core(&state, cluster_id, namespace).await
}

pub async fn list_events_core(
    state: &AppState,
    cluster_id: String,
    namespace: Option<String>,
) -> AppResult<Vec<EventSummaryDto>> {
    let client = get_client(state, &cluster_id).await?;
    let ns = ns_filter(namespace);
    let api: Api<Event> = match &ns {
        Some(n) => Api::namespaced(client, n),
        None => Api::all(client),
    };
    let list = api.list(&ListParams::default()).await?;
    let mut items: Vec<EventSummaryDto> = list.items.into_iter().map(map_event_dto).collect();
    items.reverse();
    Ok(items)
}

fn build_api_resource(api_version: &str, kind: &str) -> AppResult<ApiResource> {
    let (group, version) = match api_version.split_once('/') {
        Some((g, v)) => (g, v),
        None => ("", api_version),
    };
    let gvk = GroupVersionKind::gvk(group, version, kind);
    let mut ar = ApiResource::from_gvk(&gvk);
    ar.plural = match kind {
        "Pod" => "pods",
        "Deployment" => "deployments",
        "StatefulSet" => "statefulsets",
        "DaemonSet" => "daemonsets",
        "ReplicaSet" => "replicasets",
        "Job" => "jobs",
        "CronJob" => "cronjobs",
        "Service" => "services",
        "Ingress" => "ingresses",
        "ConfigMap" => "configmaps",
        "Secret" => "secrets",
        "PersistentVolumeClaim" => "persistentvolumeclaims",
        "PersistentVolume" => "persistentvolumes",
        "StorageClass" => "storageclasses",
        "Namespace" => "namespaces",
        "Node" => "nodes",
        "Event" => "events",
        other => {
            return Err(AppError::UnsupportedResource(other.to_string()));
        }
    }
    .to_string();
    Ok(ar)
}

fn dynamic_api(
    client: kube::Client,
    api_version: &str,
    kind: &str,
    namespace: Option<&str>,
) -> AppResult<Api<DynamicObject>> {
    let ar = build_api_resource(api_version, kind)?;
    Ok(match namespace.filter(|s| !s.is_empty()) {
        Some(ns) => Api::namespaced_with(client, ns, &ar),
        None => Api::all_with(client, &ar),
    })
}

pub fn sort_json_value(val: Value) -> Value {
    match val {
        Value::Object(map) => {
            let mut btree = BTreeMap::new();
            for (k, v) in map {
                btree.insert(k, sort_json_value(v));
            }
            let mut sorted_map = Map::new();
            for (k, v) in btree {
                sorted_map.insert(k, v);
            }
            Value::Object(sorted_map)
        }
        Value::Array(arr) => Value::Array(arr.into_iter().map(sort_json_value).collect()),
        other => other,
    }
}

pub fn format_resource_yaml(
    mut val: Value,
    include_managed_fields: bool,
    sort_keys: bool,
) -> AppResult<String> {
    if !include_managed_fields {
        if let Some(meta) = val.get_mut("metadata").and_then(|m| m.as_object_mut()) {
            meta.remove("managedFields");
        }
    }
    if sort_keys {
        val = sort_json_value(val);
    }
    Ok(serde_yaml::to_string(&val)?)
}

#[tauri::command]
pub async fn get_resource_yaml(
    state: State<'_, AppState>,
    cluster_id: String,
    api_version: String,
    kind: String,
    namespace: Option<String>,
    name: String,
    include_managed_fields: bool,
    sort_keys: bool,
) -> AppResult<ResourceYamlDto> {
    get_resource_yaml_core(
        &state,
        cluster_id,
        api_version,
        kind,
        namespace,
        name,
        include_managed_fields,
        sort_keys,
    )
    .await
}

pub async fn get_resource_yaml_core(
    state: &AppState,
    cluster_id: String,
    api_version: String,
    kind: String,
    namespace: Option<String>,
    name: String,
    include_managed_fields: bool,
    sort_keys: bool,
) -> AppResult<ResourceYamlDto> {
    let client = get_client(state, &cluster_id).await?;
    let api = dynamic_api(client, &api_version, &kind, namespace.as_deref())?;
    let obj = api.get(&name).await?;
    let rv = obj.metadata.resource_version.clone();
    let val = serde_json::to_value(&obj)?;
    let yaml = format_resource_yaml(val, include_managed_fields, sort_keys)?;
    Ok(ResourceYamlDto {
        yaml,
        resource_version: rv,
    })
}

#[tauri::command]
pub async fn apply_resource_yaml(
    state: State<'_, AppState>,
    cluster_id: String,
    api_version: String,
    kind: String,
    namespace: Option<String>,
    name: String,
    yaml_content: String,
) -> AppResult<String> {
    apply_resource_yaml_core(
        &state,
        cluster_id,
        api_version,
        kind,
        namespace,
        name,
        yaml_content,
    )
    .await
}

pub async fn apply_resource_yaml_core(
    state: &AppState,
    cluster_id: String,
    api_version: String,
    kind: String,
    namespace: Option<String>,
    name: String,
    yaml_content: String,
) -> AppResult<String> {
    let client = get_client(state, &cluster_id).await?;
    let api = dynamic_api(client, &api_version, &kind, namespace.as_deref())?;
    let obj: DynamicObject = serde_yaml::from_str(&yaml_content)?;
    let updated = api.replace(&name, &PostParams::default(), &obj).await?;
    let val = serde_json::to_value(&updated)?;
    format_resource_yaml(val, false, false)
}

#[tauri::command]
pub async fn delete_resource(
    state: State<'_, AppState>,
    cluster_id: String,
    api_version: String,
    kind: String,
    namespace: Option<String>,
    name: String,
) -> AppResult<()> {
    delete_resource_core(&state, cluster_id, api_version, kind, namespace, name).await
}

pub async fn delete_resource_core(
    state: &AppState,
    cluster_id: String,
    api_version: String,
    kind: String,
    namespace: Option<String>,
    name: String,
) -> AppResult<()> {
    let client = get_client(state, &cluster_id).await?;
    let api = dynamic_api(client, &api_version, &kind, namespace.as_deref())?;
    api.delete(&name, &DeleteParams::default()).await?;
    Ok(())
}

#[tauri::command]
pub async fn scale_workload(
    state: State<'_, AppState>,
    cluster_id: String,
    kind: String,
    namespace: String,
    name: String,
    replicas: i32,
) -> AppResult<()> {
    scale_workload_core(&state, cluster_id, kind, namespace, name, replicas).await
}

pub async fn scale_workload_core(
    state: &AppState,
    cluster_id: String,
    kind: String,
    namespace: String,
    name: String,
    replicas: i32,
) -> AppResult<()> {
    let client = get_client(state, &cluster_id).await?;
    let api = dynamic_api(client, "apps/v1", &kind, Some(&namespace))?;
    let patch = serde_json::json!({
        "spec": { "replicas": replicas }
    });
    api.patch(&name, &PatchParams::apply("rustlens"), &Patch::Merge(&patch))
        .await?;
    Ok(())
}

#[tauri::command]
pub async fn restart_workload(
    state: State<'_, AppState>,
    cluster_id: String,
    kind: String,
    namespace: String,
    name: String,
) -> AppResult<()> {
    restart_workload_core(&state, cluster_id, kind, namespace, name).await
}

pub async fn restart_workload_core(
    state: &AppState,
    cluster_id: String,
    kind: String,
    namespace: String,
    name: String,
) -> AppResult<()> {
    let client = get_client(state, &cluster_id).await?;
    let api = dynamic_api(client, "apps/v1", &kind, Some(&namespace))?;
    let now = Utc::now().to_rfc3339();
    let patch = serde_json::json!({
        "spec": {
            "template": {
                "metadata": {
                    "annotations": {
                        "kubectl.kubernetes.io/restartedAt": now
                    }
                }
            }
        }
    });
    api.patch(&name, &PatchParams::apply("rustlens"), &Patch::Merge(&patch))
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_format_resource_yaml_managed_fields_and_sort() {
        let val = serde_json::json!({
            "kind": "ConfigMap",
            "apiVersion": "v1",
            "metadata": {
                "name": "demo",
                "managedFields": [{"manager": "kubectl"}]
            }
        });
        let stripped = format_resource_yaml(val.clone(), false, false).unwrap();
        assert!(!stripped.contains("managedFields"));

        let kept = format_resource_yaml(val.clone(), true, false).unwrap();
        assert!(kept.contains("managedFields"));

        let sorted = format_resource_yaml(val, false, true).unwrap();
        let api_pos = sorted.find("apiVersion:").unwrap();
        let kind_pos = sorted.find("kind:").unwrap();
        let meta_pos = sorted.find("metadata:").unwrap();
        assert!(api_pos < kind_pos && kind_pos < meta_pos);
    }
}
