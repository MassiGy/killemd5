import express from "express";
import { v4 as uuidv4 } from "uuid";
import { REDIS_KEYS } from "../config.js";
import { redis } from "../clients.js";
import { cacheHashOrNext } from "../middleware/cacheHash.js";

const router = express.Router();

// POST /hash/manual - queue the hash to be bruteforced by the worker (or serve from cache)
router.post(
  "/manual",
  cacheHashOrNext({ getSource: (req) => req.body?.source ?? "frontend" }),
  async (req, res) => {
    const { hash, source } = req.body;
    if (!hash) {
      return res.status(400).json({ error: "hash is required" });
    }
    if (!source) {
      console.log("Received job with no source meta data. Setting source to unknown...");
    }

    const jobId = uuidv4();
    const job = { id: jobId, hash, createdAt: Date.now() };

    await redis.lpush(REDIS_KEYS.JOBS_PENDING, JSON.stringify(job));
    await redis.hset(REDIS_KEYS.JOBS_STATUS, jobId, JSON.stringify({ status: "queued" }));
    await redis.hset(
      REDIS_KEYS.JOBS_META,
      jobId,
      JSON.stringify({ hash, source: source ?? "unknown", createdAt: job.createdAt })
    );
    await redis.lpush(REDIS_KEYS.JOBS_RECENT, jobId);
    await redis.ltrim(REDIS_KEYS.JOBS_RECENT, 0, 499);

    return res.status(202).json({ id: jobId });
  }
);

// GET /hash/:id - get the status of a specific job
router.get("/:id", async (req, res) => {
  const { id } = req.params;
  const raw = await redis.hget(REDIS_KEYS.JOBS_RESULTS, id);

  if (!raw) {
    const jobStatus = await redis.hget(REDIS_KEYS.JOBS_STATUS, id);
    return res.status(200).json(JSON.parse(jobStatus));
  }

  return res.json(JSON.parse(raw));
});

export default router;

