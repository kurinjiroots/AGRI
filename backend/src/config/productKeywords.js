// Other names (the keywords people search for a product by) for the shops' products, by shop and
// product web address (slug). Put into each product's own Other names box once, as if typed in its
// form (bootstrap.js: fillNames), so they show there and under the product's name, and go to Google,
// the product feed and the shop's search. Asked for on 27 Dec 2026: "IN Both shops Google keyword
// missing for some products need to add", "just add keywords in side add product keywords or other
// names", "you need to reseacrch and add keywords for product names".
// Each list: the active ingredient as farmers search for it (from the product's description, or
// found on the maker's or sellers' pages for those whose description does not say), other
// spellings and names, and the Tamil words for its kind (பூச்சி மருந்து and களை மருந்து are how farmers
// say them). MEMBERSHIP and INDO BUDDY are not here: what is in them could not be found.
const { col, now } = require('./db');
const { typedNames } = require('../utils/productNames');

const PESTICIDE = 'பூச்சிக்கொல்லி, பூச்சி மருந்து';
const FUNGICIDE = 'பூஞ்சைக்கொல்லி';
const HERBICIDE = 'களைக்கொல்லி, களை மருந்து';
const GROWTH = 'பயிர் வளர்ச்சி ஊக்கி';

const KEYWORDS = {
  agro: {
    'paushak-gold': { names: `Gibberellic Acid, GA3, ${GROWTH}` },
    'a-kartik-pea-seeds': { names: 'Green pea seeds, Pattani seeds, Matar seeds, பட்டாணி விதை' },
    // A silicone spreader to mix into sprays (Indofil: Filwet Premium), not a fungicide
    filwet: { names: 'Filwet Premium, Silicone spreader, Super spreader, Spray adjuvant, Heptamethyltrisiloxane, ஒட்டும் திரவம்' },
    curacron: { names: `Profenofos 50% EC, Curacron 50 EC, ${PESTICIDE}` },
    // Parijat TABAH (sellers' pages): a pre-emergence herbicide for transplanted paddy
    tabah: { names: `Oxadiargyl 80% WP, Oxadiargyl, Pre-emergence herbicide, Paddy weedicide, ${HERBICIDE}` },
    'tagron-35-ws-fungicide': { names: `Metalaxyl 35% WS, seed treatment, ${FUNGICIDE}` },
    'amistar-opti': { names: `Azoxystrobin + Chlorothalonil, Azoxystrobin 4.8% + Chlorothalonil 40%, ${FUNGICIDE}` },
    'xivana-smart-fungicide': { names: `Fluoxapiprolin + Fluopicolide, ${FUNGICIDE}` },
    // Indofil's own page
    decor: { names: `Difenoconazole + Mancozeb, Difenoconazole 4.8% + Mancozeb 64% WP, ${FUNGICIDE}` },
    evenso: { names: `Oxyfluorfen 23.5% EC, ${HERBICIDE}` },
    // Tropical Agro's TAG ISODION (its own page): for blast, sheath blight and brown spot of paddy
    'tac-isodion': { names: `Azoxystrobin + Tebuconazole + Isoprothiolane, Azoxystrobin 7.5% + Tebuconazole 12% + Isoprothiolane 12% SE, TAG Isodion, ${FUNGICIDE}` },
    infinito: { names: `Fluopicolide + Propamocarb, Fluopicolide 5.56% + Propamocarb Hydrochloride 55.6% SC, ${FUNGICIDE}` },
    'tag-globe': { names: `Oxyfluorfen 23.5% EC, ${HERBICIDE}` },
    // T. Stanes' own page: an anti-stress, anti-transpirant biostimulant (its description here is Full Care's)
    'green-miracle': { names: `Anti-transpirant, Anti-stress biostimulant, Crop stress alleviator, Organic biostimulant, ${GROWTH}` },
    'full-care': { names: `Tebuconazole 25.9% EC, ${FUNGICIDE}` },
    'tricel-power': { names: `Chlorpyrifos 50% EC, ${PESTICIDE}` },
    fusiflex: { names: `Fomesafen + Fluazifop-P-butyl, Fomesafen 11.1% + Fluazifop-P-butyl 11.1% SL, ${HERBICIDE}` },
    'stomp-ec': { names: `Pendimethalin 30% EC, ${HERBICIDE}` },
    lihocin: { names: `Chlormequat Chloride 50% SL, ${GROWTH}` },
    nasa: { names: 'NASA GOLD, Granulated organic manure, Humic acid granules, இயற்கை உரம், உரம்' },
    xlnc: { names: `Humic Acid 12%, Liquid humic acid, Soil conditioner, ${GROWTH}` },
    'fortenza-duo': { names: `Cyantraniliprole + Thiamethoxam, Cyantraniliprole 19.8% + Thiamethoxam 19.8% FS, seed treatment, ${PESTICIDE}` },
    jump: { names: `Fipronil 80% WG, ${PESTICIDE}` },
    'agri-82': { names: 'Non-ionic spray adjuvant, Spreader sticker, Silicone adjuvant, Wetting agent, ஒட்டும் திரவம்' },
    'fantac-plus': { names: `L-cysteine growth promoter, Amino acids and vitamins, ${GROWTH}` },
    isabion: { names: `Amino acids and peptides biostimulant, Biostimulant, ${GROWTH}` },
    dezire: { names: `Metribuzin 70% WP, ${HERBICIDE}` },
    'tata-metri': { names: `Metribuzin 70% WP, Tata Rallis Metri, ${HERBICIDE}` },
    vidyut: { names: `Paclobutrazol 40% SC, ${GROWTH}` },
    'tag-start': { names: 'NPK 25:16:12, NPK fertilizer with micronutrients, உரம்' },
    merivon: { names: `Fluxapyroxad + Pyraclostrobin, Fluxapyroxad 250 g/L + Pyraclostrobin 250 g/L, ${FUNGICIDE}` },
    peasant: { names: `Clothianidin 50% WDG, ${PESTICIDE}` },
    wing: { names: `Alpha-cypermethrin 10% SC, WINGS, ${PESTICIDE}` },
    folicur: { names: `Tebuconazole 25.9% EC, Folicur, ${FUNGICIDE}` },
    'flower-boom': { names: `Nitrobenzene 20%, Flowering stimulant, ${GROWTH}` },
    itwin: { names: `Cymoxanil 50% WP, ${FUNGICIDE}` },
    'aliette-80-wp': { names: `Fosetyl Al, Fosetyl-Aluminium 80% WP, ${FUNGICIDE}` },
    'oxygold-23-5-ec': { names: `Oxyfluorfen 23.5% EC, ${HERBICIDE}` },
    'sprint-fungicide': { names: `Carbendazim + Mancozeb, Carbendazim 25% + Mancozeb 50% WS, ${FUNGICIDE}` },
    'marshal-25-ec': { names: `Carbosulfan 25% EC, ${PESTICIDE}` },
    'evergol-xtend': { names: `Penflufen + Trifloxystrobin, Penflufen 13.28% + Trifloxystrobin 13.28% FS, seed treatment, ${FUNGICIDE}` },
    'sencor-70-wp': { names: `Metribuzin 70% WP, ${HERBICIDE}` },
    'iffco-nano-urea-liquid': { names: 'நானோ யூரியா, Nano urea liquid, Nano urea, Nitrogen 4% nano fertilizer, உரம்' },
    'indofil-m-45': { names: `Mancozeb 75% WP, M45, ${FUNGICIDE}` },
    'acrobat-fungicide': { names: `Dimethomorph, ${FUNGICIDE}` },
  },
  hills: {
    // Their boxes hold sentences of a description, which shoppers see under the name: names go there instead
    'whole-cloves': { names: 'கிராம்பு, Kirambu, Lavangam, Laung, Whole cloves, Dried cloves' },
    'green-cardamom-elakkai': { names: 'ஏலக்காய், Elakkai, Yelakkai, Elaichi, Green cardamom, Cardamom pods' },
    // The names typed for these stay; the Tamil and local names people call them by are added after
    'whole-cinnamon': { names: 'பட்டை, லவங்கப்பட்டை, Pattai, Lavanga pattai, Dalchini, Cinnamon sticks, Whole cinnamon' },
    'premium-kerala-kudampuli': { names: 'குடம்புளி, Kudampuli, Kodampuli, Malabar tamarind, Garcinia gummi-gutta, Fish tamarind' },
  },
};

