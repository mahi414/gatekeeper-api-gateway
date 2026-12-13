
const CircuitBreaker = require("opossum");

const breakers = new Map();

/**
 * Retrieve or create a persistent CircuitBreaker keyed by instance URL/name,
 * keeping `instance.healthy` synchronized with breaker state transitions.
 * @param {string | { name?: string, url?: string, healthy?: boolean }} instanceOrName
 * @param {Function} action
 * @param {{ name?: string, url?: string, healthy?: boolean }} [instanceObj]
 * @returns {CircuitBreaker}
 */
function getBreaker(instanceOrName, action, instanceObj) {
    const instance =
        instanceObj ??
        (instanceOrName && typeof instanceOrName === "object"
            ? instanceOrName
            : null);

    const instanceName =
        typeof instanceOrName === "string"
            ? instanceOrName
            : instance?.url || instance?.name;

    // Reuse existing breaker and refresh the tracked instance reference without
    // attaching duplicate listeners.
    if (breakers.has(instanceName)) {
        const entry = breakers.get(instanceName);
        if (instance) {
            entry.instance = instance;
        }
        return entry.breaker;
    }

    const breaker = new CircuitBreaker(action, {
        timeout: 3000,
        errorThresholdPercentage: 50,
        resetTimeout: 5000,
        volumeThreshold: 4
    });

    const entry = { breaker, instance };

    breaker.on("open", () => {
        if (entry.instance) {
            entry.instance.healthy = false;
        }
        console.log(`${instanceName}: Circuit OPEN`);
    });

    breaker.on("halfOpen", () => {
        if (entry.instance) {
            entry.instance.healthy = true;
        }
        console.log(`${instanceName}: Circuit HALF-OPEN`);
    });

    breaker.on("close", () => {
        if (entry.instance) {
            entry.instance.healthy = true;
        }
        console.log(`${instanceName}: Circuit CLOSED`);
    });

    breaker.on("failure", (error) => {
        console.log(`${instanceName}: Failure - ${error.message}`);
        console.log("Stats:", breaker.stats);
        console.log("Volume:", breaker.stats.fires);
        console.log("Failures:", breaker.stats.failures);
        console.log("Percentage:", breaker.stats.percentiles);
    });

    breakers.set(instanceName, entry);

    return breaker;
}

module.exports = { getBreaker };
