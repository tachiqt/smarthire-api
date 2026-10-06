const { createClient } = require('redis');

let client = null;
let connectPromise = null;
let redisEnabled = false;
let redisReady = false;

function isRedisEnabled() {
  return redisEnabled;
}

function isRedisReady() {
  return redisReady;
}

function getRedisClient() {
  return client;
}

async function initRedis() {
  const url = String(process.env.REDIS_URL || '').trim();
  if (!url) {
    console.warn(
      '[redis] REDIS_URL not set — rate limits use in-memory store (single instance only)'
    );
    return null;
  }

  if (connectPromise) {
    return connectPromise;
  }

  redisEnabled = true;
  client = createClient({
    url,
    socket: {
      reconnectStrategy: retries => Math.min(retries * 100, 3000)
    }
  });

  client.on('error', err => {
    console.error('[redis] Client error:', err.message);
    redisReady = false;
  });

  client.on('ready', () => {
    redisReady = true;
    console.log('[redis] Connected');
  });

  connectPromise = client
    .connect()
    .then(() => {
      redisReady = true;
      return client;
    })
    .catch(err => {
      console.error(
        '[redis] Connection failed — falling back to in-memory rate limits:',
        err.message
      );
      redisEnabled = false;
      redisReady = false;
      client = null;
      connectPromise = null;
      return null;
    });

  return connectPromise;
}

async function closeRedis() {
  if (client && client.isOpen) {
    await client.quit();
  }
  client = null;
  connectPromise = null;
  redisEnabled = false;
  redisReady = false;
}

module.exports = {
  initRedis,
  closeRedis,
  getRedisClient,
  isRedisEnabled,
  isRedisReady
};
