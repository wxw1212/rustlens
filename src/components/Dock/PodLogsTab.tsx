import { Download, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { openPodLogStream } from "../../api/tauri";
import { useAppStore } from "../../store/useAppStore";
import type { DockTab } from "../../types/k8s";

type LogsTab = Extract<DockTab, { type: "logs" }>;

export function PodLogsTab({ tab }: { tab: LogsTab }) {
  const { addToast } = useAppStore();
  const [container, setContainer] = useState(tab.initialContainer || tab.containers[0] || "");
  const [tailLines, setTailLines] = useState(500);
  const [timestamps, setTimestamps] = useState(false);
  const [previous, setPrevious] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [filter, setFilter] = useState("");
  const [lines, setLines] = useState<string[]>([]);
  const [status, setStatus] = useState("连接中...");

  const logBoxRef = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    let active = true;
    let cleanup: (() => void) | null = null;

    setLines([]);
    setStatus("拉取日志流中...");

    (async () => {
      try {
        const stop = await openPodLogStream(
          {
            clusterId: tab.clusterId,
            namespace: tab.namespace,
            podName: tab.podName,
            container: container || undefined,
            tailLines,
            timestamps,
            previous,
          },
          (payload) => {
            if (!active) return;
            if (payload.chunk) {
              setLines((prev) => {
                const next = [...prev, payload.chunk];
                return next.length > 5000 ? next.slice(-5000) : next;
              });
            }
            if (payload.error) {
              setStatus(`异常: ${payload.error}`);
            } else if (payload.done) {
              setStatus("日志流已结束");
            }
          }
        );
        if (!active) {
          stop();
          return;
        }
        cleanup = stop;
        setStatus("实时流连接中");
      } catch (e) {
        if (active) {
          setStatus(`错误: ${String(e)}`);
          addToast("error", `打开日志失败: ${String(e)}`);
        }
      }
    })();

    return () => {
      active = false;
      if (cleanup) cleanup();
    };
  }, [tab.clusterId, tab.namespace, tab.podName, container, tailLines, timestamps, previous, addToast]);

  const displayedText = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return lines.join("");
    return lines.filter((l) => l.toLowerCase().includes(q)).join("");
  }, [lines, filter]);

  useEffect(() => {
    if (autoScroll && logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [displayedText, autoScroll]);

  const handleDownload = () => {
    const blob = new Blob([displayedText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${tab.podName}-${container || "pod"}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <div className="dock-sub-toolbar">
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {tab.containers.length > 0 && (
            <select
              className="select-control"
              value={container}
              onChange={(e) => setContainer(e.target.value)}
            >
              {tab.containers.map((c) => (
                <option key={c} value={c}>
                  Container: {c}
                </option>
              ))}
            </select>
          )}

          <select
            className="select-control"
            value={tailLines}
            onChange={(e) => setTailLines(Number(e.target.value))}
          >
            <option value={100}>Tail 100</option>
            <option value={500}>Tail 500</option>
            <option value={2000}>Tail 2000</option>
          </select>

          <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <input
              type="checkbox"
              checked={timestamps}
              onChange={(e) => setTimestamps(e.target.checked)}
            />
            <span>Timestamps</span>
          </label>

          <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <input
              type="checkbox"
              checked={previous}
              onChange={(e) => setPrevious(e.target.checked)}
            />
            <span>Previous</span>
          </label>

          <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
            />
            <span>自动滚动</span>
          </label>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{status}</span>
          <div className="search-box">
            <Search size={13} />
            <input
              className="input-control"
              style={{ width: 150, height: 26 }}
              placeholder="过滤日志..."
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
          <button className="icon-btn" title="清空" onClick={() => setLines([])}>
            <Trash2 size={14} />
          </button>
          <button className="icon-btn" title="导出日志" onClick={handleDownload}>
            <Download size={14} />
          </button>
        </div>
      </div>

      <pre
        ref={logBoxRef}
        className="mono"
        style={{
          flex: 1,
          margin: 0,
          padding: "10px 14px",
          overflow: "auto",
          background: "#0f172a",
          color: "#e2e8f0",
          fontSize: 12,
          lineHeight: 1.5,
          whiteSpace: "pre-wrap",
          wordBreak: "break-all",
        }}
      >
        {displayedText || "等待日志输出..."}
      </pre>
    </div>
  );
}
