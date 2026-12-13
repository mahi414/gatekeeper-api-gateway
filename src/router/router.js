const routes = require("../config/routes.json");

const normalizedRouteTables = new WeakMap();

// Remove trailing slashes from a configured prefix.
function normalizePrefix(prefix) {
    if (prefix === "/") {
        return "/";
    }

    return prefix.replace(/\/+$/, "");
}

// Normalize a single upstream instance entry into a stateful instance object.
function normalizeInstance(entry) {
    if (typeof entry === "string") {
        return {
            name: entry,
            url: entry,
            healthy: true,
            activeConnections: 0
        };
    }

    const url = entry.url;
    return {
        name: entry.name || url,
        url,
        healthy: typeof entry.healthy === "boolean" ? entry.healthy : true,
        activeConnections: typeof entry.activeConnections === "number"
            ? entry.activeConnections
            : 0
    };
}

// Normalize and sort a route table once, caching by array reference.
function getNormalizedRoutes(routeTable) {
    if (!Array.isArray(routeTable)) {
        return [];
    }

    if (normalizedRouteTables.has(routeTable)) {
        return normalizedRouteTables.get(routeTable);
    }

    const normalized = routeTable
        .map((route) => {
            let instances;
            if (Array.isArray(route.instances) && route.instances.length > 0) {
                instances = route.instances.map(normalizeInstance);
            } else if (typeof route.upstream === "string" && route.upstream.length > 0) {
                instances = [normalizeInstance(route.upstream)];
            } else {
                instances = [];
            }

            return {
                prefix: normalizePrefix(route.prefix),
                upstream: route.upstream ?? instances[0]?.url,
                instances,
                strategy: route.strategy || "round-robin",
                stripPrefix: route.stripPrefix,
                public: route.public
            };
        })
        .sort((a, b) => b.prefix.length - a.prefix.length);

    normalizedRouteTables.set(routeTable, normalized);
    return normalized;
}

// Pre-normalize and pre-sort the default route table at module load time.
getNormalizedRoutes(routes);

// Check whether a path matches a prefix at a path boundary.
function matchesPrefix(pathname, prefix) {
    return pathname === prefix || pathname.startsWith(prefix + "/");
}

// Remove the configured prefix from the request path.
function rewritePath(pathname, stripPrefix) {
    if (!stripPrefix) {
        return pathname;
    }

    if (pathname === stripPrefix) {
        return "/";
    }

    if (pathname.startsWith(stripPrefix + "/")) {
        return pathname.slice(stripPrefix.length);
    }

    return pathname;
}

function match(path, routeTable = routes) {
    // Separate pathname from query parameters.
    const queryIndex = path.indexOf("?");
    const pathname = queryIndex === -1
        ? path
        : path.slice(0, queryIndex);

    const query = queryIndex === -1
        ? ""
        : path.slice(queryIndex);

    const sortedRoutes = getNormalizedRoutes(routeTable);

    for (const route of sortedRoutes) {
        if (matchesPrefix(pathname, route.prefix)) {
            const rewrittenPath = rewritePath(
                pathname,
                route.stripPrefix
            );

            return {
                upstream: route.upstream,
                instances: route.instances,
                strategy: route.strategy,
                rewrittenPath: rewrittenPath + query,
                public: route.public
            };
        }
    }

    return null;
}

module.exports = { match };