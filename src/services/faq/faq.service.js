const CONTACT_TERMS = /\b(phone|call|contact|email|reach)\b/i;
const GREETING = /^(hi|hello|hey|good\s+(morning|afternoon|evening))[!. ]*$/i;

export class FaqService {
  constructor(clinic) {
    this.clinic = clinic;
  }

  answer({ intent, message }) {
    if (intent === "ASK_TIMINGS") {
      const { days, opensAt, closesAt } = this.clinic.hours;
      return {
        reply: `We are open ${days} from ${opensAt} to ${closesAt}.`,
        source: "faq",
      };
    }

    if (intent === "ASK_SERVICES") {
      const services = this.clinic.services;
      const formatted = `${services.slice(0, -1).join(", ")} and ${services.at(-1)}`;
      return {
        reply: `We provide ${formatted}.`,
        source: "faq",
      };
    }

    if (CONTACT_TERMS.test(message)) {
      return {
        reply: `You can reach ${this.clinic.name} at ${this.clinic.phone} or ${this.clinic.email}.`,
        source: "faq",
      };
    }

    if (GREETING.test(message)) {
      return {
        reply: `Hello! Welcome to ${this.clinic.name}. How can I help you today?`,
        source: "faq",
      };
    }

    return null;
  }
}
