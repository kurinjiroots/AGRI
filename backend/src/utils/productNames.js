// The other names a product is searched for by. Those typed in the product form ("Other names")
// are its names. A product without any is given some from what it already says: the active
// ingredient its description gives ("Profenofos 50% EC", the words farmers search for) and the
// Tamil word for its kind (பூச்சிக்கொல்லி for an insecticide). Nothing is written to the product:
// the names are worked out each time it is shown, so they follow its description and category,
// and the product form stays empty for the shop to fill in.
const { plainDescription } = require('./description');

const clean = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

// ---- The active ingredient ----
// From "Active Ingredient: Fosetyl-Aluminium 80% WP" (also "Technical Name:", "Composition:"),
// or else from "… containing Profenofos 50% EC." One ingredient comes with its amount and
// formulation ("Tebuconazole 25.9% EC"); two or three, by their names alone ("Carbendazim +
// Mancozeb"). Only what reads as a chemical's name is taken: '' for "Composition: Verify from the
// label", "containing amino acids and vitamins" or no such words.
const AMOUNT = String.raw`\d+(?:\.\d+)?\s?(?:%|g\/[lL])`;
const FORMULATION = '(?:EC|WP|SC|SL|WG|WDG|WS|FS|GR|CS|EW|OD|SG|SP|DP|ME|ZC|SE)';
const CHEMICAL = String.raw`[A-Z][A-Za-z]*(?:-[A-Za-z]+)*(?: [A-Z][A-Za-z]*(?:-[A-Za-z]+)*){0,2}`;
const DOSED = new RegExp(String.raw`^(${CHEMICAL}) (${AMOUNT})(?: w\/[wv])?(?: (${FORMULATION}))?$`);
const NAMED = new RegExp(`^${CHEMICAL}$`);
const NOT_A_NAME = /^(not|refer|see|verify|as per|na|n\/a|proprietary|confidential|various|follow|check|confirm)\b/i;

function activeIngredient(description) {
  // Short codes in brackets go: "Nitrogen (N) 4%" is "Nitrogen 4%", "Gibberellic Acid (GA₃)" "Gibberellic Acid"
  const text = clean(description).replace(/\s*\([A-Z0-9₀-₉]{1,4}\)/g, '');
  // The parts of a list of ingredients, each one read, or '' when one is not an ingredient
  const read = (parts, needAmount) => {
    const found = parts.map((part) => {
      const dosed = part.match(DOSED);
      if (dosed) return { name: dosed[1], dose: `${dosed[1]} ${dosed[2].replace(/\s/g, '')}${dosed[3] ? ` ${dosed[3]}` : ''}` };
      return !needAmount && NAMED.test(part) && !NOT_A_NAME.test(part) ? { name: part, dose: part } : null;
    });
    if (!found.length || found.length > 3 || found.some((f) => !f)) return '';
    return found.length === 1 ? found[0].dose : found.map((f) => f.name).join(' + ');
  };
  // "Active Ingredient: A 25% w/w. B 50% w/w. Formulation: …": the sentences after the label, up to the next label
  const labelled = text.match(/\b(?:Active Ingredients?|Technical (?:Name|Composition)|Chemical Name|Composition)\s*:\s*(.+)$/i);
  if (labelled) {
    const parts = [];
    for (const sentence of labelled[1].split(/\.\s+/)) {
      if (/^[A-Za-z ]{2,30}:/.test(sentence) || parts.length === 3) break;
      parts.push(...sentence.split(/\s+\+\s+|\s+and\s+/).map((s) => s.replace(/\.$/, '').trim()).filter(Boolean));
    }
    const got = read(parts, false);
    if (got) return got;
  }
  // "… containing A 4.8% and B 40% w/w SC. It …": names written with their amounts only
  const containing = text.match(/\bcontaining\s+(.+?)(?:\.\s|,\s|\s+with\s|\s+for\s|\.$|$)/);
  if (containing) {
    const got = read(containing[1].split(/\s+\+\s+|\s+and\s+/).map((s) => s.trim()), true);
    if (got) return got;
  }
  const npk = text.match(/\bNPK\s?(\d+:\d+:\d+(?::\d+)?)\b/);
  return npk ? `NPK ${npk[1]}` : '';
}

// ---- The kind, in Tamil ----
// The word Tamil-speaking farmers search with, from the product's category ("Herbicide /
// Weedicide" is களைக்கொல்லி); '' for a category not listed here
const TAMIL_KINDS = [
  [/insecticide|pesticide/i, 'பூச்சிக்கொல்லி'],
  [/fungicide/i, 'பூஞ்சைக்கொல்லி'],
  [/herbicide|weedicide/i, 'களைக்கொல்லி'],
  [/growth regulator|\bpgr\b|biostimulant|growth promoter/i, 'பயிர் வளர்ச்சி ஊக்கி'],
  [/fertili[sz]er|nutrient|manure/i, 'உரம்'],
  [/\bseeds?\b/i, 'விதை'],
];
const tamilKind = (category) => (TAMIL_KINDS.find(([pattern]) => pattern.test(String(category || ''))) || [])[1] || '';

// ---- A product's names ----
// Those typed in the product form, as a list ("மிளகு, Milagu" is ["மிளகு", "Milagu"])
const typedNames = (p) => String(p.other_names || '').split(',').map(clean).filter(Boolean);
// The active ingredient its description gives, or ''
const ingredientOf = (p) => activeIngredient(plainDescription(p.description));
// The names it is shown and searched by: those typed, or else those it is given
function namesOf(p) {
  const typed = typedNames(p);
  if (typed.length) return typed;
  return [...new Set([ingredientOf(p), tamilKind(p.category_name)].filter(Boolean))];
}

module.exports = { activeIngredient, tamilKind, typedNames, ingredientOf, namesOf };
