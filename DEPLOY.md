# Kurinji Roots: sites and deployment

| Site          | Address                 | What it is                                    | Built from                |
|---------------|-------------------------|-----------------------------------------------|---------------------------|
| Kurinji Roots | kurinjiroots.com        | The shop: hill products (`hills` in the code) | `frontend/` mode `hills`  |
| Admin         | admin.kurinjiroots.com  | Its admin panel                               | `frontend/` mode `admin`  |
| Seller        | seller.kurinjiroots.com | Its seller panel                              | `frontend/` mode `seller` |
| API           | api.kurinjiroots.com    | Its backend on its own (payment webhooks)     | `backend/`                |

All four run from **one Node server** (`backend/`) on the BigRock VPS (64.247.186.38). It looks
at the domain of each request to decide which site to serve (`backend/src/config/sites.js`).
Every site calls the API at its own address (`/api/...`), so each site has its own sign-in.

**The Agro shop is a project of its own** since 10 Dec 2026: kurinjiagro.com, with its own
admin and seller panels (admin.kurinjiagro.com, seller.kurinjiagro.com), its own repository,
deploy, app and database (the `agrokurinji` project folder and its DEPLOY.md). Its old address,
agro.kurinjiroots.com, is no longer used (taken out on 13 Dec 2026). This project's code
still knows both shops: on your own computer one app runs both (the Agro shop at
kurinjiagro.localhost), and the tests check both.

## What belongs to which shop

- **Each shop has its own:** products, categories, home banners, orders, support requests,
  customers (with their addresses), and its own name, tagline, contact details, delivery
  charges and pickup points. The same email can have one account in each shop: they are
  separate accounts, with separate passwords, addresses and orders. Accounts made before
  the shops were split belong to the shop of their last order (Agro if they had none).
- **Shared by both:** nothing on the live server, where each shop has its own database, admin
  logins, sellers and settings ("Each shop on its own" below).
- **Pickup points:** the shop (in each shop) and every seller can have several places
  parcels are picked up from, one of them the main one. Each product ships from the main
  point or the one chosen on its page in the seller panel. Every seller, and the shop's own
  account in each shop, must add a pickup point before adding products, and the last one
  cannot be deleted while there are products: delivery is always worked out with Shiprocket
  from the pickup PIN code to the customer's. A product with no pickup PIN code (older data)
  shows "cannot be delivered yet" instead of a made-up fee. An order with products from
  several points travels as one parcel per point: each is charged for its own route, and
  in the admin panel each is sent to Shiprocket and booked with a courier on its own. The
  shop's pickup points are set in the seller panel with the shop's own (house) account, a tab
  per shop; admin Settings › Shipping only shows them.
- **Booking a courier:** on an order's page, "Choose courier" opens the courier rates for
  that parcel; "Ship with this" on a courier sends the parcel to Shiprocket and books that
  courier in one step (charged to the Shiprocket wallet), giving the tracking number.
  "Create shipment only" and "Let Shiprocket choose" still work as before.
- **Admin panel:** on the live server each admin login is one shop's, and the panel shows only
  that shop. (On your own computer, the **Kurinji Roots | Agro** switch at the top picks the shop.)
- **Emails and WhatsApp messages:** each shop sends its own, in its own colours and name:
  a welcome when a customer registers; order confirmed, shipped (with tracking numbers),
  delivered and cancelled to the customer; a new order alert to the shop; a new order email to
  each seller with products in it; and a welcome to a seller the admin adds. Admin › Settings ›
  Notifications turns each on or off, sets where new order alerts go and lists what was sent.
  Admin › Offers writes an offer and sends it to the shop's customers who asked for offers
  (a box when they register, a switch in their account); every offer email has an unsubscribe
  link. WhatsApp order messages go only to customers who leave "updates on WhatsApp" ticked at
  checkout. See "Emails and WhatsApp" below to set them up.
- **Seller panel:** each seller sells only in the shops the admin assigns them (Sellers ›
  Edit › Sells in): they add, see and edit products only there, and taking a shop away takes
  their products there off sale. The admin approves each product under that shop's Products.
  The shop's own login (the house account) adds the shop's products, sets the shop's pickup
  points and processes their orders (mark shipped / delivered); couriers are booked in the
  admin panel.
- **Look:** each shop has its own colours, fonts and logo mark, set in `frontend/src/brand.js`.
  Kurinji Roots also has its own layout in `frontend/src/components/boutique/`,
  `frontend/src/pages/BoutiqueHome.jsx` and `frontend/src/pages/boutique/`.

## On your own computer

The same five sites, with `.localhost` in place of `.com`. Chrome and Edge send these to your
own computer without any setup.

The first time, connect the server to your MongoDB (see "The database" below), then:

