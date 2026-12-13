
const { getNextInstance } = require("../src/load-balancer/roundRobin");

describe("Round Robin Load Balancer", () => {

    test("distributes 6 requests across 3 healthy instances", () => {

        const instances = [
            { name: "A", healthy: true },
            { name: "B", healthy: true },
            { name: "C", healthy: true }
        ];

        const results = [];

        for (let i = 0; i < 6; i++) {
            results.push(getNextInstance(instances).name);
        }

        expect(results).toEqual([
            "A", "B", "C", "A", "B", "C"
        ]);
    });

    test("skips unhealthy instances", () => {

        const instances = [
            { name: "A", healthy: true },
            { name: "B", healthy: false },
            { name: "C", healthy: true }
        ];

        const results = [];

        for (let i = 0; i < 4; i++) {
            results.push(getNextInstance(instances).name);
        }

        expect(results).toEqual([
            "A", "C", "A", "C"
        ]);
    });

    test("returns null when all instances are unhealthy", () => {

        const instances = [
            { name: "A", healthy: false },
            { name: "B", healthy: false }
        ];

        expect(getNextInstance(instances)).toBeNull();
    });
});
