import { scaleToReplicas } from "./clusterService.js";
import { docker, redis } from "../clients.js";
import {
  WORKER_SERVICE_NAME,
  REDIS_KEYS,
  SCALER_INTERVAL_MS,
  SCALER_MIN_REPLICAS,
  SCALER_MAX_REPLICAS,
  SCALER_SCALE_UP_WHEN_JOBS_PER_WORKER_ABOVE,
  SCALER_SCALE_DOWN_WHEN_JOBS_PER_WORKER_BELOW,
} from "../config.js";

let intervalId = null;

// this will evaluate the current load, and decide if we need to scale up or down
export async function evaluate(docker, redis) {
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

    // set lower bound to 1 to avoid div/0
    const effectiveWorkers = Math.max(1, current);
    const jobsPerWorker = pendingCount / effectiveWorkers;

    let desired = -1;

    if (jobsPerWorker >= SCALER_SCALE_UP_WHEN_JOBS_PER_WORKER_ABOVE) {
      desired = Math.min(SCALER_MAX_REPLICAS, current + 1);
    } else if (jobsPerWorker <= SCALER_SCALE_DOWN_WHEN_JOBS_PER_WORKER_BELOW) {
      if (inProgressCount === 0) {
        desired = Math.max(SCALER_MIN_REPLICAS, current - 1);
      } else {
        console.log(`Scaler: skipping scale-down (jobs in progress: ${inProgressCount}, pending: ${pendingCount})`);
      }
    }

    if (desired === -1) return;

    const result = await scaleToReplicas(docker, workerServiceInfo, desired);

    if (result.ok) {
      console.log(`Scaler: scaled workers from ${current} to ${desired} (pending: ${pendingCount}, jobs/worker: ${jobsPerWorker.toFixed(1)})`);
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

  intervalId = setInterval(() => evaluate(docker, redis), SCALER_INTERVAL_MS);
  
  console.log(`Scaler: started (interval ${SCALER_INTERVAL_MS}ms, min=${SCALER_MIN_REPLICAS}, max=${SCALER_MAX_REPLICAS})`);
}
