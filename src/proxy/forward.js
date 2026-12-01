const http = require("node:http");
const crypto = require("node:crypto");
const { stripHopByHopHeaders } = require("./headers");
const { logger } = require("../config/logger");

const UPSTREAM_TIMEOUT_MS = Number(process.env.UPSTREAM_TIMEOUT_MS) || 5000;

function forward(clientReq, clientRes, route) {

    logger.info("Forwarding request:", clientReq.method, clientReq.url);

    // 1. Build the complete upstream URL.
    const upstreamUrl = new URL(
        route.rewrittenPath,
        route.upstream
    );
    
    // 2. Remove hop-by-hop headers from the incoming request.
    const headers = stripHopByHopHeaders(clientReq.headers);

    // 3. Set Host to the upstream server.
    headers.host = upstreamUrl.host;

    // 4. Add X-Forwarded-For.
    const clientIp = clientReq.socket.remoteAddress || "unknown";

    const existingForwardedFor = headers["x-forwarded-for"];

    headers["x-forwarded-for"] = existingForwardedFor
        ? `${existingForwardedFor}, ${clientIp}`
        : clientIp;

    // 5. Add X-Forwarded-Proto.
    headers["x-forwarded-proto"] =
        clientReq.socket.encrypted ? "https" : "http";

    // 6. Generate a unique request ID.
    headers["x-request-id"] = crypto.randomUUID();

    // 7. Create a new HTTP request to the backend.
    const upstreamReq = http.request(
        {
            hostname: upstreamUrl.hostname,
            port: upstreamUrl.port || 80,
            method: clientReq.method,
            path: upstreamUrl.pathname + upstreamUrl.search,
            headers: headers
        },
        (upstreamRes) => {

            // 8. Remove hop-by-hop headers from the backend response.
            const cleanResHeaders = stripHopByHopHeaders(
                upstreamRes.headers
            );

            logger.info("Backend responded:", upstreamRes.statusCode);

            // 9. Send the cleaned response headers to the client.
            clientRes.writeHead(
                upstreamRes.statusCode || 502,
                cleanResHeaders
            );

            // 10. Stream the backend response to the client.
            upstreamRes.pipe(clientRes);
        }
    );

    // Timeout Handling
    upstreamReq.setTimeout(UPSTREAM_TIMEOUT_MS, () => {
        console.error("Upstream request timed out");

        upstreamReq.destroy();

        if (!clientRes.headersSent) {
            clientRes.writeHead(504, {
                "Content-Type": "application/json"
            });

            clientRes.end(JSON.stringify({
                error: "Gateway Timeout"
            }));
        }
        });

    // 11. Handle errors when connecting to the backend.
    // upstreamReq.on("error", (error) => {
    //     logger.info("Upstream request failed:", error.message);

    upstreamReq.on("error", (error) => {
        console.error("Upstream request failed:", error);


        logger.info("Upstream error:", error.message);
        logger.info("Headers sent:", clientRes.headersSent);


        if (!clientRes.headersSent) {
            clientRes.writeHead(502, {
                "Content-Type": "application/json"
            });

            clientRes.end(JSON.stringify({
                error: "Bad Gateway"
            }));
        } else {
            clientRes.destroy();
        }
    });

    // 12. If the client disconnects, stop the upstream request.
    clientReq.on("aborted", () => {
        upstreamReq.destroy();
    });

    clientRes.on("close", () => {
        if (!clientRes.writableEnded) {
            logger.info("Client disconnected. Aborting upstream request.");
            upstreamReq.destroy();
        }
    });

    // 13. Stream the original request body to the backend.
    clientReq.pipe(upstreamReq);
}

module.exports = { forward };
