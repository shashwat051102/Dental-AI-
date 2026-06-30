import { createHash, randomUUID } from "node:crypto";

const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const PHONE = /(?:\+?\d[\s().-]*){7,}/;
const POTENTIALLY_PERSONAL =
  /\b(my|mine|i am|i'm|name|patient|appointment|book|today|tomorrow)\b/i;

function normalize(message) {
  return message
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export class ResponseCache {
  constructor({
    store,
    keyPrefix,
    businessDataVersion,
    ttlSeconds,
    lockTtlMs = 15_000,
    logger = console,
  }) {
    this.store = store;
    this.keyPrefix = keyPrefix;
    this.businessDataVersion = businessDataVersion;
    this.ttlSeconds = ttlSeconds;
    this.lockTtlMs = lockTtlMs;
    this.logger = logger;
    this.inFlight = new Map();
  }

  isEligible(message) {
    return (
      !EMAIL.test(message) &&
      !PHONE.test(message) &&
      !POTENTIALLY_PERSONAL.test(message)
    );
  }

  keyFor(message) {
    const digest = createHash("sha256")
      .update(normalize(message))
      .digest("hex");
    return `${this.keyPrefix}:chat:v1:en:${this.businessDataVersion}:${digest}`;
  }

  async get(message) {
    if (!this.isEligible(message)) {
      return null;
    }

    try {
      const serialized = await this.store.get(this.keyFor(message));
      return serialized ? JSON.parse(serialized) : null;
    } catch (error) {
      this.logger.error("Cache read failed", { message: error.message });
      return null;
    }
  }

  async set(message, response) {
    if (!this.isEligible(message)) {
      return;
    }

    try {
      const ttlJitter = Math.floor(Math.random() * Math.max(1, this.ttlSeconds * 0.1));
      await this.store.set(
        this.keyFor(message),
        JSON.stringify(response),
        this.ttlSeconds + ttlJitter,
      );
    } catch (error) {
      this.logger.error("Cache write failed", { message: error.message });
    }
  }

  async getOrCreate(message, producer) {
    if (!this.isEligible(message)) {
      return { value: await producer(), cacheHit: false };
    }

    const existing = await this.get(message);
    if (existing) {
      return { value: existing, cacheHit: true };
    }

    const cacheKey = this.keyFor(message);
    const current = this.inFlight.get(cacheKey);
    if (current) {
      const result = await current;
      return { value: result.value, cacheHit: true };
    }

    const work = this.createAndCache(message, producer, cacheKey);
    this.inFlight.set(cacheKey, work);

    try {
      return await work;
    } finally {
      this.inFlight.delete(cacheKey);
    }
  }

  async createAndCache(message, producer, cacheKey) {
    const lockKey = `${cacheKey}:lock`;
    const lockToken = randomUUID();
    let lockAcquired = false;

    if (this.store.acquireLock) {
      try {
        lockAcquired = await this.store.acquireLock(
          lockKey,
          lockToken,
          this.lockTtlMs,
        );
      } catch (error) {
        this.logger.error("Cache lock acquisition failed", {
          message: error.message,
        });
      }

      if (!lockAcquired) {
        const waitUntil = Date.now() + Math.min(2_000, this.lockTtlMs);
        while (Date.now() < waitUntil) {
          await new Promise((resolve) => setTimeout(resolve, 50));
          const populated = await this.get(message);
          if (populated) {
            return { value: populated, cacheHit: true };
          }
        }
      }
    }

    try {
      const populated = await this.get(message);
      if (populated) {
        return { value: populated, cacheHit: true };
      }

      const value = await producer();
      await this.set(message, value);
      return { value, cacheHit: false };
    } finally {
      if (lockAcquired) {
        try {
          await this.store.releaseLock(lockKey, lockToken);
        } catch (error) {
          this.logger.error("Cache lock release failed", {
            message: error.message,
          });
        }
      }
    }
  }
}
