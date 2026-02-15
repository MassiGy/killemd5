import express from "express";
import { v4 as uuidv4 } from "uuid";
import { REDIS_KEYS } from "../config.js";
import { redis } from "../clients.js";
import { cacheHashOrNext } from "../middleware/cacheHash.js";

const router = express.Router();

function isNonEmptyString(value) {
  return typeof value === "string" && value.length > 0;
}

// POST /tester/search - enqueue a range-aware bruteforce job (or serve from cache when found)
router.post(
  "/search",
  cacheHashOrNext({ getSource: () => "tester", useCacheOnlyWhenFound: true }),
  async (req, res) => {
    const { hash, begin, end } = req.body ?? {};

    if (!isNonEmptyString(hash)) {
      return res.status(400).json({ error: "hash is required" });
    }

    if (!isNonEmptyString(begin) || !isNonEmptyString(end)) {
      return res
        .status(400)
        .json({ error: "both begin and end must be non-empty strings" });
    }

    if (begin.length > end.length || (begin.length === end.length && begin > end)) {
      return res
        .status(400)
        .json({ error: "begin must be <= end in lexicographic order" });
    }

    const jobId = uuidv4();
    const job = {
      id: jobId,
      source: "tester",
      hash,
      begin,
      end,
      createdAt: Date.now(),
    };

    await redis.lpush(REDIS_KEYS.JOBS_PENDING, JSON.stringify(job));
    await redis.hset(
      REDIS_KEYS.JOBS_STATUS,
      jobId,
      JSON.stringify({ status: "queued" })
    );
    await redis.hset(
      REDIS_KEYS.JOBS_META,
      jobId,
      JSON.stringify({ hash, source: "tester", createdAt: job.createdAt })
    );
    await redis.lpush(REDIS_KEYS.JOBS_RECENT, jobId);
    await redis.ltrim(REDIS_KEYS.JOBS_RECENT, 0, 499);

    return res.status(202).json({ id: jobId });
  }
);

// GET /tester/job/:id - normalized view over status/results
router.get("/job/:id", async (req, res) => {
  const { id } = req.params;
  const rawResult = await redis.hget(REDIS_KEYS.JOBS_RESULTS, id);

  if (rawResult) {
    const parsed = JSON.parse(rawResult);
    return res.json({
      status: "done",
      found: Boolean(parsed.found),
      plaintext: parsed.plaintext ?? null,
    });
  }

  const rawStatus = await redis.hget(REDIS_KEYS.JOBS_STATUS, id);
  if (!rawStatus) {
    return res.status(404).json({ status: "unknown" });
  }

  const statusObj = JSON.parse(rawStatus);
  return res.json({
    status: statusObj.status ?? "queued",
  });
});

export default router;

