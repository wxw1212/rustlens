use crate::error::{AppError, AppResult};
use crate::state::{AppState, ClusterConfig};
use kube::config::Kubeconfig;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use tauri::State;
use uuid::Uuid;

const AVATAR_PALETTE: &[&str] = &[
    "#2563eb", "#0284c7", "#0d9488", "#4f46e5", "#7c3aed", "#059669", "#d97706", "#e11d48",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredCluster {
    pub name: String,
    pub context_name: String,
    pub kubeconfig_path: String,
    pub server: String,
    pub source: String,
    pub version: Option<String>,
    pub distribution: Option<String>,
    pub already_imported: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportClusterInput {
    pub name: String,
    pub context_name: String,
    pub kubeconfig_path: String,
    pub server: String,
    pub source: String,
    pub version: Option<String>,
    pub distribution: Option<String>,
}

#[derive(Debug, Deserialize)]
struct LensStoreFile {
    clusters: Option<Vec<LensClusterItem>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LensClusterItem {
    context_name: Option<String>,
    kube_config_path: Option<String>,
    preferences: Option<LensPreferences>,
    metadata: Option<LensMetadata>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LensPreferences {
    cluster_name: Option<String>,
}

#[derive(Debug, Deserialize)]
struct LensMetadata {
    version: Option<String>,
    distribution: Option<String>,
}

pub fn app_data_dir() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("RustLens")
}

fn clusters_store_path() -> PathBuf {
    app_data_dir().join("clusters.json")
}

pub fn load_persisted_clusters() -> Vec<ClusterConfig> {
    let path = clusters_store_path();
    if !path.exists() {
        return Vec::new();
    }
    match std::fs::read_to_string(&path) {
        Ok(content) => serde_json::from_str(&content).unwrap_or_default(),
        Err(_) => Vec::new(),
    }
}

pub fn save_persisted_clusters(clusters: &[ClusterConfig]) -> AppResult<()> {
    let dir = app_data_dir();
    std::fs::create_dir_all(&dir)?;
    let json = serde_json::to_string_pretty(clusters)?;
    std::fs::write(clusters_store_path(), json)?;
    Ok(())
}

pub fn pick_avatar_color(seed: &str) -> String {
    let hash: usize = seed
        .bytes()
        .fold(0usize, |acc, b| acc.wrapping_mul(31).wrapping_add(b as usize));
    AVATAR_PALETTE[hash % AVATAR_PALETTE.len()].to_string()
}

pub fn make_avatar_text(name: &str) -> String {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return "K8".to_string();
    }
    let clean: String = trimmed
        .split('@')
        .next()
        .unwrap_or(trimmed)
        .chars()
        .filter(|c| c.is_alphanumeric() || ('\u{4e00}'..='\u{9fff}').contains(c))
        .collect();
    let chars: Vec<char> = clean.chars().collect();
    if chars.is_empty() {
        return trimmed.chars().take(2).collect::<String>().to_uppercase();
    }
    chars.into_iter().take(2).collect::<String>().to_uppercase()
}

fn extract_server_for_context(kc: &Kubeconfig, context_name: &str) -> String {
    let cluster_name = kc
        .contexts
        .iter()
        .find(|c| c.name == context_name)
        .and_then(|c| c.context.as_ref())
        .map(|ctx| ctx.cluster.as_str());

    if let Some(cname) = cluster_name {
        if let Some(server) = kc
            .clusters
            .iter()
            .find(|cl| cl.name == cname)
            .and_then(|cl| cl.cluster.as_ref())
            .and_then(|cl| cl.server.as_ref())
        {
            return server.clone();
        }
    }
    String::new()
}

fn parse_kubeconfig_contexts(path: &Path, source: &str) -> Vec<DiscoveredCluster> {
    let Ok(content) = std::fs::read_to_string(path) else {
        return Vec::new();
    };
    let Ok(kc) = Kubeconfig::from_yaml(&content) else {
        return Vec::new();
    };
    let path_str = path.to_string_lossy().to_string();
    kc.contexts
        .iter()
        .map(|ctx| {
            let server = extract_server_for_context(&kc, &ctx.name);
            DiscoveredCluster {
                name: ctx.name.clone(),
                context_name: ctx.name.clone(),
                kubeconfig_path: path_str.clone(),
                server,
                source: source.to_string(),
                version: None,
                distribution: None,
                already_imported: false,
            }
        })
        .collect()
}

fn parse_lens_store_file(path: &Path, source: &str) -> Vec<DiscoveredCluster> {
    let Ok(content) = std::fs::read_to_string(path) else {
        return Vec::new();
    };
    let Ok(store) = serde_json::from_str::<LensStoreFile>(&content) else {
        return Vec::new();
    };
    let mut results = Vec::new();
    for item in store.clusters.unwrap_or_default() {
        let Some(context_name) = item.context_name else {
            continue;
        };
        let Some(kube_config_path) = item.kube_config_path else {
            continue;
        };
        let kc_path = PathBuf::from(&kube_config_path);
        if !kc_path.exists() {
            continue;
        }
        let server = std::fs::read_to_string(&kc_path)
            .ok()
            .and_then(|raw| Kubeconfig::from_yaml(&raw).ok())
            .map(|kc| extract_server_for_context(&kc, &context_name))
            .unwrap_or_default();

        let display_name = item
            .preferences
            .and_then(|p| p.cluster_name)
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| context_name.clone());

        let (version, distribution) = match item.metadata {
            Some(m) => (m.version, m.distribution),
            None => (None, None),
        };

        results.push(DiscoveredCluster {
            name: display_name,
            context_name,
            kubeconfig_path: kube_config_path,
            server,
            source: source.to_string(),
            version,
            distribution,
            already_imported: false,
        });
    }
    results
}

pub async fn list_clusters_core(state: &AppState) -> AppResult<Vec<ClusterConfig>> {
    let clusters = state.clusters.read().await;
    Ok(clusters.clone())
}

#[tauri::command]
pub async fn list_clusters(state: State<'_, AppState>) -> AppResult<Vec<ClusterConfig>> {
    list_clusters_core(&state).await
}

pub async fn discover_external_clusters_core(
    state: &AppState,
) -> AppResult<Vec<DiscoveredCluster>> {
    let existing = state.clusters.read().await;
    let existing_keys: HashSet<(String, String)> = existing
        .iter()
        .map(|c| (c.kubeconfig_path.to_lowercase(), c.context_name.clone()))
        .collect();
    drop(existing);

    let mut discovered = Vec::new();
    let mut seen_keys = HashSet::new();

    if let Some(config_dir) = dirs::config_dir() {
        let freelens_store = config_dir.join("Freelens").join("lens-cluster-store.json");
        if freelens_store.exists() {
            for item in parse_lens_store_file(&freelens_store, "freelens") {
                let key = (item.kubeconfig_path.to_lowercase(), item.context_name.clone());
                if seen_keys.insert(key) {
                    discovered.push(item);
                }
            }
        }

        let lens_store = config_dir.join("Lens").join("lens-cluster-store.json");
        if lens_store.exists() {
            for item in parse_lens_store_file(&lens_store, "lens") {
                let key = (item.kubeconfig_path.to_lowercase(), item.context_name.clone());
                if seen_keys.insert(key) {
                    discovered.push(item);
                }
            }
        }
    }

    if let Some(home) = dirs::home_dir() {
        let default_kc = home.join(".kube").join("config");
        if default_kc.exists() {
            for item in parse_kubeconfig_contexts(&default_kc, "kubeconfig") {
                let key = (item.kubeconfig_path.to_lowercase(), item.context_name.clone());
                if seen_keys.insert(key) {
                    discovered.push(item);
                }
            }
        }
    }

    if let Ok(env_kc) = std::env::var("KUBECONFIG") {
        for part in std::env::split_paths(&env_kc) {
            if part.exists() {
                for item in parse_kubeconfig_contexts(&part, "kubeconfig") {
                    let key = (item.kubeconfig_path.to_lowercase(), item.context_name.clone());
                    if seen_keys.insert(key) {
                        discovered.push(item);
                    }
                }
            }
        }
    }

    for item in &mut discovered {
        let key = (item.kubeconfig_path.to_lowercase(), item.context_name.clone());
        item.already_imported = existing_keys.contains(&key);
    }

    Ok(discovered)
}

#[tauri::command]
pub async fn discover_external_clusters(
    state: State<'_, AppState>,
) -> AppResult<Vec<DiscoveredCluster>> {
    discover_external_clusters_core(&state).await
}

pub async fn import_clusters_core(
    state: &AppState,
    entries: Vec<ImportClusterInput>,
) -> AppResult<Vec<ClusterConfig>> {
    let mut clusters = state.clusters.write().await;

    for entry in entries {
        let dup = clusters.iter().any(|c| {
            c.kubeconfig_path.eq_ignore_ascii_case(&entry.kubeconfig_path)
                && c.context_name == entry.context_name
        });
        if dup {
            continue;
        }
        let cfg = ClusterConfig {
            id: Uuid::new_v4().to_string(),
            name: entry.name.clone(),
            context_name: entry.context_name,
            kubeconfig_path: entry.kubeconfig_path,
            server: entry.server,
            source: entry.source,
            avatar_text: make_avatar_text(&entry.name),
            avatar_color: pick_avatar_color(&entry.name),
            default_namespace: None,
            pinned: true,
            version: entry.version,
            distribution: entry.distribution,
        };
        clusters.push(cfg);
    }

    save_persisted_clusters(&clusters)?;
    Ok(clusters.clone())
}

#[tauri::command]
pub async fn import_clusters(
    state: State<'_, AppState>,
    entries: Vec<ImportClusterInput>,
) -> AppResult<Vec<ClusterConfig>> {
    import_clusters_core(&state, entries).await
}

pub async fn add_kubeconfig_file_core(
    state: &AppState,
    path: String,
) -> AppResult<Vec<ClusterConfig>> {
    let path_buf = PathBuf::from(&path);
    if !path_buf.exists() {
        return Err(AppError::ConfigError(format!("文件不存在: {}", path)));
    }
    let contexts = parse_kubeconfig_contexts(&path_buf, "file");
    if contexts.is_empty() {
        return Err(AppError::ConfigError(
            "该 kubeconfig 文件中未解析到有效的 context".to_string(),
        ));
    }

    let inputs: Vec<ImportClusterInput> = contexts
        .into_iter()
        .map(|c| ImportClusterInput {
            name: c.name,
            context_name: c.context_name,
            kubeconfig_path: c.kubeconfig_path,
            server: c.server,
            source: "file".to_string(),
            version: None,
            distribution: None,
        })
        .collect();

    import_clusters_core(state, inputs).await
}

#[tauri::command]
pub async fn add_kubeconfig_file(
    state: State<'_, AppState>,
    path: String,
) -> AppResult<Vec<ClusterConfig>> {
    add_kubeconfig_file_core(&state, path).await
}

pub async fn add_kubeconfig_yaml_core(
    state: &AppState,
    name: Option<String>,
    yaml_content: String,
) -> AppResult<Vec<ClusterConfig>> {
    let kc = Kubeconfig::from_yaml(&yaml_content)?;
    if kc.contexts.is_empty() {
        return Err(AppError::ConfigError(
            "YAML 中未包含任何 context 配置".to_string(),
        ));
    }

    let dir = app_data_dir().join("kubeconfigs");
    std::fs::create_dir_all(&dir)?;
    let target_path = dir.join(format!("{}.yaml", Uuid::new_v4()));
    std::fs::write(&target_path, &yaml_content)?;

    let path_str = target_path.to_string_lossy().to_string();
    let custom_name = name.filter(|s| !s.trim().is_empty());

    let inputs: Vec<ImportClusterInput> = kc
        .contexts
        .iter()
        .enumerate()
        .map(|(idx, ctx)| {
            let server = extract_server_for_context(&kc, &ctx.name);
            let cluster_name = if idx == 0 {
                custom_name.clone().unwrap_or_else(|| ctx.name.clone())
            } else {
                ctx.name.clone()
            };
            ImportClusterInput {
                name: cluster_name,
                context_name: ctx.name.clone(),
                kubeconfig_path: path_str.clone(),
                server,
                source: "pasted".to_string(),
                version: None,
                distribution: None,
            }
        })
        .collect();

    import_clusters_core(state, inputs).await
}

#[tauri::command]
pub async fn add_kubeconfig_yaml(
    state: State<'_, AppState>,
    name: Option<String>,
    yaml_content: String,
) -> AppResult<Vec<ClusterConfig>> {
    add_kubeconfig_yaml_core(&state, name, yaml_content).await
}

pub async fn update_cluster_core(
    state: &AppState,
    id: String,
    name: Option<String>,
    default_namespace: Option<String>,
    pinned: Option<bool>,
) -> AppResult<Vec<ClusterConfig>> {
    let mut clusters = state.clusters.write().await;
    let target = clusters
        .iter_mut()
        .find(|c| c.id == id)
        .ok_or_else(|| AppError::ClusterNotFound(id.clone()))?;

    if let Some(new_name) = name.filter(|s| !s.trim().is_empty()) {
        target.avatar_text = make_avatar_text(&new_name);
        target.name = new_name;
    }
    if let Some(ns) = default_namespace {
        target.default_namespace = if ns.is_empty() { None } else { Some(ns) };
    }
    if let Some(p) = pinned {
        target.pinned = p;
    }

    save_persisted_clusters(&clusters)?;
    Ok(clusters.clone())
}

#[tauri::command]
pub async fn update_cluster(
    state: State<'_, AppState>,
    id: String,
    name: Option<String>,
    default_namespace: Option<String>,
    pinned: Option<bool>,
) -> AppResult<Vec<ClusterConfig>> {
    update_cluster_core(&state, id, name, default_namespace, pinned).await
}

pub async fn remove_cluster_core(
    state: &AppState,
    id: String,
) -> AppResult<Vec<ClusterConfig>> {
    state.clients.write().await.remove(&id);
    let mut clusters = state.clusters.write().await;
    clusters.retain(|c| c.id != id);
    save_persisted_clusters(&clusters)?;
    Ok(clusters.clone())
}

#[tauri::command]
pub async fn remove_cluster(
    state: State<'_, AppState>,
    id: String,
) -> AppResult<Vec<ClusterConfig>> {
    remove_cluster_core(&state, id).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_make_avatar_text() {
        assert_eq!(make_avatar_text("A-阿克苏@172.61.166.135"), "A阿");
        assert_eq!(make_avatar_text("X-兴义-生产@192.168.3.154"), "X兴");
        assert_eq!(make_avatar_text("prod-cluster"), "PR");
        assert_eq!(make_avatar_text(""), "K8");
    }

    #[test]
    fn test_parse_lens_store_json() {
        let dir = std::env::temp_dir().join(format!("rustlens_test_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let kc_path = dir.join("test-kc.yaml");
        std::fs::write(
            &kc_path,
            r#"
apiVersion: v1
kind: Config
clusters:
- name: c1
  cluster:
    server: https://127.0.0.1:6443
contexts:
- name: my-ctx
  context:
    cluster: c1
    user: u1
current-context: my-ctx
users:
- name: u1
  user:
    token: abc
"#,
        )
        .unwrap();

        let store_path = dir.join("lens-cluster-store.json");
        let store_json = serde_json::json!({
            "clusters": [
                {
                    "contextName": "my-ctx",
                    "kubeConfigPath": kc_path.to_string_lossy(),
                    "preferences": { "clusterName": "UAT-Cluster" },
                    "metadata": { "version": "v1.30.1", "distribution": "k3s" }
                }
            ]
        });
        std::fs::write(&store_path, store_json.to_string()).unwrap();

        let items = parse_lens_store_file(&store_path, "freelens");
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].name, "UAT-Cluster");
        assert_eq!(items[0].server, "https://127.0.0.1:6443");
        assert_eq!(items[0].version.as_deref(), Some("v1.30.1"));
        assert_eq!(items[0].distribution.as_deref(), Some("k3s"));

        let _ = std::fs::remove_dir_all(&dir);
    }
}
