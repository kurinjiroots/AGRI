const { siteForHost, isStore } = require('../config/sites');

// Works out which site a request came to (req.site, see config/sites.js) and which shop's
// catalogue it is about (req.store). On a shop's own domain that is always that shop. The admin
// panel says which shop it is working on with an X-Store header, and so can the mobile app;
// without one it is Agro.
function site(req, res, next) {
  req.site = siteForHost(req.hostname);
  const asked = req.get('x-store');
  req.store = isStore(req.site) ? req.site : isStore(asked) ? asked : 'agro';
  next();
}

// Lets a part of the API answer only on the given sites. Requests to an address that is not one
// of the sites (plain localhost while developing) are let through.
const onlyOn = (...sites) => (req, res, next) => {
  if (req.site === null || sites.includes(req.site)) return next();
  res.status(404).json({ error: 'Not found' });
};

module.exports = { site, onlyOn };
