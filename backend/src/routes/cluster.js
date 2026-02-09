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

const JOBS_RECENT_LIMIT = 200;

// GET /cluster/jobs - liste des jobs récents (avec source, statut, résultat)
router.get("/jobs", async (req, res) => {
  try {
    const ids = await redis.lrange(
      REDIS_KEYS.JOBS_RECENT,
      0,
      JOBS_RECENT_LIMIT - 1
    );
    const jobs = [];
    for (const id of ids) {
      const [rawMeta, rawStatus, rawResult] = await Promise.all([
        redis.hget(REDIS_KEYS.JOBS_META, id),
        redis.hget(REDIS_KEYS.JOBS_STATUS, id),
        redis.hget(REDIS_KEYS.JOBS_RESULTS, id),
      ]);
      const meta = rawMeta ? JSON.parse(rawMeta) : null;
      if (!meta) continue;
      const hash = meta.hash;
      const source = meta.source ?? "frontend";
      let status = "queued";
      let found;
      let plaintext;
      let elapsedMs;
      if (rawResult) {
        const result = JSON.parse(rawResult);
        status = result.error ? "failed" : "done";
        found = result.found;
        plaintext = result.plaintext ?? null;
        elapsedMs = result.elapsedMs;
      } else if (rawStatus) {
        const statusObj = JSON.parse(rawStatus);
        status = statusObj.status ?? "queued";
      }
      const entry = { id, hash, source, status };
      if (status === "done" || status === "failed") {
        entry.found = found;
        entry.plaintext = plaintext;
        if (elapsedMs != null) entry.elapsedMs = elapsedMs;
      }
      jobs.push(entry);
    }
    res.json(jobs);
  } catch (err) {
    console.error("Error getting cluster jobs", err);
    res.status(500).json({ error: "failed to get cluster jobs" });
  }
});

export default router;

