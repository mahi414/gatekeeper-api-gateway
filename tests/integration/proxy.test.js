
const http = require("node:http");
const jwt = require("jsonwebtoken");
const { createServer } = require("../../src/server");

let backend;
let gateway;
let gatewayUrl;
let backendUrl;

function listen(server) {
    return new Promise((resolve) => {
        server.listen(0, "127.0.0.1", () => {
            resolve(server.address().port);
        });
    });
}

function close(server) {
    return new Promise((resolve) => {
        server.close(resolve);
    });
}

beforeAll(async () => {
    process.env.JWT_SECRET = "test-secret";

    backend = http.createServer((req, res) => {
        if (req.url === "/users/101") {
            res.writeHead(200, {
                "Content-Type": "application/json"
            });

            res.end(JSON.stringify({
                id: 101,
                name: "Mahi"
            }));

            return;
        }

        res.writeHead(404);
        res.end();
    });

    const backendPort = await listen(backend);
    backendUrl = `http://127.0.0.1:${backendPort}`;

    gateway = createServer({
        routes: [
            {
                prefix: "/api/users",
                upstream: backendUrl,
                stripPrefix: "/api",
                public: false
            }
        ]
    });

    const gatewayPort = await listen(gateway);
    gatewayUrl = `http://127.0.0.1:${gatewayPort}`;
});

afterAll(async () => {
    await close(gateway);
    await close(backend);
});

test("forwards a user request to the backend", async () => {
    const token = jwt.sign(
        { id: 101 },
        process.env.JWT_SECRET,
        { algorithm: "HS256", expiresIn: "1h" }
    );

    const response = await fetch(
        `${gatewayUrl}/api/users/101`,
        {
            headers: {
                Authorization: `Bearer ${token}`
            }
        }
    );

    expect(response.status).toBe(200);

    const body = await response.json();

    expect(body).toEqual({
        id: 101,
        name: "Mahi"
    });
});

test("returns 404 for an unknown route", async () => {
    const response = await fetch(
        `${gatewayUrl}/api/unknown`
    );

    expect(response.status).toBe(404);
});
