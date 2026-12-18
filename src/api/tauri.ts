import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  ClusterConfig,
  ClusterConnectionResult,
  ClusterOverviewDto,
  ConfigMapSummaryDto,
  DiscoveredCluster,
  EventSummaryDto,
  IngressSummaryDto,
  NamespaceSummaryDto,
  NodeSummaryDto,
  PodSummaryDto,
  PortForwardInfo,
  PvSummaryDto,
  PvcSummaryDto,
  ResourceYamlDto,
  SecretSummaryDto,
  ServiceSummaryDto,
  StorageClassSummaryDto,
  WorkloadSummaryDto,
} from "../types/k8s";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function webFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `HTTP ${res.status}`);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") {
      sp.set(k, String(v));
    }
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

function wsUrl(path: string, params: Record<string, string | number | boolean | undefined | null>): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${path}${qs(params)}`;
}

export const api = {
  listClusters: () =>
    isTauriRuntime()
      ? invoke<ClusterConfig[]>("list_clusters")
      : webFetch<ClusterConfig[]>("/api/clusters"),

  discoverExternalClusters: () =>
    isTauriRuntime()
      ? invoke<DiscoveredCluster[]>("discover_external_clusters")
      : webFetch<DiscoveredCluster[]>("/api/clusters/discover"),

  importClusters: (entries: Omit<DiscoveredCluster, "alreadyImported">[]) =>
    isTauriRuntime()
      ? invoke<ClusterConfig[]>("import_clusters", { entries })
      : webFetch<ClusterConfig[]>("/api/clusters/import", {
          method: "POST",
          body: JSON.stringify(entries),
        }),

  addKubeconfigFile: (path: string) =>
    isTauriRuntime()
      ? invoke<ClusterConfig[]>("add_kubeconfig_file", { path })
      : webFetch<ClusterConfig[]>("/api/clusters/file", {
          method: "POST",
          body: JSON.stringify({ path }),
        }),

  addKubeconfigYaml: (name: string | null, yamlContent: string) =>
    isTauriRuntime()
      ? invoke<ClusterConfig[]>("add_kubeconfig_yaml", { name, yamlContent })
      : webFetch<ClusterConfig[]>("/api/clusters/yaml", {
          method: "POST",
          body: JSON.stringify({ name, yamlContent }),
        }),

  updateCluster: (
    id: string,
    payload: { name?: string; defaultNamespace?: string; pinned?: boolean }
  ) =>
    isTauriRuntime()
      ? invoke<ClusterConfig[]>("update_cluster", { id, ...payload })
      : webFetch<ClusterConfig[]>(`/api/clusters/${encodeURIComponent(id)}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        }),

  removeCluster: (id: string) =>
    isTauriRuntime()
      ? invoke<ClusterConfig[]>("remove_cluster", { id })
      : webFetch<ClusterConfig[]>(`/api/clusters/${encodeURIComponent(id)}`, {
          method: "DELETE",
        }),

  testClusterConnection: (clusterId: string) =>
    isTauriRuntime()
      ? invoke<ClusterConnectionResult>("test_cluster_connection", { clusterId })
      : webFetch<ClusterConnectionResult>(`/api/clusters/${encodeURIComponent(clusterId)}/test`, {
          method: "POST",
        }),

  disconnectCluster: (clusterId: string) =>
    isTauriRuntime()
      ? invoke<void>("disconnect_cluster", { clusterId })
      : webFetch<void>(`/api/clusters/${encodeURIComponent(clusterId)}/disconnect`, {
          method: "POST",
        }),

  getClusterOverview: (clusterId: string) =>
    isTauriRuntime()
      ? invoke<ClusterOverviewDto>("get_cluster_overview", { clusterId })
      : webFetch<ClusterOverviewDto>(`/api/clusters/${encodeURIComponent(clusterId)}/overview`),

  listNamespaces: (clusterId: string) =>
    isTauriRuntime()
      ? invoke<NamespaceSummaryDto[]>("list_namespaces", { clusterId })
      : webFetch<NamespaceSummaryDto[]>(`/api/clusters/${encodeURIComponent(clusterId)}/namespaces`),

  listNodes: (clusterId: string) =>
    isTauriRuntime()
      ? invoke<NodeSummaryDto[]>("list_nodes", { clusterId })
      : webFetch<NodeSummaryDto[]>(`/api/clusters/${encodeURIComponent(clusterId)}/nodes`),

  listPods: (clusterId: string, namespace?: string) =>
    isTauriRuntime()
      ? invoke<PodSummaryDto[]>("list_pods", { clusterId, namespace })
      : webFetch<PodSummaryDto[]>(
          `/api/clusters/${encodeURIComponent(clusterId)}/pods${qs({ namespace })}`
        ),

  listWorkloads: (clusterId: string, kind: string, namespace?: string) =>
    isTauriRuntime()
      ? invoke<WorkloadSummaryDto[]>("list_workloads", { clusterId, kind, namespace })
      : webFetch<WorkloadSummaryDto[]>(
          `/api/clusters/${encodeURIComponent(clusterId)}/workloads/${encodeURIComponent(kind)}${qs({ namespace })}`
        ),

  listServices: (clusterId: string, namespace?: string) =>
    isTauriRuntime()
      ? invoke<ServiceSummaryDto[]>("list_services", { clusterId, namespace })
      : webFetch<ServiceSummaryDto[]>(
          `/api/clusters/${encodeURIComponent(clusterId)}/services${qs({ namespace })}`
        ),

  listIngresses: (clusterId: string, namespace?: string) =>
    isTauriRuntime()
      ? invoke<IngressSummaryDto[]>("list_ingresses", { clusterId, namespace })
      : webFetch<IngressSummaryDto[]>(
          `/api/clusters/${encodeURIComponent(clusterId)}/ingresses${qs({ namespace })}`
        ),

  listConfigMaps: (clusterId: string, namespace?: string) =>
    isTauriRuntime()
      ? invoke<ConfigMapSummaryDto[]>("list_configmaps", { clusterId, namespace })
      : webFetch<ConfigMapSummaryDto[]>(
          `/api/clusters/${encodeURIComponent(clusterId)}/configmaps${qs({ namespace })}`
        ),

  listSecrets: (clusterId: string, namespace?: string) =>
    isTauriRuntime()
      ? invoke<SecretSummaryDto[]>("list_secrets", { clusterId, namespace })
      : webFetch<SecretSummaryDto[]>(
          `/api/clusters/${encodeURIComponent(clusterId)}/secrets${qs({ namespace })}`
        ),

  listPvcs: (clusterId: string, namespace?: string) =>
    isTauriRuntime()
      ? invoke<PvcSummaryDto[]>("list_pvcs", { clusterId, namespace })
      : webFetch<PvcSummaryDto[]>(
          `/api/clusters/${encodeURIComponent(clusterId)}/pvcs${qs({ namespace })}`
        ),

  listPvs: (clusterId: string) =>
    isTauriRuntime()
      ? invoke<PvSummaryDto[]>("list_pvs", { clusterId })
      : webFetch<PvSummaryDto[]>(`/api/clusters/${encodeURIComponent(clusterId)}/pvs`),

  listStorageClasses: (clusterId: string) =>
    isTauriRuntime()
      ? invoke<StorageClassSummaryDto[]>("list_storageclasses", { clusterId })
      : webFetch<StorageClassSummaryDto[]>(
          `/api/clusters/${encodeURIComponent(clusterId)}/storageclasses`
        ),

  listEvents: (clusterId: string, namespace?: string) =>
    isTauriRuntime()
      ? invoke<EventSummaryDto[]>("list_events", { clusterId, namespace })
      : webFetch<EventSummaryDto[]>(
          `/api/clusters/${encodeURIComponent(clusterId)}/events${qs({ namespace })}`
        ),

  getResourceYaml: (params: {
    clusterId: string;
    apiVersion: string;
    kind: string;
    namespace?: string;
    name: string;
    includeManagedFields: boolean;
    sortKeys: boolean;
  }) =>
    isTauriRuntime()
      ? invoke<ResourceYamlDto>("get_resource_yaml", params)
      : webFetch<ResourceYamlDto>(
          `/api/clusters/${encodeURIComponent(params.clusterId)}/yaml${qs({
            apiVersion: params.apiVersion,
            kind: params.kind,
            namespace: params.namespace,
            name: params.name,
            includeManagedFields: params.includeManagedFields,
            sortKeys: params.sortKeys,
          })}`
        ),

  applyResourceYaml: (params: {
    clusterId: string;
    apiVersion: string;
    kind: string;
    namespace?: string;
    name: string;
    yamlContent: string;
  }) =>
    isTauriRuntime()
      ? invoke<string>("apply_resource_yaml", params)
      : webFetch<string>(`/api/clusters/${encodeURIComponent(params.clusterId)}/yaml`, {
          method: "PUT",
          body: JSON.stringify(params),
        }),

  deleteResource: (params: {
    clusterId: string;
    apiVersion: string;
    kind: string;
    namespace?: string;
    name: string;
  }) =>
    isTauriRuntime()
      ? invoke<void>("delete_resource", params)
      : webFetch<void>(
          `/api/clusters/${encodeURIComponent(params.clusterId)}/resource${qs({
            apiVersion: params.apiVersion,
            kind: params.kind,
            namespace: params.namespace,
            name: params.name,
          })}`,
          { method: "DELETE" }
        ),

  scaleWorkload: (params: {
    clusterId: string;
    kind: string;
    namespace: string;
    name: string;
    replicas: number;
  }) =>
    isTauriRuntime()
      ? invoke<void>("scale_workload", params)
      : webFetch<void>(`/api/clusters/${encodeURIComponent(params.clusterId)}/scale`, {
          method: "POST",
          body: JSON.stringify(params),
        }),

  restartWorkload: (params: {
    clusterId: string;
    kind: string;
    namespace: string;
    name: string;
  }) =>
    isTauriRuntime()
      ? invoke<void>("restart_workload", params)
      : webFetch<void>(`/api/clusters/${encodeURIComponent(params.clusterId)}/restart`, {
          method: "POST",
          body: JSON.stringify(params),
        }),

  startPortForward: (params: {
    clusterId: string;
    namespace: string;
    podName: string;
    remotePort: number;
    localPort: number;
  }) =>
    isTauriRuntime()
      ? invoke<PortForwardInfo>("start_port_forward", params)
      : webFetch<PortForwardInfo>("/api/port-forwards", {
          method: "POST",
          body: JSON.stringify(params),
        }),

  listPortForwards: (clusterId?: string) =>
    isTauriRuntime()
      ? invoke<PortForwardInfo[]>("list_port_forwards", { clusterId })
      : webFetch<PortForwardInfo[]>(`/api/port-forwards${qs({ clusterId })}`),

  stopPortForward: (id: string) =>
    isTauriRuntime()
      ? invoke<void>("stop_port_forward", { id })
      : webFetch<void>(`/api/port-forwards/${encodeURIComponent(id)}`, {
          method: "DELETE",
        }),
};

