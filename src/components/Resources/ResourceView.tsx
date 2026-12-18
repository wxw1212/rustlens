import {
  FileCode2,
  Plug,
  RefreshCw,
  RotateCw,
  Scaling,
  ScrollText,
  Search,
  Terminal,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../api/tauri";
import { useAppStore } from "../../store/useAppStore";
import type {
  ClusterOverviewDto,
  ConfigMapSummaryDto,
  EventSummaryDto,
  IngressSummaryDto,
  NamespaceSummaryDto,
  NodeSummaryDto,
  PodSummaryDto,
  PortForwardInfo,
  PvSummaryDto,
  PvcSummaryDto,
  ResourceKey,
  SecretSummaryDto,
  ServiceSummaryDto,
  StorageClassSummaryDto,
  WorkloadSummaryDto,
} from "../../types/k8s";
import { ClusterOverview } from "./ClusterOverview";
import { PortForwardModal } from "./PortForwardModal";
import { ResourceDetailDrawer } from "./ResourceDetailDrawer";
import { ScaleModal } from "./ScaleModal";

const WORKLOAD_TABS: { key: ResourceKey; label: string }[] = [
  { key: "workloads-overview", label: "Overview" },
  { key: "pods", label: "Pods" },
  { key: "deployments", label: "Deployments" },
  { key: "daemonsets", label: "Daemon Sets" },
  { key: "statefulsets", label: "Stateful Sets" },
  { key: "replicasets", label: "Replica Sets" },
  { key: "jobs", label: "Jobs" },
  { key: "cronjobs", label: "Cron Jobs" },
];

const CONFIG_TABS: { key: ResourceKey; label: string }[] = [
  { key: "configmaps", label: "ConfigMaps" },
  { key: "secrets", label: "Secrets" },
];

const NETWORK_TABS: { key: ResourceKey; label: string }[] = [
  { key: "services", label: "Services" },
  { key: "ingresses", label: "Ingresses" },
  { key: "port-forwards", label: "Port Forwarding" },
];

const STORAGE_TABS: { key: ResourceKey; label: string }[] = [
  { key: "pvcs", label: "Persistent Volume Claims" },
  { key: "pvs", label: "Persistent Volumes" },
  { key: "storageclasses", label: "Storage Classes" },
];

const TITLES: Record<ResourceKey, string> = {
  "cluster-overview": "Cluster Overview",
  nodes: "Nodes",
  "workloads-overview": "Workloads Overview",
  pods: "Pods",
  deployments: "Deployments",
  daemonsets: "Daemon Sets",
  statefulsets: "Stateful Sets",
  replicasets: "Replica Sets",
  jobs: "Jobs",
  cronjobs: "Cron Jobs",
  configmaps: "ConfigMaps",
  secrets: "Secrets",
  services: "Services",
  ingresses: "Ingresses",
  "port-forwards": "Port Forwarding",
  pvcs: "Persistent Volume Claims",
  pvs: "Persistent Volumes",
  storageclasses: "Storage Classes",
  namespaces: "Namespaces",
  events: "Events",
};

const NAMESPACED_RESOURCES = new Set<ResourceKey>([
  "pods",
  "deployments",
  "daemonsets",
  "statefulsets",
  "replicasets",
  "jobs",
  "cronjobs",
  "configmaps",
  "secrets",
  "services",
  "ingresses",
  "pvcs",
  "events",
]);

function statusColorClass(status: string): string {
  const s = status.toLowerCase();
  if (
    s.includes("running") ||
    s.includes("ready") ||
    s.includes("available") ||
    s.includes("active") ||
    s.includes("bound") ||
    s.includes("complete")
  ) {
    return "status-text-running";
  }
  if (
    s.includes("error") ||
    s.includes("fail") ||
    s.includes("crash") ||
    s.includes("notready")
  ) {
    return "status-text-error";
  }
  return "status-text-warning";
}

export function ResourceView() {
  const {
    activeClusterId,
    activeResource,
    setActiveResource,
    selectedNamespace,
    setSelectedNamespace,
    searchQuery,
    setSearchQuery,
    autoRefreshSec,
    setAutoRefreshSec,
    refreshTick,
    triggerRefresh,
    setDetailItem,
    openDockTab,
    addToast,
  } = useAppStore();

  const [namespaces, setNamespaces] = useState<NamespaceSummaryDto[]>([]);
  const [loading, setLoading] = useState(false);

  const [overview, setOverview] = useState<ClusterOverviewDto | null>(null);
  const [pods, setPods] = useState<PodSummaryDto[]>([]);
  const [workloads, setWorkloads] = useState<WorkloadSummaryDto[]>([]);
  const [nodes, setNodes] = useState<NodeSummaryDto[]>([]);
  const [services, setServices] = useState<ServiceSummaryDto[]>([]);
  const [ingresses, setIngresses] = useState<IngressSummaryDto[]>([]);
  const [configmaps, setConfigmaps] = useState<ConfigMapSummaryDto[]>([]);
  const [secrets, setSecrets] = useState<SecretSummaryDto[]>([]);
  const [pvcs, setPvcs] = useState<PvcSummaryDto[]>([]);
  const [pvs, setPvs] = useState<PvSummaryDto[]>([]);
  const [storageClasses, setStorageClasses] = useState<StorageClassSummaryDto[]>([]);
  const [events, setEvents] = useState<EventSummaryDto[]>([]);
  const [portForwards, setPortForwards] = useState<PortForwardInfo[]>([]);

  const [scaleTarget, setScaleTarget] = useState<{
    kind: string;
    namespace: string;
    name: string;
    replicas: number;
  } | null>(null);

  const [pfTarget, setPfTarget] = useState<{
    namespace: string;
    podName: string;
    defaultPort?: number;
  } | null>(null);

  const loadNamespaces = useCallback(async () => {
    if (!activeClusterId) return;
    try {
      const list = await api.listNamespaces(activeClusterId);
      setNamespaces(list);
    } catch {
      // ignore initial namespace fetch errors
    }
  }, [activeClusterId]);

  const fetchData = useCallback(async () => {
    if (!activeClusterId) return;
    setLoading(true);
    const nsArg = selectedNamespace === "__all__" ? undefined : selectedNamespace;
    try {
      switch (activeResource) {
        case "cluster-overview":
        case "workloads-overview":
          setOverview(await api.getClusterOverview(activeClusterId));
          break;
        case "nodes":
          setNodes(await api.listNodes(activeClusterId));
          break;
        case "pods":
          setPods(await api.listPods(activeClusterId, nsArg));
          break;
        case "deployments":
          setWorkloads(await api.listWorkloads(activeClusterId, "Deployment", nsArg));
          break;
        case "daemonsets":
          setWorkloads(await api.listWorkloads(activeClusterId, "DaemonSet", nsArg));
          break;
        case "statefulsets":
          setWorkloads(await api.listWorkloads(activeClusterId, "StatefulSet", nsArg));
          break;
        case "replicasets":
          setWorkloads(await api.listWorkloads(activeClusterId, "ReplicaSet", nsArg));
          break;
        case "jobs":
          setWorkloads(await api.listWorkloads(activeClusterId, "Job", nsArg));
          break;
        case "cronjobs":
          setWorkloads(await api.listWorkloads(activeClusterId, "CronJob", nsArg));
          break;
        case "services":
          setServices(await api.listServices(activeClusterId, nsArg));
          break;
        case "ingresses":
          setIngresses(await api.listIngresses(activeClusterId, nsArg));
          break;
        case "port-forwards":
          setPortForwards(await api.listPortForwards(activeClusterId));
          break;
        case "configmaps":
          setConfigmaps(await api.listConfigMaps(activeClusterId, nsArg));
          break;
        case "secrets":
          setSecrets(await api.listSecrets(activeClusterId, nsArg));
          break;
        case "pvcs":
          setPvcs(await api.listPvcs(activeClusterId, nsArg));
          break;
        case "pvs":
          setPvs(await api.listPvs(activeClusterId));
          break;
        case "storageclasses":
          setStorageClasses(await api.listStorageClasses(activeClusterId));
          break;
        case "namespaces":
          setNamespaces(await api.listNamespaces(activeClusterId));
          break;
        case "events":
          setEvents(await api.listEvents(activeClusterId, nsArg));
          break;
      }
    } catch (e) {
      addToast("error", `加载 ${TITLES[activeResource]} 失败: ${String(e)}`);
    } finally {
      setLoading(false);
    }
  }, [activeClusterId, activeResource, selectedNamespace, addToast]);

  useEffect(() => {
    loadNamespaces();
  }, [loadNamespaces]);

  useEffect(() => {
    fetchData();
  }, [fetchData, refreshTick]);

  useEffect(() => {
    if (!autoRefreshSec || !activeClusterId) return;
    const timer = setInterval(() => {
      fetchData();
    }, autoRefreshSec * 1000);
    return () => clearInterval(timer);
  }, [autoRefreshSec, activeClusterId, fetchData]);

  const q = searchQuery.trim().toLowerCase();

  const filteredPods = useMemo(
    () =>
      pods.filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.namespace.toLowerCase().includes(q) ||
          p.status.toLowerCase().includes(q)
      ),
    [pods, q]
  );

  const filteredWorkloads = useMemo(
    () =>
      workloads.filter(
        (w) =>
          !q ||
          w.name.toLowerCase().includes(q) ||
          w.namespace.toLowerCase().includes(q)
      ),
    [workloads, q]
  );

  const subTabs = useMemo(() => {
    if (WORKLOAD_TABS.some((t) => t.key === activeResource)) return WORKLOAD_TABS;
    if (CONFIG_TABS.some((t) => t.key === activeResource)) return CONFIG_TABS;
    if (NETWORK_TABS.some((t) => t.key === activeResource)) return NETWORK_TABS;
    if (STORAGE_TABS.some((t) => t.key === activeResource)) return STORAGE_TABS;
    return null;
  }, [activeResource]);

  const itemCount = useMemo(() => {
    switch (activeResource) {
      case "pods":
        return filteredPods.length;
      case "deployments":
      case "daemonsets":
      case "statefulsets":
      case "replicasets":
      case "jobs":
      case "cronjobs":
        return filteredWorkloads.length;
      case "nodes":
        return nodes.length;
      case "services":
        return services.length;
      case "ingresses":
        return ingresses.length;
      case "configmaps":
        return configmaps.length;
      case "secrets":
        return secrets.length;
      case "pvcs":
        return pvcs.length;
      case "pvs":
        return pvs.length;
      case "storageclasses":
        return storageClasses.length;
      case "namespaces":
        return namespaces.length;
      case "events":
        return events.length;
      case "port-forwards":
        return portForwards.length;
      default:
        return 0;
    }
  }, [
    activeResource,
    filteredPods.length,
    filteredWorkloads.length,
    nodes.length,
    services.length,
    ingresses.length,
    configmaps.length,
    secrets.length,
    pvcs.length,
    pvs.length,
    storageClasses.length,
    namespaces.length,
    events.length,
    portForwards.length,
  ]);

  if (!activeClusterId) return null;

  const openYamlTab = (
    apiVersion: string,
    kind: string,
    namespace: string | undefined,
    name: string
  ) => {
    openDockTab({
      id: `yaml:${activeClusterId}:${kind}:${namespace || ""}:${name}`,
      type: "yaml",
      title: `${kind}: ${name}`,
      clusterId: activeClusterId,
      apiVersion,
      kind,
      namespace,
      name,
    });
  };

  const handleDelete = async (
    apiVersion: string,
    kind: string,
    namespace: string | undefined,
    name: string
  ) => {
    if (!window.confirm(`确定删除 ${kind} "${name}" 吗？`)) return;
    try {
      await api.deleteResource({
        clusterId: activeClusterId,
        apiVersion,
        kind,
        namespace,
        name,
      });
      addToast("success", `已提交删除 ${kind} ${name}`);
      setDetailItem(null);
      triggerRefresh();
    } catch (e) {
      addToast("error", `删除失败: ${String(e)}`);
    }
  };

  const handleRestart = async (kind: string, namespace: string, name: string) => {
    try {
      await api.restartWorkload({
        clusterId: activeClusterId,
        kind,
        namespace,
        name,
      });
      addToast("success", `已触发滚动重启 ${kind} ${name}`);
      triggerRefresh();
    } catch (e) {
      addToast("error", `重启失败: ${String(e)}`);
    }
  };

  return (
    <div className="content-area">
      {subTabs && (
        <div className="subtabs-bar">
          {subTabs.map((tab) => (
            <button
              key={tab.key}
              className={`subtab-btn ${activeResource === tab.key ? "active" : ""}`}
              onClick={() => setActiveResource(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      <div className="resource-toolbar">
        <div className="toolbar-left">
          <h3 className="toolbar-title">{TITLES[activeResource]}</h3>
          {activeResource !== "cluster-overview" &&
            activeResource !== "workloads-overview" && (
              <span className="toolbar-count">{itemCount} items</span>
            )}
        </div>

        <div className="toolbar-right">
          {NAMESPACED_RESOURCES.has(activeResource) && (
            <select
              className="select-control"
              value={selectedNamespace}
              onChange={(e) => setSelectedNamespace(e.target.value)}
            >
              <option value="__all__">All Namespaces</option>
              {namespaces.map((ns) => (
                <option key={ns.name} value={ns.name}>
                  Namespace: {ns.name}
                </option>
              ))}
            </select>
          )}

          {activeResource !== "cluster-overview" &&
            activeResource !== "workloads-overview" && (
              <div className="search-box">
                <Search size={14} />
                <input
                  className="input-control"
                  placeholder={`Search ${TITLES[activeResource]}...`}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            )}

          <select
            className="select-control"
            title="自动刷新间隔"
            value={autoRefreshSec}
            onChange={(e) => setAutoRefreshSec(Number(e.target.value))}
          >
            <option value={0}>手动</option>
            <option value={5}>5s</option>
            <option value={10}>10s</option>
            <option value={30}>30s</option>
          </select>

          <button className="btn" onClick={fetchData} title="立即刷新">
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {activeResource === "cluster-overview" ||
      activeResource === "workloads-overview" ? (
        <ClusterOverview overview={overview} loading={loading} />
      ) : (
        <div className="table-scroll">
          {activeResource === "pods" && (
            <table className="k8s-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Namespace</th>
                  <th>Containers</th>
                  <th>Ports</th>
                  <th>CPU</th>
                  <th>Memory</th>
                  <th>Restarts</th>
                  <th>Controlled By</th>
                  <th>Age</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredPods.map((p) => (
                  <tr
                    key={`${p.namespace}/${p.name}`}
                    onClick={() =>
                      setDetailItem({
                        apiVersion: "v1",
                        kind: "Pod",
                        namespace: p.namespace,
                        name: p.name,
                        raw: p as unknown as Record<string, unknown>,
                      })
                    }
                  >
                    <td style={{ fontWeight: 500 }}>{p.name}</td>
                    <td>
                      <span
                        className="link-text"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedNamespace(p.namespace);
                        }}
                      >
                        {p.namespace}
                      </span>
                    </td>
                    <td>
                      <span className="container-dots">
                        {p.containers.map((c) => (
                          <span
                            key={c.name}
                            title={`${c.name}: ${c.state}${c.reason ? ` (${c.reason})` : ""}`}
                            className={`container-dot ${
                              c.ready
                                ? "ready"
                                : c.state === "waiting"
                                  ? "waiting"
                                  : "error"
                            }`}
                          />
                        ))}
                      </span>
                    </td>
                    <td className="mono">{p.ports}</td>
                    <td className="mono">{p.cpuDisplay}</td>
                    <td className="mono">{p.memoryDisplay}</td>
                    <td>{p.restarts}</td>
                    <td>
                      {p.controlledByKind !== "-" ? (
                        <span className="link-text">{p.controlledByKind}</span>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td>{p.age}</td>
                    <td className={statusColorClass(p.status)}>{p.status}</td>
                    <td style={{ textAlign: "right" }} onClick={(e) => e.stopPropagation()}>
                      <div className="row-actions">
                        <button
                          className="icon-btn"
                          title="查看日志"
                          onClick={() =>
                            openDockTab({
                              id: `logs:${activeClusterId}:${p.namespace}:${p.name}`,
                              type: "logs",
                              title: `Logs: ${p.name}`,
                              clusterId: activeClusterId,
                              namespace: p.namespace,
                              podName: p.name,
                              containers: p.containers.map((c) => c.name),
                              initialContainer: p.containers[0]?.name,
                            })
                          }
                        >
                          <ScrollText size={14} />
                        </button>
                        <button
                          className="icon-btn"
                          title="打开终端 (Exec)"
                          onClick={() =>
                            openDockTab({
                              id: `exec:${activeClusterId}:${p.namespace}:${p.name}`,
                              type: "exec",
                              title: `Shell: ${p.name}`,
                              clusterId: activeClusterId,
                              namespace: p.namespace,
                              podName: p.name,
                              containers: p.containers.map((c) => c.name),
                              initialContainer: p.containers[0]?.name,
                            })
                          }
                        >
                          <Terminal size={14} />
                        </button>
                        <button
                          className="icon-btn"
                          title="端口转发"
                          onClick={() =>
                            setPfTarget({
                              namespace: p.namespace,
                              podName: p.name,
                              defaultPort: Number(p.ports.split(",")[0]) || 8080,
                            })
                          }
                        >
                          <Plug size={14} />
                        </button>
                        <button
                          className="icon-btn"
                          title="编辑 YAML"
                          onClick={() => openYamlTab("v1", "Pod", p.namespace, p.name)}
                        >
                          <FileCode2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {(activeResource === "deployments" ||
            activeResource === "daemonsets" ||
            activeResource === "statefulsets" ||
            activeResource === "replicasets" ||
            activeResource === "jobs" ||
            activeResource === "cronjobs") && (
            <table className="k8s-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Namespace</th>
                  <th>Ready</th>
                  <th>Status</th>
                  <th>Info</th>
                  <th>Age</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredWorkloads.map((w) => (
                  <tr
                    key={`${w.namespace}/${w.name}`}
                    onClick={() =>
                      setDetailItem({
                        apiVersion: w.apiVersion,
                        kind: w.kind,
                        namespace: w.namespace,
                        name: w.name,
                        raw: w as unknown as Record<string, unknown>,
                      })
                    }
                  >
                    <td style={{ fontWeight: 500 }}>{w.name}</td>
                    <td>{w.namespace}</td>
                    <td className="mono">{w.ready}</td>
                    <td className={statusColorClass(w.status)}>{w.status}</td>
                    <td className="mono" style={{ color: "var(--text-secondary)" }}>
                      {w.extra || "-"}
                    </td>
                    <td>{w.age}</td>
                    <td style={{ textAlign: "right" }} onClick={(e) => e.stopPropagation()}>
                      <div className="row-actions">
                        {(w.kind === "Deployment" ||
                          w.kind === "StatefulSet" ||
                          w.kind === "ReplicaSet") && (
                          <button
                            className="icon-btn"
                            title="扩缩容"
                            onClick={() =>
                              setScaleTarget({
                                kind: w.kind,
                                namespace: w.namespace,
                                name: w.name,
                                replicas: w.desired,
                              })
                            }
                          >
                            <Scaling size={14} />
                          </button>
                        )}
                        {(w.kind === "Deployment" ||
                          w.kind === "StatefulSet" ||
                          w.kind === "DaemonSet") && (
                          <button
                            className="icon-btn"
                            title="滚动重启"
                            onClick={() => handleRestart(w.kind, w.namespace, w.name)}
                          >
                            <RotateCw size={14} />
                          </button>
                        )}
                        <button
                          className="icon-btn"
                          title="编辑 YAML"
                          onClick={() =>
                            openYamlTab(w.apiVersion, w.kind, w.namespace, w.name)
                          }
                        >
                          <FileCode2 size={14} />
                        </button>
                        <button
                          className="icon-btn"
                          title="删除"
                          onClick={() =>
                            handleDelete(w.apiVersion, w.kind, w.namespace, w.name)
                          }
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeResource === "nodes" && (
            <table className="k8s-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Roles</th>
                  <th>Status</th>
                  <th>Version</th>
                  <th>CPU</th>
                  <th>Memory</th>
                  <th>Internal IP</th>
                  <th>Age</th>
                </tr>
              </thead>
              <tbody>
                {nodes
                  .filter((n) => !q || n.name.toLowerCase().includes(q))
                  .map((n) => (
                    <tr
                      key={n.name}
                      onClick={() =>
                        setDetailItem({
                          apiVersion: "v1",
                          kind: "Node",
                          name: n.name,
                          raw: n as unknown as Record<string, unknown>,
                        })
                      }
                    >
                      <td style={{ fontWeight: 500 }}>{n.name}</td>
                      <td>{n.roles}</td>
                      <td className={statusColorClass(n.status)}>{n.status}</td>
                      <td className="mono">{n.version}</td>
                      <td className="mono">{n.cpuCapacity}</td>
                      <td className="mono">{n.memoryCapacity}</td>
                      <td className="mono">{n.internalIp}</td>
                      <td>{n.age}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          {activeResource === "services" && (
            <table className="k8s-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Namespace</th>
                  <th>Type</th>
                  <th>Cluster IP</th>
                  <th>External IP</th>
                  <th>Ports</th>
                  <th>Age</th>
                  <th style={{ textAlign: "right" }}>YAML</th>
                </tr>
              </thead>
              <tbody>
                {services
                  .filter((s) => !q || s.name.toLowerCase().includes(q))
                  .map((s) => (
                    <tr
                      key={`${s.namespace}/${s.name}`}
                      onClick={() =>
                        setDetailItem({
                          apiVersion: "v1",
                          kind: "Service",
                          namespace: s.namespace,
                          name: s.name,
                          raw: s as unknown as Record<string, unknown>,
                        })
                      }
                    >
                      <td style={{ fontWeight: 500 }}>{s.name}</td>
                      <td>{s.namespace}</td>
                      <td>{s.serviceType}</td>
                      <td className="mono">{s.clusterIp}</td>
                      <td className="mono">{s.externalIp}</td>
                      <td className="mono">{s.ports}</td>
                      <td>{s.age}</td>
                      <td style={{ textAlign: "right" }} onClick={(e) => e.stopPropagation()}>
                        <button
                          className="icon-btn"
                          onClick={() => openYamlTab("v1", "Service", s.namespace, s.name)}
                        >
                          <FileCode2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          {activeResource === "ingresses" && (
            <table className="k8s-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Namespace</th>
                  <th>Class</th>
                  <th>Hosts</th>
                  <th>Address</th>
                  <th>Age</th>
                </tr>
              </thead>
              <tbody>
                {ingresses
                  .filter((i) => !q || i.name.toLowerCase().includes(q))
                  .map((i) => (
                    <tr
                      key={`${i.namespace}/${i.name}`}
                      onClick={() =>
                        setDetailItem({
                          apiVersion: "networking.k8s.io/v1",
                          kind: "Ingress",
                          namespace: i.namespace,
                          name: i.name,
                          raw: i as unknown as Record<string, unknown>,
                        })
                      }
                    >
                      <td style={{ fontWeight: 500 }}>{i.name}</td>
                      <td>{i.namespace}</td>
                      <td>{i.className}</td>
                      <td className="mono">{i.hosts}</td>
                      <td className="mono">{i.address}</td>
                      <td>{i.age}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          {activeResource === "port-forwards" && (
            <table className="k8s-table">
              <thead>
                <tr>
                  <th>Pod</th>
                  <th>Namespace</th>
                  <th>Local Address</th>
                  <th>Remote Port</th>
                  <th style={{ textAlign: "right" }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {portForwards.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      style={{ textAlign: "center", color: "var(--text-muted)", padding: 28 }}
                    >
                      暂无活跃端口转发（可在 Pods 列表行尾点击插头图标创建）
                    </td>
                  </tr>
                ) : (
                  portForwards.map((pf) => (
                    <tr key={pf.id}>
                      <td style={{ fontWeight: 500 }}>{pf.podName}</td>
                      <td>{pf.namespace}</td>
                      <td className="mono link-text">127.0.0.1:{pf.localPort}</td>
                      <td className="mono">{pf.remotePort}</td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          className="btn btn-danger"
                          onClick={async () => {
                            await api.stopPortForward(pf.id);
                            addToast("info", `已停止端口转发 :${pf.localPort}`);
                            fetchData();
                          }}
                        >
                          停止
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeResource === "configmaps" && (
            <table className="k8s-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Namespace</th>
                  <th>Keys</th>
                  <th>Age</th>
                </tr>
              </thead>
              <tbody>
                {configmaps
                  .filter((c) => !q || c.name.toLowerCase().includes(q))
                  .map((c) => (
                    <tr
                      key={`${c.namespace}/${c.name}`}
                      onClick={() =>
                        setDetailItem({
                          apiVersion: "v1",
                          kind: "ConfigMap",
                          namespace: c.namespace,
                          name: c.name,
                          raw: c as unknown as Record<string, unknown>,
                        })
                      }
                    >
                      <td style={{ fontWeight: 500 }}>{c.name}</td>
                      <td>{c.namespace}</td>
                      <td className="mono">
                        {c.keysCount} ({c.keysPreview})
                      </td>
                      <td>{c.age}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          {activeResource === "secrets" && (
            <table className="k8s-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Namespace</th>
                  <th>Type</th>
                  <th>Keys</th>
                  <th>Age</th>
                </tr>
              </thead>
              <tbody>
                {secrets
                  .filter((s) => !q || s.name.toLowerCase().includes(q))
                  .map((s) => (
                    <tr
                      key={`${s.namespace}/${s.name}`}
                      onClick={() =>
                        setDetailItem({
                          apiVersion: "v1",
                          kind: "Secret",
                          namespace: s.namespace,
                          name: s.name,
                          raw: s as unknown as Record<string, unknown>,
                        })
                      }
                    >
                      <td style={{ fontWeight: 500 }}>{s.name}</td>
                      <td>{s.namespace}</td>
                      <td>{s.secretType}</td>
                      <td>{s.keysCount}</td>
                      <td>{s.age}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          {activeResource === "pvcs" && (
            <table className="k8s-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Namespace</th>
                  <th>Status</th>
                  <th>Volume</th>
                  <th>Capacity</th>
                  <th>Storage Class</th>
                  <th>Age</th>
                </tr>
              </thead>
              <tbody>
                {pvcs.map((p) => (
                  <tr
                    key={`${p.namespace}/${p.name}`}
                    onClick={() =>
                      setDetailItem({
                        apiVersion: "v1",
                        kind: "PersistentVolumeClaim",
                        namespace: p.namespace,
                        name: p.name,
                        raw: p as unknown as Record<string, unknown>,
                      })
                    }
                  >
                    <td style={{ fontWeight: 500 }}>{p.name}</td>
                    <td>{p.namespace}</td>
                    <td className={statusColorClass(p.status)}>{p.status}</td>
                    <td className="mono">{p.volume}</td>
                    <td className="mono">{p.capacity}</td>
                    <td>{p.storageClass}</td>
                    <td>{p.age}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeResource === "pvs" && (
            <table className="k8s-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Capacity</th>
                  <th>Access Modes</th>
                  <th>Reclaim Policy</th>
                  <th>Status</th>
                  <th>Claim</th>
                  <th>Age</th>
                </tr>
              </thead>
              <tbody>
                {pvs.map((pv) => (
                  <tr
                    key={pv.name}
                    onClick={() =>
                      setDetailItem({
                        apiVersion: "v1",
                        kind: "PersistentVolume",
                        name: pv.name,
                        raw: pv as unknown as Record<string, unknown>,
                      })
                    }
                  >
                    <td style={{ fontWeight: 500 }}>{pv.name}</td>
                    <td className="mono">{pv.capacity}</td>
                    <td>{pv.accessModes}</td>
                    <td>{pv.reclaimPolicy}</td>
                    <td className={statusColorClass(pv.status)}>{pv.status}</td>
                    <td className="mono">{pv.claim}</td>
                    <td>{pv.age}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeResource === "storageclasses" && (
            <table className="k8s-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Provisioner</th>
                  <th>Reclaim Policy</th>
                  <th>Binding Mode</th>
                  <th>Default</th>
                  <th>Age</th>
                </tr>
              </thead>
              <tbody>
                {storageClasses.map((sc) => (
                  <tr
                    key={sc.name}
                    onClick={() =>
                      setDetailItem({
                        apiVersion: "storage.k8s.io/v1",
                        kind: "StorageClass",
                        name: sc.name,
                        raw: sc as unknown as Record<string, unknown>,
                      })
                    }
                  >
                    <td style={{ fontWeight: 500 }}>{sc.name}</td>
                    <td className="mono">{sc.provisioner}</td>
                    <td>{sc.reclaimPolicy}</td>
                    <td>{sc.volumeBindingMode}</td>
                    <td>{sc.isDefault ? "Yes" : "-"}</td>
                    <td>{sc.age}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeResource === "namespaces" && (
            <table className="k8s-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Status</th>
                  <th>Age</th>
                </tr>
              </thead>
              <tbody>
                {namespaces
                  .filter((ns) => !q || ns.name.toLowerCase().includes(q))
                  .map((ns) => (
                    <tr
                      key={ns.name}
                      onClick={() =>
                        setDetailItem({
                          apiVersion: "v1",
                          kind: "Namespace",
                          name: ns.name,
                          raw: ns as unknown as Record<string, unknown>,
                        })
                      }
                    >
                      <td style={{ fontWeight: 500 }}>{ns.name}</td>
                      <td className={statusColorClass(ns.status)}>{ns.status}</td>
                      <td>{ns.age}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          {activeResource === "events" && (
            <table className="k8s-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Reason</th>
                  <th>Namespace</th>
                  <th>Object</th>
                  <th>Message</th>
                  <th>Count</th>
                  <th>Age</th>
                </tr>
              </thead>
              <tbody>
                {events
                  .filter(
                    (ev) =>
                      !q ||
                      ev.message.toLowerCase().includes(q) ||
                      ev.object.toLowerCase().includes(q) ||
                      ev.reason.toLowerCase().includes(q)
                  )
                  .map((ev, idx) => (
                    <tr key={`${ev.name}-${idx}`}>
                      <td
                        className={
                          ev.eventType === "Warning"
                            ? "status-text-warning"
                            : "status-text-running"
                        }
                      >
                        {ev.eventType}
                      </td>
                      <td style={{ fontWeight: 500 }}>{ev.reason}</td>
                      <td>{ev.namespace}</td>
                      <td className="mono">{ev.object}</td>
                      <td style={{ maxWidth: 420 }} title={ev.message}>
                        {ev.message}
                      </td>
                      <td>{ev.count}</td>
                      <td>{ev.age}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <ResourceDetailDrawer
        onDelete={handleDelete}
        onScale={(kind, namespace, name, replicas) =>
          setScaleTarget({ kind, namespace, name, replicas })
        }
        onRestart={handleRestart}
      />

      {scaleTarget && (
        <ScaleModal
          kind={scaleTarget.kind}
          namespace={scaleTarget.namespace}
          name={scaleTarget.name}
          currentReplicas={scaleTarget.replicas}
          onClose={() => setScaleTarget(null)}
          onConfirm={async (replicas) => {
            await api.scaleWorkload({
              clusterId: activeClusterId,
              kind: scaleTarget.kind,
              namespace: scaleTarget.namespace,
              name: scaleTarget.name,
              replicas,
            });
            addToast("success", `已将 ${scaleTarget.name} 扩缩容至 ${replicas}`);
            triggerRefresh();
          }}
        />
      )}

      {pfTarget && (
        <PortForwardModal
          namespace={pfTarget.namespace}
          podName={pfTarget.podName}
          defaultRemotePort={pfTarget.defaultPort}
          onClose={() => setPfTarget(null)}
          onConfirm={async (remotePort, localPort) => {
            const info = await api.startPortForward({
              clusterId: activeClusterId,
              namespace: pfTarget.namespace,
              podName: pfTarget.podName,
              remotePort,
              localPort,
            });
            addToast(
              "success",
              `端口转发已启动：127.0.0.1:${info.localPort} -> ${info.remotePort}`
            );
          }}
        />
      )}
    </div>
  );
}
