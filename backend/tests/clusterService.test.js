import test from "node:test";
import assert from "node:assert/strict";

import { scaleToReplicas } from "../src/services/clusterService.js";

test("scaleToReplicas successfully updates the service replicas", async () => {
  let updatedSpec = null;

  const docker = {
    getService(id) {
      assert.equal(id, "svc-1");
      return {
        async update(spec) {
          updatedSpec = spec;
        },
      };
    },
  };

  const workerServiceInfo = {
    ID: "svc-1",
    Version: { Index: 42 },
    Spec: {
      Mode: {
        Replicated: {
          Replicas: 2,
        },
      },
    },
  };

  const result = await scaleToReplicas(docker, workerServiceInfo, 5);

  assert.deepEqual(result, { ok: true, workerReplicas: 5 });
  assert.ok(updatedSpec, "service.update should have been called");
  assert.equal(updatedSpec.version, 42);
  assert.equal(
    updatedSpec.Mode.Replicated.Replicas,
    5,
    "replica count should be updated to desired value",
  );
});

test("scaleToReplicas returns not_swarm when Docker is not a swarm manager", async () => {
  const docker = {
    getService() {
      return {
        async update() {
          throw new Error("This node is not a swarm manager");
        },
      };
    },
  };

  const workerServiceInfo = {
    ID: "svc-1",
    Version: { Index: 1 },
    Spec: {},
  };

  const result = await scaleToReplicas(docker, workerServiceInfo, 3);

  assert.deepEqual(result, { ok: false, reason: "not_swarm" });
});

test("scaleToReplicas surfaces other errors", async () => {
  const docker = {
    getService() {
      return {
        async update() {
          throw new Error("unexpected error");
        },
      };
    },
  };

  const workerServiceInfo = {
    ID: "svc-1",
    Version: { Index: 1 },
    Spec: {},
  };

  const result = await scaleToReplicas(docker, workerServiceInfo, 3);

  assert.deepEqual(result, {
    ok: false,
    reason: "error",
    error: "unexpected error",
  });
}
);

