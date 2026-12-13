const { LRUCache } = require("../src/cache/lruCache");

const cache = new LRUCache(3);

cache.put("A", 100);
cache.put("B", 200);
cache.put("C", 300);

console.log(cache.get("A")); // 100

cache.put("D", 400);

console.log(cache.get("B")); // undefined
console.log(cache.get("A")); // 100
console.log(cache.get("D")); // 400