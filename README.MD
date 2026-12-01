# Gatekeeper — Custom API Gateway & Reverse Proxy

A learning project that builds a lightweight HTTP API gateway from Node.js native modules. The current implementation includes independent backend services, a JSON route table, longest-prefix routing, HTTP request/response forwarding, request logging, timeout handling, upstream error handling, and hop-by-hop header filtering.

> **Project status:** Early implementation (Steps 1.1–1.5). This is an educational project, not a production-ready API gateway.

## What is currently implemented

- **User Service** — native Node.js HTTP server, default port `4001`.
- **Payment Service** — native Node.js HTTP server, default port `4003`, accepts `POST /payments` with a JSON body.
- **Gateway server** — native Node.js HTTP server, port `8080`, with `GET /health`.
- **Route table** — JSON configuration mapping API prefixes to backend URLs.
- **Router** — longest-prefix matching with path-boundary checks.
- **Path rewriting** — strips the `/api` prefix before forwarding.
- **HTTP proxy** — forwards the original method, rewritten path, headers, and streaming request body; relays the upstream status, headers, and response body.
- **Hop-by-hop header handling** — removes hop-by-hop headers, including headers nominated by the incoming `Connection` header, rather than blindly forwarding connection-specific headers between the client and upstream.
- **Forwarding headers** — sets the upstream `Host` header and adds proxy metadata such as `X-Forwarded-For`, `X-Forwarded-Proto`, and `X-Request-Id` where implemented.
- **Request logging** — logs gateway request activity and relevant request/error information.
- **Timeout handling** — applies an upstream request timeout so a backend that does not respond indefinitely does not leave the proxy request hanging.
- **Upstream error handling** — handles upstream request failures and timeout errors, returning an appropriate gateway error response (normally `502 Bad Gateway` for upstream failures and `504 Gateway Timeout` for timeouts, where distinguished by the implementation).
- **Client disconnect handling** — aborts upstream work when the client disconnects, where implemented.
- **Graceful shutdown** — handles `SIGINT` (`Ctrl+C`) in the gateway and services where implemented.

## Requirements

- Linux (instructions below use Ubuntu)
- Node.js with CommonJS support
- `curl`
- Git (optional, for version control)

No npm packages are required for the current implementation. It uses Node.js built-in modules: `node:http`, `node:test`, and `node:assert`.

Check your installation:

```bash
node --version
npm --version
curl --version
```

## Project structure

The relevant files should be arranged like this:

```text
gatekeeper/
├── config/
│   └── routes.json
├── docs/
│   └── routing.md
├── proxy/
│   └── forward.js
├── router/
│   └── router.js
├── services/
│   ├── user-service.js
│   └── payment-service.js
├── src/
│   └── server.js
└── tests/
    └── router.test.js
```

If your filenames differ, update the commands in this README to match your actual files.

## 1. Get the project running

Clone the repository if it is hosted remotely, then enter the project directory:

```bash
git clone <your-repository-url>
cd gatekeeper
```

If you already have the project locally, simply `cd` into the project root.

There is no dependency-install step for the current version.

## 2. Start the backend services

Run each service in a separate terminal, from the project root.

### Terminal 1 — User Service

```bash
node services/user-service.js
```

Default port: `4001`.

Expected startup message:

```text
User Service running on port 4001
```

Test it directly:

```bash
curl -i http://localhost:4001/users/101
```

The successful JSON response should include `servedBy: 4001`.

### Terminal 2 — Payment Service

```bash
node services/payment-service.js
```

Default port: `4003`.

Expected startup message:

```text
Payment Service running on port 4003
```

Test it directly:

```bash
curl -i -X POST http://localhost:4003/payments \
  -H "Content-Type: application/json" \
  -d '{"userId":101,"amount":1500,"currency":"INR"}'
```

The service should return a JSON response containing the payment details and `servedBy: 4003`.

The payment endpoint is a local simulation. It does not charge a card or move real money.

## 3. Start Gatekeeper

Open another terminal, enter the project root, and run:

```bash
node src/server.js
```

Expected startup message:

```text
Gatekeeper running on port 8080
```

Gatekeeper currently listens on port `8080`.

### Health check

```bash
curl -i http://localhost:8080/health
```

Expected response:

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"status":"gatekeeper alive"}
```

## 4. Route configuration

Routes are configured in `config/routes.json`.

The current example configuration is:

```json
[
  {
    "prefix": "/api/users",
    "upstream": "http://localhost:4001",
    "stripPrefix": "/api"
  },
  {
    "prefix": "/api/products",
    "upstream": "http://localhost:4002",
    "stripPrefix": "/api"
  },
  {
    "prefix": "/api/payments",
    "upstream": "http://localhost:4003",
    "stripPrefix": "/api"
  },
  {
    "prefix": "/api/users/admin",
    "upstream": "http://localhost:4004",
    "stripPrefix": "/api"
  }
]
```

The product and admin entries are examples for routing tests; corresponding services are not part of the current setup unless you have created them.

### Longest-prefix matching

The router chooses the matching route with the longest prefix. It also checks path boundaries, so `/api/usersX` does not match `/api/users`.

Examples:

| Incoming path | Selected route |
|---|---|
| `/api/users` | `/api/users` |
| `/api/users/101` | `/api/users` |
| `/api/users/admin/101` | `/api/users/admin` |
| `/api/usersX` | No match |

### Path rewriting

The configured `/api` prefix is stripped before forwarding:

```text
Client requests:  /api/users/101
Backend receives: /users/101
```

Query parameters are preserved:

```text
Client requests:  /api/users/101?active=true
Backend receives: /users/101?active=true
```

## 5. Test requests through Gatekeeper

Keep the User Service, Payment Service, and Gatekeeper running in their separate terminals.

### GET — User Service through Gatekeeper

```bash
curl -i http://localhost:8080/api/users/101
```

This should return the same application response as:

```bash
curl -i http://localhost:4001/users/101
```

The gateway receives `/api/users/101`, selects the User Service route, rewrites the path to `/users/101`, and forwards the request.

### POST — Payment Service through Gatekeeper

```bash
curl -i -X POST http://localhost:8080/api/payments \
  -H "Content-Type: application/json" \
  -d '{"userId":101,"amount":1500,"currency":"INR"}'
