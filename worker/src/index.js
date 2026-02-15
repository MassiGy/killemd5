import Redis from "ioredis";
import crypto from "crypto";

const redisUrl = process.env.REDIS_URL || "redis://redis:6379";
const redis = new Redis(redisUrl);
const JOBS_CACHE = "jobs:cache";

const charset =
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const maxLength = Number(process.env.MAX_LENGTH || 4);

async function bruteforce(hash, begin, end) {
  const start = Date.now();


  // this is a generator, which is a little bit advanced, 
  // but the idea is simple, we basically go over all 
  // possible words in an on-demand like fashion,  this 
  // allows us to have a lazy computation workflow that 
  // allows us to satisfy our need without pre-computing 
  // all the possible words before hand which requires 
  // much more memory to store them all!

  // If you draw the execution path of this generator 
  // function, you'll see that the recursive calls generate
  // the words in a tree like fashion.
  function* generateStrings(maxLen, prefix = "") {
    // base case
    if (prefix.length === maxLen) {
      yield prefix;
      return;
    };

    // yield current state/word
    if (prefix.length > 0) {
      yield prefix;
    }

    // generate next words
    for (const ch of charset) {
      yield* generateStrings(maxLen, prefix + ch);
    }
  }

  for (const candidate of generateStrings(maxLength)) {
    if (begin && candidate < begin) {
      continue;
    }
    if (end && candidate > end) {
      // We cannot safely break here because the generator
      // is not strictly ordered, but we can skip this value.
      continue;
    }

    const md5 = crypto.createHash("md5").update(candidate).digest("hex");
    if (md5 === hash) {
      const elapsedMs = Date.now() - start;
      return { found: true, plaintext: candidate, elapsedMs };
    }
  }

  const elapsedMs = Date.now() - start;
  return { found: false, plaintext: null, elapsedMs };
}


// this is our main function of the woker
async function processJobs() {
  let job;

  while (true) {

    job = null;

    try {

      // poll a pending job from the queue
      const res = await redis.brpop("jobs:pending", 0);
      if (!res) continue;

      const [, payload] = res;
      job = JSON.parse(payload);

      // register its id in the in_progress queue 
      // this is important insights for the scaler!
      await redis.sadd("jobs:in_progress", job.id);


      // solve the job hash (optionally within a BEGIN/END range)
      const result = await bruteforce(job.hash, job.begin, job.end);


      // save the results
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

      // save the status
      await redis.hset(
        "jobs:status",
        job.id,
        JSON.stringify({ status: "done" })
      );

      // cache result by hash for future lookups
      await redis.hset(
        JOBS_CACHE,
        job.hash,
        JSON.stringify({
          found: result.found,
          plaintext: result.plaintext ?? null,
          elapsedMs: result.elapsedMs,
        })
      );

      // unregister the job id from the in_progress
      // so now worker goes idle, which is important 
      // info for the scaler
      await redis.srem("jobs:in_progress", job.id);

      console.log(`Job ${job.id} processed, found=${result.found}`);


    } catch (err) {
      console.error("Worker error:", err);


      // check if the error occured after the job polling
      // if that is true, then job should not be undefined
      if (job?.id) {

        // register the results after error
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

        // register the status after error
        await redis.hset(
          "jobs:status",
          job.id,
          JSON.stringify({ status: "failed" })
        );

        // do not forget to remove if from the in_progress queue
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

