// HSN codes: the code of each kind of product the shops sell, printed on invoices and sent to the
// couriers. There is no public government service to look them up (the GST portal's search is a web
// page only), so the codes are listed here: the six-digit HS codes, the same worldwide, which are
// enough on a GST invoice at any turnover. A product's code comes from its kind: its category (the
// most specific first), and within that its name and the first lines of its description ("Black
// Pepper Powder" is ground pepper). A code is given only where its kind is clear; anything else is
// left for the shop to choose (a spray adjuvant, a herbal tea, a spice not listed).
const { plainDescription } = require('./description');

// ---- The codes, with what each is for (the product form offers them to search) ----
const CODES = [
  ['380891', 'Insecticides'],
  ['380892', 'Fungicides'],
  ['380893', 'Herbicides, weedicides and plant growth regulators'],
  ['380899', 'Rodenticides and other crop protection products'],
  ['310100', 'Organic manure, bio-fertilisers and organic biostimulants'],
  ['310210', 'Urea, including nano urea'],
  ['310221', 'Ammonium sulphate'],
  ['310319', 'Single super phosphate (SSP)'],
  ['310420', 'Muriate of potash (MOP)'],
  ['310430', 'Sulphate of potash (SOP)'],
  ['310520', 'NPK complex fertilisers'],
  ['310530', 'Diammonium phosphate (DAP)'],
  ['310540', 'Monoammonium phosphate (MAP)'],
  ['310590', 'Other fertilisers: micronutrient and speciality fertilisers'],
  ['230690', 'Neem cake and other oil cakes'],
  ['151590', 'Neem oil and other vegetable oils'],
  ['230910', 'Dog and cat food'],
  ['230990', 'Cattle, poultry and other animal feed'],
  ['120991', 'Vegetable seeds for sowing'],
  ['120930', 'Flower seeds for sowing'],
  ['120921', 'Lucerne (alfalfa) seed'],
  ['120929', 'Grass and fodder seeds'],
  ['120999', 'Other seeds for sowing (fruit and tree seeds)'],
  ['071310', 'Peas, including pea seed'],
  ['071320', 'Chickpeas (Bengal gram)'],
  ['071331', 'Green gram and black gram (moong, urad)'],
  ['071333', 'Kidney beans and French beans'],
  ['071335', 'Cowpeas'],
  ['071340', 'Lentils'],
  ['071350', 'Broad beans'],
  ['071360', 'Pigeon peas (red gram, toor)'],
  ['071290', 'Sweet corn seed; dried vegetables (garlic powder)'],
  ['100510', 'Maize seed'],
  ['100610', 'Paddy (rice in the husk)'],
  ['100191', 'Wheat seed'],
  ['100710', 'Sorghum (jowar) seed'],
  ['100821', 'Millet seed'],
  ['100890', 'Other cereals, such as bamboo rice'],
  ['120110', 'Soya bean seed'],
  ['120230', 'Groundnut seed'],
  ['120600', 'Sunflower seeds'],
  ['120721', 'Cotton seed for sowing'],
  ['120740', 'Sesame (gingelly) seeds'],
  ['120750', 'Mustard seeds'],
  ['392010', 'Mulch film and other polyethylene sheet'],
  ['392690', 'Sticky traps and other plastic articles'],
  ['842441', 'Portable sprayers: knapsack, hand and battery sprayers'],
  ['842449', 'Tractor-mounted and other farm sprayers'],
  ['842482', 'Drip irrigation, sprinklers and other farm watering equipment'],
  ['820110', 'Spades, shovels and trowels'],
  ['820130', 'Hoes, rakes, weeders, picks and mattocks'],
  ['820140', 'Axes, bill hooks and machetes'],
  ['820150', 'Secateurs and one-handed pruning shears'],
  ['820160', 'Hedge shears, loppers and two-handed pruning shears'],
  ['820190', 'Sickles, garden forks, tool sets and other farm hand tools'],
  ['040900', 'Natural honey'],
  ['070320', 'Garlic, fresh'],
  ['090111', 'Coffee beans, not roasted'],
  ['090121', 'Roasted coffee, beans or powder'],
  ['090210', 'Green tea, in packs up to 3 kg'],
  ['090230', 'Black tea (CTC, leaf, dust), in packs up to 3 kg'],
  ['090411', 'Black pepper, whole'],
  ['090412', 'Black pepper, crushed or ground'],
  ['090421', 'Dried chillies, whole'],
  ['090422', 'Chilli powder'],
  ['090611', 'Cinnamon (Ceylon), whole'],
  ['090619', 'Cinnamon and cassia, whole'],
  ['090620', 'Cinnamon, crushed or ground'],
  ['090710', 'Cloves, whole'],
  ['090720', 'Cloves, crushed or ground'],
  ['090811', 'Nutmeg, whole'],
  ['090812', 'Nutmeg, crushed or ground'],
  ['090821', 'Mace, whole'],
  ['090822', 'Mace, crushed or ground'],
  ['090831', 'Cardamom, whole'],
  ['090832', 'Cardamom, crushed or ground'],
  ['090921', 'Coriander seeds, whole'],
  ['090922', 'Coriander, crushed or ground'],
  ['090931', 'Cumin seeds, whole'],
  ['090932', 'Cumin, crushed or ground'],
  ['090961', 'Fennel, aniseed and star anise, whole'],
  ['090962', 'Fennel, aniseed and star anise, crushed or ground'],
  ['091011', 'Ginger, whole (fresh or dry)'],
  ['091012', 'Ginger, crushed or ground'],
  ['091030', 'Turmeric, whole or powder'],
  ['091091', 'Spice mixtures (masala)'],
  ['091099', 'Fenugreek, bay leaf and other spices'],
].map(([code, name]) => ({ code, name }));
const BY_CODE = new Map(CODES.map((entry) => [entry.code, entry]));

