# SmileCare Dental AI Assistant — System Architecture

## 1. Purpose

This document defines the planned backend architecture for the SmileCare Dental AI Assistant. The system must:

- Support multiple users making concurrent requests.
- Avoid unnecessary AI API calls for repeated questions.
- Protect the service and AI provider through rate and concurrency limits.
- Answer clinic-related questions using trusted business information.
- Safely perform actions such as appointment booking.
- Scale horizontally without storing user state inside an API instance.

This plan extends the requirements in `AI_Agent_Backend_Assignment.pdf`. The assignment permits a mock AI function, so the initial implementation can use that mock behind an interface that can later be connected to a real AI provider.

## 2. Assignment Requirements

The `POST /chat` endpoint must support these intents:

- `BOOK_APPOINTMENT`
- `ASK_TIMINGS`
- `ASK_SERVICES`
- `GENERAL_QUERY`

It must accept a user message, detect intent, use SmileCare Dental business information, extract booking details such as service and date, and return a structured response.

## 3. High-Level Architecture

```text
Clients
   |
Load Balancer / API Gateway
   |
Stateless Express API Instances
   |
   +-- Request validation and authentication
   +-- Per-user or per-IP rate limiter --------+
   +-- Deterministic FAQ and intent fast path   |
   +-- Redis response cache --------------------+--> Redis
   +-- AI concurrency guard --------------------+
   +-- Mock or real AI provider
   +-- Booking service ----------------------------> Persistent Database
```

API instances remain stateless. Any instance can handle any request, allowing more instances to be added behind a load balancer as traffic grows. Shared coordination data, such as rate-limit counters and safe cached responses, is stored in Redis.

Redis is an optimization and coordination layer. It is not the source of truth for appointments.

## 4. Request Processing Flow

Each chat request follows this sequence:

1. Assign a request ID for tracing.
2. Validate the message, message length, user or session identifier, and optional idempotency key.
3. Apply the per-user or per-IP request-rate limit.
4. Check for deterministic clinic questions such as timings, services, contact information, or greetings.
5. Normalize an eligible question and check Redis for a cached response.
6. Return immediately when a valid cached response is found.
7. On a cache miss, acquire an available AI concurrency slot.
8. Call the mock or real AI provider asynchronously.
9. Validate and normalize the AI result.
10. Cache the result only when it is informational and safe to reuse.
11. If the intent is `BOOK_APPOINTMENT`, pass the extracted information to the booking service.
12. Return a consistent structured response.

## 5. Deterministic FAQ Fast Path

Known business questions should not require an AI call. The application can answer questions about the following directly from trusted clinic configuration:

- Operating hours
- Available services
- Clinic phone number
- Clinic email address
- Common greetings

This produces predictable answers, reduces latency, and avoids AI API cost. AI should be reserved for queries that cannot be confidently answered by deterministic business logic.

## 6. Redis Caching Strategy

### 6.1 Cache Eligibility

The system may cache:

- `ASK_TIMINGS` responses
- `ASK_SERVICES` responses
- Safe, informational `GENERAL_QUERY` responses

The system must not cache:

- Appointment booking responses
- Action results
- Messages containing personal or sensitive information
- Responses containing a user's name, email, phone number, or appointment details
- Uncertain or provider-error responses

### 6.2 Cache Keys

A versioned cache-key format should be used:

```text
chat:v1:<language>:<business-data-version>:<normalized-question-hash>
```

The normalized message should be lowercased, trimmed, and have repeated whitespace and harmless punctuation normalized. A hash prevents raw user questions from appearing in Redis keys.

The business-data version ensures that changing clinic hours, contact information, or services invalidates old answers without requiring a full Redis scan.

### 6.3 Expiration and Invalidation

- Use a starting TTL of 6–24 hours for stable business information.
- Add small random TTL variation to avoid many entries expiring simultaneously.
- Store the structured response, including reply, intent, and safe metadata.
- Increment the business-data version when clinic data changes.

### 6.4 Cache Stampede Protection

When many identical cache misses arrive together, the system should use short-lived request coalescing or a Redis lock. One request generates the response while the others briefly wait and then read the populated cache.

The lock must expire automatically so a failed process cannot leave the cache key permanently blocked.

## 7. Rate and Concurrency Limiting

Request-rate limiting and AI concurrency limiting solve different problems. Both are required.

### 7.1 Per-User Request-Rate Limit

Use a Redis-backed token-bucket or sliding-window limiter:

- Prefer an authenticated user ID as the limiter key.
- Fall back to IP address for anonymous users.
- A reasonable starting policy is 10 requests per minute per user with a small burst allowance.
- Return `429 Too Many Requests` and a `Retry-After` value when exceeded.

The exact limits should be configurable through environment variables and adjusted using production metrics.

### 7.2 AI Concurrency Guard

Limit the number of simultaneous requests sent to the AI provider:

- Apply a global concurrency limit across API instances.
- Apply a smaller per-user concurrency limit to prevent one user consuming all capacity.
- Use a bounded, short-lived waiting queue when all slots are occupied.
- Reject excess queued work with `429` and `Retry-After`.
- Release slots on success, error, cancellation, or timeout.

