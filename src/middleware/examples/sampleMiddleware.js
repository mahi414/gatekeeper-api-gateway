function sampleMiddleware(req, res, next) {
  console.log("Sample middleware executed");

  // Continue to the next middleware.
  next();
}

module.exports = { sampleMiddleware };
