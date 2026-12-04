const { compose } = require("./compose");
const { rateLimiter } = require("./implementations/ratelimiter");

// Import middleware implementations here.
const { requestLogger } = require("./implementations/requestLogger");


// Middleware execution order matters.
const middlewares = [
  requestLogger,
  rateLimiter

  // Add new middleware here.
];

const runMiddlewares = compose(middlewares);

module.exports = { runMiddlewares };
