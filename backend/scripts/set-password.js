// Sets a new password on the shop's logins when the old one is lost: its admin account and the
// seller-panel login for the shop's own products. Kurinji Roots' are admin@kurinjiroots.com and
// sales@kurinjiroots.com, Agro's admin@agrinanban.com and sales@agrinanban.com: those of the shop
// this app runs (SHOP), else Kurinji Roots'. The admin account is made if it does not exist.
//
// The password is read from standard input (never from the command line, where other users of the
// server could see it), and never printed. Run on the server, in the backend folder:
//   node scripts/set-password.js            then type the password and press Enter
// The deploy runs it for you when the repository has an ADMIN_RESET_PASSWORD secret (deploy.yml).
//
// Each password is applied once: a deploy that runs it again with the same password changes
// nothing, so a password changed later in the admin panel is not undone. Use a different password
// to reset again.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const bcrypt = require('bcryptjs');
const { connect, close } = require('../src/config/db');
const Admin = require('../src/models/adminModel');
const Seller = require('../src/models/sellerModel');
const Setting = require('../src/models/settingModel');
const { ADMIN_EMAIL, SELLER_EMAIL } = require('../src/config/freshStart');
const { LOGINS } = require('../src/config/importShop');
const { SHOP } = require('../src/config/sites');

// Sets `password` on the admin and seller-panel logins
async function reset(password, { admin: adminEmail, seller: sellerEmail }) {
  await connect();
  const where = SHOP ? ` (${SHOP})` : '';
  try {
    const applied = await Setting.get('password_reset_applied');
    if (applied && bcrypt.compareSync(password, applied)) {
      console.log(`This password was already set by an earlier reset${where}, so nothing was changed.`);
      return;
    }
    const hash = bcrypt.hashSync(password, 12);
    const admin = await Admin.findByEmail(adminEmail);
    if (admin) await Admin.setPassword(admin.id, hash);
    else await Admin.create(adminEmail, hash);
    console.log(`Admin panel${where}: ${adminEmail} ${admin ? 'now signs in with the new password' : 'made, with the new password'}`);
    const seller = await Seller.findByEmail(sellerEmail);
    if (seller) {
      await Seller.setPassword(seller.id, hash);
      console.log(`Seller panel${where}: ${sellerEmail} now signs in with the new password`);
    } else {
      console.log(`Seller panel${where}: no ${sellerEmail} login yet, so nothing to change there`);
    }
    // Remembered (hashed), so the same password is not applied twice
    await Setting.set('password_reset_applied', bcrypt.hashSync(password, 12));
  } finally {
    await close();
  }
}

function readInput() {
  return new Promise((resolve, reject) => {
    let text = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => { text += chunk; });
    process.stdin.on('end', () => resolve(text));
    process.stdin.on('error', reject);
  });
}

(async () => {
  // The first line; a value pasted on Windows can carry a carriage return or spaces at the ends
  const password = (await readInput()).split('\n')[0].trim();
  if (password.length < 8) {
    console.error('The new password must have at least 8 characters. Nothing was changed.');
    process.exit(1);
  }
  await reset(password, SHOP ? LOGINS[SHOP] : { admin: ADMIN_EMAIL, seller: SELLER_EMAIL });
})().catch((err) => {
  console.error(`Could not set the password: ${err.message}`);
  process.exit(1);
});