// ---- A product's kind, and its code ----
// Its name and the first lines of its description, where its kind is said ("NASA GOLD – Granulated
// Organic Manure. NASA GOLD is a … manure containing …"), not the advice further down
const headlineOf = (p) => `${p.name || ''} ${plainDescription(p.description || '').slice(0, 300)}`;
const has = (pattern, ...texts) => texts.some((text) => pattern.test(String(text || '')));
const POWDER = /\b(powders?|ground|crushed|podi|thool|flakes?)\b/i;

// Spices, by their English and Tamil names (short Tamil words whole: "inji" is ginger, not the end
// of "Kurinji"); the second code is the crushed or ground one. Chillies before pepper ("chilli pepper").
const SPICES = [
  [/chill?i|chilly|mirch|\bmilagai\b|capsicum|bell pepper/i, '090421', '090422'],
  [/black pepper|white pepper|\bpepper\b|\bmilagu\b/i, '090411', '090412'],
  // Mace before nutmeg: "Nutmeg Flower (Mace)" is mace
  [/\bmace\b|jathipathiri|javitri|nutmeg flower/i, '090821', '090822'],
  [/nutmeg|jathikai|jaiphal/i, '090811', '090812'],
  [/cardamom|elaichi|\belakkai\b|\byelakkai\b/i, '090831', '090832'],
  [/ceylon cinnamon|true cinnamon/i, '090611', '090620'],
  [/cinnamon|cassia|\bpattai\b|dalchini/i, '090619', '090620'],
  [/\bcloves?\b|lavangam|\bkirambu\b|\bgrambu\b/i, '090710', '090720'],
  [/coriander|dhania|\bmalli\b/i, '090921', '090922'],
  [/cumin|jeera|seeragam|jeeragam/i, '090931', '090932'],
  [/fennel|saunf|\bsombu\b|aniseed|star anise|anasipoo/i, '090961', '090962'],
  [/ginger|\binji\b|\bsukku\b|\bchukku\b/i, '091011', '091012'],
];
const SPICES_ANY_FORM = [
  [/turmeric|\bmanjal\b|haldi/i, '091030'],
  [/masala|spice mix/i, '091091'],
  [/fenugreek|vendhayam|\bmethi\b|bay lea[fv]|biryani lea[fv]|tej ?patta|\bbrinji\b/i, '091099'],
  [/mustard|\bkadugu\b/i, '120750'],
];
// Seeds that are themselves spices: "Chilli Seeds" are seeds for sowing, "Cumin Seeds" a spice
const SEED_SPICES = /coriander|dhania|cumin|jeera|fennel|saunf|aniseed|fenugreek|methi|mustard|cardamom/i;
// The spice it is, whole or ground (its name or category says "powder"); undefined when not listed
function spiceCode(p, category) {
  if (/\bseeds?\b/i.test(p.name) && !SEED_SPICES.test(p.name)) return undefined;
  const found = SPICES.find(([pattern]) => pattern.test(p.name));
  if (found) return has(POWDER, p.name, category) ? found[2] : found[1];
  const any = SPICES_ANY_FORM.find(([pattern]) => pattern.test(p.name));
  return any ? any[1] : undefined;
}

