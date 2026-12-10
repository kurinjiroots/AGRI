const { siteForHost, isStore, SHOP } = require('../config/sites');

// Works out which site a request came to (req.site, see config/sites.js) and which shop's
// catalogue it is about (req.store). An app that runs one shop (SHOP) is only ever about that
// one. Otherwise, on a shop's own domain it is always that shop; the admin panel says which shop
// it is working on with an X-Store header; without one it is Agro.
function site(req, res, next) {
  req.site = siteForHost(req.hostname);
  const asked = req.get('x-store');
  req.store = SHOP || (isStore(req.site) ? req.site : isStore(asked) ? asked : 'agro');
  next();
}

// Lets a part of the API answer only on the given sites. Requests to an address that is not one
// of the sites (plain localhost while developing) are let through.
const onlyOn = (...sites) => (req, res, next) => {
  if (req.site === null || sites.includes(req.site)) return next();
  res.status(404).json({ error: 'Not found' });
};

module.exports = { site, onlyOn };