```sh
npm run install:all     # first time only
npm run build           # builds the four sites
npm start               # starts the server on port 3000
```

| Site          | Address on your computer                     |
|---------------|----------------------------------------------|
| Kurinji Roots | http://kurinjiroots.localhost:3000           |
| Agro          | http://kurinjiagro.localhost:3000            |
| Admin         | http://admin.kurinjiroots.localhost:3000     |
| Seller        | http://seller.kurinjiroots.localhost:3000    |
| API           | http://api.kurinjiroots.localhost:3000       |

Links from one site to another (for example "Visit our Agro shop") stay on your computer too.
After changing code, run `npm run build` again (restart the server if you changed `backend/`).

For live reloading while you change the frontend, `npm run dev` runs the API and the four
sites on http://localhost:5174 (Kurinji Roots), 5173 (Agro), 5175 (Admin) and 5176 (Seller).


To run the checks the deploy pipeline runs: `npm test --prefix backend`. It starts its own
throwaway MongoDB and server, so your data is never touched.

## The database

The shops use **MongoDB** (the official `mongodb` driver). On your own computer everything
(both shops, customers, orders, sellers, settings) is in one MongoDB database, `kurinjiroots`.
On the live server Kurinji Roots has a database of its own, `kurinjiroots_shop`, filled once from
`kurinjiroots` (the database both shops shared until 10 Dec 2026), which is then kept as it was
that day, as a backup; the Agro project has its own, `agrokurinji` ("Agro as a project of its
own" below). Product and banner photos are files in an
`uploads` folder. The collections and their indexes are set up by
`backend/src/config/db.js` whenever the server starts. Every record keeps a numeric `id`
(the API and the sites' addresses use it), next to MongoDB's own `_id`.

There are **two separate databases**, so nothing tried on your computer touches the real shop:

| | Development | Live |
|---|---|---|
| Where | MongoDB on your computer | MongoDB on the VPS (64.247.186.38) |
| Database | `kurinjiroots` | `kurinjiroots` |
| Users | `kurinjiAdmin` (admin), `kurinjiApp` (the shop) | the same names, with their own passwords |
| `MONGODB_URI` in | your `backend/.env` | the VPS's `/srv/kurinjiroots/backend/.env` |
| Address | `mongodb://kurinjiApp:PASSWORD@127.0.0.1:27017/kurinjiroots` | `mongodb://kurinjiApp:PASSWORD@127.0.0.1:27017/kurinjiroots` |

Both addresses say 127.0.0.1 because each server talks to the MongoDB on its own machine; the
VPS's MongoDB is never open to the internet. Sign-in is switched on for both. In an address,
write an `@` in the password as `%40`. The first time the server starts on a database, Kurinji
Roots gets its starting range of hill spices, tea, coffee and honey (on both databases). A
development database also gets the Agro range (16 farm supplies with photos and pack sizes); a
new live Agro shop starts empty.

To look into the live database from your computer (with MongoDB Compass, `mongosh` or
`mongodump`), `npm run db:tunnel` brings it to port 27018 here while it runs:
`mongodb://kurinjiAdmin:PASSWORD@127.0.0.1:27018/admin`.

### Moving the old data in (once)

The shop used to keep its data in SQLite (`backend/data/store.db`). To copy all of it into
MongoDB (every id is kept, so orders, customers and sellers stay linked), stop the server and run:

```sh
npm run migrate:sqlite --prefix backend
```

It refuses to run if the MongoDB database already has products or orders, so nothing is ever
copied twice. Photos stay where they are, in `backend/data/uploads`.

- On the server, photos are in `/var/lib/kurinjiroots/uploads` (`DATA_DIR` in `backend/.env`),
  outside the app folder, so deploys never touch them.
- Back up the MongoDB database and the photos folder; together they are the whole shop
  (see "Backups" below).

## Going live

Every push to `main` on GitHub runs `.github/workflows/deploy.yml`:

1. **Test and build:** installs, builds the four sites and runs the end-to-end checks.
   If anything fails, nothing is deployed.
2. **Deploy:** copies the backend code and the built sites to the VPS over SSH, installs the
   backend's packages there, restarts the service and checks that every site answers.

Pull requests are tested but not deployed. A deploy can also be started by hand from the
**Actions** tab (**Test and deploy** › **Run workflow**).

**The live server today** runs the app from `/var/www/kurinjiroots/app` (`backend/` and
`frontend/dist/` inside it) with **PM2** as the `deploy` user, on port 3000. That is the
pipeline's default: it restarts the PM2 app started from that folder, without sudo. The steps
below describe a fresh server with `/srv/kurinjiroots` and a systemd service instead; such a
server sets the `DEPLOY_PATH` variable (step 5) and the pipeline restarts its service.

**Undoing a deploy:** every file a deploy replaces or removes is kept on the server in
`/var/www/kurinjiroots/app/.deploy-backups/<date-time>/` (the last 5 deploys). Copy the
`backend` and `frontend-dist` folders from there back over `backend/` and `frontend/dist/`,
then run `npm ci --omit=dev` in `backend/` and `pm2 restart all`.

If a deploy fails after signing in, its run page lists what the server has (where the app runs,
how it is started, its ports), so the cause can be seen without signing in to the server.

The steps below are done **once**.

### 1. DNS (in the BigRock panel, for kurinjiroots.com)

Add these A records, all pointing at the VPS:

| Type | Host     | Points to      |
|------|----------|----------------|
| A    | `@`      | 64.247.186.38  |
| A    | `www`    | 64.247.186.38  |
| A    | `admin`  | 64.247.186.38  |
| A    | `seller` | 64.247.186.38  |
| A    | `api`    | 64.247.186.38  |

Changes can take from a few minutes to a few hours to reach everyone. Check with
`nslookup admin.kurinjiroots.com`: it should answer 64.247.186.38.

### 2. Prepare the server

Sign in to the VPS as root (`ssh root@64.247.186.38`). These commands are for Ubuntu or Debian;
on AlmaLinux or CentOS use `dnf` instead of `apt` and the NodeSource `rpm` setup script.

```sh
# Node.js 22, nginx, certbot and rsync
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs nginx certbot rsync

# A user for the app, which GitHub also signs in as to deploy
adduser --disabled-password --gecos "" deploy
usermod -aG systemd-journal deploy          # lets it read the app's log

# The app folder (replaced by every deploy) and the data folder (never touched by one)
mkdir -p /srv/kurinjiroots/backend /var/lib/kurinjiroots
chown -R deploy:deploy /srv/kurinjiroots /var/lib/kurinjiroots

# Lets the deploy user restart the app, and nothing else, without a password
echo 'deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart kurinjiroots' > /etc/sudoers.d/kurinjiroots
chmod 440 /etc/sudoers.d/kurinjiroots
```

**MongoDB on the VPS** (MongoDB 8.0 from MongoDB's own packages, for Ubuntu 22.04 or 24.04; on
Debian follow mongodb.com's Debian guide instead). It only listens on the server itself.

```sh
curl -fsSL https://www.mongodb.org/static/pgp/server-8.0.asc | gpg --dearmor -o /usr/share/keyrings/mongodb-server-8.0.gpg
echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] https://repo.mongodb.org/apt/ubuntu $(. /etc/os-release; echo $VERSION_CODENAME)/mongodb-org/8.0 multiverse" > /etc/apt/sources.list.d/mongodb-org-8.0.list
apt update && apt install -y mongodb-org
systemctl enable --now mongod
```

Make an admin user and the shop's user (each asks for a password), in `mongosh`:

```js
use admin
db.createUser({ user: "kurinjiAdmin", pwd: passwordPrompt(), roles: ["root"] })
use kurinjiroots
db.createUser({ user: "kurinjiApp", pwd: passwordPrompt(), roles: [{ role: "readWrite", db: "kurinjiroots" }] })
```

Then switch passwords on: in `/etc/mongod.conf` add

```yaml
security:
  authorization: enabled
```

and run `systemctl restart mongod`.

(Or use **MongoDB Atlas** instead: create a cluster and a database user, allow the VPS address
64.247.186.38 under Network Access, and use the `mongodb+srv://` address it gives you as
`MONGODB_URI` below.)

Create `/srv/kurinjiroots/backend/.env` (start from `backend/.env.example`; this file stays on
the server and is never in GitHub):

```ini
PORT=3000
NODE_ENV=production
MONGODB_URI=mongodb://kurinjiApp:THE-PASSWORD@127.0.0.1:27017/kurinjiroots
DATA_DIR=/var/lib/kurinjiroots
SESSION_SECRET=           # a long random string: openssl rand -hex 32
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD=           # used only if that admin does not exist yet
PAYMENT_PROVIDER=razorpay
RAZORPAY_TEST_KEY_ID=
RAZORPAY_TEST_KEY_SECRET=
RAZORPAY_LIVE_KEY_ID=
RAZORPAY_LIVE_KEY_SECRET=
SHIPROCKET_EMAIL=
SHIPROCKET_PASSWORD=
# Only for a shop with accounts of its own (see "A separate gateway and Shiprocket for a shop")
AGRO_RAZORPAY_TEST_KEY_ID=
AGRO_RAZORPAY_TEST_KEY_SECRET=
AGRO_RAZORPAY_LIVE_KEY_ID=
AGRO_RAZORPAY_LIVE_KEY_SECRET=
AGRO_SHIPROCKET_EMAIL=
AGRO_SHIPROCKET_PASSWORD=
```

Then `chown deploy:deploy /srv/kurinjiroots/backend/.env && chmod 600 /srv/kurinjiroots/backend/.env`.

The service, in `/etc/systemd/system/kurinjiroots.service`:

```ini
[Unit]
Description=Kurinji Roots shops, panels and API
After=network.target mongod.service
Wants=mongod.service

[Service]
User=deploy
WorkingDirectory=/srv/kurinjiroots/backend
ExecStart=/usr/bin/node server.js
Restart=always

[Install]
WantedBy=multi-user.target
```

Then `systemctl daemon-reload && systemctl enable kurinjiroots`. It starts with the first deploy.

### 3. The live shop's starting data (optional)

On its first start the live server gives Kurinji Roots its starting range: 14 products (tea,
coffee, pepper, cardamom, clove, nutmeg, mace, cinnamon, spice powders and honey) in four
categories, each with prices and a photo (from `backend/sample-photos`). Edit, price, replace
the photos of or delete them in the live admin panel; deleted ones are not added again. A new
live Agro shop starts with no products. The live Agro shop that already has the first, thin
sample (12 products with no photos) has it brought up to date once at start-up: those products
get photos, pack sizes, MRP, HSN codes and full descriptions, 4 more are added (16 in all, from
`backend/sample-photos/agro`), and the home banner gets a photo plus a second slide. Only
products still exactly as first added are changed; one edited in the admin panel is left alone.
The first admin account comes from `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the VPS's `.env`.

To start the live shop with what you have on your computer instead (note: that includes your
test products, orders and customers), copy the development database across once, **before the
first deploy**. You need the MongoDB Database Tools (`mongodump` and `mongorestore`, a free
download from mongodb.com) on your computer.

```sh
# Window 1: bring the VPS's MongoDB to port 27018 here, and leave it open
npm run db:tunnel

# Window 2: copy your computer's database into the live one
mongodump --uri="mongodb://kurinjiAdmin:LOCAL-PASSWORD@127.0.0.1:27017/kurinjiroots?authSource=admin" --gzip --archive=shop.gz
mongorestore --uri="mongodb://kurinjiAdmin:LIVE-PASSWORD@127.0.0.1:27018/?authSource=admin" --gzip --archive=shop.gz --nsInclude="kurinjiroots.*"

# Then the photos
scp -r backend/data/uploads root@64.247.186.38:/var/lib/kurinjiroots/
ssh root@64.247.186.38 "chown -R deploy:deploy /var/lib/kurinjiroots"
```

### 4. HTTPS certificate and nginx

Once DNS answers with the VPS address, get one certificate for all five names (as root, before
nginx uses port 80):

```sh
certbot certonly --standalone --cert-name kurinjiroots \
  -d kurinjiroots.com -d www.kurinjiroots.com \
  -d admin.kurinjiroots.com -d seller.kurinjiroots.com -d api.kurinjiroots.com \
  --pre-hook "systemctl stop nginx" --post-hook "systemctl start nginx"
```

Then install `deploy/nginx.conf` (instructions at the top of the file).

### 5. Connect GitHub

On your computer, make a key pair used only for deploying:

```sh
ssh-keygen -t ed25519 -N "" -C "github-deploy" -f kurinjiroots_deploy
```

Put the public half on the server, as root:

```sh
mkdir -p /home/deploy/.ssh
cat >> /home/deploy/.ssh/authorized_keys      # paste kurinjiroots_deploy.pub, then Ctrl+D
chown -R deploy:deploy /home/deploy/.ssh && chmod 700 /home/deploy/.ssh && chmod 600 /home/deploy/.ssh/authorized_keys
```

In GitHub, open the repository's **Settings › Secrets and variables › Actions** and add these
**repository secrets**:

| Secret            | Value                                                        |
|-------------------|--------------------------------------------------------------|
| `VPS_HOST`        | `64.247.186.38`                                              |
| `VPS_USER`        | `deploy`                                                     |
| `VPS_SSH_KEY`     | the whole private key file `kurinjiroots_deploy`, including the `BEGIN` and `END` lines |
| `VPS_KNOWN_HOSTS` | the output of `ssh-keyscan 64.247.186.38`, so GitHub can tell it is your server |

Then delete `kurinjiroots_deploy` from your computer (or keep it somewhere safe); it is not
needed anywhere else. If your server uses another SSH port, folder or service name, add the
**variables** `VPS_PORT`, `DEPLOY_PATH`, `SERVICE_NAME` or `APP_PORT` on the same page.

### 6. Deploy

Push to `main`. Follow it in the **Actions** tab. When it is green, the sites are live at
https://kurinjiroots.com, https://admin.kurinjiroots.com and so on.

### 7. After it is live

- **Razorpay:** set the webhook URL to `https://api.kurinjiroots.com/webhooks/payment`.
  Customers are sent back to the shop they ordered from.
- **Kurinji Roots:** in the admin panel (Kurinji Roots selected), set Store details (contacts)
  and Shipping (fees), then add categories, products and banners. Sign in to the seller panel
  with the shop's own account to add the pickup points, each with its Shiprocket pickup name.
- **Agro:** the shop is called "Kurinji Roots Agro" (the old names "Agrinanban" and "Green
  Harvest" are replaced once at start-up). Change it under Store details with Agro selected.

### Emails and WhatsApp

Until these are set up the shops work as before and simply send nothing. Everything below can
be set as **repository secrets** on GitHub (**Settings › Secrets and variables › Actions**): the
next deploy (a push, or **Run workflow** in the Actions tab) writes them into the server's
`backend/.env` and restarts the app. They can also be written into that file by hand.

**Email (Titan, the kurinjiroots.com mailboxes).** The DNS records Titan gave (MX, SPF, DKIM)
must be in place, so mail from the shop is not taken for spam. Emails come from two mailboxes:
one for everything about orders, one for registration welcomes and offers. In Titan, make the
two, for example `orders@kurinjiroots.com` and `hello@kurinjiroots.com`. Titan lets a mailbox be
used outside its own webmail (as the store's server does) only once **Enable Titan on other apps**
(third-party app access) is turned on for that mailbox: do it for each of the two, in Titan's
settings. Without it the mailbox works in webmail but the server's login is refused (535). Then
add the secrets:

| Secret                 | Value                                                              |
|------------------------|--------------------------------------------------------------------|
| `SMTP_USER`            | the orders mailbox, e.g. `orders@kurinjiroots.com`: order confirmed, shipped, delivered and cancelled, and new order alerts to the shop and sellers |
| `SMTP_PASSWORD`        | its password                                                       |
| `SMTP_OFFERS_USER`     | the mailbox for welcomes to new customers and sellers, and offers, e.g. `hello@kurinjiroots.com` (left out, these come from the orders mailbox) |
| `SMTP_OFFERS_PASSWORD` | its password                                                       |
| `MAIL_FROM`, `MAIL_OFFERS_FROM` | only if either should show another address of the same domain |

The server sends through `smtp.titan.email` on port 465 (SSL). Replies go to each shop's
contact email. In the admin panel, **Settings › Notifications › Email** shows which address sends
what, and **Send test** (from either mailbox) shows whether it works, or the mail server's
reason why not. Titan limits how many emails a mailbox sends a
day (see your plan): a large offer counts against it.

**Sales inbox (sales@kurinjiroots.com in the admin panel).** Admin › **Sales inbox** shows the
sales mailbox's emails (Inbox, Sent, Spam, Trash), opens them with their attachments, and answers
or writes emails from it; a copy of each goes into the mailbox's Sent folder, so Titan's webmail
shows the same. It reads the mailbox from `imap.titan.email` (port 993) and sends through
`smtp.titan.email`. Turn on **Enable Titan on other apps** for the sales mailbox too, then add:

| Secret                | Value                                         |
|-----------------------|-----------------------------------------------|
| `SALES_MAIL_USER`     | `sales@kurinjiroots.com`                      |
| `SALES_MAIL_PASSWORD` | its password                                  |

Nothing from the mailbox is stored on the server: each page asks the mail server.

**WhatsApp (Meta's WhatsApp Cloud API).** It sends from a WhatsApp Business number of your own:

1. At business.facebook.com, open **WhatsApp Manager** and add the number to send from (one
   not used in the WhatsApp app, or moved over from it), verify the business, and add a
   payment method: Meta charges for each conversation the business starts.
2. **Business settings › Users › System users:** add an admin system user, give it the WhatsApp
   account, and generate a token that does not expire with the permissions
   `whatsapp_business_messaging` and `whatsapp_business_management`.
3. Add the secrets `WHATSAPP_TOKEN` (that token) and `WHATSAPP_PHONE_NUMBER_ID` (the number's
   **Phone number ID**, under WhatsApp Manager › API setup).
4. In **WhatsApp Manager › Message templates**, create the six templates listed in the admin
   panel under **Settings › Notifications** (with copy buttons): exactly those names, categories
   and texts, language **English**. Meta approves most within minutes; until then those messages
   fail and say so in the panel's list.
5. **Settings › Notifications › WhatsApp › Send test** sends Meta's own `hello_world` message.

**Shiprocket** can be set the same way: the secrets `SHIPROCKET_EMAIL` and
`SHIPROCKET_PASSWORD` (the API user). Whether couriers are really booked is chosen in the admin
panel (below); `SHIPROCKET_MODE` is no longer used.

**Delhivery**, booked directly on the shop's own account, the same way: `DELHIVERY_TOKEN` (the live
API token from Delhivery One › Settings › API setup). The rest is set in the admin panel under
Settings › Shipping: Delhivery's service, the exact name of the pickup location registered in
Delhivery, whether delivery is charged by Delhivery's prices, and whether the shop uses Shiprocket
at all.

**Shadowfax**, booked directly on the shop's own account, the same way: `SHADOWFAX_TOKEN` (the
production API token from the Shadowfax 360 portal, shadowfax360.in › Resources). Its rates need a
prepaid Shadowfax account, paid from its wallet. Shadowfax collects each parcel from its pickup
point's address, so there is no pickup location to register. Settings › Shipping › Delivery charge
can charge by Shadowfax's prices, or by **the cheaper of Delhivery and Shadowfax** for each parcel:
the customer pays the lower price, and the order's page books that partner ("Cheapest"). Live
delivery that way needs at least one of the two tokens; a partner without its token is left out.

**Meta ads** (Facebook and Instagram): the shop's Meta Pixel ID goes in the admin panel under
Settings › Meta ads, and the shop's pages then record visits, products viewed, carts, checkout and
purchases for the pixel. For each paid order to be sent from the server too (the Conversions API,
so purchases still count where a browser blocks the pixel), add `META_CAPI_TOKEN` the same way:
Meta Events Manager › the pixel › Settings › Conversions API › Generate access token. "Test
connection" on that settings page says whether it works. Orders paid with test keys are never sent.
The catalogue for product ads is the shop's `/product-feed.xml` (Commerce Manager › Catalogue ›
Data sources › Data feed › scheduled, from that address).

**Continue with Google** (customers sign in or register with their Google account) the same way:
the secrets `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Until both are set the button is not
shown. To make them, signed in to Google with the shop's own Google account:

1. At **console.cloud.google.com** make a project for the shop (e.g. "Kurinji Roots").
2. **Google Auth Platform › Branding** (older screens: **APIs & Services › OAuth consent
   screen**): app name "Kurinji Roots", the support email, the logo if you like, and
   `kurinjiroots.com` under authorized domains. **Audience**: External, then **Publish app**
   (it asks only for the name and email address, so Google does not need to review it).
3. **Clients › Create client** (older: **Credentials › Create credentials › OAuth client ID**):
   type **Web application**, and under **Authorized redirect URIs** exactly
   `https://kurinjiroots.com/api/account/google/callback`.
4. Copy the **Client ID** (ends `.apps.googleusercontent.com`) into the secret
   `GOOGLE_CLIENT_ID` and the **Client secret** into `GOOGLE_CLIENT_SECRET`, then deploy again.

Kurinji Agro does the same in its own repository, with its own project and
`https://kurinjiagro.com/api/account/google/callback`, so Google shows each shop's own name.

**Razorpay** too, with both kinds of keys from the Razorpay dashboard (**Account & Settings ›
API keys**): the secrets `RAZORPAY_TEST_KEY_ID` (starts `rzp_test_`) and
`RAZORPAY_TEST_KEY_SECRET`, made with the dashboard in Test Mode, and `RAZORPAY_LIVE_KEY_ID`
(starts `rzp_live_`) and `RAZORPAY_LIVE_KEY_SECRET`, made with Test Mode off once the account is
activated. The Key Secret is shown only once, when the keys are made. One pair under the older
names `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` still works, as test or live keys by what its
key id starts with. The server's `PAYMENT_PROVIDER` stays `razorpay`.

#### Running the two shops as separate businesses

Every setting in the admin panel is each shop's own (choose the shop at the top of the admin
panel): its name and contact details, currency, tax, invoice details (registered business name,
address, GSTIN, FSSAI number and the prefix its invoice numbers start with, so each shop has its
own series), delivery, seller commission, online orders and test customers. When this came in
(10 Dec 2026) both shops started from the values they had shared.

Contact details set in the server's `.env` (`CONTACT_PHONE`, `CONTACT_EMAIL`, `SALES_EMAIL`,
`WHATSAPP_NUMBER`) are used in both shops and cannot be changed in the admin panel; a shop's own
go under the same names with the shop in front (`AGRO_CONTACT_PHONE`, …), as secrets too.

Each shop can also take its payments into a Razorpay account of its own and send its parcels through
a Shiprocket account of its own. The keys and login above are then the shared ones, used by a
shop that has none of its own. For the Agro shop (while it still runs here) add these secrets, the
same kinds of keys and login with `AGRO_` in front, and run the deploy:

- `AGRO_RAZORPAY_TEST_KEY_ID`, `AGRO_RAZORPAY_TEST_KEY_SECRET`, `AGRO_RAZORPAY_LIVE_KEY_ID`,
  `AGRO_RAZORPAY_LIVE_KEY_SECRET`: from the Agro business's own Razorpay dashboard.
- `AGRO_SHIPROCKET_EMAIL`, `AGRO_SHIPROCKET_PASSWORD`: an API user of its own Shiprocket account.

For kurinjiroots.com the same names start with `HILLS_`. Once a shop has any Razorpay key of its
own it only ever uses its own (never the shared ones, so its money never goes to the other
account); the same for the Shiprocket login. Each order remembers whose keys it was paid with,
and each parcel the Shiprocket account it was entered in, so they are checked, booked and tracked
with those even after the keys change. A shop's pickup points must be pickup addresses of the
Shiprocket account it uses: with its own account, add them there and choose them again in the
seller panel. **Settings › Online orders** in the admin panel says, for the shop chosen, whether
it uses its own or the shared ones.

Each shop can also send its emails from mailboxes of its own, read a sales inbox of its own and
send WhatsApp messages from a number of its own. The names are the ones under "Emails and
WhatsApp" with the shop in front, as secrets too:

- `AGRO_SMTP_USER`, `AGRO_SMTP_PASSWORD` (and `AGRO_MAIL_FROM` when it differs): the mailbox its
  order emails come from, e.g. orders@ the Agro business's own domain.
- `AGRO_SMTP_OFFERS_USER`, `AGRO_SMTP_OFFERS_PASSWORD` (and `AGRO_MAIL_OFFERS_FROM`): its
  registration and offers mailbox. Without one, those come from its own orders mailbox.
- `AGRO_SALES_MAIL_USER`, `AGRO_SALES_MAIL_PASSWORD`: its sales inbox in the admin panel.
- `AGRO_WHATSAPP_TOKEN`, `AGRO_WHATSAPP_PHONE_NUMBER_ID`: its WhatsApp Business number. A number in
  another WhatsApp Business account needs the message templates made in that account too.

For kurinjiroots.com they start with `HILLS_`. As with payments, once a shop has any of its own
mailbox settings it sends only from its own, never from the shared ones (the same for its inbox
and its WhatsApp number). `AGRO_SMTP_HOST`/`AGRO_SMTP_PORT` and `AGRO_IMAP_HOST`/`AGRO_IMAP_PORT`
are only needed in the server's `.env` when its mailboxes are on another mail server than Titan.
**Settings › Notifications** says, for the shop chosen, whether it sends from its own or the
shared ones, and each shop turns its own messages on and off there and chooses where its new
order alerts go. The messages log there shows the chosen shop's messages only.

#### Agro as a project of its own (kurinjiagro.com)

Asked for on 10 Dec 2026: Kurinji Roots and Agro are separate businesses, each a project of its
own. The Agro shop moved to **kurinjiagro.com**, with its admin panel at admin.kurinjiagro.com and
its seller panel at seller.kurinjiagro.com: the `agrokurinji` project (its own folder and GitHub
repository), deployed to the same VPS as an app of its own (`/var/www/agrokurinji/app`, port
3100) on a database of its own, `agrokurinji`. Its DEPLOY.md says how it is set up; its
`deploy/setup-server.sh`, run once on the server, sets up its addresses, certificate, folders,
settings and database user, and gives this app's database user access to Kurinji Roots' own
database.

Once kurinjiagro.com answers, **the next deploy of this project** (a push, or **Run workflow** in
the Actions tab) moves this app onto Kurinji Roots' own database: it sets `SHOP=hills`,
`MONGODB_DB=kurinjiroots_shop` and `IMPORT_FROM=kurinjiroots` in the server's `backend/.env`,
and as the app starts, every Kurinji Roots record is copied from `kurinjiroots` into
`kurinjiroots_shop` (`backend/src/config/importShop.js`), once. From then on:

- the app runs Kurinji Roots only: kurinjiroots.com, admin.kurinjiroots.com and
  seller.kurinjiroots.com show and change only Kurinji Roots;
- `kurinjiroots` is no longer used by either shop, and stays as it was, as a backup of that day.

Until then (or when its database user may not use the new database yet, which the deploy says)
this app keeps running both shops on `kurinjiroots`, as before. If the app does not start on its
own database, the deploy puts it back as it was and fails, saying why.

The logins after the move:

| Login | Where |
|---|---|
| admin@kurinjiroots.com (admin panel) | admin.kurinjiroots.com, Kurinji Roots |
| sales@kurinjiroots.com (seller panel) | seller.kurinjiroots.com, Kurinji Roots' own products |
| admin@agrinanban.com (admin panel) | admin.kurinjiagro.com, Agro |
| sales@agrinanban.com (seller panel) | seller.kurinjiagro.com, Agro's own products |

admin@agrinanban.com and sales@agrinanban.com start with the passwords admin@kurinjiroots.com
and sales@kurinjiroots.com had on the day Agro's database was filled: change them after signing
in. Sellers are each shop's own: one who sold in both is in both, with the same email and
password, and each shop pays its own sellers. Payments, couriers, mailboxes and WhatsApp are
each project's own settings (in this project, the `HILLS_` ones or the shared ones).

**Payment notifications:** Razorpay sends them to the address set in the Razorpay dashboard
(**Webhooks**). Agro's Razorpay account sends them to https://kurinjiagro.com/webhooks/payment.

#### Each shop's own logins

On the live server the main admin login (admin@kurinjiroots.com) is the shop owner's: it adds
the shop's other logins under **Logins**, which see the shop without Sellers and Logins. On your own
computer (one app for both shops), the main admin login works on both shops and switches between
them. Under **Logins**
(Settings group, main login only) it can add, for one shop:

- **admin panel logins** that see and change only that shop: its orders, products, customers,
  settings, stock and accounts. They do not see Sellers (outside sellers can sell in either shop
  and are paid for both) or Logins, and an order, product or customer of the other shop cannot be
  opened from them even by its number. Such a login sees the sales inbox only once its shop has a
  mailbox of its own (`AGRO_SALES_MAIL_USER`), as the shared one may hold the other shop's emails.
- **seller panel logins for the shop's own products**: like the main house login (which works on
  both shops), but for one shop's own products, orders and pickup points only.

