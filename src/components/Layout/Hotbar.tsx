import { Home, LayoutGrid, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { api } from "../../api/tauri";
import { useAppStore } from "../../store/useAppStore";

interface HotbarProps {
  onOpenAddModal: () => void;
}

export function Hotbar({ onOpenAddModal }: HotbarProps) {
  const {
    clusters,
    activeClusterId,
    clusterStatus,
    selectCluster,
    setClusters,
    addToast,
  } = useAppStore();

  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; id: string } | null>(null);

  const handleRemove = async (id: string) => {
    setCtxMenu(null);
    try {
      const next = await api.removeCluster(id);
      setClusters(next);
      if (activeClusterId === id) {
        await selectCluster(null);
      }
      addToast("info", "已从 RustLens 移除该集群");
    } catch (e) {
      addToast("error", String(e));
    }
  };

  return (
    <aside className="hotbar" onClick={() => setCtxMenu(null)}>
      <button
        className={`hotbar-tile neutral ${activeClusterId === null ? "active" : ""}`}
        title="集群目录 (Catalog)"
        onClick={() => selectCluster(null)}
      >
        <Home size={17} />
      </button>

      <button
        className="hotbar-tile neutral"
        title="端口转发管理"
        onClick={() => {
          if (activeClusterId) {
            useAppStore.getState().setActiveResource("port-forwards");
          } else if (clusters[0]) {
            selectCluster(clusters[0].id, "port-forwards");
          }
        }}
      >
        <LayoutGrid size={16} />
      </button>

      <div className="hotbar-divider" />

      <div className="hotbar-scroll">
        {clusters.map((c) => {
          const isActive = c.id === activeClusterId;
          const st = clusterStatus[c.id];
          const badgeColor =
            st === "connected"
              ? "var(--status-success)"
              : st === "error"
                ? "var(--status-error)"
                : "transparent";

          return (
            <button
              key={c.id}
              className={`hotbar-tile ${isActive ? "active" : ""}`}
              style={{ background: c.avatarColor }}
              title={`${c.name}\n${c.server || c.contextName}`}
              onClick={() => selectCluster(c.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                setCtxMenu({ x: e.clientX, y: e.clientY, id: c.id });
              }}
            >
              {c.avatarText}
              {badgeColor !== "transparent" && (
                <span
                  className="hotbar-status-badge"
                  style={{ background: badgeColor }}
                />
              )}
            </button>
          );
        })}
      </div>

      <button
        className="hotbar-tile neutral"
        title="添加 / 扫描本机集群"
        onClick={onOpenAddModal}
      >
        <Plus size={18} />
      </button>

      {ctxMenu && (
        <div
          style={{
            position: "fixed",
            left: ctxMenu.x,
            top: ctxMenu.y,
            background: "var(--bg-surface)",
            border: "1px solid var(--border-strong)",
            borderRadius: 6,
            boxShadow: "var(--shadow-md)",
            padding: 4,
            zIndex: 300,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="nav-item"
            style={{ color: "var(--status-error)" }}
            onClick={() => handleRemove(ctxMenu.id)}
          >
            <Trash2 size={14} />
            <span>移除集群</span>
          </button>
        </div>
      )}
    </aside>
  );
}
