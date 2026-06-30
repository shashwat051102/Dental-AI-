import { Router } from "express";

export function createChatRouter({
  chatController,
  rateLimiter,
  chatValidation,
}) {
  const router = Router();
  router.post("/", rateLimiter, chatValidation, chatController.chat);
  return router;
}
