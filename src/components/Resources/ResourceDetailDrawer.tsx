import { FileCode2, RotateCw, Scaling, ScrollText, Terminal, Trash2, X } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";

interface Props {
  onDelete: (apiVersion: string, kind: string, namespace: string | undefined, name: string) => void;
  onScale?: (kind: string, namespace: string, name: string, current: number) => void;
  onRestart?: (kind: string, namespace: string, name: string) => void;
}

export function ResourceDetailDrawer({ onDelete, onScale, onRestart }: Props) {
  const { activeClusterId, detailItem, setDetailItem, openDockTab } = useAppStore();

  if (!detailItem || !activeClusterId) return null;

  const { apiVersion, kind, namespace, name, raw } = detailItem;
  const isPod = kind === "Pod";
  const isScalable = kind === "Deployment" || kind === "StatefulSet" || kind === "ReplicaSet";
  const isRestartable = kind === "Deployment" || kind === "StatefulSet" || kind === "DaemonSet";

  const containers = isPod && Array.isArray(raw?.containers)
    ? (raw.containers as { name: string; ready: boolean; state: string; image: string; restarts: number }[])
    : [];

  const openYaml = () => {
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

  const openLogs = (container?: string) => {
    if (!namespace) return;
    openDockTab({
      id: `logs:${activeClusterId}:${namespace}:${name}`,
      type: "logs",
      title: `Logs: ${name}`,
      clusterId: activeClusterId,
      namespace,
      podName: name,
      containers: containers.map((c) => c.name),
      initialContainer: container || containers[0]?.name,
    });
  };

  const openExec = (container?: string) => {
    if (!namespace) return;
    openDockTab({
      id: `exec:${activeClusterId}:${namespace}:${name}`,
      type: "exec",
      title: `Shell: ${name}`,
      clusterId: activeClusterId,
      namespace,
      podName: name,
      containers: containers.map((c) => c.name),
      initialContainer: container || containers[0]?.name,
    });
  };

  const entries = raw ? Object.entries(raw).filter(([k]) => k !== "containers" && k !== "images") : [];

  return (
    <div className="detail-drawer">
      <div className="drawer-header">
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{kind}</div>
          <div
            style={{
              fontWeight: 600,
              fontSize: 14,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
            title={name}
          >
            {name}
          </div>
        </div>
        <button className="icon-btn" onClick={() => setDetailItem(null)}>
          <X size={16} />
        </button>
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 6,
          padding: "10px 16px",
          borderBottom: "1px solid var(--border-subtle)",
          background: "var(--bg-surface)",
        }}
      >
        <button className="btn btn-primary" onClick={openYaml}>
          <FileCode2 size={14} />
          <span>编辑 YAML</span>
        </button>

        {isPod && (
          <>
            <button className="btn" onClick={() => openLogs()}>
              <ScrollText size={14} />
              <span>日志</span>
            </button>
            <button className="btn" onClick={() => openExec()}>
              <Terminal size={14} />
              <span>终端</span>
            </button>
          </>
        )}

        {isScalable && namespace && onScale && (
          <button
            className="btn"
            onClick={() => onScale(kind, namespace, name, Number(raw?.desired ?? 1))}
          >
            <Scaling size={14} />
            <span>扩缩容</span>
          </button>
        )}

        {isRestartable && namespace && onRestart && (
          <button className="btn" onClick={() => onRestart(kind, namespace, name)}>
            <RotateCw size={14} />
            <span>重启</span>
          </button>
        )}

        <button
          className="btn btn-danger"
          onClick={() => onDelete(apiVersion, kind, namespace, name)}
        >
          <Trash2 size={14} />
          <span>删除</span>
        </button>
      </div>

      <div className="drawer-body">
        <div>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>基础属性</div>
          {entries.map(([k, v]) => (
            <div className="kv-row" key={k}>
              <span className="kv-key">{k}</span>
              <span className="kv-val mono">{String(v ?? "-")}</span>
            </div>
          ))}
        </div>

        {isPod && containers.length > 0 && (
          <div>
            <div style={{ fontWeight: 600, marginBottom: 8 }}>
              Containers ({containers.length})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {containers.map((c) => (
                <div
                  key={c.name}
                  style={{
                    border: "1px solid var(--border-subtle)",
                    borderRadius: 8,
                    padding: 10,
                    background: "var(--bg-app)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginBottom: 4,
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>{c.name}</span>
                    <span
                      className={
                        c.ready ? "status-text-running" : "status-text-warning"
                      }
                    >
                      {c.state} · restarts {c.restarts}
                    </span>
                  </div>
                  <div
                    className="mono"
                    style={{ fontSize: 11.5, color: "var(--text-muted)", wordBreak: "break-all" }}
                  >
                    {c.image}
                  </div>
                  <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                    <button className="btn" onClick={() => openLogs(c.name)}>
                      <ScrollText size={13} /> Logs
                    </button>
                    <button className="btn" onClick={() => openExec(c.name)}>
                      <Terminal size={13} /> Shell
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
