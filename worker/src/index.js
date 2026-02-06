import Redis from "ioredis";
import crypto from "crypto";

const redisUrl = process.env.REDIS_URL || "redis://redis:6379";
const redis = new Redis(redisUrl);

const charset = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const maxLength = Number(process.env.MAX_LENGTH || 4);

async function bruteforce(hash) {
  const start = Date.now();

  function* generateStrings(maxLen, prefix = "") {
    if (prefix.length > 0) {
      yield prefix;
    }
    if (prefix.length === maxLen) return;
    for (const ch of charset) {
      yield* generateStrings(maxLen, prefix + ch);
    }
  }

  for (const candidate of generateStrings(maxLength)) {
    const md5 = crypto.createHash("md5").update(candidate).digest("hex");
    if (md5 === hash) {
      const elapsedMs = Date.now() - start;
      return { found: true, plaintext: candidate, elapsedMs };
    }
  }

  const elapsedMs = Date.now() - start;
  return { found: false, plaintext: null, elapsedMs };
}

async function processJobs() {
  let job;
  while (true) {
    job = null;
    try {
      const res = await redis.brpop("jobs:pending", 0);
      if (!res) continue;

      const [, payload] = res;
      job = JSON.parse(payload);
      await redis.sadd("jobs:in_progress", job.id);

      const result = await bruteforce(job.hash);

      await redis.hset(
        "jobs:results",
        job.id,
        JSON.stringify({
          id: job.id,
          hash: job.hash,
          ...result,
          completedAt: Date.now(),
        })
      );
      await redis.hset(
        "jobs:status",
        job.id,
        JSON.stringify({ status: "done" })
      );
      await redis.srem("jobs:in_progress", job.id);

      console.log(`Job ${job.id} processed, found=${result.found}`);
    } catch (err) {
      console.error("Worker error:", err);
      if (job?.id) {
        await redis.hset(
          "jobs:results",
          job.id,
          JSON.stringify({
            id: job.id,
            hash: job.hash,
            found: false,
            plaintext: null,
            error: true,
            completedAt: Date.now(),
          })
        );
        await redis.hset(
          "jobs:status",
          job.id,
          JSON.stringify({ status: "failed" })
        );
        await redis.srem("jobs:in_progress", job.id);
      }
      console.log(`Job ${job?.id ?? "?"} failed (error)`);
    }
  }
}

processJobs().catch((err) => {
  console.error("Fatal worker error:", err);
  process.exit(1);
});

