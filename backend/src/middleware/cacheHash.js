import { v4 as uuidv4 } from "uuid";
import { REDIS_KEYS } from "../config.js";
import { redis } from "../clients.js";

/**
 * Express middleware: if req.body.hash is present and we have a cached result
 * for that hash, respond with 202 and a synthetic job id (no queue). Otherwise
 * call next() so the route can validate and enqueue.
 *
 * @param options.getSource - (req) => string — source label for the synthetic job (e.g. "frontend", "tester")
 * @param options.useCacheOnlyWhenFound - if true, use cache only when cached result has found === true (e.g. for tester with range)
 */
export function cacheHashOrNext(options = {}) {
  const {
    getSource = (req) => req.body?.source ?? "frontend",
    useCacheOnlyWhenFound = false,
  } = options;

  return async (req, res, next) => {
    const hash = req.body?.hash;
    if (!hash) return next();

    const cached = await redis.hget(REDIS_KEYS.JOBS_CACHE, hash);
    if (!cached) return next();

    const parsed = JSON.parse(cached);
    if (useCacheOnlyWhenFound && !parsed.found) return next();

    console.log("Cache : using the cached record: ", {hash, ...parsed});
    const source = typeof getSource === "function" ? getSource(req) : getSource;
    const jobId = uuidv4();
    const now = Date.now();
    const resultPayload = {
      id: jobId,
      hash,
      found: parsed.found,
      plaintext: parsed.plaintext ?? null,
      elapsedMs: 0,   // this way we know that it was read from cache
      completedAt: now,
    };
    await redis.hset(REDIS_KEYS.JOBS_RESULTS, jobId, JSON.stringify(resultPayload));
    await redis.hset(REDIS_KEYS.JOBS_STATUS, jobId, JSON.stringify({ status: "done" }));
    await redis.hset(
      REDIS_KEYS.JOBS_META,
      jobId,
      JSON.stringify({ hash, source, createdAt: now })
    );
    await redis.lpush(REDIS_KEYS.JOBS_RECENT, jobId);
    await redis.ltrim(REDIS_KEYS.JOBS_RECENT, 0, 499);
    return res.status(202).json({ id: jobId });
  };
}
