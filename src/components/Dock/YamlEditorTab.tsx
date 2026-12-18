import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { yaml } from "@codemirror/lang-yaml";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { searchKeymap } from "@codemirror/search";
import { EditorState } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api/tauri";
import { useAppStore } from "../../store/useAppStore";
import type { DockTab } from "../../types/k8s";

type YamlTab = Extract<DockTab, { type: "yaml" }>;

const lightYamlHighlight = HighlightStyle.define([
  { tag: tags.propertyName, color: "#1d6fd8" },
  { tag: tags.string, color: "#0f766e" },
  { tag: tags.number, color: "#b45309" },
  { tag: tags.bool, color: "#7c3aed" },
  { tag: tags.null, color: "#64748b" },
  { tag: tags.comment, color: "#94a3b8", fontStyle: "italic" },
]);

export function YamlEditorTab({ tab }: { tab: YamlTab }) {
  const { theme, closeDockTab, triggerRefresh, addToast } = useAppStore();
  const [sortKeys, setSortKeys] = useState(false);
  const [managedFields, setManagedFields] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [content, setContent] = useState("");

  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);

  const loadYaml = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getResourceYaml({
        clusterId: tab.clusterId,
        apiVersion: tab.apiVersion,
        kind: tab.kind,
        namespace: tab.namespace,
        name: tab.name,
        includeManagedFields: managedFields,
        sortKeys,
      });
      setContent(res.yaml);
    } catch (e) {
      addToast("error", `读取 YAML 失败: ${String(e)}`);
    } finally {
      setLoading(false);
    }
  }, [tab.clusterId, tab.apiVersion, tab.kind, tab.namespace, tab.name, managedFields, sortKeys, addToast]);

  useEffect(() => {
    loadYaml();
  }, [loadYaml]);

  useEffect(() => {
    if (!containerRef.current || loading) return;

    viewRef.current?.destroy();

    const extensions = [
      lineNumbers(),
      history(),
      yaml(),
      keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
      EditorView.lineWrapping,
      EditorView.theme({
        "&": { height: "100%", fontSize: "12.5px" },
        ".cm-scroller": {
          fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
          overflow: "auto",
        },
      }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          setContent(update.state.doc.toString());
        }
      }),
      theme === "dark" ? oneDark : syntaxHighlighting(lightYamlHighlight),
    ];

    const state = EditorState.create({
      doc: content,
      extensions,
    });

    const view = new EditorView({
      state,
      parent: containerRef.current,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Re-create editor only when loading completes or theme changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, theme]);

  const handleSave = async (closeAfter: boolean) => {
    setSaving(true);
    try {
      const latestText = viewRef.current?.state.doc.toString() ?? content;
      const updated = await api.applyResourceYaml({
        clusterId: tab.clusterId,
        apiVersion: tab.apiVersion,
        kind: tab.kind,
        namespace: tab.namespace,
        name: tab.name,
        yamlContent: latestText,
      });
      setContent(updated);
      addToast("success", `已保存 ${tab.kind} ${tab.name}`);
      triggerRefresh();
      if (closeAfter) {
        closeDockTab(tab.id);
      }
    } catch (e) {
      addToast("error", `保存 YAML 失败: ${String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <div className="dock-sub-toolbar">
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ color: "var(--text-muted)" }}>Kind:</span>
          <span className="pill-badge">{tab.kind}</span>
          <span style={{ color: "var(--text-muted)" }}>Name:</span>
          <span className="pill-badge mono">{tab.name}</span>
          {tab.namespace && (
            <>
              <span style={{ color: "var(--text-muted)" }}>Namespace:</span>
              <span className="pill-badge">{tab.namespace}</span>
            </>
          )}
          <label style={{ display: "inline-flex", alignItems: "center", gap: 4, marginLeft: 8 }}>
            <input
              type="checkbox"
              checked={sortKeys}
              onChange={(e) => setSortKeys(e.target.checked)}
            />
            <span>Sort</span>
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <input
              type="checkbox"
              checked={managedFields}
              onChange={(e) => setManagedFields(e.target.checked)}
            />
            <span>Managed Fields</span>
          </label>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button className="btn" onClick={() => closeDockTab(tab.id)}>
            Cancel
          </button>
          <button className="btn" disabled={saving || loading} onClick={() => handleSave(false)}>
            Save
          </button>
          <button
            className="btn btn-primary"
            disabled={saving || loading}
            onClick={() => handleSave(true)}
          >
            Save &amp; Close
          </button>
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 0, position: "relative" }}>
        {loading ? (
          <div style={{ padding: 16, color: "var(--text-muted)" }}>正在加载 YAML...</div>
        ) : (
          <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
        )}
      </div>
    </div>
  );
}
