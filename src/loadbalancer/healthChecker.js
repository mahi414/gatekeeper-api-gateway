
const http = require("node:http");
const https = require("node:https");

const CHECK_INTERVAL = 3000;
const REQUEST_TIMEOUT = 1000;

const FAILURE_THRESHOLD = 3; // K
const SUCCESS_THRESHOLD = 2; // M

function checkInstance(instance) {
    return new Promise((resolve) => {

        const url = new URL("/health", instance.url);

        const transport = url.protocol === "https:" ? https : http;

        const req = transport.get(url, (res) => {
            const isHealthy =
                res.statusCode >= 200 && res.statusCode < 300;

            // Consume the response so the connection can be reused.
            res.resume();

            resolve(isHealthy);
        });

        req.setTimeout(REQUEST_TIMEOUT, () => {
            req.destroy(new Error("Health check timed out"));
        });

        req.on("error", () => {
            resolve(false);
        });
    });
}

async function performHealthCheck(instance) {

    // Avoid overlapping health checks for the same instance.
    if (instance.healthCheckInFlight) {
        return;
    }

    instance.healthCheckInFlight = true;

    try {
        const success = await checkInstance(instance);

        if (success) {

            instance.consecutiveFailures = 0;
            instance.consecutiveSuccesses =
                (instance.consecutiveSuccesses || 0) + 1;

            if (
                !instance.healthy &&
                instance.consecutiveSuccesses >= SUCCESS_THRESHOLD
            ) {
                instance.healthy = true;

                console.log(
                    `${instance.name} is HEALTHY again`
                );

                instance.consecutiveSuccesses = 0;
            }

        } else {

            instance.consecutiveSuccesses = 0;
            instance.consecutiveFailures =
                (instance.consecutiveFailures || 0) + 1;

            if (
                instance.healthy &&
                instance.consecutiveFailures >= FAILURE_THRESHOLD
            ) {
                instance.healthy = false;

                console.log(
                    `${instance.name} is UNHEALTHY`
                );

                instance.consecutiveFailures = 0;
            }
        }

    } finally {
        instance.healthCheckInFlight = false;
    }
}

function startHealthChecker(routes) {

    const instances = [
        ...new Map(
            routes.flatMap(route => route.instances || [])
                .map(instance => [instance.url, instance])
        ).values()
    ];

    // Initialize health-check state.
    for (const instance of instances) {
        instance.consecutiveFailures = 0;
        instance.consecutiveSuccesses = 0;
        instance.healthCheckInFlight = false;

        if (typeof instance.healthy !== "boolean") {
            instance.healthy = true;
        }
    }

    // Check immediately, then repeat every N seconds.
    for (const instance of instances) {

        performHealthCheck(instance);

        const timer = setInterval(() => {
            performHealthCheck(instance);
        }, CHECK_INTERVAL);

        // Don't keep Node.js alive just because of this timer.
        timer.unref();
    }

    console.log(
        `Health checker started for ${instances.length} instances`
    );
}

module.exports = {
    startHealthChecker,
    performHealthCheck
};
