const { logger }  = require("../config/logger")

function function1(req, res){
    logger.info("req received in middleware1");
     req.next();
}

function function2(req, res){
    logger.info("req received in middleware2");
   req.next();
}

module.exports = { function1, function2 };