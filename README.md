<p align="center">
  <img src="public/favicon.svg" width="76" height="76" alt="RustLens Logo" />
</p>

<h1 align="center">RustLens</h1>

<p align="center">
  基于 <strong>Rust (kube-rs) + Tauri v2 + React</strong> 打造的轻量级 Kubernetes 桌面客户端与 Web 版。<br />
  参考 Freelens 经典布局，原生直连 K8s API，告别 Electron 高内存占用，支持 Windows / macOS 桌面端与浏览器 Web 版。
</p>

---

## 界面预览

### 1. 集群工作台（淡蓝默认主题 + 顶部多集群页签）
左侧 Hotbar 快捷切换集群，顶部支持同时打开多个集群页签并独立记忆各自的视图、Namespace 与搜索条件：

![RustLens 集群工作台](docs/images/cluster-workloads-v2.png)

### 2. 集群目录与一键同步（支持 Web 端与桌面端）
支持自动只读扫描本机 **Freelens**、**Lens** 与 `~/.kube/config` 已有集群并一键导入，也支持手动选择文件或粘贴 YAML：

![RustLens 集群目录](docs/images/catalog-light-blue.png)

---

## 核心特性

- **极致轻量化**：所有 K8s API 请求、流式日志、WebSocket 终端与端口转发均由原生 Rust (`kube-rs` + `tokio` + `rustls`) 驱动，桌面端基于系统原生 WebView，安装包体积小、常驻内存低。
- **零外部依赖**：无需本机安装 `kubectl` 或 OpenSSL，开箱即用；默认直连内网/VPN 集群，不受本地科学上网代理干扰。
- **桌面端 + Web 版双模式**：
  - **桌面端 (`rustlens`)**：提供 Windows (`.exe` / `.msi`) 与 macOS (`.dmg` / `.app`) 原生应用。
  - **Web 版 (`rustlens-web`)**：单文件 HTTP + WebSocket 服务端，浏览器访问即可获得与桌面端一致的完整体验。
- **多集群与多页签**：
  - 只读扫描 `~/.kube/config`、`KUBECONFIG`、`Freelens` 与 `Lens` 存储目录，一键导入。
  - 顶部多页签栏可同时打开多个集群，秒级切换。
- **三套主题实时切换**：默认**淡蓝 (`light-blue`)**、**清青 (`light-teal`)** 与**深色 (`dark`)**，右上角一键切换并持久化记忆。
- **全量 K8s 资源浏览与运维**：
  - **Cluster Overview & Nodes**：节点状态、CPU/Memory 容量与近期 Warning 事件汇总。
  - **Workloads**：Pods（容器健康状态圆点、Ports、CPU/Memory 指标、Restarts、Controlled By）、Deployments、StatefulSets、DaemonSets、ReplicaSets、Jobs、CronJobs。
  - **Config / Network / Storage**：ConfigMaps、Secrets、Services、Ingresses、Port Forwarding、PVCs、PVs、StorageClasses、Namespaces、Events。
  - **常用运维操作**：一键扩缩容（Scale）、滚动重启（Rollout Restart）、删除资源、本地端口转发（Port-Forward）。
- **底部可拖拽 Dock 多标签页**：
  - **YAML 编辑器**：基于 CodeMirror 6，支持 `Sort` 键排序、`Managed Fields` 过滤、`Save` / `Save & Close`。
  - **Pod 实时日志**：支持容器切换、Tail 行数、Timestamps、Previous 容器日志、关键字过滤、自动滚动与日志导出。
  - **容器交互终端 (Exec)**：基于 xterm.js + WebSocket PTY，支持 `/bin/sh` 与 `/bin/bash` 切换及窗口自适应缩放。

---

## 快速使用

### 方式一：下载桌面端 / Web 版发行版
前往 GitHub **Releases** 页面下载对应平台产物：
- **Windows**：`RustLens_x.x.x_x64-setup.exe` / `.msi`（桌面端）或 `rustlens-web-windows-x64.zip`（Web 版）
- **macOS (Apple Silicon)**：`RustLens_x.x.x_aarch64.dmg`（桌面端）或 `rustlens-web-macos-arm64.tar.gz`（Web 版）

### 方式二：启动 Web 版服务端
解压 `rustlens-web` 压缩包后直接运行：
```bash
# Windows
.\rustlens-web.exe

# macOS / Linux
./rustlens-web
```
默认监听 `http://127.0.0.1:8090`（可通过环境变量 `RUSTLENS_HOST` 和 `RUSTLENS_PORT` 自定义监听地址与端口）。

---

## 常见操作指南

1. **导入集群**：进入首页集群目录，点击 **「扫描本机集群」** 即可自动识别本机 Freelens / Lens / `~/.kube/config` 配置并勾选导入；也可点击 **「手动导入」** 选择文件或粘贴 kubeconfig YAML。
2. **多集群并行管理**：在左侧 Hotbar 依次点击多个集群，顶部栏会自动打开对应页签，点击页签即可切换，点击 `×` 关闭。
3. **查看日志与进入容器终端**：在 `Pods` 列表右侧操作栏点击日志图标或终端图标，底部 Dock 会自动弹出对应标签页，支持同时打开多个 Pod 的日志、终端与 YAML 编辑器。
4. **端口转发**：在 `Pods` 列表右侧点击插头图标，输入容器端口与本地监听端口即可建立本地 TCP 转发，可在左侧 `Network -> Port Forwarding` 中统一管理与停止。

---

## 本地开发与构建

### 环境要求
- Rust >= 1.80
- Node.js >= 20

### 开发运行
```bash
# 安装前端依赖
npm install

# 启动 Tauri 桌面端开发模式
npm run tauri:dev

# 或启动 Web 版开发模式（终端 1 启动后端，终端 2 启动前端）
npm run web:server
npm run dev
```

### 生产构建
```bash
# 构建桌面端安装包
npm run tauri:build

# 构建 Web 版服务端
npm run web:build
```
