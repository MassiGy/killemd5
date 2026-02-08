import express from "express";
import Docker from "dockerode";
import Redis from "ioredis";
import { scaleToReplicas } from "../services/clusterService.js";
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

// POST /cluster/scale - scale up/down workers on-deman manually
router.post("/scale", async (req, res) => {
  const desired = Number(req.body.replicas);

  if (Number.isNaN(desired) || desired < 0) {
    return res.status(400).json(
      {
        error: "invalid replicas count, replicas count should be a numerical value > 0."
      }
    );
  }

  let services;
  try {
    services = await docker.listServices();
  } catch (err) {
    const msg = err?.message || String(err);
    if (msg.includes("not a swarm manager") || msg.includes("This node is not a swarm manager")) {
      return res.status(503).json({ error: "Docker is not in Swarm mode" });
    }
    throw err;
  }
  const workerServiceInfo = services.find(
    (s) => s.Spec && s.Spec.Name === WORKER_SERVICE_NAME
  );
  if (!workerServiceInfo) {
    return res.status(404).json({ error: "worker service not found" });
  }

  const result = await scaleToReplicas(docker, workerServiceInfo, desired);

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