// "மிளகு, Milagu" as the product form keeps them: each once, up to 200 characters in all
function joined(names) {
  const seen = new Set();
  let text = '';
  for (const name of names) {
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if ((text ? text.length + 2 : 0) + name.length <= 200) text = text ? `${text}, ${name}` : name;
  }
  return text;
}
// A typed "name" that is a piece of a sentence ("Discover the rich aroma … KURINJI ROOTS. Carefully selected dried cloves")
const sentenceLike = (name) => name.length > 45 || name.split(' ').length > 6 || /[.!?]\s/.test(name);

// Puts the names above into the Other names of each product of `stores` that has its web address:
// after the names already typed (pieces of sentences typed there instead of names go). Its approval
// is left as it is. Answers the products changed, as "shop: name".
async function fillNames(stores) {
  const changed = [];
  for (const store of stores) {
    for (const [slug, { names }] of Object.entries(KEYWORDS[store] || {})) {
      const product = await col('products').findOne({ store, slug }, { projection: { _id: 0, id: 1, name: 1, other_names: 1 } });
      if (!product) continue;
      const typed = typedNames(product);
      const text = joined([...(typed.some(sentenceLike) ? [] : typed), ...typedNames({ other_names: names })]);
      if (text === (product.other_names || '')) continue;
      await col('products').updateOne({ id: product.id }, { $set: { other_names: text, updated_at: now() } });
      changed.push(`${store}: ${product.name}`);
    }
  }
  return changed;
}

module.exports = { fillNames, KEYWORDS };
