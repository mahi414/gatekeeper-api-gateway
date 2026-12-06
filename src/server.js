const http = require("node:http");

const { match } = require("./router/router");
const { forward } = require("./proxy/forward");
const { logger } = require("./config/logger");
const { runMiddlewares } = require("./middleware/index");
const { authorization } = require("./middleware/./implementations/authorization");

const routes = require("./config/routes.json");

require("dotenv").config();

const PORT = 8000;

// Creates and returns the server, but does not start listening.
function createServer() {
  const server = http.createServer((req, res) => {
    // Health check
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, {
        "Content-Type": "application/json",
      });

      res.end(
        JSON.stringify({
          status: "gatekeeper alive",
        }),
      );

      return;
    }

    // Find the matching backend route
    const route = match(req.url);

    console.log("route :",route);

    // No matching route
    if (!route) {
        res.writeHead(404, {
          "Content-Type": "application/json",
        });

        res.end(
          JSON.stringify({
            error: "Route not found",
          }),
        );

        return;
    }

    req.route = route;



    // Execute registered middleware
    runMiddlewares(req, res, (error) => {
      if (error) {
        logger.error("Middleware error:", error);

        res.writeHead(500, {
          "Content-Type": "application/json",
        });

        res.end(
          JSON.stringify({
            error: "Internal Server Error",
            message: error.message,
          }),
        );

        return;
      }
      
      // Authentication successful
      forward(req, res, route);

      });
    });

  return server;
}

// Start the server only when this file is run directly.
if (require.main === module) {
  const server = createServer();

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
