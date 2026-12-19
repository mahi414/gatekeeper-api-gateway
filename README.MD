# Gatekeeper — Custom High-Performance API Gateway & Reverse Proxy

Gatekeeper is a custom API Gateway built from scratch using **Node.js core HTTP modules**. It acts as a single entry point for multiple backend services and provides request routing, reverse proxying, authentication, rate limiting, fault tolerance, structured logging, and performance monitoring.

The project focuses on understanding how API gateways work internally, including request forwarding, middleware execution, backend communication, failure handling, and observability.

> **Project status:** Core gateway functionality, authentication, rate limiting, circuit breaker, and monitoring are implemented. Caching and load balancing are planned extensions.

---

## Architecture

```text
                         Client
                           |
                           v
                  +------------------+
                  |    Gatekeeper    |
                  |   Port: 8000     |
                  +------------------+
                           |
                           v
                  +------------------+
                  |      Router      |
                  | Route Matching   |
                  | Path Rewriting   |
                  +------------------+
                           |
                           v
                  +------------------+
                  |    Middleware    |
                  | Request Logger   |
                  | JWT Auth         |
                  | Rate Limiter     |
                  +------------------+
                           |
                           v
                  +------------------+
                  |   Reverse Proxy  |
                  | Request Forward  |
                  +------------------+
                           |
                           v
                  +------------------+
                  |  Circuit Breaker |
                  +------------------+
                           |
             +-------------+-------------+
             |             |             |
             v             v             v
        User Service  Product Service Payment Service
         :4001          :4002          :4003


             Monitoring and Observability

             Gatekeeper /metrics
                    |
                    v
                Prometheus
                 :9090
                    |
                    v
                 Grafana
                  :3000
```

## Tech Stack

| Technology | Purpose |
|---|---|
| Node.js | Core gateway implementation |
| HTTP module | HTTP server and reverse proxy |
| JavaScript | Application logic |
| JSON | Route configuration |
| jsonwebtoken | JWT authentication |
| limiter | Token-bucket rate limiting |
| Opossum | Circuit breaker |
| Pino | Structured logging |
| prom-client | Prometheus metrics |
| Prometheus | Metrics collection |
| Grafana | Monitoring dashboards |
| Docker | Running monitoring services |
| Jest | Router and integration tests |
| k6 | Load and performance testing |
| Postman / curl | Manual API testing |

**Implementation detail:** Gatekeeper uses Node.js built-in HTTP modules rather than Express. The gateway handles request routing and forwarding directly.

---

## Implemented Features

### 1. Configurable Request Routing

- Routes requests to different backend services.
- Uses route prefixes to identify the target service.
- Supports path rewriting before forwarding.
- Supports public and protected route configuration.
- Keeps route definitions separate from gateway logic.

Example route configuration:

```json
{
  "prefix": "/api/users",
  "upstream": "http://localhost:4001",
  "stripPrefix": "/api",
  "public": false
}
```

Example request rewriting:

```text
Client request:
GET /api/users/101

Forwarded request:
GET http://localhost:4001/users/101
```

### 2. Reverse Proxy

Gatekeeper forwards incoming HTTP requests to the appropriate backend service.

Implemented capabilities:

- Forwards requests and responses.
- Rewrites request paths based on route configuration.
- Handles request bodies and response streams.
- Sets the upstream Host header.
- Removes hop-by-hop HTTP headers.
- Handles client disconnections.
- Handles upstream errors and timeouts.

The proxy is implemented using Node.js HTTP functionality.

### 3. Middleware Pipeline

The gateway uses a middleware pipeline to process incoming requests.

Current middleware:

- **Request Logger:** Records incoming requests and response information.
- **Authorization:** Validates JWT tokens for protected routes.
- **Rate Limiter:** Restricts excessive requests from individual client IP addresses.

Middleware execution is managed through a shared middleware runner.

### 4. JWT Authentication

Authentication is implemented using `jsonwebtoken`.

Features:

- HS256 token verification.
- Public routes bypass authentication.
- Protected routes require a valid Bearer token.
- Expired and invalid tokens are rejected.
- Missing JWT configuration is handled explicitly.
- Authenticated user information is attached to the request.

Example:

```http
Authorization: Bearer <JWT_TOKEN>
```

**Trusted user identity:** The gateway removes client-provided `x-user-id` headers and injects the authenticated user's ID from the verified JWT. This prevents clients from spoofing user identity through custom headers.

### 5. Rate Limiting

