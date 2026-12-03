function getLeastConnectedInstance(instances) {

    if (!Array.isArray(instances) || instances.length === 0) {
        return null;
    }

    let selectedInstance = null;

    for (const instance of instances) {

        // Ignore unhealthy instances.
        if (!instance.healthy) {
            continue;
        }

        // Initialize the counter for a new instance.
        if (typeof instance.activeConnections !== "number") {
            instance.activeConnections = 0;
        }

        // Select the healthy instance with the fewest connections.
        if (
            selectedInstance === null ||
            instance.activeConnections < selectedInstance.activeConnections
        ) {
            selectedInstance = instance;
        }
    }

    if (selectedInstance === null) {
        return null;
    }

    // The request is now assigned to this instance.
    selectedInstance.activeConnections++;

    // Return a release function that can decrement only once.
    let released = false;

    function release() {
        if (released) {
            return;
        }

        released = true;
        selectedInstance.activeConnections--;
    }

    return {
        instance: selectedInstance,
        release
    };
}

module.exports = { getLeastConnectedInstance };
