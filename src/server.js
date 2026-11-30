const http = require("node:http");

const { match } = require("./router/router");
const { forward } = require("./proxy/forward");
const { logger } = require("./config/logger");


const PORT = 8080;

const server = http.createServer((req, res) => {
    
    // Gateway health check
    if (req.method === "GET" && req.url === "/health") {
        res.writeHead(200, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify({
            status: "gatekeeper alive"
        }));

        return;
    }
    
    // Find the matching backend route
    const route = match(req.url);
    
    logger.info("req url", req.url);
    logger.info("route", route);
    logger.info("route",route);

    //  No matching route
    if (!route) {
        res.writeHead(404, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify({
            error: "Route not found"
        }));

        return;
    }

    // Forward the request to the selected backend
    forward(req, res, route);
});

server.listen(PORT, () => {
    logger.info(`Gatekeeper running on port ${PORT}`);
});

process.on("SIGINT", () => {
    logger.info("\nShutting down Gatekeeper...");

    server.close(() => {
        logger.info("Gatekeeper stopped cleanly.");
    });
});