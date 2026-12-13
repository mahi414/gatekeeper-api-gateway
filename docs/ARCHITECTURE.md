# Gatekeeper Architecture Reference

Technical reference covering request flow, routing state, load balancing, circuit breaker synchronization, proxy streaming, and known trade-offs in the current Gatekeeper implementation.

---

## 1. End-to-End Request Lifecycle

Every incoming HTTP request passes through the following pipeline inside a single Node.js process:

```text
Incoming HTTP Request
  │
  ▼
createServer() in src/server.js
  ├─ Record startTime (performance.now()) & increment gatekeeper_requests_total
  ├─ Register res.on("finish") metrics hook (status counters + requestDuration)
  ├─ GET /health  ──► 200 JSON ("gatekeeper alive")
  ├─ GET /metrics ──► 200 Prometheus text (register.metrics())
  │
  ▼
match(req.url, routeTable) in src/router/router.js
  ├─ Returns null ──► 404 JSON ("Route not found")
  └─ Attaches req.route = { upstream, instances, strategy, rewrittenPath, public }
  │
  ▼
runMiddlewares(req, res, finalHandler) in src/middleware/compose.js
  ├─ 1. requestLogger  (src/middleware/implementations/requestLogger.js)
  ├─ 2. authorization  (src/middleware/implementations/authorization.js)
  │     └─ Bypassed if req.route.public === true; else HS256 JWT verify -> req.user
  └─ 3. rateLimiter    (src/middleware/implementations/ratelimiter.js)
        └─ Per-IP token bucket (10 req/s) -> 429 on exhaustion
  │
  ▼
forward(req, res, route) in src/proxy/forward.js
  ├─ selectInstance(route) -> Round-Robin or Least-Connections
  │     └─ null (no healthy instances) ──► 503 ("No healthy upstream instances available")
  ├─ getBreaker(instanceName, executeUpstream, instance) in src/resilience/circuitBreaker.js
  └─ breaker.fire(req, res, route, instance)
        ├─ executeUpstream() pipes clientReq -> upstreamReq -> upstreamRes -> clientRes
        ├─ .catch() maps open breaker to 503 (Retry-After: 5) or failure to 502
        └─ .finally(() => release())
```

### Stage Responsibilities

- **`createServer(options = {})` ([src/server.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/server.js))**: Handles local gateway endpoints (`/health`, `/metrics`), instruments response completion via `res.on("finish")`, invokes `match()`, runs the middleware pipeline, and catches middleware errors in `finalHandler` with HTTP `500`. Supports an optional `options.routes` table for isolated integration testing while defaulting to `src/config/routes.json`.
- **`compose(middlewares)` ([src/middleware/compose.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/middleware/compose.js))**: Executes middleware functions sequentially via `next()`. Guards against continuing after a middleware ends or destroys `res`, and forwards both synchronous throws and rejected Promises to `finalHandler(error)`.

---

## 2. Routing & Stateful Instance Normalization

Routing lives in [src/router/router.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/router/router.js) and reads [src/config/routes.json](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/config/routes.json).

### Matching & Path Rewriting
1. `match(path, routeTable = routes)` splits `path` into `pathname` and `query` at the first `?`.
2. Routes are sorted descending by normalized `prefix.length` so more specific prefixes (such as `/api/users/admin`) match before shorter prefixes (`/api/users`).
3. `matchesPrefix(pathname, route.prefix)` enforces path-boundary matching (`pathname === prefix || pathname.startsWith(prefix + "/")`), preventing `/api/usersX` from matching `/api/users`.
4. `rewritePath(pathname, route.stripPrefix)` strips the configured prefix (for example `/api/users/101` becomes `/users/101`) and reattaches `query`.

### Why `router.js` Uses a `WeakMap` Cache
`getNormalizedRoutes(routeTable)` normalizes and sorts each route table once and caches the result in `normalizedRouteTables = new WeakMap()` keyed by the `routeTable` array reference (with the default `routes.json` array pre-normalized at module load time).

