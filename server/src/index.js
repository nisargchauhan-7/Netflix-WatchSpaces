const http = require('http');
const config = require('./config');
const log = require('./utils/logger');
const { createRepos } = require('./repos');
const { createApp } = require('./app');
const { createEngine } = require('./ai/engine');
const { createGateway } = require('./realtime/gateway');

async function createServer({ repos: injected, seed = false, realtime } = {}) {
  const repos = injected || (await createRepos());
  if (seed || config.seedOnBoot) await require('../scripts/seedData').seed(repos, { quiet: true });
  const engine = createEngine();
  const gatewayRef = { current: null };
  const { app, services } = createApp({ repos, engine, gatewayRef });
  const httpServer = http.createServer(app);
  gatewayRef.current = createGateway({ httpServer, repos, engine, cfg: { ...config.realtime, ...(realtime || {}) }, onInteraction: () => services.recs.markDirty() });
  return {
    app, httpServer, repos, services, gateway: gatewayRef.current,
    async close() { await gatewayRef.current.shutdown(); await new Promise((r) => httpServer.close(r)); await repos.close(); },
  };
}

module.exports = { createServer };

if (require.main === module) {
  const { validateConfig } = require('./config/validate');
  const { errors, warnings } = validateConfig(config);
  warnings.forEach((w) => log.warn('config.warning', { warning: w }));
  if (errors.length) {
    errors.forEach((e) => log.error('config.invalid', { problem: e }));
    log.error('startup.refused', { reason: 'Unsafe or missing configuration. Fix the problems above and start again.' });
    process.exit(1);
  }

  createServer().then((s) => {
    s.httpServer.listen(config.port, () => log.info('server.listening', { port: config.port, store: config.store, env: config.env }));

    let stopping = false;
    const stop = async (signal) => {
      if (stopping) return;
      stopping = true;
      log.info('server.stopping', { signal });
      // Safety net: if connections will not drain, exit anyway.
      setTimeout(() => { log.error('server.shutdown.forced'); process.exit(1); }, config.shutdownTimeoutMs).unref();
      try { await s.close(); log.info('server.stopped'); process.exit(0); } catch (e) { log.error('server.shutdown.failed', { error: e.message }); process.exit(1); }
    };
    process.on('SIGINT', () => stop('SIGINT'));
    process.on('SIGTERM', () => stop('SIGTERM'));
    process.on('unhandledRejection', (e) => log.error('unhandledRejection', { error: e && e.message }));
    process.on('uncaughtException', (e) => { log.error('uncaughtException', { error: e && e.message }); stop('uncaughtException'); });
  }).catch((e) => { log.error('startup.failed', { error: e.message }); process.exit(1); });
}
