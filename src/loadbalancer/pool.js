
const pools = {
    users: [
        {
            host: "localhost",
            port: 4001,
            healthy: true,
            activeConnections: 0
        },
        {
            host: "localhost",
            port: 4002,
            healthy: true,
            activeConnections: 0
        }
    ],

    products: [
        {
            host: "localhost",
            port: 4002,
            healthy: true,
            activeConnections: 0
        }
    ],

    payments: [
        {
            host: "localhost",
            port: 4003,
            healthy: true,
            activeConnections: 0
        }
    ]
};

module.exports = { pools };

