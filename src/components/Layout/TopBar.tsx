import { ArrowLeft, ArrowRight, Home, Palette, X } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import type { ThemeMode } from "../../types/k8s";

const THEME_OPTIONS: { id: ThemeMode; label: string }[] = [
  { id: "light-blue", label: "淡蓝" },
  { id: "light-teal", label: "清青" },
  { id: "dark", label: "深色" },
];

export function TopBar() {
  const {
    theme,
    setTheme,
    clusters,
    clusterStatus,
    historyIndex,
    history,
    goBack,
    goForward,
    selectCluster,
    workspaceTabs,
    activeTabId,
    switchWorkspaceTab,
    closeWorkspaceTab,
  } = useAppStore();

  return (
    <header className="topbar">
      <div className="topbar-left" style={{ flex: 1, minWidth: 0 }}>
        <button
          className="icon-btn"
          title="集群目录 (Catalog)"
          onClick={() => selectCluster(null)}
        >
          <Home size={15} />
        </button>
        <button
          className="icon-btn"
          title="后退"
          disabled={historyIndex <= 0}
          onClick={goBack}
        >
          <ArrowLeft size={15} />
        </button>
        <button
          className="icon-btn"
          title="前进"
          disabled={historyIndex >= history.length - 1}
          onClick={goForward}
        >
          <ArrowRight size={15} />
        </button>

        <div className="brand-title">
          <img
            src="/favicon.svg"
            alt="RustLens"
            style={{ width: 18, height: 18, borderRadius: 4, display: "block" }}
          />
          <span>RustLens</span>
        </div>

        {workspaceTabs.length > 0 && (
          <div className="workspace-tabs">
            {workspaceTabs.map((tab) => {
              const cluster = clusters.find((c) => c.id === tab.clusterId);
              const st = clusterStatus[tab.clusterId] || "idle";
              const dotColor =
                st === "connected"
                  ? "var(--status-success)"
                  : st === "connecting"
                    ? "var(--status-warning)"
                    : st === "error"
                      ? "var(--status-error)"
                      : "var(--text-muted)";
              const isActive = tab.id === activeTabId;

              return (
                <div
                  key={tab.id}
                  className={`workspace-tab ${isActive ? "active" : ""}`}
                  onClick={() => switchWorkspaceTab(tab.id)}
                  title={`${cluster?.name || tab.clusterId}${cluster?.version ? ` (${cluster.version})` : ""}`}
                >
                  <span className="status-pill-dot" style={{ background: dotColor }} />
                  <span className="workspace-tab-title">
                    {cluster?.name || "Cluster"}
                  </span>
                  <button
                    className="icon-btn"
                    style={{ width: 16, height: 16 }}
                    title="关闭页签"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeWorkspaceTab(tab.id);
                    }}
                  >
                    <X size={11} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="topbar-right">
        <div className="theme-switcher" title="切换界面主题">
          <Palette size={13} style={{ margin: "0 4px 0 6px", color: "var(--text-muted)" }} />
          {THEME_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              className={`theme-chip ${theme === opt.id ? "active" : ""}`}
              onClick={() => setTheme(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}
