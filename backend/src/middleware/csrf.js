// Browsers cannot add this header to a cross-site request without CORS approval,
// so requiring it blocks cross-site request forgery against the API.
module.exports = function csrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.get('x-requested-with') === 'fetch') return next();
  res.status(403).json({ error: 'Forbidden' });
};
