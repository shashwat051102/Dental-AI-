import { AppError } from "../errors/app-error.js";

export function notFound(req, _res, next) {
  next(
    new AppError(`Route ${req.method} ${req.originalUrl} was not found`, {
      status: 404,
      code: "NOT_FOUND",
    }),
  );
}

export function createErrorHandler({ nodeEnv, logger = console }) {
  return function errorHandler(error, req, res, _next) {
    const malformedJson = error?.type === "entity.parse.failed";
    const isOperational = error instanceof AppError || malformedJson;
    const status = malformedJson ? 400 : isOperational ? error.status : 500;
    const code = malformedJson
      ? "INVALID_JSON"
      : isOperational
        ? error.code
        : "INTERNAL_ERROR";
    const message =
      status === 500 ? "An unexpected error occurred" : error.message;

    if (status >= 500) {
      logger.error("Request failed", {
        requestId: req.requestId,
        code,
        message: error.message,
        stack: nodeEnv === "development" ? error.stack : undefined,
      });
    }

    const body = {
      error: {
        code,
        message,
        requestId: req.requestId,
      },
    };

    if (isOperational && error.details !== undefined) {
      body.error.details = error.details;
    }

    res.status(status).json(body);
  };
}
