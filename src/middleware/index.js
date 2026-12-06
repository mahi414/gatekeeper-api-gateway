const { compose } = require("./compose");
const { rateLimiter } = require("./implementations/ratelimiter");
const { authorization } = require("./implementations/authorization");

// Import middleware implementations here.
const { requestLogger } = require("./implementations/requestLogger");


// Middleware execution order matters.
const middlewares = [
  requestLogger,
  authorization,
  rateLimiter

  // Add new middleware here.
];

const runMiddlewares = compose(middlewares);

module.exports = { runMiddlewares };
