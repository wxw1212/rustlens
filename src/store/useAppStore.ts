import { create } from "zustand";
import { api } from "../api/tauri";
import type {
  ClusterConfig,
  DockTab,
  ResourceKey,
  SelectedResourceRef,
  ThemeMode,
} from "../types/k8s";

export interface ToastItem {
  id: string;
  type: "info" | "success" | "error";
  message: string;
}

interface NavEntry {
  clusterId: string | null;
  resource: ResourceKey;
}

export interface WorkspaceTab {
  id: string;
  clusterId: string;
  resource: ResourceKey;
  namespace: string;
  searchQuery: string;
}

interface AppStore {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;

  clusters: ClusterConfig[];
  activeClusterId: string | null;
  clusterStatus: Record<string, "idle" | "connecting" | "connected" | "error">;
  clusterErrors: Record<string, string>;

  activeResource: ResourceKey;
  selectedNamespace: string; // "__all__" or namespace name
  searchQuery: string;
  autoRefreshSec: number; // 0 = off, 5, 10
  refreshTick: number;

  history: NavEntry[];
  historyIndex: number;

  workspaceTabs: WorkspaceTab[];
  activeTabId: string | null;
  switchWorkspaceTab: (tabId: string) => void;
  closeWorkspaceTab: (tabId: string) => void;

  detailItem: SelectedResourceRef | null;
  setDetailItem: (item: SelectedResourceRef | null) => void;

  dockTabs: DockTab[];
  activeDockTabId: string | null;
  dockOpen: boolean;
  dockHeight: number;
  dockMaximized: boolean;

  toasts: ToastItem[];
  addToast: (type: ToastItem["type"], message: string) => void;
  removeToast: (id: string) => void;

  loadClusters: () => Promise<void>;
  setClusters: (clusters: ClusterConfig[]) => void;
  selectCluster: (clusterId: string | null, resource?: ResourceKey) => Promise<void>;
  setActiveResource: (resource: ResourceKey) => void;
  setSelectedNamespace: (ns: string) => void;
  setSearchQuery: (q: string) => void;
  setAutoRefreshSec: (sec: number) => void;
  triggerRefresh: () => void;
  goBack: () => void;
  goForward: () => void;

  openDockTab: (tab: DockTab) => void;
  closeDockTab: (id: string) => void;
  setActiveDockTab: (id: string) => void;
  setDockOpen: (open: boolean) => void;
  setDockHeight: (h: number) => void;
  toggleDockMaximized: () => void;
}

const savedTheme = (localStorage.getItem("rustlens-theme") as ThemeMode) || "light-blue";
document.documentElement.setAttribute("data-theme", savedTheme);

