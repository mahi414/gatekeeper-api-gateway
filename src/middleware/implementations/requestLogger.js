const { logger } = require("../../config/logger");

function requestLogger(req, res, next) {
  const startTime = Date.now();

  logger.info(`Incoming Request: ${req.method} ${req.url}`);

  // Log response details once the response is completed.
  res.on("finish", () => {
    const duration = Date.now() - startTime;

    logger.info(
      `Request Completed: ${req.method} ${req.url} | Status: ${res.statusCode} | Duration: ${duration}ms`,
    );
  });

  next();
}

module.exports = { requestLogger };
