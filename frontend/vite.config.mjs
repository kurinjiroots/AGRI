import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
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
  agro: { title: 'Kurinji Roots Agro', colour: '#0f766e', track: '#d3ebe7', bg: '#f3f7f6', text: '#566a69', mark: LEAF },
  hills: { title: 'Kurinji Roots', colour: '#5b3d8f', track: '#e6dcf2', bg: '#f8f4ec', text: '#6b6275', mark: HILLS },
  admin: { title: 'Admin · Kurinji Roots', colour: '#5b3d8f', track: '#e6dcf2', bg: '#f3f5f9', text: '#64748b', mark: HILLS },
  seller: { title: 'Seller panel · Kurinji Roots', colour: '#5b3d8f', track: '#e6dcf2', bg: '#f3f5f9', text: '#64748b', mark: HILLS },
};
// A file or folder next to this config, wherever the build is started from
const here = (relative) => fileURLToPath(new URL(relative, import.meta.url));
// The shops' icons are files in public/<shop>/ (favicon.svg, favicon-48.png, apple-touch-icon.png,
// icon-512.png), as search engines need; the panels keep the icon drawn in index.html
const ICONS = '<link rel="icon" href="/favicon.svg" type="image/svg+xml" />\n    <link rel="icon" href="/favicon-48.png" type="image/png" sizes="48x48" />\n    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />';
const sitePage = (site) => ({
  name: 'site-page',
  transformIndexHtml(html) {
    const p = PAGE[site];
    const page = fs.existsSync(here(`public/${site}/favicon.svg`)) ? html.replace(/<link rel="icon"[^>]*>/, ICONS) : html;
    return page
      .replace('<title>Store</title>', `<title>${p.title}</title>`)
      .replace('</title>', `</title>\n    <meta name="theme-color" content="${p.colour}" />`)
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
    // Files copied into the site as they are (the shops' icons); each site has its own folder
    publicDir: fs.existsSync(here(`public/${site}`)) ? here(`public/${site}`) : false,
    // The logo drawn in the site's header and footer: only this site's shop's (the panels use Kurinji Roots')
    resolve: { alias: { '@logo-art': here(`src/components/logoArt.${site === 'agro' ? 'agro' : 'hills'}.js`) } },
    build: { outDir: `dist/${site}`, emptyOutDir: true },
  };
});
