import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// One codebase, four sites. The mode picks which one is built or run:
//   vite --mode hills        runs the Kurinji Roots shop on http://localhost:5174
//   vite build --mode admin  builds the admin panel into dist/admin
// The backend serves each dist/<site> folder on that site's domain (see backend/src/app.js).
const SITES = ['agro', 'hills', 'admin', 'seller'];
const PORTS = { agro: 5173, hills: 5174, admin: 5175, seller: 5176 };
const DOMAINS = {
  agro: 'https://agro.kurinjiroots.com',
  hills: 'https://kurinjiroots.com',
  admin: 'https://admin.kurinjiroots.com',
  seller: 'https://seller.kurinjiroots.com',
};

// The backend (see ../backend), which serves the API, uploaded images and payment webhooks
const API = 'http://localhost:3000';

// What index.html shows before the app starts (tab title, icon, loader) differs per site.
// The colours match src/brand.js.
const LEAF = 'M4 20C4 10 10 4 21 3c-1 11-7 17-17 17z';
const HILLS = 'M14 6l-3.75 5 2.85 3.8-1.6 1.2C9.81 13.75 7 10 7 10l-6 8h22L14 6z';
const PAGE = {
  agro: { title: 'Agrinanban', colour: '#0f766e', track: '#d3ebe7', bg: '#f3f7f6', text: '#566a69', mark: LEAF },
  hills: { title: 'Kurinji Roots', colour: '#5b3d8f', track: '#e6dcf2', bg: '#f8f4ec', text: '#6b6275', mark: HILLS },
  admin: { title: 'Admin · Kurinji Roots', colour: '#5b3d8f', track: '#e6dcf2', bg: '#f3f5f9', text: '#64748b', mark: HILLS },
  seller: { title: 'Seller panel · Kurinji Roots', colour: '#5b3d8f', track: '#e6dcf2', bg: '#f3f5f9', text: '#64748b', mark: HILLS },
};
const sitePage = (site) => ({
  name: 'site-page',
  transformIndexHtml(html) {
    const p = PAGE[site];
    return html
      .replace('<title>Store</title>', `<title>${p.title}</title>`)
      .replaceAll(`d='${LEAF}'`, `d='${p.mark}'`).replaceAll(`d="${LEAF}"`, `d="${p.mark}"`)
      .replaceAll('%230f766e', encodeURIComponent(p.colour)).replaceAll('#0f766e', p.colour)
      .replaceAll('#d3ebe7', p.track).replaceAll('#f3f7f6', p.bg).replaceAll('#566a69', p.text);
  },
});

export default defineConfig(({ command, mode }) => {
  const site = SITES.includes(mode) ? mode : 'agro';
  // Where each site is, for links from one to another: the dev servers while developing,
  // the real domains (or AGRO_URL, HILLS_URL, ... when set) in a build
  const urls = Object.fromEntries(SITES.map((name) => [
    name,
    command === 'serve' ? `http://localhost:${PORTS[name]}` : (process.env[`${name.toUpperCase()}_URL`] || DOMAINS[name]).replace(/\/+$/, ''),
  ]));

  return {
    plugins: [react(), sitePage(site)],
    define: {
      __SITE__: JSON.stringify(site),
      __SITE_URLS__: JSON.stringify(urls),
    },
    server: {
      port: PORTS[site],
      strictPort: true,
      proxy: { '/api': API, '/uploads': API, '/webhooks': API },
    },
    build: { outDir: `dist/${site}`, emptyOutDir: true },
  };
});