Gatekeeper implements a token-bucket rate limiter using the `limiter` package.

Current default configuration:

- 10 tokens per second per client IP.
- Excess requests receive HTTP `429 Too Many Requests`.
- A `Retry-After` response header communicates the retry delay.
- Inactive client entries are periodically cleaned up.

The limiter was tested using manual requests and k6.

### 6. Circuit Breaker

Gatekeeper uses the **Opossum** library to prevent repeated requests to failing upstream services.

Current configuration:

| Setting | Value |
|---|---:|
| Timeout | 3000 ms |
| Error threshold | 50% |
| Reset timeout | 5000 ms |
| Volume threshold | 4 |

Circuit breaker states:

- **Closed:** Requests are allowed.
- **Open:** Requests are rejected temporarily.
- **Half-open:** The system checks whether the upstream service has recovered.

The gateway handles upstream failures and returns appropriate error responses:

- `502 Bad Gateway` for upstream failures.
- `503 Service Unavailable` when the circuit breaker is open.

Circuit breaker state changes and failures are logged.

### 7. Structured Logging

Gatekeeper uses Pino for structured application logging.

Logs provide information about:

- Incoming requests.
- HTTP methods and paths.
- Response status codes.
- Request duration.
- Upstream failures.
- Circuit breaker state changes.

### 8. Prometheus Metrics

Gatekeeper exposes a `/metrics` endpoint using `prom-client`.

Implemented metrics include:

| Metric | Purpose |
|---|---|
| `gatekeeper_requests_total` | Total incoming requests |
| `gatekeeper_successful_requests_total` | Successful requests |
| `gatekeeper_client_errors_total` | Client error responses |
| `gatekeeper_server_errors_total` | Server error responses |
| `gatekeeper_rate_limited_requests_total` | Rate-limited requests |
| `gatekeeper_backend_requests_total` | Requests forwarded to backends |
| `gatekeeper_request_duration_seconds` | Request duration histogram |
| `gatekeeper_cache_hits_total` | Cache hit counter |
| `gatekeeper_cache_misses_total` | Cache miss counter |

The cache-related metrics are defined for future use; caching is not yet integrated into the request flow.

### 9. Grafana Monitoring

Prometheus and Grafana run through Docker.

- Prometheus collects metrics from Gatekeeper.
- Grafana visualizes the collected metrics.
- The gateway exposes metrics at `/metrics`.

Dashboard panels created:

- Total Requests
- Request Duration
- Client Errors Per Second
- Server Errors Per Second
- Backend Requests Per Second
- p50 / p95 / p99 Request Latency
- Cache Hits Per Second

Prometheus successfully scraped the gateway and its own metrics endpoint.

---

## Backend Services

Gatekeeper currently routes requests to multiple backend services.

| Service | Port | Purpose |
|---|---:|---|
| User Service | 4001 | User-related endpoints |
| Product Service | 4002 | Product-related endpoints |
| Payment Service | 4003 | Payment-related endpoints |

Example requests through the gateway:

```http
GET http://localhost:8000/api/users/101
GET http://localhost:8000/api/products/getAllProducts
POST http://localhost:8000/api/payments
```

---

## Testing and Validation

Testing has been performed using Jest, Postman, curl, and k6.

### Automated Tests

| Test | Result |
|---|---|
| Router tests | 6 passed |
| Proxy integration tests | 2 passed |
| Total active automated tests | 8 passed |

The integration tests use a temporary mock backend and an injected route configuration. This avoids depending on a separately running backend during the integration test.

**Load-balancer tests:** Round-robin and least-connections test files were present, but their implementation modules were not available. They are excluded from the active test run and are not counted as passing tests. Load balancing is not implemented yet.

### Manual Functional Tests

| Feature | Validation |
|---|---|
| Health endpoint | Verified |
| Route matching | Verified |
| Path rewriting | Verified |
| Protected route without token | HTTP 401 |
| Protected route with valid JWT | HTTP 200 |
| Public route without token | Verified |
| Invalid/expired JWT handling | Implemented and tested |
| Client identity header protection | Verified |
| Rate limiting | HTTP 429 observed |
| Circuit breaker | HTTP 502 followed by HTTP 503 observed |
| Prometheus scraping | Verified |
| Grafana dashboard | Created and populated |

**Circuit breaker test note:** The observed 502-to-503 behavior is consistent with upstream failures followed by an open circuit. A complete recovery and half-open verification is still pending.

