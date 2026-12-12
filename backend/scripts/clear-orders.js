// Clears the orders of the shop this app runs (SHOP in .env) from its admin and seller panels.
// What goes with them, and what stays, is said in src/services/orderClearService.js. Run on the
// server, in the backend folder:
//
//   node scripts/clear-orders.js               shows what would go, and changes nothing
//   node scripts/clear-orders.js --delete      shows it, then clears them once you type DELETE
//
// Add --test-only to keep the orders started with real money (live Razorpay keys) and clear the rest.
// Before anything is deleted, every order going is saved in the data folder's order-backups/ (kept
// by deploys, never served to the web), so what was there can still be read.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { connect, close, col, DATA_DIR } = require('../src/config/db');
const { SHOPS } = require('../src/config/sites');
const clearing = require('../src/services/orderClearService');

const args = process.argv.slice(2);
const DELETE = args.includes('--delete');
const TEST_ONLY = args.includes('--test-only');
const rupees = (paise) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function ask(question) {
  const lines = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => lines.question(question, (answer) => { lines.close(); resolve(answer.trim()); }));
}

async function main() {
  const unknown = args.filter((arg) => !['--delete', '--test-only'].includes(arg));
  if (unknown.length) throw new Error(`Unknown option ${unknown.join(' ')}: use --delete and/or --test-only`);
  await connect();
  try {
    const orders = await clearing.chosen(SHOPS, { testOnly: TEST_ONLY });
    const seen = clearing.summary(orders);
    console.log(`Shop: ${SHOPS.join(' and ')} (database ${col('orders').dbName})`);
    if (!orders.length) {
      console.log(TEST_ONLY ? 'No test orders to clear.' : 'No orders to clear.');
      return;
    }
    console.log(`${seen.orders} order${seen.orders === 1 ? '' : 's'} to clear${TEST_ONLY ? ' (test money only)' : ''}, placed ${String(seen.first).slice(0, 10)} to ${String(seen.last).slice(0, 10)}`);
    console.log(`  test money: ${seen.test}`);
    console.log(`  real money: ${seen.live}${seen.live ? `, of which paid: ${seen.live_paid} (${rupees(seen.live_paid_total)})` : ''}`);
    if (seen.live_paid) console.log(`  The ${seen.live_paid} paid with real money are real customers' orders and their invoices. Add --test-only to keep them.`);
    console.log('Paid orders put their goods back in stock. Customers, products, sellers and payouts stay.');
    if (!DELETE) {
      console.log('\nNothing was changed. To clear them, run it again with --delete');
      return;
    }
    const answer = await ask(`\nType DELETE to clear these ${seen.orders} orders: `);
    if (answer !== 'DELETE') {
      console.log('Not cleared: nothing was changed.');
      return;
    }
    const folder = path.join(DATA_DIR, 'order-backups');
    fs.mkdirSync(folder, { recursive: true });
    const at = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    const file = path.join(folder, `orders-${SHOPS.join('-')}-${at}.json`);
    fs.writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), shops: SHOPS, test_only: TEST_ONLY, orders }, null, 1), { mode: 0o600 });
    console.log(`Saved the orders in ${file}`);
    const done = await clearing.clear(orders);
    console.log(`Cleared ${done.orders} order${done.orders === 1 ? '' : 's'}.${done.restarted ? ' Order numbers start again from 1.' : ''}`);
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error(`Could not clear the orders: ${err.message}`);
  process.exit(1);
});
