import Docker from "dockerode";
import Redis from "ioredis";
import { scaleToReplicas } from "./clusterService.js";

const dockerSocketPath = process.env.DOCKER_SOCKET || "/var/run/docker.sock";
const redisUrl = process.env.REDIS_URL || "redis://redis:6379";
const workerServiceName = process.env.WORKER_SERVICE_NAME || "md5_hash_worker";

const SCALER_INTERVAL_MS = Number(process.env.SCALER_INTERVAL_MS) || 10000;
const SCALER_MIN_REPLICAS = Number(process.env.SCALER_MIN_REPLICAS) || 1;
const SCALER_MAX_REPLICAS = Number(process.env.SCALER_MAX_REPLICAS) || 10;
const SCALER_SCALE_UP_WHEN_JOBS_ABOVE = Number(process.env.SCALER_SCALE_UP_WHEN_JOBS_ABOVE) || 5;
const SCALER_SCALE_DOWN_WHEN_JOBS_BELOW = Number(process.env.SCALER_SCALE_DOWN_WHEN_JOBS_BELOW) || 3;

let intervalId = null;

// this will evaluate the current load, and decide if we need to scale up or down
async function evaluate(docker, redis) {
  try {
    const [pendingCount, inProgressCount] = await Promise.all([
      redis.llen("jobs:pending"),
      redis.scard("jobs:in_progress"),
    ]);

    let services;
    try {
      services = await docker.listServices();
    } catch (err) {
      const msg = err?.message || String(err);
      if (msg.includes("not a swarm manager") || msg.includes("This node is not a swarm manager")) {
        return;
      }
      throw err;
    }

    const workerServiceInfo = services.find(
      (s) => s.Spec && s.Spec.Name === workerServiceName
    );

    if (!workerServiceInfo) {
      console.warn("Scaler: scale failed, service_not_found.");
      return;
    }

    let current = 0;
    if (workerServiceInfo?.Spec?.Mode?.Replicated != null) {
      current = workerServiceInfo.Spec.Mode.Replicated.Replicas ?? 0;
    }

    let desired = -1;

    if (pendingCount >= SCALER_SCALE_UP_WHEN_JOBS_ABOVE) {
      desired = Math.min(SCALER_MAX_REPLICAS, current + 1);
    
    } else if (
      pendingCount <= SCALER_SCALE_DOWN_WHEN_JOBS_BELOW &&
      inProgressCount === 0
    ) {
      desired = Math.max(SCALER_MIN_REPLICAS, current - 1);
    }

    if (desired === -1) return;

    const result = await scaleToReplicas(docker, workerServiceInfo, desired);

    if (result.ok) {
      console.log(`Scaler: scaled workers from ${current} to ${desired} (pending jobs: ${pendingCount})`);
    } else {
      console.warn("Scaler: scale failed", result.reason, result.error || "");
    }
  } catch (err) {
    console.error("Scaler: evaluation error", err?.message || err);
  }
}

export function startScaler() {
  if (intervalId != null) {
    console.log("Scaler: already started");
    return;
  }
 
  const redis = new Redis(redisUrl);
  const docker = new Docker({ socketPath: dockerSocketPath });
  
  intervalId = setInterval(() => evaluate(docker, redis), SCALER_INTERVAL_MS);
  
  console.log(`Scaler: started (interval ${SCALER_INTERVAL_MS}ms, min=${SCALER_MIN_REPLICAS}, max=${SCALER_MAX_REPLICAS})`);
}
