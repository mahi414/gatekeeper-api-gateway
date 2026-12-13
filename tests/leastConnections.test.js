
const {
    getLeastConnectedInstance
} = require("../src/load-balancer/leastConnections");

describe("Least Connections Load Balancer", () => {

    test("selects the instance with the fewest active connections", () => {
        const instances = [
            { name: "A", healthy: true, activeConnections: 4 },
            { name: "B", healthy: true, activeConnections: 1 },
            { name: "C", healthy: true, activeConnections: 2 }
        ];

        const result = getLeastConnectedInstance(instances);

        expect(result.instance.name).toBe("B");
        expect(instances[1].activeConnections).toBe(2);

        result.release();
    });

    test("skips unhealthy instances", () => {
        const instances = [
            { name: "A", healthy: false, activeConnections: 0 },
            { name: "B", healthy: true, activeConnections: 2 },
            { name: "C", healthy: true, activeConnections: 3 }
        ];

        const result = getLeastConnectedInstance(instances);

        expect(result.instance.name).toBe("B");

        result.release();
    });

    test("does not decrement more than once", () => {
        const instances = [
            { name: "A", healthy: true, activeConnections: 0 }
        ];

        const result = getLeastConnectedInstance(instances);

        expect(instances[0].activeConnections).toBe(1);

        result.release();
        result.release();

        expect(instances[0].activeConnections).toBe(0);
    });

    test("returns null when all instances are unhealthy", () => {
        const instances = [
            { name: "A", healthy: false },
            { name: "B", healthy: false }
        ];

        expect(getLeastConnectedInstance(instances)).toBeNull();
    });
});