export interface LogStreamPayload {
  chunk: string;
  done: boolean;
  error?: string | null;
}

export async function openPodLogStream(
  params: {
    clusterId: string;
    namespace: string;
    podName: string;
    container?: string;
    tailLines?: number;
    timestamps: boolean;
    previous: boolean;
  },
  onPayload: (payload: LogStreamPayload) => void
): Promise<() => void> {
  if (isTauriRuntime()) {
    const sid = await invoke<string>("start_pod_logs", params);
    const unlisten = await listen<LogStreamPayload>(`pod-log://${sid}`, (ev) => {
      onPayload(ev.payload);
    });
    return () => {
      unlisten();
      invoke("stop_pod_logs", { sessionId: sid }).catch(() => {});
    };
  }

  const ws = new WebSocket(wsUrl("/ws/logs", params));
  ws.onmessage = (ev) => {
    try {
      onPayload(JSON.parse(String(ev.data)) as LogStreamPayload);
    } catch {
      // ignore malformed frames
    }
  };
  ws.onerror = () => {
    onPayload({ chunk: "", done: true, error: "WebSocket 日志连接失败" });
  };
  return () => {
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      ws.close();
    }
  };
}

export interface ExecStreamPayload {
  data: string;
  closed: boolean;
  error?: string | null;
}

