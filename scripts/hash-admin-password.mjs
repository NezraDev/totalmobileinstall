// Usage: node scripts/hash-admin-password.mjs "your long admin password"
// Prints the value for the ADMIN_PASSWORD_HASH environment variable.
import { hashAdminPassword } from '../server/admin.mjs';

const password = process.argv[2] || '';
if (password.length < 12) {
  console.error('Give a password of at least 12 characters, in quotes.');
  process.exit(1);
}
console.log(hashAdminPassword(password));
