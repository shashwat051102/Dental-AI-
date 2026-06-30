import test from "node:test";
import assert from "node:assert/strict";
import { IntentService } from "../src/services/intent/intent.service.js";

const service = new IntentService();

test("classifies timing questions", () => {
  assert.deepEqual(service.classify("When are you open?"), {
    intent: "ASK_TIMINGS",
    service: null,
    date: null,
  });
});

test("classifies service questions", () => {
  assert.deepEqual(service.classify("What treatments do you provide?"), {
    intent: "ASK_SERVICES",
    service: null,
    date: null,
  });
});

test("extracts booking service and date", () => {
  assert.deepEqual(service.classify("Book a root canal tomorrow"), {
    intent: "BOOK_APPOINTMENT",
    service: "Root Canal",
    date: "Tomorrow",
  });
});

test("maps teeth cleaning to the canonical service name", () => {
  assert.deepEqual(service.classify("Schedule teeth cleaning next Friday"), {
    intent: "BOOK_APPOINTMENT",
    service: "Dental Cleaning",
    date: "Next Friday",
  });
});

test("uses the general intent when no deterministic intent matches", () => {
  assert.equal(service.classify("Can you help me?").intent, "GENERAL_QUERY");
});
