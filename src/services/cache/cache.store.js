export class MemoryCacheStore {
  constructor() {
    this.entries = new Map();
  }

  async get(key) {
    const entry = this.entries.get(key);
    if (!entry) {
      return null;
    }

    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return null;
    }

    return entry.value;
  }

  async set(key, value, ttlSeconds) {
    this.entries.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async close() {
    this.entries.clear();
  }
}

export class RedisCacheStore {
  constructor(client) {
    this.client = client;
  }

  async get(key) {
    return this.client.get(key);
  }

  async set(key, value, ttlSeconds) {
    await this.client.set(key, value, { EX: ttlSeconds });
  }

  async acquireLock(key, token, ttlMs) {
    const result = await this.client.set(key, token, {
      NX: true,
      PX: ttlMs,
    });
    return result === "OK";
  }

  async releaseLock(key, token) {
    await this.client.eval(
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
      {
        keys: [key],
        arguments: [token],
      },
    );
  }

  async close() {}
}
