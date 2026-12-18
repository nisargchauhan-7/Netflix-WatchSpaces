require('dotenv').config({ quiet: true });
const bcrypt = require('bcryptjs');
const { createRepos } = require('../src/repos');
const config = require('../src/config');

(async () => {
  const email = process.env.EMAIL || '';
  const password = process.env.NEW_PASSWORD || '';
  if (!email) throw new Error('Set EMAIL first.');
  if (password.length < 8 || password.length > 100) throw new Error('NEW_PASSWORD must be 8 to 100 characters.');
  const repos = await createRepos();
  const user = await repos.users.findByEmail(email);
  if (!user) throw new Error(`No account with email ${email}. Create it from the sign-up page first.`);
  await repos.users.update(user.id, { passwordHash: await bcrypt.hash(password, config.bcryptRounds), refreshTokenHash: null });
  console.log(`Password updated for ${email}. Sign in with the new password.`);
  await repos.close();
})().catch((e) => { console.error(e.message); process.exit(1); });