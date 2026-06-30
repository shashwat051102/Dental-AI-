import { createHash } from "node:crypto";
import { AppError } from "../errors/app-error.js";

function opaqueKey(value) {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

class MemoryWindowStore {
  constructor() {
    this.windows = new Map();
  }

  async increment(key, expiresAt) {
    const now = Date.now();
    const current = this.windows.get(key);
    const count = current && current.expiresAt > now ? current.count + 1 : 1;
    this.windows.set(key, { count, expiresAt });

    if (this.windows.size > 10_000) {
      for (const [storedKey, value] of this.windows) {
        if (value.expiresAt <= now) {
          this.windows.delete(storedKey);
        }
      }
    }

    return count;
  }
}

export function createRateLimiter({
  redisClient,
  keyPrefix,
  windowSeconds,
  maxRequests,
  logger = console,
}) {
  const memoryStore = new MemoryWindowStore();
  const windowMs = windowSeconds * 1000;

  return async function rateLimiter(req, res, next) {
    const now = Date.now();
    const windowNumber = Math.floor(now / windowMs);
    const resetAt = (windowNumber + 1) * windowMs;
    const identity = req.get("x-user-id")?.trim() || req.ip || "anonymous";
    const key = `${keyPrefix}:rate:${opaqueKey(identity)}:${windowNumber}`;

    let count;

    if (redisClient?.isReady) {
      try {
        count = await redisClient.incr(key);
        if (count === 1) {
          await redisClient.expire(key, windowSeconds * 2);
        }
      } catch (error) {
        logger.error("Redis rate limiter failed; using local fallback", {
          requestId: req.requestId,
          message: error.message,
        });
      }
    }

    if (count === undefined) {
      count = await memoryStore.increment(key, resetAt);
    }

    const remaining = Math.max(0, maxRequests - count);
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));

    res.set({
      "RateLimit-Limit": String(maxRequests),
      "RateLimit-Remaining": String(remaining),
      "RateLimit-Reset": String(Math.ceil(resetAt / 1000)),
    });

    if (count > maxRequests) {
      res.set("Retry-After", String(retryAfterSeconds));
      return next(
        new AppError("Too many requests. Please try again shortly.", {
          status: 429,
          code: "RATE_LIMIT_EXCEEDED",
          details: { retryAfterSeconds },
        }),
      );
    }

    return next();
  };
}