- **Normalization**: Each entry in `route.instances` (either a URL string or `{ name, url }`) becomes a stateful object:
  ```js
  { name, url, healthy: true, activeConnections: 0 }
  ```
  If a route only defines `"upstream"` and no `"instances"`, `getNormalizedRoutes` synthesizes a single-element `instances` array from `route.upstream` and defaults `strategy` to `"round-robin"`.
- **State persistence**: Load balancing and circuit breaking mutate `instance.healthy` and `instance.activeConnections` in place. Caching normalized tables in the `WeakMap` guarantees that repeated `match()` calls return references to the exact same instance objects rather than recreating fresh `{ healthy: true, activeConnections: 0 }` objects on every request. Using a `WeakMap` also prevents memory leaks if tests pass temporary custom `routeTable` arrays.

---

## 3. Load Balancing Algorithms & Connection Lifecycle

Instance selection happens inside `selectInstance(route)` in [src/proxy/forward.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/proxy/forward.js) after routing and middleware have succeeded, so rejected requests (`404`, `401`, `429`) never consume load-balancer turns or connection slots.

### Round-Robin ([src/load-balancer/roundRobin.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/load-balancer/roundRobin.js))
- `getNextInstance(instances)` maintains a `Map` (`cursors`) keyed by a pool signature derived from each instance's `name || url || id || index`.
- Keying cursors per pool keeps independent routes from interfering with each other's rotation while still advancing round-robin order even if a caller constructs a fresh `instances` array per call.
- Starting at the saved cursor index, it scans modulo `instances.length` for the first instance with `healthy === true`, advances the cursor to `(index + 1) % count`, and returns `null` if no instance is healthy.

### Least-Connections ([src/load-balancer/leastConnections.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/load-balancer/leastConnections.js))
- `getLeastConnectedInstance(instances)` scans all elements where `healthy === true`, treats undefined `activeConnections` as `0`, and picks the instance with the smallest count.
- On selection, it increments `selected.activeConnections` by `1` and returns `{ instance: selected, release }`.
- `release()` is guarded by a `released` boolean closure flag and clamps with `Math.max(0, current - 1)` so calling it multiple times never double-decrements or goes negative.

### Guaranteed Cleanup in `forward()`
`forward()` wraps the upstream execution inside:

```js
breaker
    .fire(clientReq, clientRes, route, instance)
    .catch((error) => { ... })
    .finally(() => {
        release();
    });
```

Placing `release()` in `.finally()` ensures `activeConnections` is decremented once regardless of whether the request completes normally, returns an upstream `5xx`, times out at `3000ms`, fails at the socket level, or is rejected immediately by an open circuit breaker. If `selectInstance(route)` returns `null`, `forward()` exits early with HTTP `503` and `Retry-After: 5` without firing any breaker.

---

## 4. Per-Instance Circuit Breaker Synchronization

Circuit breakers are managed by [src/resilience/circuitBreaker.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/resilience/circuitBreaker.js) using `opossum`.

### Keying & Configuration
- `breakers` is a `Map` keyed by `instance.url` (or `instanceName`), not by route prefix. Isolating breakers per instance prevents a single crashed backend (for example `:4011`) from tripping the circuit for its healthy sibling (`:4001`).
- Current Opossum options per instance:
  - `timeout: 3000` (3s execution limit)
  - `errorThresholdPercentage: 50`
  - `resetTimeout: 5000` (5s wait before probing)
  - `volumeThreshold: 4`

### Health State Synchronization
On breaker creation, listeners are attached once per breaker entry (`{ breaker, instance }`), and subsequent `getBreaker()` calls refresh `entry.instance` without attaching duplicate listeners:

- **`open`**: Sets `entry.instance.healthy = false`. Load balancers skip this instance while requests keep flowing to healthy siblings.
- **`halfOpen`**: Fires after `resetTimeout` (`5000ms`). Sets `entry.instance.healthy = true` temporarily so the load balancer can route a single probe request to test recovery. If the probe fails, Opossum transitions back to `open` (`healthy = false`); if it succeeds, it transitions to `close` (`healthy = true`).
- **`close`**: Sets `entry.instance.healthy = true`.

