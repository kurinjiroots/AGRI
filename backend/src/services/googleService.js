// "Continue with Google" for the shop's customers (asked for on 15 Dec 2026: "Google login need to
// implement"). Google's OAuth 2.0 sign-in for web servers: the shop sends the browser to Google,
// Google sends it back to /api/account/google/callback with a one-time code, and the server swaps
// that code for the person's Google account (their ID token) straight with Google. No Google script
// runs on the shop's pages, so the pages' security policy stays as it is.
//
// Each shop has its own OAuth client (Google Cloud console › APIs & Services › Credentials, a "Web
// application" client), so Google's screen shows that shop's name. In backend/.env:
//   GOOGLE_CLIENT_ID=…apps.googleusercontent.com
//   GOOGLE_CLIENT_SECRET=…
// A shop's own client: the same names with the shop in front (AGRO_GOOGLE_CLIENT_ID), as with the
// other accounts; a shop without one uses the names above. Without either, the button is not shown.
// The client's "Authorized redirect URI" is the shop's address + /api/account/google/callback
// (DEPLOY.md). GOOGLE_AUTH_URL and GOOGLE_TOKEN_URL can point somewhere else (the tests' stand-in).
//
// The state (against forged sign-ins) and the PKCE verifier are kept in the signed session cookie
// between the two visits. The ID token comes straight from Google's token address over TLS, in
// exchange for the code and the client secret, so its signature need not be checked (OpenID Connect
// Core 3.1.3.7, point 6); who it was issued by, for whom and until when still are.
const crypto = require('crypto');
const { isStore } = require('../config/sites');

const env = (name) => String(process.env[name] || '').trim();
const AUTH_URL = () => env('GOOGLE_AUTH_URL') || 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = () => env('GOOGLE_TOKEN_URL') || 'https://oauth2.googleapis.com/token';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

// The shop's OAuth client { id, secret }: its own, else the shared one, else null
function clientOf(store) {
  const pick = (prefix) => {
    const client = { id: env(`${prefix}GOOGLE_CLIENT_ID`), secret: env(`${prefix}GOOGLE_CLIENT_SECRET`) };
    return client.id && client.secret ? client : null;
  };
  return (isStore(store) && pick(`${store.toUpperCase()}_`)) || pick('');
}

// Whether the shop offers "Continue with Google"
const enabled = (store) => !!clientOf(store);

const randomText = (bytes) => crypto.randomBytes(bytes).toString('base64url');

// The address at Google to send the browser to, with the state and PKCE verifier to keep until it
// comes back. `redirectUri`: this shop's callback address, exactly as registered with Google.
function start(store, redirectUri) {
  const client = clientOf(store);
  if (!client) throw new Error('Google sign-in is not set up for this shop');
  const state = randomText(24);
  const verifier = randomText(32);
  const url = new URL(AUTH_URL());
  url.search = new URLSearchParams({
    client_id: client.id,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    // Always lets them pick which Google account (a shared phone or computer)
    prompt: 'select_account',
  }).toString();
  return { url: url.toString(), state, verifier };
}

// The claims of a JWT (its middle part), or null
function claimsOf(token) {
  try {
    return JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

// Swaps the code Google sent back for the person's Google account:
// { sub, email, emailVerified, name }. Throws when Google refuses or answers something unexpected.
async function finish(store, { code, verifier, redirectUri }) {
  const client = clientOf(store);
  if (!client) throw new Error('Google sign-in is not set up for this shop');
  let res;
  let data = {};
  try {
    res = await fetch(TOKEN_URL(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ code, client_id: client.id, client_secret: client.secret, redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: verifier }),
      signal: AbortSignal.timeout(15000),
    });
    data = await res.json().catch(() => ({}));
  } catch (err) {
    throw new Error(`Google could not be reached: ${err.message}`);
  }
  if (!res.ok || !data.id_token) throw new Error(`Google did not accept the sign-in: ${res.status} ${data.error || ''} ${data.error_description || ''}`.trim());
  const claims = claimsOf(data.id_token);
  const audience = claims ? [].concat(claims.aud) : [];
  if (!claims || !ISSUERS.includes(claims.iss) || !audience.includes(client.id) || !(Number(claims.exp) * 1000 > Date.now()) || !claims.sub) {
    throw new Error('Google sent an ID token that is not for this shop, or has run out');
  }
  return {
    sub: String(claims.sub),
    email: String(claims.email || '').trim().toLowerCase(),
    emailVerified: claims.email_verified === true || claims.email_verified === 'true',
    name: String(claims.name || '').trim().slice(0, 120),
  };
}

module.exports = { enabled, start, finish };
