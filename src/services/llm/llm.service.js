import { AppError } from "../../errors/app-error.js";

export class LlmService {
  constructor({ provider, concurrencyGate, requestTimeoutMs }) {
    this.provider = provider;
    this.concurrencyGate = concurrencyGate;
    this.requestTimeoutMs = requestTimeoutMs;
  }

  async generate(message) {
    return this.concurrencyGate.run(async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.requestTimeoutMs);
      timeout.unref?.();

      try {
        return await this.provider.generate(message, {
          signal: controller.signal,
        });
      } catch (error) {
        if (controller.signal.aborted) {
          throw new AppError("The AI provider timed out", {
            status: 504,
            code: "AI_PROVIDER_TIMEOUT",
          });
        }
        throw error;
      } finally {
        clearTimeout(timeout);
      }
    });
  }
}
