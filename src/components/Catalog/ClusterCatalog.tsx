import {
  Check,
  FilePlus2,
  FolderSearch,
  PlugZap,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { api, isTauriRuntime } from "../../api/tauri";
import { useAppStore } from "../../store/useAppStore";
import type { DiscoveredCluster } from "../../types/k8s";

interface CatalogProps {
  addModalOpen: boolean;
  setAddModalOpen: (open: boolean) => void;
}

export function ClusterCatalog({ addModalOpen, setAddModalOpen }: CatalogProps) {
  const { clusters, clusterStatus, selectCluster, setClusters, addToast } = useAppStore();

  const [discoverModalOpen, setDiscoverModalOpen] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [discovered, setDiscovered] = useState<DiscoveredCluster[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<Record<string, boolean>>({});

  const [pasteName, setPasteName] = useState("");
  const [pasteYaml, setPasteYaml] = useState("");
  const [importing, setImporting] = useState(false);

  const keyOf = (d: DiscoveredCluster) => `${d.kubeconfigPath}::${d.contextName}`;

  const handleScanLocal = async () => {
    setDiscoverModalOpen(true);
    setDiscovering(true);
    try {
      const list = await api.discoverExternalClusters();
      setDiscovered(list);
      const nextSel: Record<string, boolean> = {};
      list.forEach((d) => {
        if (!d.alreadyImported) nextSel[keyOf(d)] = true;
      });
      setSelectedKeys(nextSel);
    } catch (e) {
      addToast("error", `扫描本机集群失败: ${String(e)}`);
    } finally {
      setDiscovering(false);
    }
  };

  const handleImportSelected = async () => {
    const chosen = discovered.filter(
      (d) => !d.alreadyImported && selectedKeys[keyOf(d)]
    );
    if (chosen.length === 0) {
      setDiscoverModalOpen(false);
      return;
    }
    setImporting(true);
    try {
      const updated = await api.importClusters(
        chosen.map(({ alreadyImported: _, ...rest }) => rest)
      );
      setClusters(updated);
      setDiscoverModalOpen(false);
      addToast("success", `成功导入 ${chosen.length} 个集群`);
    } catch (e) {
      addToast("error", `导入失败: ${String(e)}`);
    } finally {
      setImporting(false);
    }
  };

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handlePickFile = async () => {
    if (!isTauriRuntime()) {
      fileInputRef.current?.click();
      return;
    }
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const selected = await open({
        multiple: false,
        title: "选择 kubeconfig 配置文件",
        filters: [{ name: "Kubeconfig", extensions: ["yml", "yaml", "conf", "config", "txt"] }],
      });
      if (!selected || Array.isArray(selected)) return;
      const updated = await api.addKubeconfigFile(selected);
      setClusters(updated);
      setAddModalOpen(false);
      addToast("success", "已导入 kubeconfig 文件");
    } catch (e) {
      addToast("error", `导入文件失败: ${String(e)}`);
    }
  };

  const handleWebFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const content = await file.text();
      const updated = await api.addKubeconfigYaml(file.name.replace(/\.(ya?ml|conf|config|txt)$/i, ""), content);
      setClusters(updated);
      setAddModalOpen(false);
      addToast("success", `已导入文件 ${file.name}`);
    } catch (err) {
      addToast("error", `导入文件失败: ${String(err)}`);
    }
  };

  const handlePasteSubmit = async () => {
    if (!pasteYaml.trim()) {
      addToast("error", "请粘贴 kubeconfig YAML 内容");
      return;
    }
    setImporting(true);
    try {
      const updated = await api.addKubeconfigYaml(pasteName.trim() || null, pasteYaml);
      setClusters(updated);
      setPasteName("");
      setPasteYaml("");
      setAddModalOpen(false);
      addToast("success", "已添加集群配置");
    } catch (e) {
      addToast("error", `解析 YAML 失败: ${String(e)}`);
    } finally {
      setImporting(false);
    }
  };

  const handleRemove = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      const next = await api.removeCluster(id);
      setClusters(next);
      addToast("info", "已移除集群");
    } catch (err) {
      addToast("error", String(err));
    }
  };

  return (
    <div className="catalog-page">
      <div className="catalog-header">
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>集群目录 (Clusters)</h2>
          <div style={{ color: "var(--text-muted)", marginTop: 4, fontSize: 12.5 }}>
            轻量级 Rust + kube-rs 驱动 · 支持一键同步 Freelens / Lens / ~/.kube/config
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-primary" onClick={handleScanLocal}>
            <FolderSearch size={15} />
            <span>扫描本机集群</span>
          </button>
          <button className="btn" onClick={() => setAddModalOpen(true)}>
            <Plus size={15} />
            <span>手动导入</span>
          </button>
        </div>
      </div>

      {clusters.length === 0 ? (
        <div
          style={{
            background: "var(--bg-surface)",
            border: "1px dashed var(--border-strong)",
            borderRadius: 12,
            padding: "48px 24px",
            textAlign: "center",
          }}
        >
          <PlugZap size={38} style={{ color: "var(--accent)", marginBottom: 12 }} />
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>
            尚未导入 Kubernetes 集群
          </div>
          <div style={{ color: "var(--text-muted)", marginBottom: 18 }}>
            可自动扫描本机 Freelens、Lens 或 ~/.kube/config，也可以直接导入 kubeconfig 文件
          </div>
          <div style={{ display: "flex", justifyContent: "center", gap: 10 }}>
            <button className="btn btn-primary" onClick={handleScanLocal}>
              <FolderSearch size={15} />
              <span>立即扫描本机集群</span>
            </button>
            <button className="btn" onClick={() => setAddModalOpen(true)}>
              <FilePlus2 size={15} />
              <span>导入文件 / YAML</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="catalog-grid">
          {clusters.map((c) => {
            const st = clusterStatus[c.id] || "idle";
            return (
              <div
                key={c.id}
                className="cluster-card"
                style={{ cursor: "pointer" }}
                onClick={() => selectCluster(c.id, "pods")}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div className="cluster-badge" style={{ background: c.avatarColor }}>
                    {c.avatarText}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 14,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {c.name}
                    </div>
                    <div
                      className="mono"
                      style={{
                        fontSize: 11.5,
                        color: "var(--text-muted)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {c.server || c.contextName}
                    </div>
                  </div>
                  <button
                    className="icon-btn"
                    title="移除集群"
                    onClick={(e) => handleRemove(e, c.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    fontSize: 11.5,
                    color: "var(--text-secondary)",
                  }}
                >
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <span className="pill-badge">{c.source}</span>
                    {c.version && <span className="pill-badge">{c.version}</span>}
                    {c.distribution && <span className="pill-badge">{c.distribution}</span>}
                  </div>
                  <span
                    style={{
                      color:
                        st === "connected"
                          ? "var(--status-success)"
                          : st === "error"
                            ? "var(--status-error)"
                            : "var(--text-muted)",
                      fontWeight: 500,
                    }}
                  >
                    {st === "connected"
                      ? "已连接"
                      : st === "connecting"
                        ? "连接中..."
                        : st === "error"
                          ? "连接失败"
                          : "点击连接"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Discover External Clusters Modal */}
      {discoverModalOpen && (
        <div className="modal-backdrop" onClick={() => setDiscoverModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span>扫描本机集群 (Freelens / Lens / ~/.kube/config)</span>
              <button className="icon-btn" onClick={() => setDiscoverModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              {discovering ? (
                <div style={{ padding: 24, textAlign: "center", color: "var(--text-muted)" }}>
                  <RefreshCw size={20} style={{ marginBottom: 8 }} />
                  <div>正在扫描本机 kubeconfig 与 Freelens/Lens 存储...</div>
                </div>
              ) : discovered.length === 0 ? (
                <div style={{ padding: 20, textAlign: "center", color: "var(--text-muted)" }}>
                  未在本机发现可用的 kubeconfig 集群配置
                </div>
              ) : (
                discovered.map((d) => {
                  const k = keyOf(d);
                  const checked = !!selectedKeys[k];
                  return (
                    <label
                      key={k}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        padding: "9px 12px",
                        borderRadius: 8,
                        border: "1px solid var(--border-subtle)",
                        background: d.alreadyImported ? "var(--bg-app)" : "var(--bg-surface)",
                        opacity: d.alreadyImported ? 0.65 : 1,
                        cursor: d.alreadyImported ? "default" : "pointer",
                      }}
                    >
                      <input
                        type="checkbox"
                        disabled={d.alreadyImported}
                        checked={d.alreadyImported || checked}
                        onChange={(e) =>
                          setSelectedKeys((s) => ({ ...s, [k]: e.target.checked }))
                        }
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{d.name}</div>
                        <div
                          className="mono"
                          style={{
                            fontSize: 11,
                            color: "var(--text-muted)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {d.server || d.kubeconfigPath}
                        </div>
                      </div>
                      <span className="pill-badge">{d.source}</span>
                      {d.alreadyImported && (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 3,
                            fontSize: 11.5,
                            color: "var(--status-success)",
                          }}
                        >
                          <Check size={13} /> 已导入
                        </span>
                      )}
                    </label>
                  );
                })
              )}
            </div>
            <div className="modal-footer">
              <button className="btn" onClick={() => setDiscoverModalOpen(false)}>
                取消
              </button>
              <button
                className="btn btn-primary"
                disabled={importing || discovering}
                onClick={handleImportSelected}
              >
                {importing ? "导入中..." : "导入所选集群"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Add Modal */}
      {addModalOpen && (
        <div className="modal-backdrop" onClick={() => setAddModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span>手动添加 Kubernetes 集群</span>
              <button className="icon-btn" onClick={() => setAddModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "10px 12px",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 8,
                  background: "var(--bg-app)",
                }}
              >
                <div>
                  <div style={{ fontWeight: 600 }}>从本地文件导入</div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    选择本地 kubeconfig yaml/yml 文件
                  </div>
                </div>
                <button className="btn btn-primary" onClick={handlePickFile}>
                  <FilePlus2 size={14} />
                  <span>选择文件</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".yml,.yaml,.conf,.config,.txt"
                  style={{ display: "none" }}
                  onChange={handleWebFileSelected}
                />
              </div>

              <div style={{ fontWeight: 600, marginTop: 4 }}>或粘贴 kubeconfig YAML：</div>
              <input
                className="input-control"
                placeholder="可选：自定义集群显示名称（如 呼市热线-生产）"
                value={pasteName}
                onChange={(e) => setPasteName(e.target.value)}
              />
              <textarea
                className="input-control mono"
                style={{ height: 190, padding: 10, resize: "vertical" }}
                placeholder="apiVersion: v1&#10;kind: Config&#10;clusters: ..."
                value={pasteYaml}
                onChange={(e) => setPasteYaml(e.target.value)}
              />
            </div>
            <div className="modal-footer">
              <button className="btn" onClick={() => setAddModalOpen(false)}>
                取消
              </button>
              <button
                className="btn btn-primary"
                disabled={importing}
                onClick={handlePasteSubmit}
              >
                {importing ? "保存中..." : "保存并导入"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
