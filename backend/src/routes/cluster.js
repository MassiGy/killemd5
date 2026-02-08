import express from "express";
import Docker from "dockerode";
import Redis from "ioredis";
import { scaleToReplicas } from "../services/clusterService.js";

const router = express.Router();

const dockerSocketPath = process.env.DOCKER_SOCKET || "/var/run/docker.sock";
const docker = new Docker({ socketPath: dockerSocketPath });

const redisUrl = process.env.REDIS_URL || "redis://redis:6379";
const redis = new Redis(redisUrl);

const workerServiceName = process.env.WORKER_SERVICE_NAME || "md5_hash_worker";

// GET /cluster/state - état simple du cluster
router.get("/state", async (req, res) => {
  try {
    const [services, pendingCount] = await Promise.all([
      docker.listServices(),
      redis.llen("jobs:pending"),
    ]);

    const workerServiceInfo = services.find(
      (s) => s.Spec && s.Spec.Name === workerServiceName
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

// POST /cluster/scale - scale up/down des workers
router.post("/scale", async (req, res) => {
  const desired = Number(req.body.replicas);
  
  if (Number.isNaN(desired) || desired < 0) {
    return res.status(400).json(
      { 
        error: "invalid replicas count, replicas count should be a numerical value > 0." 
      }
    );
  }

  const result = await scaleToReplicas(docker, workerServiceName, desired);

  if (result.ok) {
    return res.status(200).json({ workerReplicas: result.workerReplicas });
  }
  if (result.reason === "service_not_found") {
    return res.status(404).json({ error: "worker service not found" });
  }
  if (result.reason === "not_swarm") {
    return res.status(503).json({ error: "Docker is not in Swarm mode" });
  }
  
  console.error("Error scaling workers", result.error);
  return res.status(500).json({ error: "failed to scale workers" });
});

export default router;

