# Agrinanban: sites and deployment

| Site          | Address              | What it is                                  | Built from              |
|---------------|----------------------|---------------------------------------------|-------------------------|
| Agro          | agrinanbanagro.in    | Agricultural shopping                       | `frontend/` mode `agro`   |
| Kurinji Roots | kurinjiroots.com     | Hill products shopping (`hills` in the code) | `frontend/` mode `hills`  |
| Admin  | admin.agrinanban.in  | Business management, both shops             | `frontend/` mode `admin`  |
| Seller | seller.agrinanban.in | Seller panel                                | `frontend/` mode `seller` |
| API    | api.agrinanban.in    | Shared backend (mobile app, payment webhooks) | `backend/`              |

All five run from **one Node server** (`backend/`). It looks at the domain of each request
to decide which site to serve (`backend/src/config/sites.js`). Every site calls the API at
its own address (`/api/...`), so sign-ins are ordinary first-party cookies that work in
every browser, Safari included.

## What belongs to which shop

- **Each shop has its own:** products, categories, home banners, orders, support requests,
  and its own name, tagline, contact details, delivery charges and pickup address.
- **Shared by both:** customer accounts (one account works on both shops, but signing in is
  separate on each domain), sellers, admins, currency, tax, invoice details, seller commission.
- **Admin panel:** the **Agro | Kurinji Roots** switch at the top picks the shop you are working on.
- **Seller panel:** sellers choose the shop for each product. The admin approves it under
  that shop's Products.
- Everything that existed before the split belongs to **Agro**. Kurinji Roots starts empty,
  with one starter banner. Change it in the admin panel with Kurinji Roots selected.
- **Look:** each shop has its own colours, fonts and logo mark, set in
  `frontend/src/brand.js`. Kurinji Roots also has its own layout (header, home page, product
  cards, footer) in `frontend/src/components/boutique/` and `frontend/src/pages/BoutiqueHome.jsx`.
  Every other page (product, cart, checkout, account) is shared and takes each shop's look.

## Developing

```sh
npm run install:all
npm run dev
```

This starts the API on port 3000 and the four sites:

| Site   | Dev address           |
|--------|-----------------------|
| Agro   | http://localhost:5173 |
| Kurinji Roots | http://localhost:5174 |
| Admin  | http://localhost:5175 |
| Seller | http://localhost:5176 |

To try a production build locally, run `npm run build`, then `npm start`. Open
`http://agro.localhost:3000`, `http://hills.localhost:3000`, `http://admin.localhost:3000` or
`http://seller.localhost:3000`. Chrome and Edge resolve `*.localhost` by themselves.

## Going live

### 1. DNS

Point all of these at the server's IP address (A records, plus AAAA records if it has IPv6):

| Domain              | Records                   |
|---------------------|---------------------------|
| agrinanbanagro.in   | `@` and `www`             |
| kurinjiroots.com  | `@` and `www`             |
| agrinanban.in       | `admin`, `seller`, `api`  |

### 2. Build and configure

```sh
npm run install:all
npm run build                       # frontend/dist/agro, hills, admin, seller
cp backend/.env.example backend/.env   # first time only
```

In `backend/.env` set `NODE_ENV=production`, a long random `SESSION_SECRET`, and the payment
and Shiprocket keys. You only need `AGRO_URL`, `HILLS_URL` and the other address settings if
a site moves to another domain. If you change them, build with the same values, for example
`AGRO_URL=https://... npm run build`.

### 3. Keep the server running

Example systemd unit (`/etc/systemd/system/agrinanban.service`):

```ini
[Unit]
Description=Agrinanban shops, panels and API
After=network.target

[Service]
WorkingDirectory=/srv/agrinanban/backend
ExecStart=/usr/bin/node server.js
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
```

Then run `sudo systemctl enable --now agrinanban`.

### 4. HTTPS certificate and nginx

Get one certificate for all seven names. Run this before nginx uses port 80:

```sh
sudo certbot certonly --standalone --cert-name agrinanban \
  -d agrinanbanagro.in -d www.agrinanbanagro.in \
  -d kurinjiroots.com -d www.kurinjiroots.com \
  -d admin.agrinanban.in -d seller.agrinanban.in -d api.agrinanban.in \
  --pre-hook "systemctl stop nginx" --post-hook "systemctl start nginx"
```

Then install `deploy/nginx.conf` (instructions at the top of the file).

### 5. After it is live

- **Razorpay:** set the webhook URL to `https://api.agrinanban.in/webhooks/payment`.
  Customers are sent back to the shop they ordered from.
- **Kurinji Roots:** in the admin panel, switch to **Kurinji Roots**. Set Store config (contacts)
  and Delivery config (fees, pickup PIN code and Shiprocket pickup location), then add
  categories, products and banners.
- **Agro shop:** its name is still "Agrinanban". Rename it under Store config with Agro
  selected if you like.
- **Mobile app:** set `EXPO_PUBLIC_API_URL=https://api.agrinanban.in`. It shows the Agro shop.
