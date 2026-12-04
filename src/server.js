const http = require("node:http");

const { match } = require("./router/router");
const { forward } = require("./proxy/forward");
const { logger } = require("./config/logger");
const { function1, function2 } = require("./middleware/index");


const routes = require("./config/routes.json");

const { startHealthChecker } = require("./loadbalancer/healthChecker");

const PORT = 8080;

// Creates and returns the server, but does not start listening.
function createServer() {
    const server = http.createServer((req, res) => {
        // Health check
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

        // No matching route
        if (!route) {
            res.writeHead(404, {
                "Content-Type": "application/json"
            });

            
            res.end(JSON.stringify({
                error: "Route not found"
            }));

            return;
        }

        const ctx = {req, res};

        function1();
        function2();

        // Forward the request
        forward(req, res, route);
    });

    return server;
}

// Start the server only when this file is run directly.
if (require.main === module) {
    const server = createServer();

    startHealthChecker(routes);

    server.listen(PORT, () => {
        console.log(`Gatekeeper running on port ${PORT}`);
    });

    process.on("SIGINT", () => {
        console.log("\nShutting down Gatekeeper...");

        server.close(() => {
            console.log("Gatekeeper stopped cleanly.");
            process.exit(0);
        });
    });
}

module.exports = { createServer };
