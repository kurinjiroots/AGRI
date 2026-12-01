// Tax on what is sold. The store sets whether tax is charged, the usual rate and whether
// listed prices already include it (admin panel → Settings); a product can carry its own rate.
// Amounts are in minor units (paise), rates in percent.

// The rate that applies to a product: its own, or the store's usual one. 0 while tax is off.
function rateFor(product, settings) {
  if (!settings.tax_enabled) return 0;
  const own = product.tax_rate;
  return own === null || own === undefined ? settings.tax_rate : own;
}

// The tax in (inclusive) or on top of (exclusive) an amount
function taxOn(amount, rate, inclusive) {
  if (!rate) return 0;
  return Math.round(inclusive ? (amount * rate) / (100 + rate) : (amount * rate) / 100);
}

module.exports = { rateFor, taxOn };
