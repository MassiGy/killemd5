import express from "express";
import {
  WORKER_SERVICE_NAME,
  REDIS_KEYS,
  SCALER_ENABLED,
  SCALER_INTERVAL_MS,
  SCALER_MIN_REPLICAS,
  SCALER_MAX_REPLICAS,
  SCALER_SCALE_UP_WHEN_JOBS_PER_WORKER_ABOVE,
  SCALER_SCALE_DOWN_WHEN_JOBS_PER_WORKER_BELOW,
} from "../config.js";
import { docker, redis } from "../clients.js";

const router = express.Router();

// GET /cluster/state - état simple du cluster
router.get("/state", async (req, res) => {
  try {
    const [services, pendingCount] = await Promise.all([
      docker.listServices(),
      redis.llen(REDIS_KEYS.JOBS_PENDING),
    ]);

    const workerServiceInfo = services.find(
      (s) => s.Spec && s.Spec.Name === WORKER_SERVICE_NAME
    );

    let workerReplicas = 0;
    if (
      workerServiceInfo &&
      workerServiceInfo.Spec &&
      workerServiceInfo.Spec.Mode &&
      workerServiceInfo.Spec.Mode.Replicated
    ) {
      workerReplicas = workerServiceInfo.Spec.Mode.Replicated.Replicas || 0;
    }

    res.json({
      pendingJobs: pendingCount,
      workerReplicas,
      scaler: {
        enabled: SCALER_ENABLED,
        intervalMs: SCALER_INTERVAL_MS,
        minReplicas: SCALER_MIN_REPLICAS,
        maxReplicas: SCALER_MAX_REPLICAS,
        scaleUpWhenJobsPerWorkerAbove: SCALER_SCALE_UP_WHEN_JOBS_PER_WORKER_ABOVE,
        scaleDownWhenJobsPerWorkerBelow: SCALER_SCALE_DOWN_WHEN_JOBS_PER_WORKER_BELOW,
      },
    });
  } catch (err) {
    console.error("Error getting cluster state", err);
    res.status(500).json({ error: "failed to get cluster state" });
  }
});


export default router;

