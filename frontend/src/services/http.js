import { currentStore } from '../site.js';

// How many calls are on their way, for the progress bar at the top of the page (components/Loader.jsx)
let pending = 0;
const listeners = new Set();
const changed = (by) => {
  pending += by;
  listeners.forEach((listener) => listener());
};
export const isBusy = () => pending > 0;
// Calls `listener` whenever a call starts or ends; returns a function that stops it
export const onActivity = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// Calls the backend. Throws an Error carrying `status` and the response `data` on failure.
// Every other service goes through this. Calls are about the current shop (see site.js);
// `store` asks about another one, e.g. the seller panel reading the Hills categories.
export async function request(path, options) {
  changed(1);
  try {
    return await send(path, options);
  } finally {
    changed(-1);
  }
}

// The same call without the progress bar, for saving in the background. `keepalive`: it still goes
// out when the page is being closed.
export const quietly = (path, options) => send(path, options);

async function send(path, { method = 'GET', body, store = currentStore(), keepalive = false } = {}) {
  const options = { method, headers: { 'X-Requested-With': 'fetch', 'X-Store': store }, credentials: 'same-origin', ...(keepalive ? { keepalive } : {}) };
  if (body instanceof FormData) {
    options.body = body;
  } else if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch('/api' + path, options);
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  // The server always answers with JSON: a web page instead comes from something in front of it (a
  // web server's own error page), so it is not taken as done
  if (res.ok && /text\/html/i.test(res.headers.get('content-type') || '')) {
    const error = new Error('The server did not answer as expected. Please reload the page and check whether it was done.');
    error.status = 502;
    error.data = {};
    throw error;
  }
  if (!res.ok) {
    const error = new Error(data.error || 'Something went wrong. Please try again.');
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
}

// "?q=seed&page=0&limit=10": what a list asks for (search, filters, page), the empty ones left out
export function queryOf(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params || {})) if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  const text = query.toString();
  return text ? `?${text}` : '';
}

export const get = (path) => request(path);
export const post = (path, body) => request(path, { method: 'POST', body });
export const put = (path, body) => request(path, { method: 'PUT', body });
export const del = (path) => request(path, { method: 'DELETE' });
