const http = require("node:http");

const { getBreaker } = require("../resilience/circuitBreaker");
const { backendRequests } = require("../monitoring/metrics");
const { getNextInstance } = require("../load-balancer/roundRobin");
const { getLeastConnectedInstance } = require("../load-balancer/leastConnections");

function getServiceLabel(route, upstreamUrl) {
    if (route.serviceName) {
        return route.serviceName;
    }

    const path = route.rewrittenPath || "";
    if (path.startsWith("/users")) {
        return "user-service";
    }
    if (path.startsWith("/products")) {
        return "product-service";
    }
    if (path.startsWith("/payments")) {
        return "payment-service";
    }

    return upstreamUrl.host || "unknown";
}

function selectInstance(route) {
    const instances =
        Array.isArray(route.instances) && route.instances.length > 0
            ? route.instances
            : route.upstream
                ? [{ name: route.upstream, url: route.upstream, healthy: true, activeConnections: 0 }]
                : [];

    if (route.strategy === "least-connections") {
        const selection = getLeastConnectedInstance(instances);
        return selection || { instance: null, release: () => {} };
    }

    return {
        instance: getNextInstance(instances),
        release: () => {}
    };
}

// This function is reusable for every incoming request.
function executeUpstream(clientReq, clientRes, route, instance) {
    return new Promise((resolve, reject) => {
        const targetBase = instance?.url || route.upstream;
        const upstreamUrl = new URL(
            route.rewrittenPath,
            targetBase
        );

        const headers = { ...clientReq.headers };

        delete headers["x-user-id"];

        if (clientReq.user) {
            headers["x-user-id"] = String(clientReq.user.id);
        }

        headers.host = upstreamUrl.host;
        delete headers.connection;

        backendRequests.labels(getServiceLabel(route, upstreamUrl)).inc();

        const upstreamReq = http.request(
            {
                hostname: upstreamUrl.hostname,
                port: upstreamUrl.port || 80,
                method: clientReq.method,
                path: upstreamUrl.pathname + upstreamUrl.search,
                headers
            },
            (upstreamRes) => {

                const statusCode = upstreamRes.statusCode || 502;

                // Count upstream 5xx responses as failures.
                if (statusCode >= 500) {
                    upstreamRes.resume();
                    reject(new Error(`Upstream returned ${statusCode}`));
                    return;
                }

                clientRes.writeHead(statusCode, upstreamRes.headers);

                upstreamRes.pipe(clientRes);

                upstreamRes.on("end", resolve);
                upstreamRes.on("error", reject);
            }
        );

        upstreamReq.setTimeout(3000, () => {
            upstreamReq.destroy(new Error("Upstream timeout"));
        });

        upstreamReq.on("error", reject);

        clientReq.on("aborted", () => {
            upstreamReq.destroy(new Error("Client aborted"));
        });

        clientRes.on("close", () => {
            if (!clientRes.writableEnded) {
                upstreamReq.destroy(new Error("Client disconnected"));
            }
        });

        clientReq.pipe(upstreamReq);
    });
}

function forward(clientReq, clientRes, route) {
    const { instance, release } = selectInstance(route);

    if (!instance) {
        clientRes.writeHead(503, {
            "Content-Type": "application/json",
            "Retry-After": "5"
        });

        clientRes.end(JSON.stringify({
            error: "No healthy upstream instances available"
        }));
        return;
    }

    const instanceName = instance.url || instance.name;

    // Reuse the persistent breaker for this upstream instance.
    const breaker = getBreaker(instanceName, executeUpstream, instance);

    // Pass the CURRENT request and selected instance to the breaker.
    breaker
        .fire(clientReq, clientRes, route, instance)
        .catch((error) => {
            console.error("Circuit breaker error:", error.message);

            if (clientRes.headersSent) {
                if (!clientRes.writableEnded) {
                    clientRes.destroy();
                }
                return;
            }

            const isOpen = breaker.opened;

            clientRes.writeHead(isOpen ? 503 : 502, {
                "Content-Type": "application/json",
                ...(isOpen ? { "Retry-After": "5" } : {})
            });

            clientRes.end(JSON.stringify({
                error: isOpen
                    ? "Service temporarily unavailable"
                    : "Bad Gateway"
            }));
        })
        .finally(() => {
            release();
        });
}

module.exports = { forward };
