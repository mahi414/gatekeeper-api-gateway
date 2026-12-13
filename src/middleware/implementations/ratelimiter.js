const { RateLimiter } = require('limiter');

const { rateLimitedRequests } = require("../../monitoring/metrics");

// Store a separate rate limiter for each client IP
const clients = new Map();

// Get existing limiter or create a new one for the client
function getLimiter(ip) {
    if (!clients.has(ip)) {
        clients.set(
            ip,
            new RateLimiter({
                tokensPerInterval: 10, // Allow 10 requests
                interval: 'second'     // Per second
            })
        );
    }

    return clients.get(ip);
}

// TODO: ADDING DIFFERENT SERVICE RATELIMITING

// Rate limiter middleware
function rateLimiter(req, res, next) {
    // Identify the client using its IP address
    const ip = req.socket.remoteAddress;

    // Get the client's token bucket
    const limiter = getLimiter(ip);

    // Try to consume one token for this request
    const allowed = limiter.tryRemoveTokens(1);

    // Reject the request if no tokens are available
    if (!allowed) {
        // Calculate how long the client should wait
        const retryAfter = Math.max(
            1,
            Math.ceil(limiter.getWaitTime(1) / 1000)
        );
          
        rateLimitedRequests.inc();
        // Send 429 Too Many Requests response
        res.writeHead(429, {
            'Content-Type': 'application/json',
            'Retry-After': String(retryAfter)
        });

        // End the response with an error message
        res.end(JSON.stringify({
            error: 'Too Many Requests',
            message: 'Rate limit exceeded. Try again later.'
        }));

        return; // Stop middleware execution
    }

    // Token available: allow the next middleware to execute
    return next();
}

// Export middleware for use in the gateway
module.exports = { rateLimiter };