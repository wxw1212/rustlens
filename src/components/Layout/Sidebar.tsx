import {
  Activity,
  Box,
  ChevronDown,
  ChevronRight,
  FolderTree,
  HardDrive,
  Layers,
  Network,
  Server,
  Settings2,
} from "lucide-react";
import { useState } from "react";
import { useAppStore } from "../../store/useAppStore";
import type { ResourceKey } from "../../types/k8s";

interface NavGroup {
  id: string;
  label: string;
  icon: React.ReactNode;
  children: { key: ResourceKey; label: string }[];
}

const GROUPS: NavGroup[] = [
  {
    id: "workloads",
    label: "Workloads",
    icon: <Box size={15} />,
    children: [
      { key: "workloads-overview", label: "Overview" },
      { key: "pods", label: "Pods" },
      { key: "deployments", label: "Deployments" },
      { key: "daemonsets", label: "Daemon Sets" },
      { key: "statefulsets", label: "Stateful Sets" },
      { key: "replicasets", label: "Replica Sets" },
      { key: "jobs", label: "Jobs" },
      { key: "cronjobs", label: "Cron Jobs" },
    ],
  },
  {
    id: "config",
    label: "Config",
    icon: <Settings2 size={15} />,
    children: [
      { key: "configmaps", label: "ConfigMaps" },
      { key: "secrets", label: "Secrets" },
    ],
  },
  {
    id: "network",
    label: "Network",
    icon: <Network size={15} />,
    children: [
      { key: "services", label: "Services" },
      { key: "ingresses", label: "Ingresses" },
      { key: "port-forwards", label: "Port Forwarding" },
    ],
  },
  {
    id: "storage",
    label: "Storage",
    icon: <HardDrive size={15} />,
    children: [
      { key: "pvcs", label: "Persistent Volume Claims" },
      { key: "pvs", label: "Persistent Volumes" },
      { key: "storageclasses", label: "Storage Classes" },
    ],
  },
];

export function Sidebar() {
  const { clusters, activeClusterId, activeResource, setActiveResource } = useAppStore();
  const cluster = clusters.find((c) => c.id === activeClusterId);

  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    workloads: true,
    config: false,
    network: false,
    storage: false,
  });

  if (!cluster) return null;

  const toggle = (id: string) =>
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <aside className="sidebar">
      <div className="sidebar-cluster-card">
        <div className="cluster-badge" style={{ background: cluster.avatarColor }}>
          {cluster.avatarText}
        </div>
        <div className="sidebar-cluster-meta">
          <div className="sidebar-cluster-name" title={cluster.name}>
            {cluster.name}
          </div>
          <div className="sidebar-cluster-server" title={cluster.server}>
            {cluster.server || cluster.contextName}
          </div>
        </div>
      </div>

      <nav className="sidebar-nav">
        <button
          className={`nav-item ${activeResource === "cluster-overview" ? "active" : ""}`}
          onClick={() => setActiveResource("cluster-overview")}
        >
          <Layers size={15} />
          <span>Cluster</span>
        </button>

        <button
          className={`nav-item ${activeResource === "nodes" ? "active" : ""}`}
          onClick={() => setActiveResource("nodes")}
        >
          <Server size={15} />
          <span>Nodes</span>
        </button>

        {GROUPS.map((g) => {
          const isOpen = !!expanded[g.id];
          return (
            <div key={g.id}>
              <button className="nav-group-btn" onClick={() => toggle(g.id)}>
                <span className="nav-group-left">
                  {g.icon}
                  <span>{g.label}</span>
                </span>
                {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </button>
              {isOpen && (
                <div className="nav-children">
                  {g.children.map((ch) => (
                    <button
                      key={ch.key}
                      className={`nav-item ${activeResource === ch.key ? "active" : ""}`}
                      onClick={() => setActiveResource(ch.key)}
                    >
                      <span>{ch.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}

        <button
          className={`nav-item ${activeResource === "namespaces" ? "active" : ""}`}
          onClick={() => setActiveResource("namespaces")}
        >
          <FolderTree size={15} />
          <span>Namespaces</span>
        </button>

        <button
          className={`nav-item ${activeResource === "events" ? "active" : ""}`}
          onClick={() => setActiveResource("events")}
        >
          <Activity size={15} />
          <span>Events</span>
        </button>
      </nav>
    </aside>
  );
}
