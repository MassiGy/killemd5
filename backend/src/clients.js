/**
 * Shared Redis and Docker client instances.
 * Single connection per process instead of one per route/scaler.
 */
import Redis from "ioredis";
import Docker from "dockerode";
import { REDIS_URL, DOCKER_SOCKET } from "./config.js";

export const redis = new Redis(REDIS_URL);
export const docker = new Docker({ socketPath: DOCKER_SOCKET });