// Fertilisers, by what they are; anything else that feeds a crop is an "other" fertiliser
function fertiliserCode(p) {
  const name = p.name || '';
  const headline = headlineOf(p);
  const FERTILISERS = [
    [/neem cake/i, '230690'],
    [/\bDAP\b|di-?ammonium phosphate/i, '310530'],
    [/mono-?ammonium phosphate/i, '310540'],
    [/\burea\b/i, '310210'],
    [/ammonium sulphate|ammonium sulfate/i, '310221'],
    [/super ?phosphate|\bSSP\b/i, '310319'],
    [/muriate of potash|\bMOP\b|potassium chloride/i, '310420'],
    [/sulphate of potash|potassium sulphate|potassium sulfate|\bSOP\b/i, '310430'],
    [/\bNPK\b|\b\d{1,2}\s?[:-]\s?\d{1,2}\s?[:-]\s?\d{1,2}\b/i, '310520'],
    [/organic|manure|compost|vermi|bio-?fertili[sz]er|seaweed|humic|amino acid|bio-?stimulant|\bfym\b/i, '310100'],
  ];
  for (const text of [name, headline]) {
    const found = FERTILISERS.find(([pattern]) => pattern.test(text));
    if (found) return found[1];
  }
  return '310590';
}

// Seeds for sowing: pulses, cereals and oil seeds have codes of their own (not 1209)
// Seeds for sowing: pulses, cereals and oil seeds have codes of their own (not 1209). null: a pulse
// whose code is not clear (cluster beans, lablab), left for the shop.
const SEEDS = [
  [/sweet ?corn/i, '071290'],
  [/sweet ?pea/i, '120930'],
  [/chick ?pea|bengal gram|kabuli|channa|chana/i, '071320'],
  [/pigeon ?pea|red gram|\btoor\b|tuvar|thuvarai/i, '071360'],
  [/green gram|black gram|moong|\bmung\b|urad|ulundu|pasi ?payaru/i, '071331'],
  [/cow ?pea|karamani|lobia|yard ?long/i, '071335'],
  [/broad bean|\bfava\b|\bfaba\b/i, '071350'],
  [/cluster bean|\bguar\b|kothavarai|lab ?lab|avarai|field bean|winged bean|sword bean/i, null],
  [/french bean|kidney bean|rajma|bush bean|pole bean|\bbeans?\b/i, '071333'],
  [/\bpeas?\b|pattani/i, '071310'],
  [/lentil|masoor/i, '071340'],
  [/maize|\bcorn\b|makka ?cholam/i, '100510'],
  [/paddy|\brice\b|\bnel\b/i, '100610'],
  [/wheat/i, '100191'],
  [/sorghum|jowar|cholam/i, '100710'],
  [/millet|\bragi\b|bajra|\bkambu\b|\bthinai\b|\bsamai\b|\bvaragu\b/i, '100821'],
  [/groundnut|peanut/i, '120230'],
  [/\bsoya|soybean/i, '120110'],
  [/sunflower/i, '120600'],
  [/cotton/i, '120721'],
  [/sesame|gingelly|\bellu\b/i, '120740'],
  [/mustard/i, '120750'],
  [/coriander|dhania/i, '090921'],
  [/cumin|jeera/i, '090931'],
  [/fennel|saunf/i, '090961'],
  [/fenugreek|\bmethi\b|vendhayam/i, '091099'],
  [/lucerne|alfalfa/i, '120921'],
  [/grass|fodder|napier|berseem|stylo|sudan/i, '120929'],
  // Whole words: a cauliflower is a vegetable
  [/\bflowers?\b|marigold|\baster\b|zinnia|cosmos|petunia|balsam|celosia|gomphrena|vinca/i, '120930'],
  [/\btree\b|\bfruits?\b|papaya|mango|\bneem\b|teak|casuarina/i, '120999'],
];

