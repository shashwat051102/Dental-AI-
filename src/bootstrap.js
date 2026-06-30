import { createApp } from "./app.js";
import { loadConfig } from "./config/index.js";
import { closeRedis, connectRedis } from "./config/redis.js";
import { ChatController } from "./controllers/chat.controller.js";
import { clinic } from "./data/clinic.js";
import { createErrorHandler } from "./middleware/error-handler.js";
import { createRateLimiter } from "./middleware/rate-limiter.js";
import { validateChatRequest } from "./middleware/validate-chat.js";
import { InMemoryAppointmentRepository } from "./repositories/in-memory-appointment.repository.js";
import { createChatRouter } from "./routes/chat.routes.js";
import { BookingService } from "./services/booking/booking.service.js";
import {
  MemoryCacheStore,
  RedisCacheStore,
} from "./services/cache/cache.store.js";
import { ResponseCache } from "./services/cache/cache.service.js";
import { ChatService } from "./services/chat/chat.service.js";
import { FaqService } from "./services/faq/faq.service.js";
import { IntentService } from "./services/intent/intent.service.js";
import { ConcurrencyGate } from "./services/llm/concurrency-gate.js";
import { LlmService } from "./services/llm/llm.service.js";
import { MockLlmProvider } from "./services/llm/mock-llm.provider.js";

export async function createRuntime({
  config = loadConfig(),
  connectToRedis = true,
  redisClient: providedRedisClient = null,
  logger = console,
} = {}) {
  const redisClient =
    providedRedisClient ??
    (connectToRedis ? await connectRedis(config, logger) : null);

  const cacheStore = redisClient
    ? new RedisCacheStore(redisClient)
    : new MemoryCacheStore();
  const responseCache = new ResponseCache({
    store: cacheStore,
    keyPrefix: config.redisKeyPrefix,
    businessDataVersion: config.businessDataVersion,
    ttlSeconds: config.cacheTtlSeconds,
    lockTtlMs: config.aiRequestTimeoutMs + 2_000,
    logger,
  });
  const appointmentRepository = new InMemoryAppointmentRepository();
  const bookingService = new BookingService({
    appointmentRepository,
    clinic,
  });
  const concurrencyGate = new ConcurrencyGate({
    maxConcurrency: config.aiMaxConcurrency,
    maxQueueSize: config.aiMaxQueueSize,
    queueTimeoutMs: config.aiQueueTimeoutMs,
  });
  const llmService = new LlmService({
    provider: new MockLlmProvider(),
    concurrencyGate,
    requestTimeoutMs: config.aiRequestTimeoutMs,
  });
  const chatService = new ChatService({
    intentService: new IntentService(),
    faqService: new FaqService(clinic),
    responseCache,
    llmService,
    bookingService,
  });
  const chatController = new ChatController(chatService);
  const rateLimiter = createRateLimiter({
    redisClient,
    keyPrefix: config.redisKeyPrefix,
    windowSeconds: config.rateLimitWindowSeconds,
    maxRequests: config.rateLimitMaxRequests,
    logger,
  });
  const chatValidation = validateChatRequest(config);
  const errorHandler = createErrorHandler({
    nodeEnv: config.nodeEnv,
    logger,
  });
  const chatRouter = createChatRouter({
    chatController,
    rateLimiter,
    chatValidation,
  });
  const app = createApp({
    config,
    chatRouter,
    errorHandler,
    redisClient,
  });

  return {
    app,
    dependencies: {
      appointmentRepository,
      cacheStore,
      chatService,
      concurrencyGate,
      redisClient,
    },
    async close() {
      await cacheStore.close();
      await closeRedis(redisClient);
    },
  };
}