```

This should reach the Payment Service as:

```text
POST /payments
```

The request body is streamed through the gateway rather than being parsed and rebuilt by the gateway.

### Unknown route

```bash
curl -i http://localhost:8080/api/orders/101
```

Expected status: `404 Not Found`, because no configured route matches.

### Unavailable upstream

To test upstream failure handling, stop the User Service with `Ctrl+C`, then run:

```bash
curl -i http://localhost:8080/api/users/101
```

The gateway should return `502 Bad Gateway` if it cannot connect to the upstream.

### Upstream timeout

If the configured upstream timeout is shorter than the backend's response delay, the gateway should stop waiting and return the timeout response configured by the implementation (typically `504 Gateway Timeout`).

Use a deliberately delayed backend endpoint or configure the service's delay setting to test this behavior. The timeout value and exact response should match the values implemented in `proxy/forward.js`.

### Hop-by-hop header filtering

Hop-by-hop headers apply to a single HTTP connection and should not be blindly forwarded from the client-to-gateway connection to the gateway-to-upstream connection, or vice versa.

The proxy filters standard hop-by-hop headers and headers nominated by the `Connection` header. This prevents connection-specific headers from leaking across the proxy boundary.

For example, a client can send:

```bash
curl -i http://localhost:8080/api/users/echo \
  -H "Connection: keep-alive, X-Internal-Connection" \
  -H "X-Internal-Connection: secret"
```

If the backend echo endpoint returns the headers it received, verify that `X-Internal-Connection` is not present in the upstream request headers.

The proxy also sets the upstream `Host` header and adds forwarding metadata such as `X-Forwarded-For`, `X-Forwarded-Proto`, and `X-Request-Id` where implemented.

## 6. Run router unit tests

The router tests use Node.js's built-in test runner. From the project root:

```bash
node --test tests/router.test.js
```

Or discover all test files:

```bash
node --test
```

The router tests cover:

- Exact prefix matching
- Longest-prefix selection
- No matching route
- Trailing slash handling
- Rejection of `/api/usersX`
- Query-string preservation

## 7. Stop the servers

In each terminal running a server, press:

```text
Ctrl + C
```

The gateway's `SIGINT` handler calls `server.close()` so it stops accepting new connections and allows existing connections to finish before closing.

## 8. Common issues

### `Cannot find module '../router/router'`

Check that the file exists at:

```text
gatekeeper/router/router.js
```

The import in `src/server.js` should be:

```js
const { match } = require("../router/router");
```

Relative imports are resolved from the file containing the `require()` call, not from the terminal's current directory.

### `Cannot find module '../proxy/forward'`

Check that this file exists:

```text
gatekeeper/proxy/forward.js
```

The import in `src/server.js` should be:

```js
const { forward } = require("../proxy/forward");
```

### `EADDRINUSE: address already in use`

Another process is already listening on that port. Find it with:

```bash
sudo lsof -i :8080
sudo lsof -i :4001
sudo lsof -i :4003
```

Stop the process that is using the port, or configure the service to use another available port.

### Gateway returns `404`

Check:

1. The incoming path matches a configured prefix.
2. The route table is valid JSON.
3. The router's path-boundary and rewrite behavior are correct.
4. The gateway is running the expected version of the code.

### Gateway returns `502`

Check:

1. The target backend is running.
2. The upstream host and port in `config/routes.json` are correct.
3. The backend is listening on the expected interface and port.
4. The rewritten path is supported by the backend.
5. The gateway logs contain the underlying upstream error.

### Gateway returns `504` or a timeout response

Check:

1. The backend is responding within the configured timeout.
2. The timeout duration is appropriate for the endpoint.
3. The backend has not become stuck or overloaded.
4. The gateway timeout is being distinguished from other upstream errors in the proxy error handler.

## 9. Current limitations

The current proxy is a learning implementation. It does not yet provide all the safeguards expected of a production gateway. In particular, the project still needs work on:

- More comprehensive client-disconnect and stream-error edge cases
- Request body size limits and validation
- HTTPS upstream support
- Authentication and authorization
- Rate limiting
- Load balancing and backend health checks
- Response caching
- Circuit breaking
- More extensive integration and performance tests

Timeout handling, basic upstream error handling, request logging, and hop-by-hop header filtering have been implemented, but they still need broader testing and hardening before production use.

Do not expose this implementation to untrusted public traffic until these concerns have been addressed and tested.

## 10. Development roadmap

The planned project stages are:

1. HTTP backend services and gateway skeleton
2. Configurable route table and longest-prefix router
3. HTTP request forwarding and response streaming
4. Load balancing and backend health checks
5. Token-bucket rate limiting
6. JWT authentication and authorization
7. Response caching and LRU eviction
8. Circuit breaker and fault tolerance
9. Metrics, logging, and k6 benchmarking
10. Docker setup, documentation, and final demonstration

Features should be marked complete only after implementation and tests—not just because they appear in this roadmap.

## License

Add a license before distributing or accepting contributions. No license is specified by this README.
