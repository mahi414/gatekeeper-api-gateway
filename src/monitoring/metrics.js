
const client = require("prom-client");

// Create a registry
const register = new client.Registry();

// Create total requests counter
const totalRequests = new client.Counter({
    name: "gatekeeper_requests_total",
    help: "Total number of requests received by Gatekeeper"
});

const serverErrors = new client.Counter({
    name: "gatekeeper_server_errors_total",
    help: "Total server errors"
});

// Successful requests (2xx and 3xx)
const successfulRequests = new client.Counter({
    name: "gatekeeper_successful_requests_total",
    help: "Total successful requests"
});

// Client errors (4xx)
const clientErrors = new client.Counter({
    name: "gatekeeper_client_errors_total",
    help: "Total client errors"
});

const rateLimitedRequests = new client.Counter({
    name: "gatekeeper_rate_limited_requests_total",
    help: "Total requests rejected due to rate limiting"
});


const cacheHits = new client.Counter({
    name: "gatekeeper_cache_hits_total",
    help: "Total number of cache hits"
});

const cacheMisses = new client.Counter({
    name: "gatekeeper_cache_misses_total",
    help: "Total number of cache misses"
});

const backendRequests = new client.Counter({
    name: "gatekeeper_backend_requests_total",
    help: "Total requests sent to each backend",
    labelNames: ["backend"]
});


const requestDuration = new client.Histogram({
    name: "gatekeeper_request_duration_seconds",
    help: "Time taken to process requests",
    labelNames: ["method", "route"],
    buckets: [
        0.005,
        0.01,
        0.025,
        0.05,
        0.1,
        0.25,
        0.5,
        1,
        2,
        5
    ]
});


// Register the metric
register.registerMetric(totalRequests);
register.registerMetric(successfulRequests);
register.registerMetric(clientErrors);
register.registerMetric(serverErrors);
register.registerMetric(rateLimitedRequests);
register.registerMetric(cacheHits);
register.registerMetric(cacheMisses);
register.registerMetric(backendRequests);
register.registerMetric(requestDuration);

module.exports = {
    register,
    totalRequests,
    successfulRequests,
    clientErrors,
    serverErrors,
    rateLimitedRequests,
    cacheHits,
    cacheMisses,
    backendRequests,
    requestDuration
};
