import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { LOGO_ART as HILLS_ART } from './src/components/logoArt.hills.js';
import { LOGO_ART as AGRO_ART } from './src/components/logoArt.agro.js';

// One codebase, four sites. The mode picks which one is built or run:
//   vite --mode hills        runs the Kurinji Roots shop on http://localhost:5174
//   vite build --mode admin  builds the admin panel into dist/admin
// The backend serves each dist/<site> folder on that site's domain (see backend/src/app.js).
const SITES = ['agro', 'hills', 'admin', 'seller'];
const PORTS = { agro: 5173, hills: 5174, admin: 5175, seller: 5176 };
// The shop this project is (Kurinji Roots; the Agro shop is a project of its own, kurinjiagro.com,
// as in backend/src/config/sites.js): its panels wear its name, colours and logo, at its domain
const HOME = 'hills';
const SHOP_DOMAINS = { hills: 'kurinjiroots.com', agro: 'kurinjiagro.com' };
const DOMAINS = {
  agro: `https://${SHOP_DOMAINS.agro}`,
  hills: `https://${SHOP_DOMAINS.hills}`,
  admin: `https://admin.${SHOP_DOMAINS[HOME]}`,
  seller: `https://seller.${SHOP_DOMAINS[HOME]}`,
};

// The backend (see ../backend), which serves the API, uploaded images and payment webhooks
const API = 'http://localhost:3000';

// What index.html shows before the app starts (tab title, icon, loader) differs per site.
// The colours match src/brand.js. The loader shows the shop's KR monogram (the panels show
// this project's shop's), as the app's own loader does once it has started.
const SHOP_PAGE = {
  agro: { title: 'Kurinji Roots Agro', colour: '#0f766e', track: '#d3ebe7', bg: '#f3f7f6', text: '#566a69', mark: AGRO_ART.mark },
  hills: { title: 'Kurinji Roots', colour: '#5b3d8f', track: '#e6dcf2', bg: '#f8f4ec', text: '#6b6275', mark: HILLS_ART.mark },
};
// The panels wear the shop's colour on their own warm paper (src/brand.js PANELS)
const PANEL_PAPER = { agro: { bg: '#f3f5f4', text: '#566a69' }, hills: { bg: '#f6f3ee', text: '#6f6779' } };
const panelPage = (name) => ({ ...SHOP_PAGE[HOME], ...PANEL_PAPER[HOME], title: `${name} · ${SHOP_PAGE[HOME].title}` });
const PAGE = { ...SHOP_PAGE, admin: panelPage('Admin'), seller: panelPage('Seller panel') };
// The shop whose icons and logo a site uses: each shop its own, the panels this project's shop's
const shopOf = (site) => (site === 'agro' || site === 'hills' ? site : HOME);
const iconsOf = shopOf;
// A file or folder next to this config, wherever the build is started from
const here = (relative) => fileURLToPath(new URL(relative, import.meta.url));
// The icons are files in public/<shop>/ (favicon.svg, favicon-48.png, apple-touch-icon.png,
// icon-512.png), made with the logo (brand/source/build.js); the panels use Kurinji Roots'
const ICONS = '<link rel="icon" href="/favicon.svg" type="image/svg+xml" />\n    <link rel="icon" href="/favicon-48.png" type="image/png" sizes="48x48" />\n    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />';
const sitePage = (site) => ({
  name: 'site-page',
  transformIndexHtml(html) {
    const p = PAGE[site];
    const page = fs.existsSync(here(`public/${iconsOf(site)}/favicon.svg`)) ? html.replace(/<link rel="icon"[^>]*>/, ICONS) : html;
    return page
      .replace('<title>Store</title>', `<title>${p.title}</title>`)
      .replace('</title>', `</title>\n    <meta name="theme-color" content="${p.colour}" />`)
      .replace(/<svg class="boot-leaf"[^>]*>[\s\S]*?<\/svg>/, () => `<svg class="boot-leaf" viewBox="${p.mark.viewBox}" aria-hidden="true">${p.mark.body}</svg>`)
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
      __HOME_SHOP__: JSON.stringify(HOME),
      __SITE_URLS__: JSON.stringify(urls),
    },
    server: {
      port: PORTS[site],
      strictPort: true,
      proxy: { '/api': API, '/uploads': API, '/webhooks': API },
    },
    // Files copied into the site as they are (the icons): each shop its own folder, the panels this project's shop's
    publicDir: fs.existsSync(here(`public/${iconsOf(site)}`)) ? here(`public/${iconsOf(site)}`) : false,
    // The logo drawn in the site's header and footer: only this site's shop's (the panels this project's shop's)
    resolve: { alias: { '@logo-art': here(`src/components/logoArt.${shopOf(site)}.js`) } },
    build: { outDir: `dist/${site}`, emptyOutDir: true },
  };
});
