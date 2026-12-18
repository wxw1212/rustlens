import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { ClusterCatalog } from "./components/Catalog/ClusterCatalog";
import { DockContainer } from "./components/Dock/DockContainer";
import { Hotbar } from "./components/Layout/Hotbar";
import { Sidebar } from "./components/Layout/Sidebar";
import { TopBar } from "./components/Layout/TopBar";
import { ResourceView } from "./components/Resources/ResourceView";
import { useAppStore } from "./store/useAppStore";

export function App() {
  const { activeClusterId, loadClusters, toasts, removeToast, selectCluster } = useAppStore();
  const [addModalOpen, setAddModalOpen] = useState(false);

  useEffect(() => {
    loadClusters();
  }, [loadClusters]);

  return (
    <div className="app-shell">
      <TopBar />

      <div className="workspace-body">
        <Hotbar
          onOpenAddModal={() => {
            selectCluster(null);
            setAddModalOpen(true);
          }}
        />

        {activeClusterId ? (
          <>
            <Sidebar />
            <div className="main-column">
              <ResourceView />
              <DockContainer />
            </div>
          </>
        ) : (
          <div className="main-column">
            <ClusterCatalog
              addModalOpen={addModalOpen}
              setAddModalOpen={setAddModalOpen}
            />
          </div>
        )}
      </div>

      {toasts.length > 0 && (
        <div className="toast-stack">
          {toasts.map((t) => (
            <div key={t.id} className={`toast-item ${t.type}`}>
              <span>{t.message}</span>
              <button
                className="icon-btn"
                style={{ width: 20, height: 20 }}
                onClick={() => removeToast(t.id)}
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default App;
