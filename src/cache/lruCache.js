
//TODO: complete

class LRUCache {
    constructor(capacity, now = () => Date.now()) {
        this.capacity = capacity;
        this.cache = new Map();
        this.now = now;
    }

    // Retrieve an item
    get(key) {



        
        if (!this.cache.has(key)) {
            return undefined;
        }

        const entry = this.cache.get(key);

        // Check whether entry has expired
        if (this.now() >= entry.expiresAt) {
            this.cache.delete(key);
            return undefined;
        }

        // Move recently accessed item to the end
        this.cache.delete(key);
        this.cache.set(key, entry);

        return entry.value;
    }

    // Insert or update an item
    put(key, value, ttlMs = 60000) {

        // Remove existing entry if present
        if (this.cache.has(key)) {
            this.cache.delete(key);
        }

        // Store value and expiration time
        const entry = {
            value: value,
            expiresAt: this.now() + ttlMs
        };

        this.cache.set(key, entry);

        // Evict oldest entry if capacity exceeded
        if (this.cache.size > this.capacity) {
            const oldestKey = this.cache.keys().next().value;
            this.cache.delete(oldestKey);
        }
    }

    // Remove all expired entries
    sweepExpired() {
        for (const [key, entry] of this.cache) {
            if (this.now() >= entry.expiresAt) {
                this.cache.delete(key);
            }
        }
    }


    delete(key) {
        return this.cache.delete(key);
    }

    clear() {
        this.cache.clear();
    }

    size() {
        return this.cache.size;
}
}

module.exports = { LRUCache };
