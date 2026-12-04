const { compose } = require("./compose");

// Import middleware implementations here.
const { requestLogger } = require("./implementations/requestLogger");

// Middleware execution order matters.
const middlewares = [
  requestLogger,

  // Add new middleware here.
];

const runMiddlewares = compose(middlewares);

module.exports = { runMiddlewares };
