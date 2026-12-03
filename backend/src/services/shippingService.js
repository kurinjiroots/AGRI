// What delivery costs, and whether an order can be delivered at all.
// Two ways, chosen under Settings › Shipping in the admin panel:
//   flat        the fixed fee from the settings, everywhere
//   shiprocket  Shiprocket's live rate to the customer's pincode; pincodes no courier serves are refused
// "Free delivery over" applies either way.
const shiprocket = require('./shiprocketService');

const PINCODE = /^\d{6}$/;

// The weight of a cart, in grams: each product's own weight, or the store's usual one
const weightOf = (lines, settings) => lines.reduce((sum, line) => sum + (line.product.weight || settings.default_weight) * line.qty, 0);

const usesShiprocket = (settings) => settings.delivery_mode === 'shiprocket';

// Quotes delivery for a cart. Answers:
//   { charge, serviceable: true, … }             the price (0 when free), with courier and etd when live
//   { charge: null, pending: true }               live rates are on, but there is no pincode yet
//   { charge: null, serviceable: false, message }  nobody delivers to that pincode
// If Shiprocket cannot be reached the fixed fee is used, so the store keeps selling.
async function quote({ subtotal, lines, pincode }, settings) {
  const free = subtotal === 0 || (settings.free_shipping_over > 0 && subtotal >= settings.free_shipping_over);
  const flat = { charge: free ? 0 : settings.shipping_fee, serviceable: true };
  if (!usesShiprocket(settings) || !lines.length) return flat;

  const to = String(pincode || '').trim();
  if (!to) return { charge: null, pending: true };
  if (!PINCODE.test(to)) return { charge: null, serviceable: false, pincode: to, message: 'Enter a valid 6-digit PIN code' };
  if (!PINCODE.test(settings.pickup_pincode)) return { ...flat, pincode: to, fallback: true };

  try {
    const live = await shiprocket.serviceability(settings.pickup_pincode, to, weightOf(lines, settings));
    if (!live.serviceable) return { charge: null, serviceable: false, pincode: to, message: `Sorry, we cannot deliver to ${to} yet` };
    return { charge: free ? 0 : live.charge, serviceable: true, pincode: to, courier: live.courier, etd: live.etd, days: live.days };
  } catch (err) {
    console.error('Shiprocket rate check failed, using the fixed delivery fee:', err.message);
    return { ...flat, pincode: to, fallback: true };
  }
}

module.exports = { quote, weightOf, usesShiprocket, PINCODE };
