pub mod error;
pub mod kube;
pub mod state;
pub mod web;

use kube::config::load_persisted_clusters;
use state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
#[allow(deprecated)]
pub fn run() {
    let _ = rustls::crypto::ring::default_provider().install_default();
    let initial_clusters = load_persisted_clusters();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::new(initial_clusters))
        .invoke_handler(tauri::generate_handler![
            kube::config::list_clusters,
            kube::config::discover_external_clusters,
            kube::config::import_clusters,
            kube::config::add_kubeconfig_file,
            kube::config::add_kubeconfig_yaml,
            kube::config::update_cluster,
            kube::config::remove_cluster,
            kube::client::test_cluster_connection,
            kube::client::disconnect_cluster,
            kube::resources::get_cluster_overview,
            kube::resources::list_namespaces,
            kube::resources::list_nodes,
            kube::resources::list_pods,
            kube::resources::list_workloads,
            kube::resources::list_services,
            kube::resources::list_ingresses,
            kube::resources::list_configmaps,
            kube::resources::list_secrets,
            kube::resources::list_pvcs,
            kube::resources::list_pvs,
            kube::resources::list_storageclasses,
            kube::resources::list_events,
            kube::resources::get_resource_yaml,
            kube::resources::apply_resource_yaml,
            kube::resources::delete_resource,
            kube::resources::scale_workload,
            kube::resources::restart_workload,
            kube::logs::start_pod_logs,
            kube::logs::stop_pod_logs,
            kube::exec::start_pod_exec,
            kube::exec::exec_write,
            kube::exec::exec_resize,
            kube::exec::stop_pod_exec,
            kube::portforward::start_port_forward,
            kube::portforward::list_port_forwards,
            kube::portforward::stop_port_forward,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
