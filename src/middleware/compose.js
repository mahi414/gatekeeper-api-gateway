function compose(middlewares) {
  return function execute(req, res, finalHandler) {
    let index = 0;

    function next(error) {
      if (res.writableEnded || res.destroyed) {
        return;
      }

      if (error) {
        return finalHandler(error);
      }

      const middleware = middlewares[index++];

      if (!middleware) {
        return finalHandler();
      }

      try {
        const result = middleware(req, res, next);

        if (result && typeof result.then === "function") {
          result.catch(next);
        }
      } catch (error) {
        next(error);
      }
    }

    next();
  };
}

module.exports = { compose };
