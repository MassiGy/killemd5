import express from "express";
import Docker from "dockerode";
import Redis from "ioredis";
import { DOCKER_SOCKET, REDIS_URL, WORKER_SERVICE_NAME, REDIS_KEYS } from "../config.js";

const router = express.Router();
const docker = new Docker({ socketPath: DOCKER_SOCKET });
const redis = new Redis(REDIS_URL);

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
    });
  } catch (err) {
    console.error("Error getting cluster state", err);
    res.status(500).json({ error: "failed to get cluster state" });
  }
});


export default router;