// Farm hand tools and equipment, by their names
const TOOLS = [
  [/mulch/i, '392010'],
  [/sticky trap|\btraps?\b/i, '392690'],
  [/sprayer/i, null], // as a sprayer, below
  [/drip|sprinkler|irrigation (kit|system)|rain ?gun/i, '842482'],
  [/hedge shear|lopper|two[- ]hand/i, '820160'],
  [/secateur|pruner|pruning/i, '820150'],
  [/spade|shovel|trowel|mammoty|mamutty/i, '820110'],
  [/\bhoes?\b|\brakes?\b|weeder|khurpi|\bpick(axe)?s?\b|mattock/i, '820130'],
  [/\baxe\b|hatchet|bill ?hook|machete|aruval/i, '820140'],
  [/sickle|scythe|\bforks?\b|tool ?(set|kit)|hand tools?|garden tools?|dibber/i, '820190'],
];
const sprayerCode = (p) => (has(/tractor|boom|mounted|trolley/i, p.name) ? '842449' : '842441');
function toolCode(p) {
  const found = TOOLS.find(([pattern]) => pattern.test(p.name));
  if (!found) return undefined;
  return found[1] === null ? sprayerCode(p) : found[1];
}

// Each kind, found by `is` in the product's category (its own, then the ones above it) or failing
// that its name. `code(p, text)` gives its code; undefined when it is not that kind after all (a
// product filed under the wrong category: the next category, or its name, says what it is), null
// when it is but its code is not clear.
const KINDS = [
  { is: /mulch/i, code: () => '392010' },
  { is: /sprayer/i, code: sprayerCode },
  { is: /\bdrip\b|sprinkler|irrigation/i, code: (p) => (has(/drip|sprinkler|irrigation (kit|system)|rain ?gun|micro ?irrigation/i, p.name) ? '842482' : undefined) },
  { is: /fungicide/i, code: () => '380892' },
  { is: /herbicide|weedicide|weed killer/i, code: () => '380893' },
  { is: /insecticide|acaricide|miticide|nematicide/i, code: () => '380891' },
  { is: /rodenticide|rat poison|rat kill/i, code: () => '380899' },
  // A growth promoter rated as a fertiliser (5%) is an organic biostimulant; a spray adjuvant is neither
  { is: /growth regulator|growth promoter|\bpgr\b|bio-?stimulant|plant tonic/i, code: (p) => {
    if (has(/adjuvant|spreader|wetting agent|\bsticker\b|surfactant/i, headlineOf(p))) return undefined;
    const rate = p.tax_rate === null || p.tax_rate === undefined || p.tax_rate === '' ? null : Number(p.tax_rate);
    return rate !== null && rate <= 5 ? fertiliserCode(p) : '380893';
  } },
  { is: /fertili[sz]er|nutrient|manure|compost|\burea\b|\bnpk\b|micronutrient/i, code: fertiliserCode },
  // A category for crop protection as a whole: its name and first lines say which
  { is: /crop protection|plant protection|pesticide|agro ?chemical|crop care/i, code: (p) => {
    const headline = headlineOf(p);
    if (has(/fungicide/i, headline)) return '380892';
    if (has(/herbicide|weedicide/i, headline)) return '380893';
    if (has(/growth regulator|\bpgr\b/i, headline)) return '380893';
    if (has(/sticky trap|\btraps?\b/i, p.name)) return '392690';
    if (has(/neem oil/i, p.name) && !has(/azadirachtin|ppm|\bEC\b/i, headline)) return '151590';
    if (has(/insecticide|pesticide|azadirachtin|neem/i, headline)) return '380891';
    return undefined;
  } },
  { is: /\bhoney\b/i, code: () => '040900' },
  { is: /garlic|poondu|பூண்டு/i, code: (p) => (has(/powder|dried|dehydrated|flakes/i, p.name) ? '071290' : '070320') },
  { is: /bamboo rice|moongil arisi/i, code: () => '100890' },
  // Tea and coffee: the name says which, else the category ("Tea"); herbal teas are not tea
  { is: /\btea\b|coffee/i, code: (p, text) => {
    const said = has(/\btea\b|coffee/i, p.name) ? p.name : text;
    if (/coffee/i.test(said)) return has(/green|raw|unroasted|parchment|cherry/i, p.name) ? '090111' : '090121';
    if (has(/herbal|tulsi|hibiscus|chamomile|lemon ?grass|moringa|ginger tea|masala tea/i, p.name)) return null;
    return /green tea/i.test(said) ? '090210' : '090230';
  } },
  // Spices come before seeds, so "Cumin Seeds" in a spice shop is cumin
  { is: /spice|masala|pepper|cardamom|clove|cinnamon|nutmeg|\bmace\b|turmeric|cumin|coriander|fenugreek|chill?i/i, code: (p, text) => spiceCode(p, text) },
  { is: /\bseeds?\b/i, code: (p) => (SEEDS.find(([pattern]) => pattern.test(p.name)) || [null, '120991'])[1] },
  { is: /animal feed|cattle feed|poultry feed|pet food|\bfeeds?\b|mineral mixture|fodder/i, code: (p) => (has(/\bdog\b|\bcat\b|\bpet\b|puppy|kitten/i, p.name) ? '230910' : '230990') },
  { is: /tool|equipment|implement|garden/i, code: toolCode },
];

