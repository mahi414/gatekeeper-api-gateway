const http = require("node:http");

const { logger } = require("../config/logger");

function forward(clientReq, clientRes, route) {
  // Build the complete upstream URL.
  const upstreamUrl = new URL(route.rewrittenPath, route.upstream);

  // Copy the incoming request headers.
  const headers = { ...clientReq.headers };

  // Remove client-supplied identity header
  delete headers["x-user-id"];

  // Add trusted identity from verified JWT
  if (clientReq.user) {
      headers["x-user-id"] = String(clientReq.user.id);
  }

  // The upstream should see its own Host, not localhost:8080.
  headers.host = upstreamUrl.host;

  // Connection is specific to each HTTP connection.
  delete headers.connection;

  // Create a new HTTP request to the backend.
  const upstreamReq = http.request(
    {
      hostname: upstreamUrl.hostname,
      port: upstreamUrl.port || 80,
      method: clientReq.method,
      path: upstreamUrl.pathname + upstreamUrl.search,
      headers: headers,
    },
    (upstreamRes) => {
      // Send the backend's status and headers to the client.
      clientRes.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers);

      // Stream the backend response to the client.
      upstreamRes.pipe(clientRes);
    },
  );

  // Handle errors when connecting to the backend.
  upstreamReq.on("error", (error) => {
    console.error("Upstream request failed:", error.message);

    if (!clientRes.headersSent) {
      clientRes.writeHead(502, {
        "Content-Type": "application/json",
      });

      clientRes.end(
        JSON.stringify({
          error: "Bad Gateway",
        }),
      );
    } else {
      clientRes.destroy();
    }
  });

  // If the client disconnects, stop the upstream request.
  clientReq.on("aborted", () => {
    upstreamReq.destroy();
  });

  clientRes.on("close", () => {
    if (!clientRes.writableEnded) {
      upstreamReq.destroy();
    }
  });

  // Stream the original request body to the backend.
  clientReq.pipe(upstreamReq);
}

module.exports = { forward };
