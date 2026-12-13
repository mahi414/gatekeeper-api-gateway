
const CircuitBreaker = require("opossum");

const breakers = new Map();

function getBreaker(instanceName, action) {

    // Reuse existing breaker.
    if (breakers.has(instanceName)) {
        return breakers.get(instanceName);
    }

    const breaker = new CircuitBreaker(action, {
        timeout: 3000,
        errorThresholdPercentage: 50,
        resetTimeout: 5000,
        volumeThreshold: 4
    });

    breaker.on("open", () => {
        console.log(`${instanceName}: Circuit OPEN`);
    });

    breaker.on("halfOpen", () => {
        console.log(`${instanceName}: Circuit HALF-OPEN`);
    });

    breaker.on("close", () => {
        console.log(`${instanceName}: Circuit CLOSED`);
    });

    breaker.on("failure", (error) => {
        console.log(`${instanceName}: Failure - ${error.message}`);
        console.log("Stats:", breaker.stats);
        console.log("Volume:", breaker.stats.fires);
        console.log("Failures:", breaker.stats.failures);
        console.log("Percentage:", breaker.stats.percentiles);
    });

    breakers.set(instanceName, breaker);

    return breaker;
}

module.exports = { getBreaker };
