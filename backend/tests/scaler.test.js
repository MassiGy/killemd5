import test from "node:test";
import assert from "node:assert/strict";

import { evaluate } from "../src/services/scaler.js";
import {
  WORKER_SERVICE_NAME,
  SCALER_MAX_REPLICAS,
  SCALER_MIN_REPLICAS,
  SCALER_SCALE_UP_WHEN_JOBS_PER_WORKER_ABOVE,
  SCALER_SCALE_DOWN_WHEN_JOBS_PER_WORKER_BELOW,
} from "../src/config.js";

function createDocker({ currentReplicas, onUpdate }) {
  return {
    async listServices() {
      return [
        {
          ID: "svc-1",
          Version: { Index: 1 },
          Spec: {
            Name: WORKER_SERVICE_NAME,
            Mode: {
              Replicated: {
                Replicas: currentReplicas,
              },
            },
          },
        },
      ];
    },
    getService() {
      return {
        async update(spec) {
          onUpdate(spec.Mode.Replicated.Replicas, spec);
        },
      };
    },
  };
}

test("evaluate scales up when jobs per worker is above threshold", async () => {
  const currentReplicas = 2;
  const updates = [];

  const docker = createDocker({
    currentReplicas,
    onUpdate: (replicas) => updates.push(replicas),
  });

  const pendingJobs =
    (SCALER_SCALE_UP_WHEN_JOBS_PER_WORKER_ABOVE + 0.1) * currentReplicas;

  const redis = {
    async llen() {
      return pendingJobs;
    },
    async scard() {
      return 0;
    },
  };

  await evaluate(docker, redis);

  assert.equal(updates.length, 1, "should perform a single scale operation");
  const expected = Math.min(SCALER_MAX_REPLICAS, currentReplicas + 1);
  assert.equal(
    updates[0],
    expected,
    "should scale up by one replica (respecting max)",
  );
});

test("evaluate scales down when jobs per worker is below or equal threshold and no jobs in progress", async () => {
  const currentReplicas = 3;
  const updates = [];

  const docker = createDocker({
    currentReplicas,
    onUpdate: (replicas) => updates.push(replicas),
  });

  const pendingJobs =
    (SCALER_SCALE_DOWN_WHEN_JOBS_PER_WORKER_BELOW - 0.1) * currentReplicas;

  const redis = {
    async llen() {
      return pendingJobs;
    },
    async scard() {
      return 0;
    },
  };

  await evaluate(docker, redis);

  assert.equal(updates.length, 1, "should perform a single scale operation");
  const expected = Math.max(SCALER_MIN_REPLICAS, currentReplicas - 1);
  assert.equal(
    updates[0],
    expected,
    "should scale down by one replica (respecting min)",
  );
});

test("evaluate does not scale down when there are jobs in progress", async () => {
  const currentReplicas = 3;
  const updates = [];

  const docker = createDocker({
    currentReplicas,
    onUpdate: (replicas) => updates.push(replicas),
  });

  const pendingJobs =
    (SCALER_SCALE_DOWN_WHEN_JOBS_PER_WORKER_BELOW - 0.1) * currentReplicas;

  const redis = {
    async llen() {
      return pendingJobs;
    },
    async scard() {
      return 5;
    },
  };

  await evaluate(docker, redis);

  assert.equal(
    updates.length,
    0,
    "should not scale down when jobs are in progress",
  );
});

test("evaluate is a no-op when worker service is not found", async () => {
  // docker that returns no services
  const docker = {
    async listServices() {
      return [];
    },
  };

  const redis = {
    async llen() {
      return 10;
    },
    async scard() {
      return 0;
    },
  };

  // Should not throw
  await assert.doesNotReject(() => evaluate(docker, redis));
});

