import { Activity, Box, Cpu, Server } from "lucide-react";
import type { ClusterOverviewDto } from "../../types/k8s";

interface Props {
  overview: ClusterOverviewDto | null;
  loading: boolean;
}

export function ClusterOverview({ overview, loading }: Props) {
  if (loading && !overview) {
    return (
      <div style={{ padding: 24, color: "var(--text-muted)" }}>
        正在加载集群概览...
      </div>
    );
  }
  if (!overview) {
    return (
      <div style={{ padding: 24, color: "var(--text-muted)" }}>
        暂无集群概览数据
      </div>
    );
  }

  return (
    <div style={{ flex: 1, overflowY: "auto", padding: 18 }}>
      <div className="overview-grid">
        <div className="stat-card">
          <div className="stat-label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Server size={14} color="var(--accent)" /> Nodes
          </div>
          <div className="stat-value">
            {overview.nodeReady} / {overview.nodeTotal}
          </div>
          <div className="stat-sub">Ready / Total</div>
        </div>

        <div className="stat-card">
          <div className="stat-label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Box size={14} color="var(--status-success)" /> Pods
          </div>
          <div className="stat-value">{overview.podTotal}</div>
          <div className="stat-sub">
            Running: {overview.podRunning} · Pending: {overview.podPending} · Failed:{" "}
            {overview.podFailed}
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Activity size={14} color="var(--accent)" /> Deployments
          </div>
          <div className="stat-value">
            {overview.deploymentReady} / {overview.deploymentTotal}
          </div>
          <div className="stat-sub">Available / Total</div>
        </div>

        <div className="stat-card">
          <div className="stat-label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Cpu size={14} color="var(--accent)" /> 集群总容量
          </div>
          <div className="stat-value">{overview.cpuCapacityCores.toFixed(0)} Cores</div>
          <div className="stat-sub">Memory: {overview.memoryCapacityGi.toFixed(1)} GiB</div>
        </div>
      </div>

      <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 10 }}>
        近期 Warning 事件 ({overview.warningEvents.length})
      </div>
      <div
        style={{
          border: "1px solid var(--border-subtle)",
          borderRadius: 8,
          overflow: "hidden",
        }}
      >
        <table className="k8s-table">
          <thead>
            <tr>
              <th>Reason</th>
              <th>Namespace</th>
              <th>Object</th>
              <th>Message</th>
              <th>Count</th>
              <th>Age</th>
            </tr>
          </thead>
          <tbody>
            {overview.warningEvents.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", color: "var(--text-muted)", padding: 18 }}>
                  暂无 Warning 事件
                </td>
              </tr>
            ) : (
              overview.warningEvents.map((ev, idx) => (
                <tr key={`${ev.name}-${idx}`}>
                  <td className="status-text-warning">{ev.reason}</td>
                  <td>{ev.namespace}</td>
                  <td className="mono">{ev.object}</td>
                  <td style={{ maxWidth: 420 }} title={ev.message}>
                    {ev.message}
                  </td>
                  <td>{ev.count}</td>
                  <td>{ev.age}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
