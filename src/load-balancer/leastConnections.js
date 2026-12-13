/**
 * Select the healthy instance with the fewest active connections.
 * @param {Array<{ name?: string, url?: string, healthy: boolean, activeConnections?: number }>} instances
 * @returns {{ instance: object, release: () => void } | null}
 */
function getLeastConnectedInstance(instances) {
    if (!Array.isArray(instances) || instances.length === 0) {
        return null;
    }

    let selected = null;
    let minConnections = Infinity;

    for (const candidate of instances) {
        if (!candidate || candidate.healthy !== true) {
            continue;
        }

        const current = typeof candidate.activeConnections === "number"
            ? candidate.activeConnections
            : 0;

        if (current < minConnections) {
            minConnections = current;
            selected = candidate;
        }
    }

    if (!selected) {
        return null;
    }

    selected.activeConnections = minConnections + 1;

    let released = false;
    function release() {
        if (released) {
            return;
        }
        released = true;

        const current = typeof selected.activeConnections === "number"
            ? selected.activeConnections
            : 0;
        selected.activeConnections = Math.max(0, current - 1);
    }

    return { instance: selected, release };
}

module.exports = { getLeastConnectedInstance };
