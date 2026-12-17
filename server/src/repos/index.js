const config = require('../config');
const log = require('../utils/logger');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// In Docker the API can start a few seconds before MongoDB accepts connections, so retry with a growing delay.
async function connectWithRetry(mongoose, uri, retries) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await mongoose.connect(uri, { maxPoolSize: 20, serverSelectionTimeoutMS: 5000 }); // one pooled connection shared by REST and sockets
      return;
    } catch (e) {
      if (attempt >= retries) throw e;
      const wait = Math.min(1000 * attempt, 5000);
      log.warn('mongo.connect.retry', { attempt, retries, retryInMs: wait, error: e.message });
      await sleep(wait);
    }
  }
}

async function createRepos() {
  if (config.store === 'memory') return require('./memory').createMemoryRepos();
  const mongoose = require('mongoose');
  await connectWithRetry(mongoose, config.mongoUri, config.mongoConnectRetries);
  await Promise.all(Object.values(require('../models')).map((m) => m.init()));
  return require('./mongo').createMongoRepos();
}

module.exports = { createRepos };
