import test, { mock } from "node:test";
import assert from "node:assert/strict";

import hashRouter from "../src/routes/hash.js";
import { redis } from "../src/clients.js";

/** Returns the full middleware/handler stack for the route (so middleware + final handler run with proper next). */
function getRouteStack(router, method, path) {
  const targetMethod = method.toLowerCase();
  for (const layer of router.stack) {
    const route = layer.route;
    if (!route) continue;
    if (
      route.path === path &&
      route.methods &&
      route.methods[targetMethod] === true
    ) {
      const stack = route.stack || [];
      if (stack.length > 0) {
        return stack.map((l) => l.handle);
      }
    }
  }
  throw new Error(`Route for [${method.toUpperCase()} ${path}] not found`);
}

/** Run the full route stack (middleware + handler) with a proper next(). */
async function runRoute(req, res, router, method, path) {
  const stack = getRouteStack(router, method, path);
  let i = 0;
  function next() {
    if (i >= stack.length) return;
    const fn = stack[i++];
    const out = fn(req, res, next);
    return Promise.resolve(out);
  }
  return next();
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
  const req = { body: {} };
  const res = createMockRes();

  const lpushMock = mock.method(redis, "lpush");
  const hsetMock = mock.method(redis, "hset");

  await runRoute(req, res, hashRouter, "post", "/manual");

  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, { error: "hash is required" });
  assert.equal(lpushMock.mock.callCount(), 0);
  assert.equal(hsetMock.mock.callCount(), 0);
});

test("POST /hash/manual enqueues a job and returns 202 with an id", async () => {
  const req = { body: { hash: "abc123" } };
  const res = createMockRes();

  const hgetMock = mock.method(redis, "hget", async () => null);
  const lpushMock = mock.method(redis, "lpush", async () => 1);
  const hsetMock = mock.method(redis, "hset", async () => "OK");
  const ltrimMock = mock.method(redis, "ltrim", async () => "OK");

  await runRoute(req, res, hashRouter, "post", "/manual");

  assert.equal(res.statusCode, 202);
  assert.ok(res.body.id, "response should contain a job id");
  assert.equal(hgetMock.mock.callCount(), 1);
  assert.equal(lpushMock.mock.callCount(), 2);
  assert.equal(hsetMock.mock.callCount(), 2);
  assert.equal(ltrimMock.mock.callCount(), 1);
});

