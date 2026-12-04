function compose(middlewares) {
  // Return a function that starts and executes the middleware pipeline.
  return function execute(req, res, finalHandler) {

    // Keeps track of which middleware should execute next.
    let index = 0;

    // next() moves to the next middleware.
    // next(error) forwards an error to the final handler.
    function next(error) {

      // Stop if the response is already finished or connection is destroyed.
      if (res.writableEnded || res.destroyed) {
        return;
      }

      // If an error occurs, send it to the final error handler.
      if (error) {
        return finalHandler(error);
      }

      // Get the current middleware and increment the index.
      const middleware = middlewares[index++];

      // If no middleware is left, execute the final handler.
      if (!middleware) {
        return finalHandler();
      }

      try {
        // Execute the current middleware.
        // Pass request, response and next function to it.
        const result = middleware(req, res, next);

        // Check whether middleware returned a Promise.
        if (result && typeof result.then === "function") {

          // If the Promise fails, pass the error to next().
          result.catch(next);
        }

      } catch (error) {

        // Catch synchronous errors and forward them to next().
        next(error);
      }
    }

    // Start the middleware pipeline from the first middleware.
    next();
  };
}

// Export compose so other files can use it.
module.exports = { compose };
