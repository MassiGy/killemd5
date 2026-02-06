import express from "express";
import Docker from "dockerode";
import Redis from "ioredis";

const router = express.Router();

const dockerSocketPath = process.env.DOCKER_SOCKET || "/var/run/docker.sock";
const docker = new Docker({ socketPath: dockerSocketPath });

const redisUrl = process.env.REDIS_URL || "redis://redis:6379";
const redis = new Redis(redisUrl);

// GET /cluster/state - état simple du cluster
router.get("/state", async (req, res) => {
  try {
    const [services, pendingCount] = await Promise.all([
      docker.listServices(),
      redis.llen("jobs:pending"),
    ]);

    const workerServiceName = process.env.WORKER_SERVICE_NAME || "hash_worker";
    const workerService = services.find(
      (s) => s.Spec && s.Spec.Name === workerServiceName
    );

    let workerReplicas = 0;
    if (
      workerService &&
      workerService.Spec &&
      workerService.Spec.Mode &&
      workerService.Spec.Mode.Replicated
    ) {
      workerReplicas = workerService.Spec.Mode.Replicated.Replicas || 0;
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

// POST /cluster/scale - scale up/down des workers
router.post("/scale", async (req, res) => {
  const desired = Number(req.body.replicas);
  if (Number.isNaN(desired) || desired < 0) {
    return res.status(400).json({ error: "invalid replicas count" });
  }

  try {
    const workerServiceName = process.env.WORKER_SERVICE_NAME || "hash_worker";
    const services = await docker.listServices();
    const serviceInfo = services.find(
      (s) => s.Spec && s.Spec.Name === workerServiceName
    );

    if (!serviceInfo) {
      return res.status(404).json({ error: "worker service not found" });
    }

    const service = docker.getService(serviceInfo.ID);
    const spec = serviceInfo.Spec;
    spec.Mode = spec.Mode || {};
    spec.Mode.Replicated = spec.Mode.Replicated || {};
    spec.Mode.Replicated.Replicas = desired;

    await service.update({
      version: serviceInfo.Version.Index,
      ...spec,
    });

    res.json({ workerReplicas: desired });
  } catch (err) {
    console.error("Error scaling workers", err);
    res.status(500).json({ error: "failed to scale workers" });
  }
});

export default router;

