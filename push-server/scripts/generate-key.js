'use strict';

// Generate a strong API key for push-server.
// Usage:  npm run genkey        (prints a key)
//         npm run genkey -- -c  (also prints the .env line to copy)

const crypto = require('crypto');

const key = 'tpk_' + crypto.randomBytes(32).toString('base64url');

console.log(key);

if (process.argv.includes('-c') || process.argv.includes('--copy')) {
  console.log('\nAdd this line to push-server/.env:');
  console.log(`API_KEYS=${key}`);
  console.log('\nThen restart the server and send the key in the X-API-Key header.');
}
