# Gatekeeper --- High-Performance API Gateway & Reverse Proxy

A custom API gateway built with **Node.js core modules** that sits
between clients and backend services. Gatekeeper provides a single entry
point for routing requests, applying middleware, forwarding traffic, and
observing request behavior.

> **Project status:** Core gateway, middleware, load balancing,
> per-instance circuit breakers, metrics, and Docker-based monitoring
> are implemented. Caching is intentionally left as future work in this
> README.

For internal design details, state management, and architectural
trade-offs, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Table of Contents

-   [Overview](#overview)
-   [Architecture](#architecture)
-   [Tech Stack](#tech-stack)
-   [Implemented Features](#implemented-features)
-   [Request Lifecycle](#request-lifecycle)
-   [Project Structure](#project-structure)
-   [Monitoring and Metrics](#monitoring-and-metrics)
-   [Testing and Benchmarking](#testing-and-benchmarking)
-   [Observed Results](#observed-results)
-   [Run Locally](#run-locally)
-   [Future Work](#future-work)

## Overview

Gatekeeper is a custom API gateway and reverse proxy developed using
Node.js without Express. It receives client requests on port `8000`,
matches the incoming path against the route configuration, executes the
configured middleware, and forwards eligible requests to the
corresponding backend service.

The project focuses on backend engineering concepts including request
routing, middleware composition, reverse proxying, authentication, rate
limiting, fault tolerance, observability, and performance testing.

## Architecture

``` text
                         Client / k6
                              |
                              v
                    Gatekeeper API Gateway
                         localhost:8000
                              |
                    Route matching / middleware
                              |
                Load Balancer + Circuit Breakers
              (Round-Robin / Least-Connections)
                              |
       +----------------------+----------------------+
       |                      |                      |
       v                      v                      v
  User Service          Product Service       Payment Service
  :4001, :4011          :4002, :4012               :4003
       |
       v
  Prometheus metrics endpoint (/metrics)
       |
       v
  Prometheus (Docker) ---> Grafana (Docker)
```

Gatekeeper currently runs directly on the host machine. Prometheus and
Grafana run in Docker containers. Prometheus scrapes the gateway through
`host.docker.internal:8000`.

## Tech Stack

  Technology              Purpose
  ----------------------- --------------------------------------------
  Node.js                 Gateway and backend service runtime
  JavaScript (CommonJS)   Application implementation
  Node.js `http` module   HTTP server and reverse proxy requests
  `jsonwebtoken`          JWT verification
  `dotenv`                Environment variable configuration
  `opossum`               Circuit breaker implementation
  `prom-client`           Prometheus counters and histograms
  Prometheus              Metrics collection and time-series storage
  Grafana                 Metrics dashboards and visualization
  Docker Compose          Running Prometheus and Grafana containers
  k6                      Load and performance testing
  Postman / curl          Manual API request testing

## Implemented Features

### 1. Custom API Gateway

-   Built using Node.js core HTTP functionality, without Express.
-   Runs on port `8000`.
-   Provides a single entry point for backend services.
-   Uses route configuration to map incoming API paths to upstream
    services.
-   Forwards requests to the configured backend and returns upstream
    responses to the client.

### 2. Route Matching

-   Routes are maintained in a configuration file.
-   Incoming paths are matched to their configured upstream service.
-   The matched route contains the upstream destination and rewritten
    path used for forwarding.

Example backend services:

  Service           Address
  ----------------- -------------------------
  User service      `http://localhost:4001`
  Product service   `http://localhost:4002`
  Payment service   `http://localhost:4003`

### 3. Middleware Composition

The gateway uses a middleware pipeline so request processing can be
organized into independent functions.

Middleware currently used includes:

-   Request logging
-   Authorization
-   Rate limiting

The middleware pipeline runs before a request is forwarded to the
backend. A middleware can respond directly---for example, rejecting an
unauthorized or rate-limited request---without forwarding it.

### 4. JWT Authentication

-   Uses `jsonwebtoken` to verify incoming Bearer tokens.
-   Verifies tokens using the configured JWT secret and the `HS256`
    algorithm.
-   Checks whether a route is public before requiring authentication.
-   Makes the verified user information available on the request for
    downstream gateway logic.
-   Handles missing or invalid/expired tokens with authentication
    errors.

### 5. Rate Limiting

-   Implements request rate limiting in gateway middleware.
-   Uses the `limiter` package for token-bucket-based limiting.
-   Tracks requests using the client's remote IP address.
-   Returns HTTP `429 Too Many Requests` when the configured limit is
    exceeded.
-   Increments a Prometheus counter when a request is rate-limited.

### 6. Circuit Breaker and Fault Tolerance

-   Uses the **Opossum** circuit breaker package around upstream
    communication.
-   Protects the gateway from repeatedly sending requests to an
    unhealthy backend.
-   Uses the circuit breaker states:
    -   **Closed:** requests are allowed through normally.
    -   **Open:** requests fail fast instead of calling the unhealthy
        upstream.
    -   **Half-open:** a limited probe is allowed to check whether the
        upstream has recovered.
-   Configures a timeout so an upstream that takes too long does not
    hold a request indefinitely.
-   Tested the behavior by running a backend in failure mode and
    observing the circuit-breaker statistics and gateway response.

The circuit breaker is applied around the upstream request path, rather
than around unrelated gateway operations.

### 7. Caching

```{=html}
<!-- Intentionally left for future implementation details, as requested. -->
```
### 8. Load Balancing

-   Distributes traffic across multiple upstream instances configured
    per route in `src/config/routes.json` (with fallback to a single
    `upstream` entry for single-instance routes).
-   Supports two selection strategies:
    -   **Round-Robin** (`src/load-balancer/roundRobin.js`): cycles evenly
        across healthy instances with independent per-pool cursors.
    -   **Least-Connections** (`src/load-balancer/leastConnections.js`):
        selects the healthy instance with the lowest `activeConnections`
        count and decrements via an idempotent `release()` callback on
        completion or failure.
-   Default route configuration:
    -   `/api/users` (`round-robin`): `http://localhost:4001`,
        `http://localhost:4011`
    -   `/api/products` (`least-connections`): `http://localhost:4002`,
        `http://localhost:4012`
-   Health-aware failover: each instance has its own Opossum circuit
    breaker keyed by instance URL; opening a breaker marks
    `instance.healthy = false` so subsequent requests route to remaining
    healthy instances.
-   If no healthy instances remain for a route, Gatekeeper immediately
    returns HTTP `503 Service Unavailable` with `Retry-After: 5`.
## Request Lifecycle

1.  A client sends an HTTP request to Gatekeeper on port `8000`.
2.  The gateway records the incoming request and starts measuring its
    duration.
3.  The router matches the incoming path against the route
    configuration.
4.  The middleware pipeline executes, including logging, authorization,
    and rate limiting.
5.  If middleware rejects the request, Gatekeeper returns the response
    without forwarding it.
6.  Otherwise, the gateway forwards the request to the configured
    backend.
7.  The circuit breaker protects the upstream call from repeated
    failures and excessive waiting.
8.  The gateway returns the backend response to the client.
9.  The response status and request duration are recorded as Prometheus
    metrics.

## Project Structure

The following is a high-level view of the project areas discussed during
implementation. Exact filenames may differ as the project evolves.

``` text
gatekeeper/
├── docs/
│   ├── ARCHITECTURE.md
│   └── Gatekeeper Developer Guide.docx
├── src/
│   ├── config/
│   │   ├── index.js
│   │   ├── logger.js
│   │   ├── rateLimit.js
│   │   └── routes.json
│   ├── load-balancer/
│   │   ├── leastConnections.js
│   │   └── roundRobin.js
│   ├── middleware/
│   │   ├── compose.js
│   │   ├── index.js
│   │   └── implementations/
│   │       ├── authorization.js
│   │       ├── ratelimiter.js
│   │       └── requestLogger.js
│   ├── monitoring/
│   │   └── metrics.js
│   ├── proxy/
│   │   ├── forward.js
│   │   └── headers.js
│   ├── resilience/
│   │   └── circuitBreaker.js
│   ├── router/
│   │   └── router.js
│   └── server.js
├── services/
│   ├── user-service.js
│   ├── product-service.js
│   └── payment-service.js
├── tests/
│   ├── integration/
│   │   ├── loadBalancer.test.js
│   │   └── proxy.test.js
│   ├── leastConnections.test.js
│   ├── roundRobin.test.js
│   └── router.test.js
├── monitoring/
│   └── prometheus.yml
├── k6/
│   └── load-test.js
├── docker-compose.yml
└── README.MD
```

## Monitoring and Metrics

The gateway exposes a Prometheus metrics endpoint at:

``` text
GET http://localhost:8000/metrics
```

Metrics are implemented using `prom-client`.

### Metrics collected

  ------------------------------------------------------------------------------
  Metric                                     What it measures
  ------------------------------------------ -----------------------------------
  `gatekeeper_requests_total`                Total requests received by the
                                             gateway

  `gatekeeper_successful_requests_total`     Responses with 2xx or 3xx status
                                             codes

  `gatekeeper_client_errors_total`           Responses with 4xx status codes

  `gatekeeper_server_errors_total`           Responses with 5xx status codes

  `gatekeeper_rate_limited_requests_total`   Requests rejected by rate limiting

  `gatekeeper_backend_requests_total`        Requests attempted against each
                                             backend, labelled by backend

  `gatekeeper_cache_hits_total`              Cache hits counter

  `gatekeeper_cache_misses_total`            Cache misses counter

  `gatekeeper_request_duration_seconds`      Request-duration histogram,
                                             labelled by method and route
  ------------------------------------------------------------------------------

The request-duration histogram uses buckets:

``` text
0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5 seconds
```

### Monitoring stack

-   **Prometheus** scrapes the gateway metrics every 5 seconds.
-   **Grafana** uses Prometheus as its data source and displays request
    counts, request rates, backend traffic, errors, cache counters, and
    latency percentiles.
-   Prometheus and Grafana are run using Docker Compose.
-   The gateway remains a host process in the current setup.

Useful local URLs:

  Component                 URL
  ------------------------- ---------------------------------
  Gatekeeper health check   `http://localhost:8000/health`
  Gatekeeper metrics        `http://localhost:8000/metrics`
  Prometheus                `http://localhost:9090`
  Prometheus targets        `http://localhost:9090/targets`
  Grafana                   `http://localhost:3000`

## Testing and Benchmarking

### 1. Automated Jest Unit & Integration Tests

Run the unit and integration test suite with:

``` bash
npm test
```

This runs:

-   Unit tests for routing (`tests/router.test.js`), round-robin
    selection (`tests/roundRobin.test.js`), and least-connections
    tracking (`tests/leastConnections.test.js`).
-   Integration tests using live `node:http` upstream servers for HTTP
    forwarding (`tests/integration/proxy.test.js`) and round-robin
    distribution, least-connections concurrency routing, and circuit
    breaker failover (`tests/integration/loadBalancer.test.js`).

### 2. Manual API testing

Requests were sent through Gatekeeper using Postman and `curl`, rather
than calling backend services directly.

The following request types were exercised:

  ------------------------------------------------------------------------
  Test                                 Expected behavior
  ------------------------------------ -----------------------------------
  `GET /api/users/101`                 Request is routed to the user
                                       service

  `GET /api/products/getAllProducts`   Request is routed to the product
                                       service

  `POST /api/payments`                 Request is routed to the payment
                                       service

  `GET /health`                        Gateway health response

  Invalid route                        Gateway returns a not-found
                                       response

  Protected route without a valid      Gateway rejects the request
  token                                

  Rate-limited request                 Gateway returns HTTP 429 after the
                                       configured limit is exceeded
  ------------------------------------------------------------------------

### 3. Circuit breaker testing

The product service supports a failure mode through its `FAIL_MODE`
environment variable. This was used to simulate upstream failures and
exercise the circuit breaker.

Testing included:

-   Starting the product service in failure mode.
-   Sending requests through Gatekeeper.
-   Observing upstream failures and circuit-breaker statistics.
-   Checking that the gateway can fail fast when the breaker is open.
-   Checking the recovery/probe behavior through the half-open state.

### 4. Prometheus and Grafana testing

-   Verified that the gateway's `/metrics` endpoint returned
    Prometheus-formatted metrics.
-   Ran Prometheus and Grafana in Docker containers.
-   Verified the Prometheus targets page and confirmed that both the
    Prometheus self-scrape target and Gatekeeper target were `UP`.
-   Built Grafana panels for total requests, request rates, successful
    requests, client errors, server errors, backend request rates,
    p50/p95/p99 latency, and cache hit/miss rates.
-   Generated traffic and observed changes in the Grafana dashboard.

### 5. k6 load testing

k6 was used to generate virtual-user traffic against the gateway.

The initial staged test used:

  Stage           Duration   Target virtual users
  ----------- ------------ ----------------------
  Ramp-up       30 seconds                     10
  Increase      30 seconds                     20
  Ramp-down     30 seconds                      0

The test exercised the product endpoint. A later mixed-request test was
prepared to exercise user, product, payment, health-check, and
invalid-route paths. The payment test uses a POST request and should be
run only with test data.

Example command:

``` bash
k6 run k6/load-test.js
```

k6 output was reviewed for:

-   `http_reqs` --- total HTTP requests.
-   `http_req_duration` --- request-duration statistics.
-   `http_req_failed` --- failed-request rate.
-   `iterations` --- completed iterations.
-   `vus_max` --- maximum virtual users.

A further progressive test was prepared with stages targeting 10, 25,
50, and 100 virtual users. Its results have not yet been recorded.

## Observed Results

During the observed Grafana run, the dashboard showed:

  Observation                    Approximate value / status
  ------------------------------ -----------------------------------------------
  Total request counter          Around 2,958 and increasing
  Product-service request rate   Peak around 2.8 requests/second
  p50 request latency            Around 2.5 ms
  p95 request latency            Around 4.8 ms
  p99 request latency            Around 4.9 ms
  Client error rate              A visible spike during the invalid-route test
  Server error rate              No visible 5xx spike in the captured interval

These are approximate readings from one Grafana screenshot during a test
run, not formal capacity limits or repeatable benchmark claims. The
client-error spike is consistent with intentionally sending
invalid-route requests. The progressive 10/25/50/100 virtual-user
benchmark is still pending.

## Run Locally

### Prerequisites

-   Node.js and npm
-   Docker and Docker Compose
-   k6

### 1. Install dependencies

From the project root:

``` bash
npm install
```

### 2. Configure environment variables

Create or update `.env` with the values required by the gateway and
backend services. Keep secrets such as the JWT secret out of source
control.

### 3. Start backend services

Use the project's npm scripts to start the primary user (`4001`),
product (`4002`), and payment (`4003`) services in separate terminals:

``` bash
npm run user
npm run product
npm run payment
```

To exercise multi-instance load balancing and circuit-breaker failover,
start secondary instances on the configured ports:

``` bash
PORT=4011 npm run user
PORT=4012 npm run product
```

To simulate an unhealthy instance during failover testing, start an
instance with `FAIL_MODE=true` (for example,
`FAIL_MODE=true PORT=4011 npm run user`).

### 4. Start Gatekeeper

``` bash
npm run dev
```

The gateway listens on port `8000`.

### 5. Run the test suite

``` bash
npm test
```

### 6. Start Prometheus and Grafana

From the project root:

``` bash
docker compose up -d
```

### 7. Verify metrics collection

Open:

``` text
http://localhost:8000/metrics
http://localhost:9090/targets
http://localhost:3000
```

Confirm that the Gatekeeper Prometheus target is `UP`, then open the
Grafana dashboard.

### 8. Run a k6 test

``` bash
k6 run k6/load-test.js
```

## Future Work

-   [x] Load balancing
-   [ ] Caching
-   [ ] Complete progressive load benchmark at 10, 25, 50, and 100
    virtual users
-   [ ] Record repeatable benchmark results across multiple runs
-   [ ] Expand monitoring and performance analysis as the gateway
    evolves

------------------------------------------------------------------------

## Notes

-   The project is built without Express; the gateway uses Node.js core
    HTTP functionality.
-   The current monitoring deployment is hybrid: Gatekeeper runs on the
    host, while Prometheus and Grafana run in Docker.
-   Performance figures in this README are observations from the
    captured test dashboard and should not be interpreted as guaranteed
    throughput or maximum capacity.