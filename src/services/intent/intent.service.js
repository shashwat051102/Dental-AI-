const BOOKING_TERMS = /\b(book|booking|schedule|appointment)\b/i;
const TIMING_TERMS =
  /\b(timing|timings|hours?|open|opening|close|closing|when)\b/i;
const SERVICE_TERMS =
  /\b(service|services|treatment|treatments|offer|provide|available)\b/i;

const SERVICE_ALIASES = new Map([
  ["dental cleaning", "Dental Cleaning"],
  ["teeth cleaning", "Dental Cleaning"],
  ["cleaning", "Dental Cleaning"],
  ["root canal", "Root Canal"],
  ["braces", "Braces"],
  ["teeth whitening", "Teeth Whitening"],
  ["tooth whitening", "Teeth Whitening"],
  ["whitening", "Teeth Whitening"],
]);

const DATE_PATTERNS = [
  /\b(today|tomorrow)\b/i,
  /\b(next\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/i,
  /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
  /\b(\d{4}-\d{2}-\d{2})\b/,
  /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/,
];

function extractService(message) {
  const lowerMessage = message.toLowerCase();
  const aliases = [...SERVICE_ALIASES.keys()].sort(
    (left, right) => right.length - left.length,
  );
  const match = aliases.find((alias) => lowerMessage.includes(alias));
  return match ? SERVICE_ALIASES.get(match) : null;
}

function extractDate(message) {
  for (const pattern of DATE_PATTERNS) {
    const match = message.match(pattern);
    if (match) {
      return match[1]
        .split(/\s+/)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
        .join(" ");
    }
  }

  return null;
}

export class IntentService {
  classify(message) {
    if (BOOKING_TERMS.test(message)) {
      return {
        intent: "BOOK_APPOINTMENT",
        service: extractService(message),
        date: extractDate(message),
      };
    }

    if (TIMING_TERMS.test(message)) {
      return { intent: "ASK_TIMINGS", service: null, date: null };
    }

    if (SERVICE_TERMS.test(message)) {
      return { intent: "ASK_SERVICES", service: null, date: null };
    }

    return { intent: "GENERAL_QUERY", service: null, date: null };
  }
}
