
const jwt = require("jsonwebtoken");

function authorization(req, res, next) {

    if (req.route?.public === true) {
        return next();
    }
     // 1. Read Authorization header
    const authHeader = req.headers.authorization;

    // 2. Check whether token exists
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        res.writeHead(401, {
            "Content-Type": "application/json"
        });

        return res.end(JSON.stringify({
            error: "token_missing"
        }));
    }

    // 3. Extract token
    const token = authHeader.split(" ")[1];

    try {

        // 4. Verify token
        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET,
            { algorithms: ["HS256"] }
        );

        // 5. Store decoded user information
        req.user = decoded;

        // 6. Allow request to continue
        next();

    } catch (err) {

        res.writeHead(401, {
            "Content-Type": "application/json",
            "WWW-Authenticate": "Bearer"
        });

        if (err.name === "TokenExpiredError") {
            return res.end(JSON.stringify({
                error: "token_expired"
            }));
        }

        return res.end(JSON.stringify({
            error: "invalid_token"
        }));
    }
   
}

module.exports = { authorization };
