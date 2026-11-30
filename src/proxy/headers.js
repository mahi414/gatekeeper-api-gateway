const http = require('http');

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade'
]);

/**
 * Strips hop-by-hop headers and any headers declared in the 'Connection' header.
 * @param {Object} headers - Incoming request or response headers object
 * @returns {Object} Sanitized headers safe for forwarding
 */
function stripHopByHopHeaders(headers) {
  const sanitized = { ...headers };
  const dynamicHeaders = new Set();

  // Check if the 'Connection' header specifies custom hop-by-hop headers
  if (sanitized['connection']) {
    sanitized['connection']
      .split(',')
      .map(h => h.trim().toLowerCase())
      .forEach(h => dynamicHeaders.add(h));
  }

  for (const key of Object.keys(sanitized)) {
    const lowerKey = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lowerKey) || dynamicHeaders.has(lowerKey)) {
      delete sanitized[key];
    }
  }

  return sanitized;
}

module.exports = { stripHopByHopHeaders };
