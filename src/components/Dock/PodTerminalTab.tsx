import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useEffect, useRef, useState } from "react";
import { ExecConnection, openPodExecStream } from "../../api/tauri";
import type { DockTab } from "../../types/k8s";

type ExecTab = Extract<DockTab, { type: "exec" }>;

export function PodTerminalTab({ tab }: { tab: ExecTab }) {
  const [container, setContainer] = useState(tab.initialContainer || tab.containers[0] || "");
  const [shell, setShell] = useState("/bin/sh");
  const [status, setStatus] = useState("正在连接容器终端...");

  const termElRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!termElRef.current) return;

    let active = true;
    let conn: ExecConnection | null = null;

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
      theme: {
        background: "#0f172a",
        foreground: "#e2e8f0",
        cursor: "#38bdf8",
      },
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(termElRef.current);
    fitAddon.fit();

    setStatus("正在连接...");

    (async () => {
      try {
        const c = await openPodExecStream(
          {
            clusterId: tab.clusterId,
            namespace: tab.namespace,
            podName: tab.podName,
            container: container || undefined,
            shell,
            cols: term.cols,
            rows: term.rows,
          },
          (payload) => {
            if (!active) return;
            if (payload.data) {
              term.write(payload.data);
            }
            if (payload.error) {
              term.writeln(`\r\n\x1b[31m[错误] ${payload.error}\x1b[0m`);
              setStatus("已断开");
            } else if (payload.closed) {
              term.writeln("\r\n\x1b[33m[会话已结束]\x1b[0m");
              setStatus("已结束");
            }
          }
        );

        if (!active) {
          c.close();
          return;
        }
        conn = c;
        setStatus(`已连接 (${shell})`);

        term.onData((data) => {
          conn?.write(data);
        });
      } catch (e) {
        if (active) {
          setStatus("连接失败");
          term.writeln(`\x1b[31m无法连接容器终端: ${String(e)}\x1b[0m`);
        }
      }
    })();

    const observer = new ResizeObserver(() => {
      try {
        fitAddon.fit();
        conn?.resize(term.cols, term.rows);
      } catch {
        // ignore resize errors during teardown
      }
    });
    observer.observe(termElRef.current);

    return () => {
      active = false;
      observer.disconnect();
      conn?.close();
      term.dispose();
    };
  }, [tab.clusterId, tab.namespace, tab.podName, container, shell]);

  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <div className="dock-sub-toolbar">
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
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
            value={shell}
            onChange={(e) => setShell(e.target.value)}
          >
            <option value="/bin/sh">/bin/sh</option>
            <option value="/bin/bash">/bin/bash</option>
          </select>
        </div>
        <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{status}</span>
      </div>

      <div
        ref={termElRef}
        style={{
          flex: 1,
          minHeight: 0,
          background: "#0f172a",
          padding: "6px 8px",
          overflow: "hidden",
        }}
      />
    </div>
  );
}
