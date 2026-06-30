function positiveInteger(value, fallback, name) {
  const parsed = Number.parseInt(value ?? fallback, 10);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }

  return parsed;
}

function trustProxyValue(value) {
  if (value === undefined || value === "false") {
    return false;
  }

  if (value === "true") {
    return true;
  }

  const hops = Number.parseInt(value, 10);
  return Number.isInteger(hops) && hops >= 0 ? hops : value;
}

export function loadConfig(env = process.env) {
  return Object.freeze({
    nodeEnv: env.NODE_ENV ?? "development",
    port: positiveInteger(env.PORT, 3002, "PORT"),
    trustProxy: trustProxyValue(env.TRUST_PROXY),
    bodyLimit: env.BODY_LIMIT ?? "16kb",
    messageMaxLength: positiveInteger(
      env.MESSAGE_MAX_LENGTH,
      1000,
      "MESSAGE_MAX_LENGTH",
    ),
    redisUrl: env.REDIS_URL?.trim() || null,
    redisKeyPrefix: env.REDIS_KEY_PREFIX?.trim() || "smilecare",
    cacheTtlSeconds: positiveInteger(
      env.CACHE_TTL_SECONDS,
      21_600,
      "CACHE_TTL_SECONDS",
    ),
    businessDataVersion: env.BUSINESS_DATA_VERSION?.trim() || "1",
    rateLimitWindowSeconds: positiveInteger(
      env.RATE_LIMIT_WINDOW_SECONDS,
      60,
      "RATE_LIMIT_WINDOW_SECONDS",
    ),
    rateLimitMaxRequests: positiveInteger(
      env.RATE_LIMIT_MAX_REQUESTS,
      10,
      "RATE_LIMIT_MAX_REQUESTS",
    ),
    aiMaxConcurrency: positiveInteger(
      env.AI_MAX_CONCURRENCY,
      20,
      "AI_MAX_CONCURRENCY",
    ),
    aiMaxQueueSize: positiveInteger(
      env.AI_MAX_QUEUE_SIZE,
      100,
      "AI_MAX_QUEUE_SIZE",
    ),
    aiQueueTimeoutMs: positiveInteger(
      env.AI_QUEUE_TIMEOUT_MS,
      5_000,
      "AI_QUEUE_TIMEOUT_MS",
    ),
    aiRequestTimeoutMs: positiveInteger(
      env.AI_REQUEST_TIMEOUT_MS,
      10_000,
      "AI_REQUEST_TIMEOUT_MS",
    ),
  });
}
