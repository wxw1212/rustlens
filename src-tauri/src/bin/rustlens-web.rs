use std::path::PathBuf;

#[allow(deprecated)]
#[tokio::main]
async fn main() {
    let _ = rustls::crypto::ring::default_provider().install_default();

    let host = std::env::var("RUSTLENS_HOST").unwrap_or_else(|_| "127.0.0.1".to_string());
    let port: u16 = std::env::var("RUSTLENS_PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8090);

    let dist_dir = if let Ok(custom) = std::env::var("RUSTLENS_DIST") {
        PathBuf::from(custom)
    } else if PathBuf::from("./dist").exists() {
        PathBuf::from("./dist")
    } else if PathBuf::from("../dist").exists() {
        PathBuf::from("../dist")
    } else {
        let exe_dir = std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.to_path_buf()))
            .unwrap_or_else(|| PathBuf::from("."));
        let candidate = exe_dir.join("dist");
        if candidate.exists() {
            candidate
        } else {
            PathBuf::from("D:/Antigravity/gemini/rustlens/dist")
        }
    };

    if let Err(e) = rustlens_lib::web::run_web_server(host, port, dist_dir).await {
        eprintln!("RustLens Web server failed: {}", e);
        std::process::exit(1);
    }
}
