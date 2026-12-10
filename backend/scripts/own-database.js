// Whether this app can move onto a database of its own, filled once from the one it uses now (the
// one both shops shared until 10 Dec 2026; config/importShop.js). The deploy asks it before the
// app restarts, and moves the app only when the answer is "ready" (.github/workflows/deploy.yml):
//
//   node scripts/own-database.js <shop> <database>        e.g. hills kurinjiroots_shop
//
// Prints one line, never an address or a password:
//   already                 .env already runs one shop on a database of its own: nothing to do
//   ready <name>            <database> can be filled from <name>, the database used now (or is
//                           filled already); the deploy then sets SHOP, MONGODB_DB and IMPORT_FROM
//   not-yet <why>           it cannot (yet): the app stays as it is
// It only tries: reads the one database, and writes into the other a record it deletes again.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { MongoClient } = require('mongodb');
const { checkImport, scrub } = require('../src/config/importShop');
const { STORES } = require('../src/config/sites');

(async () => {
  const [shop, db] = process.argv.slice(2);
  if (!STORES.includes(shop) || !/^[\w-]{1,60}$/.test(db || '')) {
    console.log('not-yet usage: node scripts/own-database.js <agro|hills> <database>');
    process.exit(2);
  }
  if (String(process.env.SHOP || '').trim() && String(process.env.MONGODB_DB || '').trim()) {
    console.log('already');
    return;
  }
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.log('not-yet MONGODB_URI is not set in backend/.env');
    process.exit(3);
  }
  // The database used now: the one MONGODB_URI names (as config/db.js picks it)
  const named = new MongoClient(uri).options.dbName;
  const from = String(process.env.MONGODB_DB || '').trim() || (named && named !== 'test' ? named : 'kurinjiroots');
  if (from === db) {
    console.log(`not-yet ${db} is the database used now`);
    process.exit(3);
  }
  const result = await checkImport({ uri, from, db });
  if (!result.ready) {
    console.log(`not-yet ${result.why}`);
    process.exit(3);
  }
  console.log(`ready ${from}`);
})().catch((err) => {
  console.log(`not-yet ${scrub(err.message)}`);
  process.exit(3);
});
