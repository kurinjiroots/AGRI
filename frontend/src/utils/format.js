// Amounts are stored in minor units (paise). formatMoney(123456, 'INR') -> "₹1,234.56",
// with Indian digit grouping for larger amounts ("₹1,23,456.00"). Without a currency (it should
// always have one) it is shown in rupees, the store's default, never as "null".
export function formatMoney(minor, currency) {
  const amount = minor / 100;
  const code = currency || 'INR';
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: code }).format(amount);
  } catch {
    // Not a currency code the browser knows
    return `${code} ${amount.toFixed(2)}`;
  }
}

// The server stores UTC timestamps as "YYYY-MM-DD HH:MM:SS"
export function formatDate(value) {
  if (!value) return '';
  return new Date(value.replace(' ', 'T') + 'Z').toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
}

export const STATUS_LABELS = {
  awaiting_payment: 'Awaiting payment',
  // Paid, waiting for the shop to approve it
  processing: 'Order placed',
  // Approved: its parcels can be sent
  ready: 'Ready for shipment',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

// Sign-in page address that returns the customer to `next` afterwards
export const signInPath = (next) => `/login?next=${encodeURIComponent(next)}`;

// Main categories, each with what is inside it in `children`, and those with what is
// inside them in turn: three levels at most (category › group › kind).
export function categoryTree(categories) {
  const inside = (parent) => categories.filter((c) => c.parent_id === parent.id).map((c) => ({ ...c, children: inside(c) }));
  return categories.filter((c) => !c.parent_id).map((c) => ({ ...c, children: inside(c) }));
}

// The way down the tree to the category with this address: [category, group, kind],
// as far as it goes. Empty when there is no such category.
export function categoryPath(tree, slug) {
  for (const node of tree) {
    if (node.slug === slug) return [node];
    const below = categoryPath(node.children, slug);
    if (below.length) return [node, ...below];
  }
  return [];
}

// Every category in the tree as one list, top to bottom, each with its `depth` (0, 1 or 2)
// and `path`, the names leading to it ("Seeds › Field Crops › Paddy")
export function flatCategories(tree, depth = 0, above = []) {
  return tree.flatMap((node) => {
    const names = [...above, node.name];
    return [{ ...node, depth, path: names.join(' › ') }, ...flatCategories(node.children, depth + 1, names)];
  });
}

// How much a product is marked down from its MRP, in whole percent. 0 when it is not on offer.
export function discountOf(product) {
  if (!product.mrp || product.mrp <= product.price) return 0;
  return Math.round(((product.mrp - product.price) / product.mrp) * 100);
}

// 500 -> "500 g", 1250 -> "1.25 kg"
export function formatWeight(grams) {
  const g = Math.round(Number(grams) || 0);
  if (g < 1000) return `${g} g`;
  return `${Number((g / 1000).toFixed(2))} kg`;
}

// "Ooty, Tamil Nadu 643001" from the parts that are known
export const placeOf = ({ city, state, pincode } = {}) => [[city, state].filter(Boolean).join(', '), pincode].filter(Boolean).join(' ');
