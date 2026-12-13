const { match } = require("../src/router/router");

describe("Router", () => {
    test("matches an exact route prefix", () => {
        expect(match("/api/users")).toEqual({
            upstream: "http://localhost:4001",
            instances: [
                {
                    name: "http://localhost:4001",
                    url: "http://localhost:4001",
                    healthy: true,
                    activeConnections: 0
                },
                {
                    name: "http://localhost:4011",
                    url: "http://localhost:4011",
                    healthy: true,
                    activeConnections: 0
                }
            ],
            strategy: "round-robin",
            rewrittenPath: "/users",
            public: false
        });
    });

    test("selects the longest matching prefix and synthesizes instances for single-upstream routes", () => {
        expect(match("/api/users/admin/101")).toEqual({
            upstream: "http://localhost:4004",
            instances: [
                {
                    name: "http://localhost:4004",
                    url: "http://localhost:4004",
                    healthy: true,
                    activeConnections: 0
                }
            ],
            strategy: "round-robin",
            rewrittenPath: "/users/admin/101",
            public: false
        });
    });

    test("returns configured least-connections strategy and public flag", () => {
        expect(match("/api/products/101")).toEqual({
            upstream: "http://localhost:4002",
            instances: [
                {
                    name: "http://localhost:4002",
                    url: "http://localhost:4002",
                    healthy: true,
                    activeConnections: 0
                },
                {
                    name: "http://localhost:4012",
                    url: "http://localhost:4012",
                    healthy: true,
                    activeConnections: 0
                }
            ],
            strategy: "least-connections",
            rewrittenPath: "/products/101",
            public: true
        });
    });

    test("returns null when no route matches", () => {
        expect(match("/api/orders/101")).toBeNull();
    });

    test("handles a trailing slash", () => {
        expect(match("/api/users/")).toMatchObject({
            upstream: "http://localhost:4001",
            strategy: "round-robin",
            rewrittenPath: "/users/",
            public: false
        });
    });

    test("does not match /api/usersX", () => {
        expect(match("/api/usersX")).toBeNull();
    });

    test("preserves query parameters", () => {
        expect(match("/api/users/101?active=true")).toMatchObject({
            upstream: "http://localhost:4001",
            strategy: "round-robin",
            rewrittenPath: "/users/101?active=true",
            public: false
        });
    });

    test("caches normalized custom routeTables so stateful instance objects persist across calls", () => {
        const customRoutes = [
            {
                prefix: "/custom",
                strategy: "least-connections",
                instances: [
                    { name: "node-a", url: "http://127.0.0.1:5001" },
                    { name: "node-b", url: "http://127.0.0.1:5002" }
                ]
            }
        ];

        const first = match("/custom/items", customRoutes);
        first.instances[0].activeConnections = 3;

        const second = match("/custom/items", customRoutes);
        expect(second.instances).toBe(first.instances);
        expect(second.instances[0].activeConnections).toBe(3);
        expect(second.upstream).toBe("http://127.0.0.1:5001");
        expect(second.strategy).toBe("least-connections");
    });
});
