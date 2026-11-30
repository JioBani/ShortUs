const { Socket } = require('node:net');

const connect = Socket.prototype.connect;
const allowed = new Set(['127.0.0.1', '::1', 'localhost']);

Socket.prototype.connect = function connectToLoopback(...args) {
  // Node can pass either raw or already-normalized socket arguments.
  const [first, second] = Array.isArray(args[0]) ? args[0] : args;
  const host = typeof first === 'object' ? first.host :
    typeof second === 'string' ? second : undefined;
  if (!allowed.has(host)) {
    const error = new Error('QA permits explicit loopback TCP destinations only');
    error.code = 'QA_LOOPBACK_ONLY';
    throw error;
  }
  return connect.apply(this, args);
};
