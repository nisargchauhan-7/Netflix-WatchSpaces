const crypto = require('crypto');

const newId = () => crypto.randomBytes(12).toString('hex');

// Unambiguous characters only (no 0/O/1/I) so codes can be read aloud.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newInviteCode() {
  let s = '';
  const bytes = crypto.randomBytes(4);
  for (let i = 0; i < 4; i += 1) s += ALPHABET[bytes[i] % ALPHABET.length];
  return `NX-${s}`;
}

module.exports = { newId, newInviteCode };
