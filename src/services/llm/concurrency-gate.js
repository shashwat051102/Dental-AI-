import { AppError } from "../../errors/app-error.js";

export class ConcurrencyGate {
  constructor({ maxConcurrency, maxQueueSize, queueTimeoutMs }) {
    this.maxConcurrency = maxConcurrency;
    this.maxQueueSize = maxQueueSize;
    this.queueTimeoutMs = queueTimeoutMs;
    this.active = 0;
    this.queue = [];
  }

  async run(task) {
    const release = await this.acquire();

    try {
      return await task();
    } finally {
      release();
    }
  }

  acquire() {
    if (this.active < this.maxConcurrency) {
      this.active += 1;
      return Promise.resolve(this.createRelease());
    }

    if (this.queue.length >= this.maxQueueSize) {
      return Promise.reject(
        new AppError("The AI service is currently at capacity", {
          status: 429,
          code: "AI_CAPACITY_EXCEEDED",
          details: { retryAfterSeconds: 1 },
        }),
      );
    }

    return new Promise((resolve, reject) => {
      const entry = { resolve, reject, timer: null };
      entry.timer = setTimeout(() => {
        const index = this.queue.indexOf(entry);
        if (index >= 0) {
          this.queue.splice(index, 1);
        }

        reject(
          new AppError("Timed out waiting for AI capacity", {
            status: 429,
            code: "AI_QUEUE_TIMEOUT",
            details: { retryAfterSeconds: 1 },
          }),
        );
      }, this.queueTimeoutMs);
      entry.timer.unref?.();
      this.queue.push(entry);
    });
  }

  createRelease() {
    let released = false;

    return () => {
      if (released) {
        return;
      }
      released = true;

      const next = this.queue.shift();
      if (next) {
        clearTimeout(next.timer);
        next.resolve(this.createRelease());
      } else {
        this.active -= 1;
      }
    };
  }
}
