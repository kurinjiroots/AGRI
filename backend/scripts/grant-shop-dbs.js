// Lets the shop's database user (the one MONGODB_URI signs in as) use each shop's own database,
// for running the shops apart (SEPARATE_SHOPS=1, config/separate.js). When MongoDB asks for
// sign-in, that user was given only the shared database (DEPLOY.md), so the server cannot make the
// shops' own (kurinjiroots_agro and kurinjiroots_hills) until it is given them too.
//
// Needs the address of a MongoDB admin user, read from standard input (never from the command line,
// where other users of the server could see it) and never printed, e.g.
//   mongodb://kurinjiAdmin:PASSWORD@127.0.0.1:27017/admin
// Run on the server, in the backend folder:  node scripts/grant-shop-dbs.js   then paste it.
// The deploy runs it for you when the repository has a MONGODB_ADMIN_URI secret (deploy.yml). It
// changes nothing when the user already has them, or when MongoDB asks for no sign-in.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { MongoClient } = require('mongodb');
const { shopName } = require('../src/config/db');
const { STORES } = require('../src/config/sites');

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
  const adminUri = (await readInput()).split('\n')[0].trim();
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not set in backend/.env');
  // The shop's own user, from its address (not connected: only read)
  const app = new MongoClient(process.env.MONGODB_URI);
  const credentials = app.options.credentials;
  if (!credentials || !credentials.username) {
    console.log('MONGODB_URI signs in as no one (MongoDB asks for no sign-in), so there is nothing to give.');
    return;
  }
  if (!adminUri) throw new Error('no admin address was given');
  const user = credentials.username;
  const userDb = credentials.source || app.options.dbName || 'admin';
  const wanted = STORES.map((shop) => shopName(app, shop));

  const admin = new MongoClient(adminUri);
  await admin.connect();
  try {
    const found = (await admin.db(userDb).command({ usersInfo: user })).users[0];
    if (!found) throw new Error(`MongoDB has no user ${user} in ${userDb}`);
    const has = (db) => found.roles.some((role) => ['readWriteAnyDatabase', 'root'].includes(role.role) || (role.db === db && ['readWrite', 'dbOwner'].includes(role.role)));
    const missing = wanted.filter((db) => !has(db));
    if (!missing.length) {
      console.log(`MongoDB: ${user} may already use ${wanted.join(' and ')}, so nothing was changed.`);
      return;
    }
    await admin.db(userDb).command({ grantRolesToUser: user, roles: missing.map((db) => ({ role: 'readWrite', db })) });
    console.log(`MongoDB: ${user} may now use ${missing.join(' and ')}.`);
  } finally {
    await admin.close();
  }
})().catch((err) => {
  // The message only: an error can repeat the address it was given
  console.error(`Could not give the database user the shops' databases: ${String(err.message || err).replace(/mongodb(\+srv)?:\/\/\S+/g, '(the address)')}`);
  process.exit(1);
});
