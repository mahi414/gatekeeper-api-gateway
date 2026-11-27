const http = require("node:http");

const PORT = 8080;

const server = http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/health") {
        res.writeHead(200, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify({
            status: "gatekeeper alive"
        }));
    } else {
        res.writeHead(404, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify({
            error: "Route not found"
        }));
    }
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