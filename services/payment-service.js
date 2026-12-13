
const http = require("node:http");

const { logger } = require("../src/config/logger");

const PORT = Number(process.env.PORT) || 4003;

const server = http.createServer((req, res) => {
    logger.info("Method:", req.method);
    logger.info("URL:", req.url);

    if (process.env.FAIL_MODE === "true") {
        res.writeHead(500, {
            "Content-Type": "application/json"
        });

        return res.end(JSON.stringify({
            error: "Payment service temporarily unavailable"
        }));
    }

    // Accept only POST /payments
    if (req.method === "POST" && req.url === "/payments") {

        let body = "";

        // Receive incoming request body in chunks
        req.on("data", (chunk) => {
            body += chunk.toString();
        });

        // Runs when the complete body has arrived
        req.on("end", () => {

            let paymentData;

            // Parse JSON body
            try {
                paymentData = JSON.parse(body);
            } catch (error) {
                res.writeHead(400, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    error: "Invalid JSON"
                }));

                return;
            }

            // Basic validation
            const { userId, amount, currency } = paymentData;

            if (
                userId === undefined ||
                typeof amount !== "number" ||
                amount <= 0 ||
                typeof currency !== "string" ||
                currency.trim() === ""
            ) {
                res.writeHead(400, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    error: "Invalid payment details"
                }));

                return;
            }

            // Simulate payment processing
            const paymentId = "PAY-" + Date.now();

            res.writeHead(201, {
                "Content-Type": "application/json"
            });

            res.end(JSON.stringify({
                message: "Payment processed successfully",
                paymentId: paymentId,
                userId: userId,
                amount: amount,
                currency: currency,
                servedBy: PORT
            }));
        });

    } else {
        // Route not found
        res.writeHead(404, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify({
            error: "Route not found"
        }));
    }
});

server.listen(PORT, () => {
    logger.info(`Payment Service running on port ${PORT}`);
});
