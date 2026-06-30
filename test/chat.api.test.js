import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createRuntime } from "../src/bootstrap.js";
import { loadConfig } from "../src/config/index.js";

const silentLogger = {
  info() {},
  error() {},
};

async function startTestApi(t, overrides = {}) {
  const config = {
    ...loadConfig({ NODE_ENV: "test" }),
    rateLimitMaxRequests: 100,
    ...overrides,
  };
  const runtime = await createRuntime({
    config,
    connectToRedis: false,
    logger: silentLogger,
  });
  const server = runtime.app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  t.after(async () => {
    const closed = new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    server.closeAllConnections();
    await closed;
    await runtime.close();
  });

  return { baseUrl, runtime };
}

async function chat(baseUrl, message, headers = {}) {
  return fetch(`${baseUrl}/chat`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify({ message }),
  });
}

test("describes the API at the root route", async (t) => {
  const { baseUrl } = await startTestApi(t);
  const response = await fetch(`${baseUrl}/`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.status, "running");
  assert.equal(body.endpoints.chat, "POST /chat");
});

test("answers timing questions without the LLM", async (t) => {
  const { baseUrl } = await startTestApi(t);
  const response = await chat(baseUrl, "What are your timings?");
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.intent, "ASK_TIMINGS");
  assert.equal(body.source, "faq");
  assert.match(body.reply, /Monday to Friday/);
  assert.ok(body.requestId);
});

test("answers service questions from clinic data", async (t) => {
  const { baseUrl } = await startTestApi(t);
  const response = await chat(baseUrl, "What services do you provide?");
  const body = await response.json();

  assert.equal(body.intent, "ASK_SERVICES");
  assert.equal(body.source, "faq");
  assert.match(body.reply, /Root Canal/);
});

test("records a booking and makes retries idempotent", async (t) => {
  const { baseUrl } = await startTestApi(t);
  const headers = {
    "x-user-id": "patient-1",
    "idempotency-key": "booking-request-1",
  };
  const first = await chat(baseUrl, "Book root canal tomorrow", headers);
  const second = await chat(baseUrl, "Book root canal tomorrow", headers);
  const firstBody = await first.json();
  const secondBody = await second.json();

  assert.equal(firstBody.intent, "BOOK_APPOINTMENT");
  assert.equal(firstBody.service, "Root Canal");
  assert.equal(firstBody.date, "Tomorrow");
  assert.equal(firstBody.appointment.id, secondBody.appointment.id);
});

test("caches eligible repeated general questions", async (t) => {
  const { baseUrl } = await startTestApi(t);
  const first = await chat(baseUrl, "Do you accept walk-ins?");
  const second = await chat(baseUrl, "Do you accept walk-ins?");
  const firstBody = await first.json();
  const secondBody = await second.json();

  assert.equal(firstBody.source, "llm");
  assert.equal(firstBody.cacheHit, false);
  assert.equal(secondBody.source, "cache");
  assert.equal(secondBody.cacheHit, true);
});

test("rejects an empty message", async (t) => {
  const { baseUrl } = await startTestApi(t);
  const response = await chat(baseUrl, "   ");
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error.code, "VALIDATION_ERROR");
});

test("limits excessive requests from one user", async (t) => {
  const { baseUrl } = await startTestApi(t, {
    rateLimitMaxRequests: 2,
  });
  const headers = { "x-user-id": "busy-user" };

  assert.equal((await chat(baseUrl, "Hello", headers)).status, 200);
  assert.equal((await chat(baseUrl, "Hello", headers)).status, 200);

  const limited = await chat(baseUrl, "Hello", headers);
  const body = await limited.json();
  assert.equal(limited.status, 429);
  assert.equal(body.error.code, "RATE_LIMIT_EXCEEDED");
  assert.ok(limited.headers.get("retry-after"));
});
