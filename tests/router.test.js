const { match } = require("../src/router/router");

describe("Router", () => {
    test("matches an exact route prefix", () => {
        expect(match("/api/users")).toEqual({
            upstream: "http://localhost:4001",
            rewrittenPath: "/users"
        });
    });

    test("selects the longest matching prefix", () => {
        expect(match("/api/users/admin/101")).toEqual({
            upstream: "http://localhost:4004",
            rewrittenPath: "/users/admin/101"
        });
    });

    test("returns null when no route matches", () => {
        expect(match("/api/orders/101")).toBeNull();
    });

    test("handles a trailing slash", () => {
        expect(match("/api/users/")).toEqual({
            upstream: "http://localhost:4001",
            rewrittenPath: "/users/"
        });
    });

    test("does not match /api/usersX", () => {
        expect(match("/api/usersX")).toBeNull();
    });

    test("preserves query parameters", () => {
        expect(match("/api/users/101?active=true")).toEqual({
            upstream: "http://localhost:4001",
            rewrittenPath: "/users/101?active=true"
        });
    });
});
