import Docker from "dockerode";
import Redis from "ioredis";
import { scaleToReplicas } from "./clusterService.js";
import {
  DOCKER_SOCKET,
  REDIS_URL,
  WORKER_SERVICE_NAME,
  REDIS_KEYS,
  SCALER_INTERVAL_MS,
  SCALER_MIN_REPLICAS,
  SCALER_MAX_REPLICAS,
  SCALER_SCALE_UP_WHEN_JOBS_ABOVE,
  SCALER_SCALE_DOWN_WHEN_JOBS_BELOW,
} from "../config.js";

let intervalId = null;

// this will evaluate the current load, and decide if we need to scale up or down
async function evaluate(docker, redis) {
  try {
    const [pendingCount, inProgressCount] = await Promise.all([
      redis.llen(REDIS_KEYS.JOBS_PENDING),
      redis.scard(REDIS_KEYS.JOBS_IN_PROGRESS),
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
      (s) => s.Spec && s.Spec.Name === WORKER_SERVICE_NAME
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
 
  const redis = new Redis(REDIS_URL);
  const docker = new Docker({ socketPath: DOCKER_SOCKET });
  
  intervalId = setInterval(() => evaluate(docker, redis), SCALER_INTERVAL_MS);
  
  console.log(`Scaler: started (interval ${SCALER_INTERVAL_MS}ms, min=${SCALER_MIN_REPLICAS}, max=${SCALER_MAX_REPLICAS})`);
}
