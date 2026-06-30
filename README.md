# SmileCare Dental AI Assistant

A structured Express backend for clinic questions and appointment requests. It follows the requirements in `AI_Agent_Backend_Assignment.pdf` and the scaling plan in `SYSTEM_ARCHITECTURE.md`.

## Current Capabilities

- `POST /chat` with the four required intents
- Deterministic answers for timings, services, contact details, and greetings
- Service and date extraction for booking requests
- In-memory appointment repository with idempotent retries
- Mock AI provider behind a replaceable provider interface
- Safe Redis response-cache abstraction with an in-memory fallback
- Duplicate cache-miss coalescing to prevent concurrent redundant AI calls
- Redis-backed per-user/IP rate limiting with a local fallback
- AI concurrency limit, bounded queue, and request timeout
- Request IDs, input validation, centralized errors, and health endpoint
- Automated unit and HTTP integration tests

## Requirements

- Node.js 20 or newer
- Docker Desktop or another Docker-compatible runtime for local Redis

## Setup

```bash
npm install
npm run redis:up
```

Copy `.env.example` to `.env` and adjust values as needed. A local `.env` is already configured with:

```text
PORT=3002
REDIS_URL=redis://127.0.0.1:6380
```

The start and development scripts load `.env` automatically. If Redis is unavailable, the application continues with in-memory caching and rate limiting.

## Run

```bash
npm start
```

The API listens on `http://localhost:3002` by default because ports 3000 and 3001 are already reserved by local services.

Useful Redis commands:

```bash
npm run redis:up
npm run redis:logs
npm run redis:down
```

## Test

```bash
npm test
```

## API

### Health

```http
GET /health
```

### Chat

```http
POST /chat
Content-Type: application/json
X-User-Id: patient-123
Idempotency-Key: optional-booking-retry-key

{
  "message": "Book root canal tomorrow"
}
```

Example response:

```json
{
  "reply": "Your Root Canal appointment request for Tomorrow has been recorded.",
  "intent": "BOOK_APPOINTMENT",
  "service": "Root Canal",
  "date": "Tomorrow",
  "appointment": {
    "id": "generated-uuid",
    "service": "Root Canal",
    "requestedDate": "Tomorrow",
    "status": "REQUESTED",
    "createdAt": "2026-06-30T12:00:00.000Z"
  },
  "source": "booking",
  "cacheHit": false,
  "requestId": "generated-request-id"
}
```

Example request:

```bash
curl -X POST http://localhost:3002/chat \
  -H "Content-Type: application/json" \
  -H "X-User-Id: patient-123" \
  -d "{\"message\":\"What are your timings?\"}"
```

## Source Structure

```text
src/
  controllers/    HTTP translation only
  routes/         Endpoint definitions
  middleware/     Validation, request ID, rate limiting, errors
  services/
    chat/          Conversation orchestration
    intent/        Intent classification and entity extraction
    faq/           Deterministic clinic answers
    cache/         Redis/in-memory cache abstraction
    llm/           Mock/real provider abstraction and concurrency control
    booking/       Appointment rules
  data/            Clinic configuration
  repositories/    Appointment data access
  config/          Environment-driven settings and Redis connection
```

## Redis Behaviour

When `REDIS_URL` is configured:

- Eligible general responses are stored in Redis using a normalized, hashed key.
- A short Redis lock coalesces identical misses across API replicas.
- Rate-limit counters are shared by all API replicas.
- Business-data versioning can invalidate stale response entries.

FAQ responses are produced directly from trusted clinic data and do not invoke the AI provider. Booking and likely personal messages are never response-cached.

## Current Persistence Boundary

Appointments currently use the in-memory repository so the assignment runs without external infrastructure. The repository is intentionally isolated; a database-backed implementation can replace it without changing the controller or chat workflow. Production deployment should use transactional persistent storage and enforce idempotency with a database uniqueness constraint.
