
// Store the next index separately for each instance pool.
const indexes = new WeakMap();

function getNextInstance(instances) {

    if (!Array.isArray(instances) || instances.length === 0) {
        return null;
    }

    // Get the current index for this pool.
    let index = indexes.get(instances) ?? 0;

    // Check at most every instance once.
    for (let checked = 0; checked < instances.length; checked++) {

        const instance = instances[index];

        // Move to the next position.
        index = (index + 1) % instances.length;

        // Select only healthy instances.
        if (instance.healthy) {
            indexes.set(instances, index);
            return instance;
        }
    }

    // No healthy instance was found.
    indexes.set(instances, index);
    return null;
}

module.exports = { getNextInstance };
