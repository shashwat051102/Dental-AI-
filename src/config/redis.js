import { createClient } from "redis";

export async function connectRedis(config, logger = console) {
  if (!config.redisUrl) {
    logger.info("REDIS_URL is not set; using in-memory development fallbacks");
    return null;
  }

  const client = createClient({ url: config.redisUrl });
  client.on("error", (error) => {
    logger.error("Redis client error", { message: error.message });
  });

  try {
    await client.connect();
    logger.info("Connected to Redis");
    return client;
  } catch (error) {
    logger.error("Redis connection failed; using in-memory fallbacks", {
      message: error.message,
    });

    if (client.isOpen) {
      await client.close();
    }

    return null;
  }
}

export async function closeRedis(client) {
  if (client?.isOpen) {
    await client.close();
  }
}
