require('dotenv').config({ quiet: true });
const { createRepos } = require('../src/repos');
const { seed } = require('./seedData');

(async () => {
  const repos = await createRepos();
  await seed(repos);
  await repos.close();
})().catch((e) => { console.error(e); process.exit(1); });
