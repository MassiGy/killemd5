import express from "express";
import Redis from "ioredis";
import { v4 as uuidv4 } from "uuid";

const router = express.Router();

const redisUrl = process.env.REDIS_URL || "redis://redis:6379";
const redis = new Redis(redisUrl);

// POST /hash/manual - envoyer un hash MD5 à bruteforcer
router.post("/manual", async (req, res) => {
  const { hash } = req.body;
  if (!hash) {
    return res.status(400).json({ error: "hash is required" });
  }

  const jobId = uuidv4();
  const job = { id: jobId, hash, createdAt: Date.now() };

  await redis.lpush("jobs:pending", JSON.stringify(job));
  await redis.hset("jobs:status", jobId, JSON.stringify({ status: "queued" }));

  res.status(202).json({ id: jobId });
});

// GET /hash/:id - récupérer le résultat d’un bruteforce
router.get("/:id", async (req, res) => {
  const { id } = req.params;
  const raw = await redis.hget("jobs:results", id);
  if (!raw) {
    return res.status(404).json({ error: "result not found" });
  }

  res.json(JSON.parse(raw));
});

export default router;

