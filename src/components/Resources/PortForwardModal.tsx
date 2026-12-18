import { X } from "lucide-react";
import { useState } from "react";

interface Props {
  namespace: string;
  podName: string;
  defaultRemotePort?: number;
  onClose: () => void;
  onConfirm: (remotePort: number, localPort: number) => Promise<void>;
}

export function PortForwardModal({
  namespace,
  podName,
  defaultRemotePort = 8080,
  onClose,
  onConfirm,
}: Props) {
  const [remotePort, setRemotePort] = useState(defaultRemotePort);
  const [localPort, setLocalPort] = useState(defaultRemotePort);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await onConfirm(remotePort, localPort);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ width: 420 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>端口转发 (Port Forward)</span>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
            Pod: <span className="mono">{namespace}/{podName}</span>
          </div>
          <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontWeight: 600 }}>Pod 容器端口 (Remote Port)</span>
            <input
              type="number"
              min={1}
              max={65535}
              className="input-control"
              value={remotePort}
              onChange={(e) => setRemotePort(Number(e.target.value))}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontWeight: 600 }}>本地监听端口 (Local Port，填 0 自动分配)</span>
            <input
              type="number"
              min={0}
              max={65535}
              className="input-control"
              value={localPort}
              onChange={(e) => setLocalPort(Number(e.target.value))}
            />
          </label>
        </div>
        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button
            className="btn btn-primary"
            disabled={submitting}
            onClick={handleSubmit}
          >
            {submitting ? "启动中..." : "开始转发"}
          </button>
        </div>
      </div>
    </div>
  );
}
