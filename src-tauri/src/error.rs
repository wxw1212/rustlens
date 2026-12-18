use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("集群未找到: {0}")]
    ClusterNotFound(String),
    #[error("配置错误: {0}")]
    ConfigError(String),
    #[error("Kubernetes API 错误: {0}")]
    KubeError(String),
    #[error("IO 错误: {0}")]
    IoError(#[from] std::io::Error),
    #[error("YAML 解析错误: {0}")]
    YamlError(#[from] serde_yaml::Error),
    #[error("JSON 解析错误: {0}")]
    JsonError(#[from] serde_json::Error),
    #[error("会话未找到: {0}")]
    SessionNotFound(String),
    #[error("不支持的资源类型: {0}")]
    UnsupportedResource(String),
}

impl From<kube::Error> for AppError {
    fn from(err: kube::Error) -> Self {
        AppError::KubeError(err.to_string())
    }
}

impl From<kube::config::KubeconfigError> for AppError {
    fn from(err: kube::config::KubeconfigError) -> Self {
        AppError::ConfigError(err.to_string())
    }
}

impl From<kube::config::InferConfigError> for AppError {
    fn from(err: kube::config::InferConfigError) -> Self {
        AppError::ConfigError(err.to_string())
    }
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;
