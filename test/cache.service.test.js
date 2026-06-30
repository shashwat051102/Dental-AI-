import test from "node:test";
import assert from "node:assert/strict";
import { MemoryCacheStore } from "../src/services/cache/cache.store.js";
import { ResponseCache } from "../src/services/cache/cache.service.js";

function createCache() {
  return new ResponseCache({
    store: new MemoryCacheStore(),
    keyPrefix: "test",
    businessDataVersion: "1",
    ttlSeconds: 60,
    logger: { error() {} },
  });
}

test("normalizes equivalent questions to the same cache key", () => {
  const cache = createCache();
  assert.equal(
    cache.keyFor("  Do you accept walk-ins? "),
    cache.keyFor("do you accept walk ins"),
  );
});

test("does not cache likely personal or appointment messages", async () => {
  const cache = createCache();
  const messages = [
    "My name is Alex",
    "Email me at alex@example.com",
    "My number is 9876543210",
    "Book an appointment tomorrow",
  ];

  for (const message of messages) {
    await cache.set(message, { reply: "private" });
    assert.equal(await cache.get(message), null);
  }
});

test("coalesces simultaneous cache misses into one producer call", async () => {
  const cache = createCache();
  let producerCalls = 0;
  const producer = async () => {
    producerCalls += 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return { reply: "One shared result" };
  };

  const results = await Promise.all(
    Array.from({ length: 10 }, () =>
      cache.getOrCreate("Do you accept walk-ins?", producer),
    ),
  );

  assert.equal(producerCalls, 1);
  assert.deepEqual(
    results.map(({ value }) => value.reply),
    Array(10).fill("One shared result"),
  );
});
