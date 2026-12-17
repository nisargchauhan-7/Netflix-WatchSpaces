// Creates (or promotes) a real admin account without using the demo seed.
//   ADMIN_PASSWORD='a-long-passphrase' npm run create-admin -- you@example.com "Your Name"
// The password comes from an environment variable so it never appears in the process list or shell history of the command.
require('dotenv').config({ quiet: true });
const bcrypt = require('bcryptjs');
const { createRepos } = require('../src/repos');
const config = require('../src/config');
const { isEmail } = require('../src/utils/sanitize');

(async () => {
  const [email, ...nameParts] = process.argv.slice(2);
  const displayName = nameParts.join(' ').trim() || 'Administrator';
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || !isEmail(email)) throw new Error('Usage: ADMIN_PASSWORD=... npm run create-admin -- <email> "<display name>"');
  if (password.length < 12) throw new Error('ADMIN_PASSWORD must be set and at least 12 characters.');

  const repos = await createRepos();
  const existing = await repos.users.findByEmail(email);
  if (existing) {
    await repos.users.update(existing.id, { role: 'admin' });
    console.log(`Existing user ${email} is now an admin (password unchanged).`);
  } else {
    await repos.users.create({ email: email.toLowerCase(), displayName, passwordHash: await bcrypt.hash(password, config.bcryptRounds), role: 'admin', preferences: { subtitleLocale: 'en', genreAffinity: [] } });
    console.log(`Admin ${email} created.`);
  }
  await repos.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
