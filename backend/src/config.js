/**
 * Centralized configuration for the backend.
 * All env-based constants and Redis key names live here.
 */

// Redis
export const REDIS_URL = process.env.REDIS_URL || "redis://redis:6379";

export const REDIS_KEYS = {
  JOBS_PENDING: "jobs:pending",
  JOBS_RESULTS: "jobs:results",
  JOBS_STATUS: "jobs:status",
  JOBS_IN_PROGRESS: "jobs:in_progress",
  JOBS_META: "jobs:meta",
  JOBS_RECENT: "jobs:recent",
  JOBS_CACHE: "jobs:cache",
};

// Docker
export const DOCKER_SOCKET = process.env.DOCKER_SOCKET || "/var/run/docker.sock";
export const WORKER_SERVICE_NAME = process.env.WORKER_SERVICE_NAME || "md5_hash_worker";

// Server
export const PORT = Number(process.env.PORT) || 8080;

// Scaler
export const SCALER_ENABLED = process.env.SCALER_ENABLED === "true";
export const SCALER_INTERVAL_MS = Number(process.env.SCALER_INTERVAL_MS) || 10000;
export const SCALER_MIN_REPLICAS = Number(process.env.SCALER_MIN_REPLICAS) || 1;
export const SCALER_MAX_REPLICAS = Number(process.env.SCALER_MAX_REPLICAS) || 10;
// Load-based: scale by jobs per worker (pending / current replicas)
export const SCALER_SCALE_UP_WHEN_JOBS_PER_WORKER_ABOVE =
  Number(process.env.SCALER_SCALE_UP_WHEN_JOBS_PER_WORKER_ABOVE) || 4;
export const SCALER_SCALE_DOWN_WHEN_JOBS_PER_WORKER_BELOW =
  Number(process.env.SCALER_SCALE_DOWN_WHEN_JOBS_PER_WORKER_BELOW) || 1;
