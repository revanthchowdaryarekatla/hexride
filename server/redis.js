const redis = require('redis').createClient({ url: process.env.REDIS_URL || 'redis://127.0.0.1:6379' });
redis.on('error', e => console.error('Redis:', e.message));
module.exports = redis;
