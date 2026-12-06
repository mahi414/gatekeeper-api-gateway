const jwt = require("jsonwebtoken");
require("dotenv").config();

const token = jwt.sign(
    { id: 101 },
    process.env.JWT_SECRET,
    {
        algorithm: "HS256",
        expiresIn: "1d"
    }
);

console.log(token);