There the main login also gives a shop's login a new password, or removes it (whoever used it is
signed out; the shop's products and orders stay). The main logins cannot be removed there.

### Online orders, test and live

Everything is in the admin panel's **Settings › Online orders**, set for each shop on its own
(choose the shop at the top of the admin panel). Both start as they were when the shops still
shared these settings:

- **Take orders on the website** starts **off**: shoppers can browse both shops and fill their
  carts, but there is no checkout, no "Buy now" and no paying for an order (the server refuses
  them too); the shops say online ordering opens soon. There is no cash on delivery.
- **Payments: test or live** picks which Razorpay keys are used. In test no real money moves
  (on Razorpay's page, pay by UPI with the ID `success@razorpay`). Live can be chosen once the
  live keys are on the server. Each order remembers which keys it was paid with, and is marked
  **Test** in the orders list when they were the test keys.
- **Delivery: test or live** says whether booking a courier is real. In test nothing is booked
  or charged and tracking numbers start with `TEST`; rates and PIN code checks are still the real
  ones when the Shiprocket login is set. Live can be chosen once the login is on the server.
- **Test customers**: emails of customers who can always order, even while orders are off or
  payments are in test, in that shop (each shop has its own list). Register in the shop with that email
  and sign in to try the checkout.

Shoppers can order only when online orders are **on and payments are live**: with test payments,
anyone who knows Razorpay's published test cards could "pay" for real goods, so until then only
the test customers can. The way to open a shop:

1. Add the test keys and the Shiprocket login as secrets, and run the deploy.
2. Add your own email as a test customer, and place an order in each shop with test payments
   and test delivery. Book its courier from the order's page.
3. Add the live keys, run the deploy, switch payments to live and place one small real order
   as a test customer. Switch delivery to live and book its courier.
4. Switch **Take orders on the website** on. It can be switched off again at any time, and the
   other shop stays as it is.

### A forgotten admin password

On GitHub, open **Settings › Secrets and variables › Actions** and add a repository secret
named `ADMIN_RESET_PASSWORD` holding the new password (8 characters or more). The next deploy
(a push, or **Run workflow** in the Actions tab) gives it to `admin@kurinjiroots.com` and to the
seller-panel login `sales@kurinjiroots.com` (Agro's logins: the same secret in the Agro project's
repository). Each password is applied only once, so leaving the
secret does not undo a later change; delete it afterwards all the same. On the server itself,
`cd` to the backend folder and run `node scripts/set-password.js`, then type the password.

### Backups

The whole shop is its MongoDB database (`kurinjiroots_shop`; `kurinjiroots` while both shops
still run here) plus the photos in `/var/lib/kurinjiroots/uploads`. A nightly copy, kept for two
weeks in `/var/lib/kurinjiroots/backups` (add with `crontab -e` as the deploy user; `mongodump`
comes with MongoDB):

```cron
30 2 * * * mkdir -p /var/lib/kurinjiroots/backups && for db in kurinjiroots_shop; do mongodump --quiet --uri="mongodb://kurinjiApp:THE-PASSWORD@127.0.0.1:27017/$db?authSource=kurinjiroots" --gzip --archive=/var/lib/kurinjiroots/backups/$db-$(date +\%F).gz; done; find /var/lib/kurinjiroots/backups -name '*.gz' -mtime +14 -delete
```

To bring one back: `mongorestore --uri="..." --gzip --archive=<file> --drop`.
Copy the backups and `uploads/` off the server now and then too (BigRock backups, or `scp`).
