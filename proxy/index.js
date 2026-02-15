const WebSocket = require("ws");

const BACKEND_BASE_URL =
  process.env.BACKEND_BASE_URL || "http://api_backend:8080";
const PORT = Number(process.env.PORT || 3000);
const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS || 1000);
const POLL_TIMEOUT_MS = Number(process.env.POLL_TIMEOUT_MS || 5 * 60 * 1000);

async function submitJobLegacy(hash) {
  const res = await fetch(`${BACKEND_BASE_URL}/hash/manual`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ hash, source: "tester"}),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Backend /hash/manual error: ${res.status} ${res.statusText} ${text}`
    );
  }

  const data = await res.json();
  if (!data.id) {
    throw new Error("Backend /hash/manual response missing id");
  }
  return data.id;
}

async function submitJobTester(hash, begin, end) {
  const res = await fetch(`${BACKEND_BASE_URL}/tester/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ hash, begin, end, source:"tester" }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Backend /tester/search error: ${res.status} ${res.statusText} ${text}`
    );
  }

  const data = await res.json();
  if (!data.id) {
    throw new Error("Backend /tester/search response missing id");
  }
  return data.id;
}

async function waitForResult(jobId) {
  const start = Date.now();

  while (Date.now() - start < POLL_TIMEOUT_MS) {
    const res = await fetch(`${BACKEND_BASE_URL}/tester/job/${jobId}`);
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Backend /hash/${jobId} error: ${res.status} ${res.statusText} ${text}`
      );
    }

    const data = await res.json();

    // When result exists, backend returns the full result object
    if (Object.prototype.hasOwnProperty.call(data, "found")) {
      return data;
    }

    // Otherwise we get a status object like { status: "queued" | "done" | "failed" }
    if (data.status === "failed") {
      return data;
    }

    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));  // sleep 
  }

  return null;
}

function handleSearch(ws, hash, begin, end) {
  if (!hash) {
    ws.send("error missing_hash");
    return;
  }

  (async () => {
    try {
      console.log(
        `[proxy] submitting job for hash ${hash}` +
          (begin && end ? ` in range [${begin}, ${end}]` : "")
      );

      const jobId =
        begin && end
          ? await submitJobTester(hash, begin, end)
          : await submitJobLegacy(hash);
      console.log(`[proxy] job ${jobId} created for hash ${hash}`);

      const result = await waitForResult(jobId);
      if (!result) {
        console.warn(
          `[proxy] timeout waiting for result of job ${jobId} (hash ${hash})`
        );
        ws.send(`notfound ${hash} ""`);
        return;
      }

      if (result.found && result.plaintext) {
        console.log(
          `[proxy] found solution for hash ${hash}: ${result.plaintext}`
        );
        ws.send(`found ${hash} ${result.plaintext}`);
      } else {
        console.log(`[proxy] no solution for hash ${hash}`);
        ws.send(`notfound ${hash} ""`);
      }
    } catch (err) {
      console.error(`[proxy] error handling search for ${hash}:`, err);
      ws.send(`notfound ${hash} ""`);
    }
  })();
}

const wss = new WebSocket.Server({ port: PORT });

wss.on("listening", () => {
  console.log(
    `[proxy] WebSocket server listening on port ${PORT}, backend=${BACKEND_BASE_URL}`
  );
});

wss.on("connection", (ws) => {
  console.log("[proxy] tester connected");

  ws.on("message", (data) => {
    const msg = data.toString().trim();
    console.log("[proxy] received:", msg);

    // The checker in mode \"c\" typically sends:
    //   client
    //   search <MD5_HASH>
    if (msg === "client" || msg === "slave") {
      // Greeting, nothing special to do.
      return;
    }

    if (msg.startsWith("search ")) {
      const parts = msg.split(/\s+/);
      // Expected forms:
      // - search <MD5_HASH>
      // - search <MD5_HASH> <BEGIN> <END>
      const hash = parts[1];
      const begin = parts[2];
      const end = parts[3];
      handleSearch(ws, hash, begin, end);
      return;
    }

    if (msg === "stop" || msg === "exit") {
      console.log("[proxy] received stop/exit, closing connection");
      ws.close();
      return;
    }

    console.warn("[proxy] unknown command:", msg);
  });

  ws.on("close", () => {
    console.log("[proxy] tester disconnected");
  });

  ws.on("error", (err) => {
    console.error("[proxy] WebSocket error:", err);
  });
});