Inside `executeUpstream()`, upstream responses with `statusCode >= 500` drain the response body (`upstreamRes.resume()`) and reject the Promise so Opossum records them as failures. Upstream `4xx` responses are piped straight to `clientRes` and resolve normally so client errors do not trip backend circuit breakers.

---

## 5. Streaming Proxy & Security Hygiene

- **Streaming & Backpressure**: `executeUpstream()` uses `clientReq.pipe(upstreamReq)` and `upstreamRes.pipe(clientRes)` rather than buffering request or response bodies in memory. This keeps heap usage bounded and preserves Node.js stream backpressure.
- **Anti-Spoofing Header Injection**: Before forwarding, `executeUpstream()` clones `clientReq.headers`, deletes any client-supplied `x-user-id` header, and only sets `headers["x-user-id"] = String(clientReq.user.id)` when `authorization` verified a token. It also rewrites `host` to `upstreamUrl.host` and removes `connection`.
- **JWT Algorithm Pinning**: [src/middleware/implementations/authorization.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/middleware/implementations/authorization.js) calls `jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] })` explicitly, preventing algorithm-confusion tokens, and only skips verification when `req.route?.public === true`.

---

## 6. Known Limitations & Trade-Offs

1. **Single-Process In-Memory State**: Round-robin `cursors`, instance `healthy` / `activeConnections` state, Opossum `breakers`, and `ratelimiter.js` IP token buckets are all held in process memory. Running multiple gateway processes behind an outer L4/L7 balancer means each gateway instance maintains independent rate limits and circuit states; shared global rate limiting or cluster-wide health views would require external storage (such as Redis).
2. **Client Aborts Count Toward Circuit Breaker Failures**: In [src/proxy/forward.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/proxy/forward.js), `clientReq.on("aborted")` and `clientRes.on("close")` (before `writableEnded`) destroy `upstreamReq`, causing `upstreamReq.on("error", reject)` to reject the Opossum execution Promise. Under high client-cancellation rates, healthy upstreams could accumulate failures toward `errorThresholdPercentage`. Separating client cancellations from upstream/network errors would prevent client-induced breaker trips.
3. **Unbounded Rate-Limiter `Map` & Hardcoded Limits**: [src/middleware/implementations/ratelimiter.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/middleware/implementations/ratelimiter.js) stores a `RateLimiter` instance per `req.socket.remoteAddress` in an unbounded `Map` with fixed `10 req/s` limits, ignoring [src/config/rateLimit.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/config/rateLimit.js). Backing it with [src/cache/lruCache.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/cache/lruCache.js) or periodic pruning would bound memory under diverse client IPs.
4. **High-Cardinality Metrics Labels**: [src/server.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/server.js) records `gatekeeper_request_duration_seconds` with `route: req.route?.rewrittenPath || req.url`. Because `rewrittenPath` and `req.url` include entity IDs, query parameters, and arbitrary 404 paths, label cardinality grows unboundedly with distinct URLs instead of staying fixed to matched `route.prefix` values.
5. **Unwired Utilities & Hardcoded Port**:
   - [src/proxy/headers.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/proxy/headers.js) implements RFC hop-by-hop header stripping (`stripHopByHopHeaders`), but `executeUpstream()` currently only deletes `headers.connection`.
   - [src/cache/lruCache.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/cache/lruCache.js) implements a TTL-aware LRU cache that is not yet wired into the request path.
   - [src/server.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/server.js) hardcodes `PORT = 8000` rather than reading [src/config/index.js](file:///Users/saurabh/Desktop/home/gatekeeper-api-gateway/src/config/index.js).
   - `http.request` uses Node's default agent behavior per call rather than a dedicated `http.Agent({ keepAlive: true })` pool tuned for upstream reuse.
