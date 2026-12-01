import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

// Keeps the page's title and its tags for search engines and link previews (description,
// canonical address, preview picture, Google product data) right as the visitor moves around the
// shop. The server writes them into the first page it sends (backend/src/seo.js); for every page
// after that, the app asks the server for the same (GET /api/meta), so both always agree.
export default function PageMeta() {
  const { pathname, search } = useLocation();
  const first = useRef(true);

  useEffect(() => {
    // The page the server sent already has its tags
    if (first.current) {
      first.current = false;
      return undefined;
    }
    const controller = new AbortController();
    fetch(`/api/meta?path=${encodeURIComponent(pathname + search)}`, { headers: { 'X-Requested-With': 'fetch' }, signal: controller.signal })
      .then((res) => (res.ok || res.status === 404 ? res.json() : null))
      .then((meta) => meta && meta.tags && apply(meta))
      .catch(() => {});
    return () => controller.abort();
  }, [pathname, search]);

  return null;
}

// Replaces the tags the server marked with data-seo by the new page's
function apply({ title, tags }) {
  document.title = title;
  document.head.querySelectorAll('[data-seo]').forEach((element) => element.remove());
  for (const [tag, attrs, text] of tags) {
    const element = document.createElement(tag);
    element.setAttribute('data-seo', '');
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
    if (text) element.textContent = text;
    document.head.appendChild(element);
  }
}
