import { X } from "lucide-react";
import { useState } from "react";

interface Props {
  kind: string;
  namespace: string;
  name: string;
  currentReplicas: number;
  onClose: () => void;
  onConfirm: (replicas: number) => Promise<void>;
}

export function ScaleModal({
  kind,
  namespace,
  name,
  currentReplicas,
  onClose,
  onConfirm,
}: Props) {
  const [replicas, setReplicas] = useState(currentReplicas);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await onConfirm(replicas);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ width: 400 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>扩缩容 {kind}</span>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
            目标：<span className="mono">{namespace}/{name}</span>
          </div>
          <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontWeight: 600 }}>副本数 (Replicas)</span>
            <input
              type="number"
              min={0}
              max={200}
              className="input-control"
              value={replicas}
              onChange={(e) => setReplicas(Math.max(0, Number(e.target.value)))}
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
            {submitting ? "应用中..." : "确认扩缩容"}
          </button>
        </div>
      </div>
    </div>
  );
}
