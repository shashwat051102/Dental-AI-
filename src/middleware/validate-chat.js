import { AppError } from "../errors/app-error.js";

export function validateChatRequest({ messageMaxLength }) {
  return function chatValidation(req, _res, next) {
    const message = req.body?.message;
    const userId = req.get("x-user-id");
    const idempotencyKey = req.get("idempotency-key");

    if (typeof message !== "string") {
      return next(
        new AppError("message must be a string", {
          status: 400,
          code: "VALIDATION_ERROR",
          details: [{ field: "message", issue: "Expected a string" }],
        }),
      );
    }

    const trimmedMessage = message.trim();

    if (!trimmedMessage) {
      return next(
        new AppError("message cannot be empty", {
          status: 400,
          code: "VALIDATION_ERROR",
          details: [{ field: "message", issue: "Cannot be empty" }],
        }),
      );
    }

    if (trimmedMessage.length > messageMaxLength) {
      return next(
        new AppError(`message cannot exceed ${messageMaxLength} characters`, {
          status: 400,
          code: "VALIDATION_ERROR",
          details: [
            {
              field: "message",
              issue: `Maximum length is ${messageMaxLength}`,
            },
          ],
        }),
      );
    }

    if (userId && userId.trim().length > 128) {
      return next(
        new AppError("x-user-id cannot exceed 128 characters", {
          status: 400,
          code: "VALIDATION_ERROR",
          details: [{ field: "x-user-id", issue: "Maximum length is 128" }],
        }),
      );
    }

    if (idempotencyKey && idempotencyKey.trim().length > 128) {
      return next(
        new AppError("idempotency-key cannot exceed 128 characters", {
          status: 400,
          code: "VALIDATION_ERROR",
          details: [
            { field: "idempotency-key", issue: "Maximum length is 128" },
          ],
        }),
      );
    }

    req.validatedBody = { message: trimmedMessage };
    return next();
  };
}
