export class ChatService {
  constructor({
    intentService,
    faqService,
    responseCache,
    llmService,
    bookingService,
  }) {
    this.intentService = intentService;
    this.faqService = faqService;
    this.responseCache = responseCache;
    this.llmService = llmService;
    this.bookingService = bookingService;
  }

  async respond({ message, userId, idempotencyKey }) {
    const classification = this.intentService.classify(message);
    const { intent, service, date } = classification;

    if (intent === "BOOK_APPOINTMENT") {
      const booking = await this.bookingService.requestBooking({
        service,
        date,
        userId,
        idempotencyKey,
      });

      return {
        reply: booking.reply,
        intent,
        service,
        date,
        appointment: booking.appointment,
        source: "booking",
        cacheHit: false,
      };
    }

    const faq = this.faqService.answer({ intent, message });
    if (faq) {
      return {
        reply: faq.reply,
        intent,
        service,
        date,
        source: faq.source,
        cacheHit: false,
      };
    }

    const result = await this.responseCache.getOrCreate(message, async () => {
      const generated = await this.llmService.generate(message);
      return {
        reply: generated.reply,
        intent: generated.intent ?? intent,
        service,
        date,
        source: "llm",
        cacheHit: false,
      };
    });

    return result.cacheHit
      ? { ...result.value, source: "cache", cacheHit: true }
      : result.value;
  }
}
