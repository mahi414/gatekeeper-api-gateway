
const http = require("node:http");
const crypto = require("node:crypto");

const { getNextInstance } = require("../loadbalancer/roundRobin");
const { getLeastConnectedInstance } = require("../loadbalancer/leastConnections");
const { stripHopByHopHeaders } = require("./headers");
const { logger } = require("../config/logger");

const UPSTREAM_TIMEOUT_MS =
    Number(process.env.UPSTREAM_TIMEOUT_MS) || 5000;

function forward(clientReq, clientRes, route) {

    logger.info("Forwarding request:", clientReq.method, clientReq.url);

    // ----------------------------------
    // 1. Select backend instance
    // ----------------------------------

    let upstreamBase;
    let releaseInstance = null;

    if (route.instances) {

        let selectedInstance;

        if (route.strategy === "least-connections") {

            const result = getLeastConnectedInstance(route.instances);

            if (!result) {
                clientRes.writeHead(503, {
                    "Content-Type": "application/json"
                });

                clientRes.end(JSON.stringify({
                    error: "No healthy backend instances available"
                }));

                return;
            }

            selectedInstance = result.instance;
            releaseInstance = result.release;

        } else {

            selectedInstance = getNextInstance(route.instances);

            if (!selectedInstance) {
                clientRes.writeHead(503, {
                    "Content-Type": "application/json"
                });

                clientRes.end(JSON.stringify({
                    error: "No healthy backend instances available"
                }));

                return;
            }
        }

        upstreamBase = selectedInstance.url;

        logger.info("Selected backend:", selectedInstance.name);

    } else {
        upstreamBase = route.upstream;
    }

    // ----------------------------------
    // 2. Build upstream URL
    // ----------------------------------

    const upstreamUrl = new URL(
        route.rewrittenPath,
        upstreamBase
    );

    // ----------------------------------
    // 3. Prepare request headers
    // ----------------------------------

    const headers = stripHopByHopHeaders(clientReq.headers);

    headers.host = upstreamUrl.host;

    const clientIp = clientReq.socket.remoteAddress || "unknown";

    const existingForwardedFor = headers["x-forwarded-for"];

    headers["x-forwarded-for"] = existingForwardedFor
        ? `${existingForwardedFor}, ${clientIp}`
        : clientIp;

    headers["x-forwarded-proto"] =
        clientReq.socket.encrypted ? "https" : "http";

    headers["x-request-id"] = crypto.randomUUID();

    // ----------------------------------
    // 4. Safe release function
    // ----------------------------------

    let released = false;

    function releaseConnection() {
        if (released) {
            return;
        }

        released = true;

        if (releaseInstance) {
            releaseInstance();
            logger.info("Backend connection released:", upstreamBase);
        }
    }

    // ----------------------------------
    // 5. Create upstream request
    // ----------------------------------

    const upstreamReq = http.request(
        {
            hostname: upstreamUrl.hostname,
            port: upstreamUrl.port || 80,
            method: clientReq.method,
            path: upstreamUrl.pathname + upstreamUrl.search,
            headers: headers
        },
        (upstreamRes) => {

            const cleanResHeaders = stripHopByHopHeaders(
                upstreamRes.headers
            );

            logger.info("Backend responded:", upstreamRes.statusCode);

            clientRes.writeHead(
                upstreamRes.statusCode || 502,
                cleanResHeaders
            );

            // Release when the upstream response ends.
            upstreamRes.on("end", releaseConnection);

            // Also release if the upstream response closes.
            upstreamRes.on("close", releaseConnection);

            upstreamRes.on("error", releaseConnection);

            upstreamRes.pipe(clientRes);
        }
    );

    // ----------------------------------
    // 6. Upstream timeout
    // ----------------------------------

    upstreamReq.setTimeout(UPSTREAM_TIMEOUT_MS, () => {

        logger.error("Upstream request timed out");

        releaseConnection();

        upstreamReq.destroy(new Error("Upstream timeout"));
    });

    // ----------------------------------
    // 7. Upstream errors
    // ----------------------------------

    upstreamReq.on("error", (error) => {

        logger.error("Upstream request failed:", error.message);

        releaseConnection();

        if (!clientRes.headersSent && !clientRes.destroyed) {

            const isTimeout = error.message === "Upstream timeout";

            clientRes.writeHead(isTimeout ? 504 : 502, {
                "Content-Type": "application/json"
            });

            clientRes.end(JSON.stringify({
                error: isTimeout ? "Gateway Timeout" : "Bad Gateway"
            }));

        } else if (!clientRes.destroyed) {
            clientRes.destroy();
        }
    });

    // ----------------------------------
    // 8. Client disconnect
    // ----------------------------------

    clientReq.on("aborted", () => {

        logger.info("Client aborted request");

        releaseConnection();

        upstreamReq.destroy();
    });

    clientRes.on("close", () => {

        if (!clientRes.writableEnded) {

            logger.info("Client disconnected");

            releaseConnection();

            upstreamReq.destroy();
        }
    });

    // ----------------------------------
    // 9. Forward request body
    // ----------------------------------

    clientReq.pipe(upstreamReq);
}

module.exports = { forward };
