const http = require("node:http");
const { createServer } = require("../../src/server");

function listen(server) {
    return new Promise((resolve) => {
        server.listen(0, "127.0.0.1", () => {
            resolve(server.address().port);
        });
    });
}

function close(server) {
    return new Promise((resolve) => {
        if (!server) {
            return resolve();
        }
        server.closeAllConnections?.();
        server.close(resolve);
    });
}

describe("Load Balancer Integration", () => {
    const serversToClose = [];

    afterEach(async () => {
        while (serversToClose.length > 0) {
            await close(serversToClose.pop());
        }
    });

    test("round-robin distributes requests evenly across two live upstream servers", async () => {
        const backendA = http.createServer((req, res) => {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ instance: "A", url: req.url }));
        });
        const backendB = http.createServer((req, res) => {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ instance: "B", url: req.url }));
        });
        serversToClose.push(backendA, backendB);

        const [portA, portB] = await Promise.all([listen(backendA), listen(backendB)]);
        const gateway = createServer({
            routes: [
                {
                    prefix: "/api/rr",
                    strategy: "round-robin",
                    instances: [
                        `http://127.0.0.1:${portA}`,
                        `http://127.0.0.1:${portB}`
                    ],
                    stripPrefix: "/api",
                    public: true
                }
            ]
        });
        serversToClose.push(gateway);

        const gatewayPort = await listen(gateway);
        const gatewayUrl = `http://127.0.0.1:${gatewayPort}`;

        const servedBy = [];
        for (let i = 0; i < 6; i++) {
            const res = await fetch(`${gatewayUrl}/api/rr/ping`);
            expect(res.status).toBe(200);
            const body = await res.json();
            servedBy.push(body.instance);
        }

        expect(servedBy).toEqual(["A", "B", "A", "B", "A", "B"]);
    });

    test("least-connections routes new requests to the server with fewer in-flight connections", async () => {
        let notifyFirstRequestArrived;
        const firstRequestArrived = new Promise((resolve) => {
            notifyFirstRequestArrived = resolve;
        });

        let releaseFirstRequest;
        let firstRequestHandled = false;

        const backendA = http.createServer((req, res) => {
            if (!firstRequestHandled) {
                firstRequestHandled = true;
                notifyFirstRequestArrived();
                releaseFirstRequest = () => {
                    res.writeHead(200, { "Content-Type": "application/json" });
                    res.end(JSON.stringify({ instance: "A" }));
                };
                return;
            }

            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ instance: "A" }));
        });

        const backendB = http.createServer((req, res) => {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ instance: "B" }));
        });
        serversToClose.push(backendA, backendB);

        const [portA, portB] = await Promise.all([listen(backendA), listen(backendB)]);
        const gateway = createServer({
            routes: [
                {
                    prefix: "/api/lc",
                    strategy: "least-connections",
                    instances: [
                        `http://127.0.0.1:${portA}`,
                        `http://127.0.0.1:${portB}`
                    ],
                    stripPrefix: "/api",
                    public: true
                }
            ]
        });
        serversToClose.push(gateway);

        const gatewayPort = await listen(gateway);
        const gatewayUrl = `http://127.0.0.1:${gatewayPort}`;

        // Start a request that will be held open on backendA.
        const inFlightPromise = fetch(`${gatewayUrl}/api/lc/work`);
        await firstRequestArrived;

        // While backendA has 1 active connection, the next request must go to backendB.
        const secondRes = await fetch(`${gatewayUrl}/api/lc/work`);
        expect(secondRes.status).toBe(200);
        expect(await secondRes.json()).toEqual({ instance: "B" });

        // Complete the held request on backendA and verify it succeeds cleanly.
        releaseFirstRequest();
        const firstRes = await inFlightPromise;
        expect(firstRes.status).toBe(200);
        expect(await firstRes.json()).toEqual({ instance: "A" });
    });

    test("failover routes subsequent requests to the healthy instance after another trips its circuit breaker", async () => {
        // Wait for the shared 127.0.0.1 rate-limiter window (10 req/s) to reset
        // after the previous tests in this file.
        await new Promise((resolve) => setTimeout(resolve, 1050));

        let failingHits = 0;
        let healthyHits = 0;

        const failingBackend = http.createServer((req, res) => {
            failingHits += 1;
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Upstream crashed" }));
        });

        const healthyBackend = http.createServer((req, res) => {
            healthyHits += 1;
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ instance: "healthy" }));
        });
        serversToClose.push(failingBackend, healthyBackend);

        const [failingPort, healthyPort] = await Promise.all([
            listen(failingBackend),
            listen(healthyBackend)
        ]);

        const gateway = createServer({
            routes: [
                {
                    prefix: "/api/failover",
                    strategy: "round-robin",
                    instances: [
                        `http://127.0.0.1:${failingPort}`,
                        `http://127.0.0.1:${healthyPort}`
                    ],
                    stripPrefix: "/api",
                    public: true
                }
            ]
        });
        serversToClose.push(gateway);

        const gatewayPort = await listen(gateway);
        const gatewayUrl = `http://127.0.0.1:${gatewayPort}`;

        // Send 8 requests in the first 1s rate-limit window (up to 4 failures on failingBackend).
        for (let i = 0; i < 8; i++) {
            await fetch(`${gatewayUrl}/api/failover/data`);
        }

        // Wait for a fresh 1s rate-limit window (still well inside the 5000ms breaker resetTimeout).
        await new Promise((resolve) => setTimeout(resolve, 1050));

        // Send 2 more requests so volumeThreshold (4) is guaranteed exceeded.
        for (let i = 0; i < 2; i++) {
            await fetch(`${gatewayUrl}/api/failover/data`);
        }

        const hitsBeforeVerification = failingHits;
        expect(hitsBeforeVerification).toBeGreaterThanOrEqual(4);
        expect(healthyHits).toBeGreaterThan(0);

        // Once the failing instance's breaker is open, all subsequent requests
        // should route exclusively to the healthy instance.
        for (let i = 0; i < 4; i++) {
            const res = await fetch(`${gatewayUrl}/api/failover/data`);
            expect(res.status).toBe(200);
            expect(await res.json()).toEqual({ instance: "healthy" });
        }

        expect(failingHits).toBe(hitsBeforeVerification);
    }, 10000);
});
