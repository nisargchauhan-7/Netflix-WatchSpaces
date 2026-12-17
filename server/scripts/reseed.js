// DEVELOPMENT ONLY. Wipes the database and seeds it again (catalogue of real titles, demo users, generated interactions).
//   npm run reseed -- --yes
// Refuses to run in production or without --yes. You will need to create your own admin again afterwards
// (or use the demo admin: admin@watchspaces.dev, password from SEED_DEMO_PASSWORD, default Password123!).
require('dotenv').config({ quiet: true });
const config = require('../src/config');
const { createRepos } = require('../src/repos');
const { seed } = require('./seedData');

(async () => {
  if (config.env === 'production') throw new Error('Refusing to wipe a production database.');
  if (!process.argv.includes('--yes')) throw new Error('This deletes ALL data. Run again with --yes to confirm.');
  if (config.store !== 'mongo') throw new Error('reseed only applies to MongoDB. The memory store resets whenever the server restarts.');
  const repos = await createRepos();
  const mongoose = require('mongoose');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(require('../src/models')).map((m) => m.createIndexes()));
  console.log('Database wiped. Seeding...');
  await seed(repos);
  await repos.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
