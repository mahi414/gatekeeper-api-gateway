
const http = require("node:http");

const PORT = Number(process.env.PORT) || 4002;

const { productList } = require("../data")

const server = http.createServer((req, res) => {

    // Parse URL
    const url = new URL(req.url, "http://localhost");

    console.log("url:", url);

    console.log("path :",url.pathname);

    if (
    req.method === "GET" &&
    url.pathname.startsWith("/products/getAllProducts")
) {

    // Simulate upstream failure.
    if (process.env.FAIL_MODE === "true") {
        res.writeHead(500, {
            "Content-Type": "application/json"
        });

        return res.end(JSON.stringify({
            error: "Product service failure"
        }));
    }

        res.writeHead(200, {
            "Content-Type": "application/json"
        });

        return res.end(JSON.stringify(productList));
    } 

    // GET /products/:id
    else if (req.method === "GET" && url.pathname.startsWith("/products/")) {
        const id = url.pathname.split("/")[2];

        return res.end(JSON.stringify({
            id: id,
            name: `Product ${id}`,
            price: 3456789,
            servedBy: PORT
        }));
    }
    // Route not found
    res.writeHead(404, {
        "Content-Type": "application/json"
    });

    res.end(JSON.stringify({
        error: "Route not found"
    }));

});

server.listen(PORT, () => {
    console.log(`Product Service running on port ${PORT}`);
});
