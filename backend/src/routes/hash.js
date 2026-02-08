import express from "express";
import Redis from "ioredis";
import { v4 as uuidv4 } from "uuid";
import { REDIS_URL, REDIS_KEYS } from "../config.js";

const router = express.Router();
const redis = new Redis(REDIS_URL);

// POST /hash/manual - queing the hash to be bruteforced by the worker
router.post("/manual", async (req, res) => {
  const { hash } = req.body;
  if (!hash) {
    return res.status(400).json({ error: "hash is required" });
  }

  const jobId = uuidv4();
  const job = { id: jobId, hash, createdAt: Date.now() };

  /**@note */
  // Consider using Promise.then rather then two awaits, this 
  // will leave the nodejs runtime schedule them when it is 
  // appropriate regarding the current process load. Double 
  // awaits forces the event loop to consider these over other 
  // stuff, it is okey for critical stuff, but this is not !
  await redis.lpush(REDIS_KEYS.JOBS_PENDING, JSON.stringify(job));
  await redis.hset(REDIS_KEYS.JOBS_STATUS, jobId, JSON.stringify({ status: "queued" }));

  return res.status(202).json({ id: jobId });
});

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

