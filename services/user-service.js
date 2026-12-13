const http = require("node:http");

const { logger } = require("../src/config/logger");


const PORT = Number(process.env.PORT) || 4001;

const server = http.createServer((req, res) => {
    
    logger.info("Method:", req.method);
    logger.info("URL:", req.url);
    logger.info("Headers:", req.headers);

    // ROUTE 1: Echo endpoint for testing headers
    if (req.method === "GET" && req.url === "/users/echo") {

        res.writeHead(200, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify({
            method: req.method,
            url: req.url,
            headers: req.headers
        }));

        return;
    }

   if (req.method === "GET" && req.url === "/users/101") {

    // Simulate user service failure
    if (process.env.FAIL_MODE === "true") {
        res.writeHead(500, {
            "Content-Type": "application/json"
        });

        return res.end(JSON.stringify({
                error: "User service failure"
            }));
        }

        res.writeHead(200, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify({
            id: 102,
            name: "Mahi",
            servedBy: PORT
        }));
    }
    else {

        res.writeHead(404, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify({
            error: "Route not found"
        }));

    }
});
server.listen(PORT, () => {
    logger.info(`User Service running on port ${PORT}`);
});
