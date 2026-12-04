# Middleware Development Guide

## Overview

Gatekeeper uses a modular middleware pipeline. Each middleware performs a specific task before a request reaches the router and backend services.

Middleware executes sequentially in the order defined in `middleware/index.js`.

## Request Flow

Incoming Request → Middleware Pipeline → Route Matching → Load Balancer → Reverse Proxy → Backend

## Creating a New Middleware

For implementing a new middleware (e.g., Rate Limiter):

1. Create a file inside the `middleware/` directory (e.g., `rateLimiter.js`).
2. Follow the standard middleware function signature:

```javascript
function rateLimiter(req, res, next) {
    // Implement rate-limiting logic here.

    // Continue if the request is allowed.
    next();
}

module.exports = { rateLimiter };
```

3. If the request should be rejected, send an appropriate HTTP response (e.g., 429 Too Many Requests) and do not call `next()`.
4. Export the middleware function.
5. Import and register it in `middleware/index.js`.

## Middleware Guidelines

- Each middleware should have a single responsibility.
- Always follow `(req, res, next)` as the function signature.
- Call `next()` to continue the request pipeline.
- Do not call `next()` after sending a response.
- Handle errors appropriately using `next(error)`.
- Do not modify `server.js` or `compose.js` when adding individual middleware.

## Reference

Refer to `implementations/requestLogger.js` for an existing middleware implementation.

**Task:** Implement a Rate Limiter middleware that restricts the number of requests a client can make within a configurable time window.