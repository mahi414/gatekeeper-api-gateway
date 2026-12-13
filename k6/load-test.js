
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = 'http://localhost:8000';

export const options = {
  stages: [
    { duration: '30s', target: 10 },
    { duration: '1m', target: 25 },
    { duration: '1m', target: 50 },
    { duration: '1m', target: 100 },
    { duration: '30s', target: 0 },
  ],
};

export default function () {
  // Request 1: User service
  const user = http.get(`${BASE_URL}/api/users/101`);

  check(user, {
    'user status is 200': (r) => r.status === 200,
  });

  // Request 2: Product service
  const products = http.get(
    `${BASE_URL}/api/products/getAllProducts`
  );

  check(products, {
    'products status is 200': (r) => r.status === 200,
  });

  sleep(1);
}
