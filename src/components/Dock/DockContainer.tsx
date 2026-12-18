import {
  ChevronDown,
  ChevronUp,
  FileCode2,
  Maximize2,
  Minimize2,
  ScrollText,
  Terminal,
  X,
} from "lucide-react";
import { useRef } from "react";
import { useAppStore } from "../../store/useAppStore";
import { PodLogsTab } from "./PodLogsTab";
import { PodTerminalTab } from "./PodTerminalTab";
import { YamlEditorTab } from "./YamlEditorTab";

export function DockContainer() {
  const {
    dockTabs,
    activeDockTabId,
    dockOpen,
    dockHeight,
    dockMaximized,
    setActiveDockTab,
    closeDockTab,
    setDockOpen,
    setDockHeight,
    toggleDockMaximized,
  } = useAppStore();

  const draggingRef = useRef(false);

  if (dockTabs.length === 0) return null;

  const activeTab = dockTabs.find((t) => t.id === activeDockTabId) || dockTabs[0];

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    draggingRef.current = true;
    const startY = e.clientY;
    const startH = dockHeight;

    const onMove = (ev: MouseEvent) => {
      if (!draggingRef.current) return;
      const delta = startY - ev.clientY;
      setDockHeight(startH + delta);
    };
    const onUp = () => {
      draggingRef.current = false;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const heightStyle = !dockOpen
    ? 34
    : dockMaximized
      ? "calc(100vh - 36px)"
      : dockHeight;

  return (
    <div
      className="dock-wrapper"
      style={{ height: heightStyle, minHeight: dockOpen ? 160 : 34 }}
    >
      {dockOpen && !dockMaximized && (
        <div className="dock-resizer" onMouseDown={handleMouseDown} />
      )}

      <div className="dock-tabs-bar">
        <div className="dock-tabs-list">
          {dockTabs.map((t) => {
            const isActive = t.id === activeTab.id;
            return (
              <div
                key={t.id}
                className={`dock-tab ${isActive ? "active" : ""}`}
                style={{ cursor: "pointer" }}
                onClick={() => setActiveDockTab(t.id)}
              >
                {t.type === "yaml" && <FileCode2 size={13} />}
                {t.type === "logs" && <ScrollText size={13} />}
                {t.type === "exec" && <Terminal size={13} />}
                <span>{t.title}</span>
                <button
                  className="icon-btn"
                  style={{ width: 18, height: 18 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    closeDockTab(t.id);
                  }}
                >
                  <X size={12} />
                </button>
              </div>
            );
          })}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
          <button
            className="icon-btn"
            title={dockMaximized ? "还原高度" : "最大化 Dock"}
            onClick={toggleDockMaximized}
          >
            {dockMaximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
          <button
            className="icon-btn"
            title={dockOpen ? "折叠" : "展开"}
            onClick={() => setDockOpen(!dockOpen)}
          >
            {dockOpen ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </button>
        </div>
      </div>

      {dockOpen && activeTab && (
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
          {activeTab.type === "yaml" && <YamlEditorTab key={activeTab.id} tab={activeTab} />}
          {activeTab.type === "logs" && <PodLogsTab key={activeTab.id} tab={activeTab} />}
          {activeTab.type === "exec" && <PodTerminalTab key={activeTab.id} tab={activeTab} />}
        </div>
      )}
    </div>
  );
}
