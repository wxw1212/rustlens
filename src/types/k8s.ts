export type ThemeMode = "light-blue" | "light-teal" | "dark";

export interface ClusterConfig {
  id: string;
  name: string;
  contextName: string;
  kubeconfigPath: string;
  server: string;
  source: string;
  avatarText: string;
  avatarColor: string;
  defaultNamespace?: string | null;
  pinned: boolean;
  version?: string | null;
  distribution?: string | null;
}

export interface DiscoveredCluster {
  name: string;
  contextName: string;
  kubeconfigPath: string;
  server: string;
  source: string;
  version?: string | null;
  distribution?: string | null;
  alreadyImported: boolean;
}

export interface ClusterConnectionResult {
  connected: boolean;
  version: string;
  nodeCount: number;
  server: string;
}

export interface ContainerStatusDto {
  name: string;
  ready: boolean;
  state: string;
  reason?: string | null;
  restarts: number;
  image: string;
}

export interface PodSummaryDto {
  name: string;
  namespace: string;
  containers: ContainerStatusDto[];
  ports: string;
  cpuDisplay: string;
  memoryDisplay: string;
  restarts: number;
  controlledByKind: string;
  controlledByName: string;
  age: string;
  createdAt: string;
  status: string;
  nodeName: string;
  podIp: string;
}

export interface WorkloadSummaryDto {
  kind: string;
  apiVersion: string;
  name: string;
  namespace: string;
  ready: string;
  desired: number;
  available: number;
  age: string;
  status: string;
  images: string[];
  extra: string;
}

export interface NodeSummaryDto {
  name: string;
  roles: string;
  status: string;
  version: string;
  cpuCapacity: string;
  memoryCapacity: string;
  internalIp: string;
  osImage: string;
  age: string;
}

export interface ServiceSummaryDto {
  name: string;
  namespace: string;
  serviceType: string;
  clusterIp: string;
  externalIp: string;
  ports: string;
  age: string;
}

export interface IngressSummaryDto {
  name: string;
  namespace: string;
  className: string;
  hosts: string;
  address: string;
  age: string;
}

export interface ConfigMapSummaryDto {
  name: string;
  namespace: string;
  keysCount: number;
  keysPreview: string;
  age: string;
}

export interface SecretSummaryDto {
  name: string;
  namespace: string;
  secretType: string;
  keysCount: number;
  age: string;
}

export interface PvcSummaryDto {
  name: string;
  namespace: string;
  status: string;
  volume: string;
  capacity: string;
  accessModes: string;
  storageClass: string;
  age: string;
}

export interface PvSummaryDto {
  name: string;
  capacity: string;
  accessModes: string;
  reclaimPolicy: string;
  status: string;
  claim: string;
  storageClass: string;
  age: string;
}

export interface StorageClassSummaryDto {
  name: string;
  provisioner: string;
  reclaimPolicy: string;
  volumeBindingMode: string;
  isDefault: boolean;
  age: string;
}

export interface NamespaceSummaryDto {
  name: string;
  status: string;
  age: string;
}

export interface EventSummaryDto {
  name: string;
  namespace: string;
  eventType: string;
  reason: string;
  object: string;
  message: string;
  count: number;
  age: string;
}

export interface ClusterOverviewDto {
  nodeTotal: number;
  nodeReady: number;
  podTotal: number;
  podRunning: number;
  podPending: number;
  podFailed: number;
  deploymentTotal: number;
  deploymentReady: number;
  cpuCapacityCores: number;
  memoryCapacityGi: number;
  warningEvents: EventSummaryDto[];
}

export interface ResourceYamlDto {
  yaml: string;
  resourceVersion?: string | null;
}

export interface PortForwardInfo {
  id: string;
  clusterId: string;
  namespace: string;
  podName: string;
  localPort: number;
  remotePort: number;
}

export type ResourceKey =
  | "cluster-overview"
  | "nodes"
  | "workloads-overview"
  | "pods"
  | "deployments"
  | "daemonsets"
  | "statefulsets"
  | "replicasets"
  | "jobs"
  | "cronjobs"
  | "configmaps"
  | "secrets"
  | "services"
  | "ingresses"
  | "port-forwards"
  | "pvcs"
  | "pvs"
  | "storageclasses"
  | "namespaces"
  | "events";

export interface SelectedResourceRef {
  apiVersion: string;
  kind: string;
  namespace?: string;
  name: string;
  raw?: Record<string, unknown>;
}

export type DockTab =
  | {
      id: string;
      type: "yaml";
      title: string;
      clusterId: string;
      apiVersion: string;
      kind: string;
      namespace?: string;
      name: string;
    }
  | {
      id: string;
      type: "logs";
      title: string;
      clusterId: string;
      namespace: string;
      podName: string;
      containers: string[];
      initialContainer?: string;
    }
  | {
      id: string;
      type: "exec";
      title: string;
      clusterId: string;
      namespace: string;
      podName: string;
      containers: string[];
      initialContainer?: string;
    };
