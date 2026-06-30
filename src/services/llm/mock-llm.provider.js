import { LlmProvider } from "./llm.provider.js";

export class MockLlmProvider extends LlmProvider {
  async generate(message, { signal } = {}) {
    signal?.throwIfAborted();

    return {
      intent: "GENERAL_QUERY",
      reply:
        `I can help with SmileCare Dental services, operating hours, contact details, ` +
        `and appointment bookings. You asked: "${message}"`,
    };
  }
}