### 7.3 Timeouts and Circuit Breaking

- Set a strict timeout for AI calls.
- Retry only safe transient failures and use limited exponential backoff.
- Open a circuit breaker when the provider repeatedly fails.
- Continue serving deterministic clinic answers while the AI provider is unavailable.

These controls prevent a slow external provider from exhausting API memory, sockets, or worker capacity.

## 8. Appointment Booking Safety

Appointment booking is a side effect and must not use the response-cache path.

- Store appointments in a persistent database.
- Validate that the service is supported.
- Require a usable date and any other mandatory details before booking.
- Use an idempotency key so network retries cannot create duplicate appointments.
- Check availability and create the booking transactionally.
- Never report success until persistence succeeds.
- Keep intent detection separate from action execution.

Redis may temporarily coordinate availability checks or locks, but the database remains the authoritative record.

## 9. Suggested Project Structure

```text
src/
  controllers/     HTTP request and response translation
  routes/          Endpoint definitions
  middleware/      Validation, request IDs, rate limiting, error handling
  services/
    chat/           Conversation orchestration
    intent/         Intent classification
    faq/            Deterministic clinic answers
    cache/          Redis abstraction and cache policy
    llm/            Mock and real AI provider adapters
    booking/        Appointment business rules
  repositories/    Persistent appointment data access
  data/             Clinic services, timings, and contact information
  config/           Environment-driven configuration
  utils/            Focused shared helpers
```

Controllers should remain thin. The chat service coordinates the workflow, while cache, AI, FAQ, and booking behavior remain independently testable.

## 10. Failure Behaviour

### Redis Failure

- Continue answering requests without shared caching.
- Use a conservative in-process rate limiter as temporary fallback protection.
- Record metrics and logs for the Redis failure.
- Do not fail appointment persistence merely because the response cache is unavailable.

### AI Provider Failure

- Continue serving deterministic clinic information.
- Return a clear temporary failure for questions that require AI.
- Do not return invented business information.

### Database Failure

- Do not claim that an appointment was booked.
- Return a retryable service error.
- Preserve idempotency so a later retry remains safe.

### Client Cancellation or Timeout

- Cancel upstream work where supported.
- Release concurrency capacity.
- Preserve booking idempotency if the outcome is temporarily unknown to the client.

## 11. Observability

Structured logs and metrics should cover:

- Request count, latency, and error rate
- Requests by intent
- Cache hit and miss rate
- AI calls avoided by deterministic answers and caching
- AI latency, timeout rate, token usage, and estimated cost
- Rate-limit rejections
- Current AI concurrency and queue depth
- Booking attempts, successes, failures, and duplicate prevention
- Redis and database availability

Logs must not expose raw personal information, secrets, or complete user messages.

## 12. Security and Privacy

- Validate and cap request-body and message sizes.
- Keep secrets in environment variables or a secrets manager.
- Authenticate users when the application moves beyond anonymous demonstration use.
- Avoid storing raw questions when a hash or redacted form is sufficient.
- Do not cache personal or booking-related content.
- Apply transport encryption and database access controls in deployed environments.
- Treat AI output as untrusted input and validate it before performing an action.

## 13. Scaling Approach

The first deployment may use one API instance and one Redis instance. As traffic grows:

1. Add multiple stateless API instances behind a load balancer.
2. Use managed Redis with replication and automatic failover.
3. Use connection pooling for Redis and the appointment database.
4. Autoscale API instances using request latency, CPU, and AI queue depth.
5. Scale the persistent database independently.
6. Introduce Redis clustering only when measured Redis throughput or memory requires it.

No architecture can guarantee the absence of every bottleneck. This design isolates likely constraints—the AI provider, Redis, and database—and makes them measurable and independently scalable.

## 14. Delivery Phases

### Phase 1: Assignment MVP

- Express server and `POST /chat`
- Four required intents
- Mock AI provider
- Deterministic business answers
- Appointment extraction
- Input validation and centralized error handling
- Unit tests and README documentation

### Phase 2: Cost Controls

- Redis connection and cache abstraction
- Safe cache eligibility policy
- Versioned cache keys and TTL
- Cache stampede protection
- Cache metrics

### Phase 3: Traffic Protection

- Distributed per-user or per-IP rate limiter
- Per-user and global AI concurrency limits
- Bounded waiting queue
- Provider timeout and circuit breaker

### Phase 4: Horizontal Scaling

- Multiple stateless API replicas
- Load balancer
- Shared Redis coordination
- Load and concurrency testing

### Phase 5: Production Booking

- Persistent appointment database
- Availability checks
- Transactional booking
- Idempotency protection
- Security, audit, and operational monitoring

## 15. Initial Architecture Decisions

- Use Node.js and Express to align with the assignment.
- Keep API servers stateless.
- Put the mock AI behind an interchangeable provider interface.
- Answer trusted clinic FAQs deterministically before considering AI.
- Use Redis for safe response caching and distributed traffic coordination.
- Use a persistent database as the appointment source of truth.
- Apply both request-rate limits and AI concurrency limits.
- Never cache booking actions or personal information.
- Add complexity in phases, guided by measured traffic and bottlenecks.