// The HSN code of a product ({ name, description, tax_rate, category_name, parent_category_name,
// top_category_name }, as products are shown) and what it is for: { code, name }, or null
function hsnFor(p) {
  const texts = [p.category_name, p.parent_category_name, p.top_category_name, p.name].filter(Boolean);
  for (const text of texts) {
    for (const kind of KINDS.filter((k) => k.is.test(text))) {
      const code = kind.code({ ...p, name: p.name || '' }, text);
      if (code !== undefined) return code ? BY_CODE.get(code) : null;
    }
  }
  return null;
}

// What a code is for ('' for one not listed here)
const hsnName = (code) => (BY_CODE.get(code) || {}).name || '';

// A typed code without its spaces, dots and dashes ("3808 92" is "380892"); `error` when it is not
// 4, 6 or 8 digits (an HSN code) or 6 starting with 99 (a SAC code, for a service)
function readHsn(typed) {
  const code = String(typed ?? '').replace(/[\s.\-]/g, '').slice(0, 20);
  if (!code) return { code: '' };
  return /^(\d{4}|\d{6}|\d{8})$/.test(code) ? { code } : { code, error: 'An HSN code is 4, 6 or 8 digits, such as 380892' };
}

module.exports = { CODES, hsnFor, hsnName, readHsn };
