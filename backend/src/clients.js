/**
 * Shared Redis and Docker client instances.
 * Single connection per process instead of one per route/scaler.
 */
import Redis from "ioredis";
import Docker from "dockerode";
import { REDIS_URL, DOCKER_SOCKET } from "./config.js";

const isTest = process.env.NODE_ENV === "test";

/**
 * Redis client
 * - In normal mode: real ioredis client pointing at REDIS_URL
 * - In test mode (NODE_ENV === "test"): lightweight in-memory stub so tests
 *   don't require a running Redis instance or a resolvable hostname.
 */
export const redis = isTest
  ? {
      // Queue: list of pending jobs
      async lpush() {
        return 0;
      },
      // Status / results hashes
      async hset() {
        return "OK";
      },
      async hget() {
        return null;
      },
      // Queue length
      async llen() {
        return 0;
      },
      // In-progress jobs set size
      async scard() {
        return 0;
      },
      async ltrim() {
        return "OK";
      },
      async lrange() {
        return [];
      },
    }
  : new Redis(REDIS_URL);

export const docker = new Docker({ socketPath: DOCKER_SOCKET });