export const useAppStore = create<AppStore>((set, get) => ({
  theme: savedTheme,
  setTheme: (theme) => {
    localStorage.setItem("rustlens-theme", theme);
    document.documentElement.setAttribute("data-theme", theme);
    set({ theme });
  },

  clusters: [],
  activeClusterId: null,
  clusterStatus: {},
  clusterErrors: {},

  activeResource: "pods",
  selectedNamespace: "__all__",
  searchQuery: "",
  autoRefreshSec: 10,
  refreshTick: 0,

  history: [{ clusterId: null, resource: "pods" }],
  historyIndex: 0,

  workspaceTabs: [],
  activeTabId: null,

  detailItem: null,
  setDetailItem: (detailItem) => set({ detailItem }),

  dockTabs: [],
  activeDockTabId: null,
  dockOpen: false,
  dockHeight: 300,
  dockMaximized: false,

  toasts: [],
  addToast: (type, message) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts, { id, type, message }] }));
    setTimeout(() => {
      get().removeToast(id);
    }, 3600);
  },
  removeToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  loadClusters: async () => {
    try {
      const clusters = await api.listClusters();
      set({ clusters });
    } catch (e) {
      get().addToast("error", `加载集群列表失败: ${String(e)}`);
    }
  },
  setClusters: (clusters) => set({ clusters }),

  selectCluster: async (clusterId, resource) => {
    const current = get();
    if (!clusterId) {
      const nextHistory = current.history.slice(0, current.historyIndex + 1);
      nextHistory.push({ clusterId: null, resource: "pods" });
      set({
        activeClusterId: null,
        activeTabId: null,
        detailItem: null,
        history: nextHistory,
        historyIndex: nextHistory.length - 1,
      });
      return;
    }

    const existingTab = current.workspaceTabs.find((t) => t.clusterId === clusterId);
    if (existingTab && !resource) {
      get().switchWorkspaceTab(existingTab.id);
      return;
    }

    const targetResource = resource || existingTab?.resource || "pods";
    const cluster = current.clusters.find((c) => c.id === clusterId);
    const defaultNs = existingTab?.namespace || cluster?.defaultNamespace || "__all__";
    const tabId = existingTab?.id || `tab-${clusterId}`;

    const nextTabs = existingTab
      ? current.workspaceTabs.map((t) =>
          t.id === tabId ? { ...t, resource: targetResource } : t
        )
      : [
          ...current.workspaceTabs,
          {
            id: tabId,
            clusterId,
            resource: targetResource,
            namespace: defaultNs,
            searchQuery: "",
          },
        ];

    const nextHistory = current.history.slice(0, current.historyIndex + 1);
    nextHistory.push({ clusterId, resource: targetResource });

    set({
      activeClusterId: clusterId,
      activeTabId: tabId,
      workspaceTabs: nextTabs,
      activeResource: targetResource,
      selectedNamespace: defaultNs,
      detailItem: null,
      searchQuery: existingTab?.searchQuery || "",
      history: nextHistory,
      historyIndex: nextHistory.length - 1,
    });

    if (current.clusterStatus[clusterId] !== "connected") {
      set((s) => ({
        clusterStatus: { ...s.clusterStatus, [clusterId]: "connecting" },
      }));
      try {
        const res = await api.testClusterConnection(clusterId);
        set((s) => ({
          clusterStatus: { ...s.clusterStatus, [clusterId]: "connected" },
          clusterErrors: { ...s.clusterErrors, [clusterId]: "" },
          clusters: s.clusters.map((c) =>
            c.id === clusterId ? { ...c, version: res.version } : c
          ),
        }));
      } catch (e) {
        const msg = String(e);
        set((s) => ({
          clusterStatus: { ...s.clusterStatus, [clusterId]: "error" },
          clusterErrors: { ...s.clusterErrors, [clusterId]: msg },
        }));
        get().addToast("error", `连接集群失败: ${msg}`);
      }
    }
  },

  switchWorkspaceTab: (tabId) => {
    const s = get();
    const tab = s.workspaceTabs.find((t) => t.id === tabId);
    if (!tab) return;
    set({
      activeTabId: tab.id,
      activeClusterId: tab.clusterId,
      activeResource: tab.resource,
      selectedNamespace: tab.namespace,
      searchQuery: tab.searchQuery,
      detailItem: null,
    });
  },

  closeWorkspaceTab: (tabId) => {
    const s = get();
    const idx = s.workspaceTabs.findIndex((t) => t.id === tabId);
    const nextTabs = s.workspaceTabs.filter((t) => t.id !== tabId);
    if (s.activeTabId === tabId) {
      const nextTab = nextTabs[Math.min(idx, nextTabs.length - 1)] || null;
      set({
        workspaceTabs: nextTabs,
        activeTabId: nextTab?.id ?? null,
        activeClusterId: nextTab?.clusterId ?? null,
        activeResource: nextTab?.resource ?? "pods",
        selectedNamespace: nextTab?.namespace ?? "__all__",
        searchQuery: nextTab?.searchQuery ?? "",
        detailItem: null,
      });
    } else {
      set({ workspaceTabs: nextTabs });
    }
  },

  setActiveResource: (resource) => {
    const s = get();
    const nextHistory = s.history.slice(0, s.historyIndex + 1);
    nextHistory.push({ clusterId: s.activeClusterId, resource });
    set({
      activeResource: resource,
      detailItem: null,
      history: nextHistory,
      historyIndex: nextHistory.length - 1,
      workspaceTabs: s.workspaceTabs.map((t) =>
        t.id === s.activeTabId ? { ...t, resource } : t
      ),
    });
  },

  setSelectedNamespace: (ns) => {
    const s = get();
    const cid = s.activeClusterId;
    set({
      selectedNamespace: ns,
      workspaceTabs: s.workspaceTabs.map((t) =>
        t.id === s.activeTabId ? { ...t, namespace: ns } : t
      ),
    });
    if (cid) {
      api.updateCluster(cid, { defaultNamespace: ns === "__all__" ? "" : ns }).catch(() => {});
    }
  },

  setSearchQuery: (searchQuery) =>
    set((s) => ({
      searchQuery,
      workspaceTabs: s.workspaceTabs.map((t) =>
        t.id === s.activeTabId ? { ...t, searchQuery } : t
      ),
    })),
  setAutoRefreshSec: (autoRefreshSec) => set({ autoRefreshSec }),
  triggerRefresh: () => set((s) => ({ refreshTick: s.refreshTick + 1 })),

  goBack: () => {
    const { history, historyIndex } = get();
    if (historyIndex > 0) {
      const target = history[historyIndex - 1];
      set({
        activeClusterId: target.clusterId,
        activeResource: target.resource,
        historyIndex: historyIndex - 1,
        detailItem: null,
      });
    }
  },

  goForward: () => {
    const { history, historyIndex } = get();
    if (historyIndex < history.length - 1) {
      const target = history[historyIndex + 1];
      set({
        activeClusterId: target.clusterId,
        activeResource: target.resource,
        historyIndex: historyIndex + 1,
        detailItem: null,
      });
    }
  },

  openDockTab: (tab) => {
    set((s) => {
      const exists = s.dockTabs.find((t) => t.id === tab.id);
      if (exists) {
        return { activeDockTabId: tab.id, dockOpen: true };
      }
      return {
        dockTabs: [...s.dockTabs, tab],
        activeDockTabId: tab.id,
        dockOpen: true,
      };
    });
  },

  closeDockTab: (id) => {
    set((s) => {
      const idx = s.dockTabs.findIndex((t) => t.id === id);
      const nextTabs = s.dockTabs.filter((t) => t.id !== id);
      let nextActive = s.activeDockTabId;
      if (s.activeDockTabId === id) {
        nextActive = nextTabs[Math.min(idx, nextTabs.length - 1)]?.id ?? null;
      }
      return {
        dockTabs: nextTabs,
        activeDockTabId: nextActive,
        dockOpen: nextTabs.length > 0 ? s.dockOpen : false,
        dockMaximized: nextTabs.length > 0 ? s.dockMaximized : false,
      };
    });
  },

  setActiveDockTab: (id) => set({ activeDockTabId: id, dockOpen: true }),
  setDockOpen: (dockOpen) => set({ dockOpen }),
  setDockHeight: (dockHeight) =>
    set({ dockHeight: Math.max(160, Math.min(620, dockHeight)) }),
  toggleDockMaximized: () => set((s) => ({ dockMaximized: !s.dockMaximized })),
}));