### k6 Performance Benchmark

A local benchmark was run with:

- Virtual users: 20
- Duration: 30 seconds
- Rate limiter temporarily increased to 10,000 tokens per interval to avoid rate limiting during this benchmark.

Observed results:

| Metric | Result |
|---|---:|
| Total Requests | 82,143 |
| Throughput | 2,737.60 requests/sec |
| Average HTTP duration | 7.20 ms |
| Median HTTP duration | 6.78 ms |
| Minimum duration | 3.62 ms |
| Maximum duration | 113.59 ms |
| p90 duration | 9.45 ms |
| p95 duration | 10.18 ms |
| Failed HTTP requests | 0% |

These are results from one local benchmark run, not a production capacity claim or a guaranteed maximum throughput.

---

## Running the Project Locally

### Prerequisites

- Node.js
- npm
- Docker (for Prometheus and Grafana)

### 1. Clone the repository

```bash
git clone https://github.com/mahi414/gatekeeper-api-gateway.git
cd gatekeeper-api-gateway
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env` file:

```env
PORT=8000
JWT_SECRET=your_secure_secret
```

Use a strong secret and keep `.env` out of version control.

### 4. Start the backend services

Open separate terminals:

```bash
npm run user
```

```bash
npm run product
```

```bash
npm run payment
```

### 5. Start Gatekeeper

```bash
npm run dev
```

The gateway runs at:

```text
http://localhost:8000
```

### 6. Verify the gateway

Health endpoint:

```bash
curl http://localhost:8000/health
```

Metrics endpoint:

```bash
curl http://localhost:8000/metrics
```

### 7. Run automated tests

```bash
npm test
```

The active Jest test configuration excludes the unfinished load-balancer test files.

---

## Monitoring

Once the monitoring containers are running:

| Service | URL |
|---|---|
| Gatekeeper | http://localhost:8000 |
| Prometheus | http://localhost:9090 |
| Grafana | http://localhost:3000 |

Example PromQL queries:

**Total backend requests by service**

```promql
sum by (backend) (
  gatekeeper_backend_requests_total
)
```

**Average request latency**

```promql
rate(gatekeeper_request_duration_seconds_sum[1m])
/
rate(gatekeeper_request_duration_seconds_count[1m])
```

**95th percentile request latency by route**

```promql
histogram_quantile(
  0.95,
  sum by (le, route) (
    rate(gatekeeper_request_duration_seconds_bucket[5m])
  )
)
```

---

## Project Structure

```text
gatekeeper/
│
├── src/
│   ├── config/
│   │   └── routes.json
│   ├── middleware/
│   │   ├── implementations/
│   │   │   ├── authorization.js
│   │   │   └── ratelimiter.js
│   │   └── ...
│   ├── proxy/
│   │   └── forward.js
│   ├── resilience/
│   │   └── circuitBreaker.js
│   ├── router/
│   │   └── router.js
│   └── server.js
│
├── services/
│   ├── user-service.js
│   ├── product-service.js
│   └── payment-service.js
│
├── tests/
│   ├── integration/
│   │   └── proxy.test.js
│   ├── router.test.js
│   ├── rate-limit-test.js
│   └── ...
│
├── bench/
│   └── results/
│
├── package.json
└── README.md
```

This is a high-level view; additional project files and configurations are omitted.

---

## Future Improvements

### Caching

Planned implementation:

- LRU cache.
- TTL-based expiration.
- Cache only eligible public GET requests.
- Cache hit and miss tracking.
- Cache invalidation.

### Load Balancing

Planned implementation:

- Round-robin load balancing.
- Least-connections load balancing.
- Multiple upstream instances.
- Backend instance health handling.
- Distribution testing under concurrent traffic.

### Additional Improvements

- Complete circuit breaker recovery testing.
- More extensive integration testing.
- Gradual load testing with increasing virtual users.
- Improved deployment and production-readiness checks.

---

## What This Project Demonstrates

Gatekeeper explores several important backend engineering concepts:

- Building an HTTP server without a web framework.
- Designing a configurable request-routing system.
- Implementing reverse proxy behavior.
- Building middleware pipelines.
- JWT-based authentication and trusted identity propagation.
- Token-bucket rate limiting.
- Fault tolerance through circuit breakers.
- Structured logging and observability.
- Monitoring with Prometheus and Grafana.
- Performance testing with k6.

## Repository

**GitHub:** https://github.com/mahi414/gatekeeper-api-gateway
