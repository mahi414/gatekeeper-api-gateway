const http = require("node:http");

const { match } = require("./router/router");
const { forward } = require("./proxy/forward");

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
    console.log(`Gatekeeper running on port ${PORT}`);
});

process.on("SIGINT", () => {
    console.log("\nShutting down Gatekeeper...");

    server.close(() => {
        console.log("Gatekeeper stopped cleanly.");
    });
});