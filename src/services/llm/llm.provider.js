export class LlmProvider {
  async generate(_message, _options = {}) {
    throw new Error("LlmProvider.generate must be implemented");
  }
}
