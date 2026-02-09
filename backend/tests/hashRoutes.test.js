import test, { mock } from "node:test";
import assert from "node:assert/strict";

import hashRouter from "../src/routes/hash.js";
import { redis } from "../src/clients.js";

function findRouteHandler(router, method, path) {
  const targetMethod = method.toLowerCase();

  for (const layer of router.stack) {
    const route = layer.route;
    if (!route) continue;

    if (
      route.path === path &&
      route.methods &&
      route.methods[targetMethod] === true
    ) {
      // Simple routes have a single layer in route.stack
      const stack = route.stack || [];
      if (stack.length > 0) {
        return stack[0].handle;
      }
    }
  }

  throw new Error(`Route handler for [${method.toUpperCase()} ${path}] not found`);
}

function createMockRes() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test("POST /hash/manual validates that hash is required", async () => {
  const handler = findRouteHandler(hashRouter, "post", "/manual");

  const req = { body: {} };
  const res = createMockRes();

  const lpushMock = mock.method(redis, "lpush");
  const hsetMock = mock.method(redis, "hset");

  await handler(req, res);

  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, { error: "hash is required" });
  assert.equal(lpushMock.mock.callCount(), 0);
  assert.equal(hsetMock.mock.callCount(), 0);
});

test("POST /hash/manual enqueues a job and returns 202 with an id", async () => {
  const handler = findRouteHandler(hashRouter, "post", "/manual");

  const req = { body: { hash: "abc123" } };
  const res = createMockRes();

  const lpushMock = mock.method(redis, "lpush", async () => 1);
  const hsetMock = mock.method(redis, "hset", async () => "OK");

  await handler(req, res);

  assert.equal(res.statusCode, 202);
  assert.ok(res.body.id, "response should contain a job id");

  assert.equal(lpushMock.mock.callCount(), 1);
  assert.equal(hsetMock.mock.callCount(), 1);
});