export interface ExecConnection {
  write: (data: string) => void;
  resize: (cols: number, rows: number) => void;
  close: () => void;
}

export async function openPodExecStream(
  params: {
    clusterId: string;
    namespace: string;
    podName: string;
    container?: string;
    shell?: string;
    cols?: number;
    rows?: number;
  },
  onPayload: (payload: ExecStreamPayload) => void
): Promise<ExecConnection> {
  if (isTauriRuntime()) {
    const sid = await invoke<string>("start_pod_exec", params);
    const unlisten = await listen<ExecStreamPayload>(`pod-exec://${sid}`, (ev) => {
      onPayload(ev.payload);
    });
    return {
      write: (data: string) => {
        invoke("exec_write", { sessionId: sid, data }).catch(() => {});
      },
      resize: (cols: number, rows: number) => {
        invoke("exec_resize", { sessionId: sid, cols, rows }).catch(() => {});
      },
      close: () => {
        unlisten();
        invoke("stop_pod_exec", { sessionId: sid }).catch(() => {});
      },
    };
  }

  const ws = new WebSocket(wsUrl("/ws/exec", params));
  ws.onmessage = (ev) => {
    try {
      onPayload(JSON.parse(String(ev.data)) as ExecStreamPayload);
    } catch {
      // ignore malformed frames
    }
  };
  ws.onerror = () => {
    onPayload({ data: "", closed: true, error: "WebSocket 终端连接失败" });
  };
  return {
    write: (data: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "input", data }));
      }
    },
    resize: (cols: number, rows: number) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "resize", cols, rows }));
      }
    },
    close: () => {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close();
      }
    },
  };
}
