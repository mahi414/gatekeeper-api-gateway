const cursors = new Map();

/**
 * Derive a stable identifier for an instance to key per-pool round-robin cursors.
 * @param {object} instance
 * @param {number} index
 * @returns {string}
 */
function getInstanceKey(instance, index) {
    if (!instance || typeof instance !== "object") {
        return String(index);
    }
    return String(instance.name || instance.url || instance.id || index);
}

/**
 * Select the next healthy instance from `instances` using round-robin order.
 * @param {Array<{ name?: string, url?: string, healthy: boolean }>} instances
 * @returns {object | null}
 */
function getNextInstance(instances) {
    if (!Array.isArray(instances) || instances.length === 0) {
        return null;
    }

    const poolKey = instances.map(getInstanceKey).join("\0");
    const count = instances.length;
    const startIndex = (cursors.get(poolKey) ?? 0) % count;

    for (let offset = 0; offset < count; offset++) {
        const index = (startIndex + offset) % count;
        const candidate = instances[index];

        if (candidate && candidate.healthy === true) {
            cursors.set(poolKey, (index + 1) % count);
            return candidate;
        }
    }

    return null;
}

module.exports = { getNextInstance };
