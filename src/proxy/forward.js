
const http = require("node:http");

const { getBreaker } = require("../resilience/circuitBreaker");

const { backendRequests } = require("../monitoring/metrics");

// This function is reusable for every incoming request.
function executeUpstream(clientReq, clientRes, route) {
    return new Promise((resolve, reject) => {

        const upstreamUrl = new URL(
            route.rewrittenPath,
            route.upstream
        );

        const headers = { ...clientReq.headers };

        delete headers["x-user-id"];

        if (clientReq.user) {
            headers["x-user-id"] = String(clientReq.user.id);
        }

        headers.host = upstreamUrl.host;
        delete headers.connection;
        

        backendRequests.labels(
            route.upstream.includes("4001") ? "user-service" :
            route.upstream.includes("4002") ? "product-service" :
            route.upstream.includes("4003") ? "payment-service" :
            "unknown"
        ).inc();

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

    const instanceName = route.upstream;

    // Reuse the persistent breaker for this upstream.
    const breaker = getBreaker(instanceName, executeUpstream);

    // Pass the CURRENT request to the breaker.
    breaker.fire(clientReq, clientRes, route).catch((error) => {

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
    });
}

module.exports = { forward };
