import express from "express";
import { requestId } from "./middleware/request-id.js";
import { notFound } from "./middleware/error-handler.js";

export function createApp({
  config,
  chatRouter,
  errorHandler,
  redisClient,
}) {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);
  app.use(requestId);
  app.use(express.json({ limit: config.bodyLimit }));

  app.get("/", (_req, res) => {
    res.status(200).json({
      name: "SmileCare Dental AI Assistant",
      status: "running",
      endpoints: {
        health: "GET /health",
        chat: "POST /chat",
      },
    });
  });

  app.get("/health", (_req, res) => {
    res.status(200).json({
      status: "ok",
      redis: redisClient?.isReady ? "connected" : "fallback",
    });
  });

  app.use("/chat", chatRouter);
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
