// Each category page's own title and description in Google, by shop and category web address
// (slug): the words people search with, the Tamil word for the kind, and the best-known products
// in it. Put into each category's own boxes once (Admin › Categories › Edit: "Title in Google",
// "Description in Google"; bootstrap.js: fillCategories), only where the shop has typed nothing,
// so they can be changed there afterwards. The description also shows under the category's name
// on its page in the shop. Asked for on 28 Dec 2026: "I need both site for Organic Customers".
const { col } = require('./db');

const WORDS = {
  agro: {
    fungicide: {
      seo_title: 'Buy Fungicides Online – Bayer, Syngenta, BASF | Kurinji Agro',
      seo_description: 'Buy fungicides (பூஞ்சைக்கொல்லி) online for blight, leaf spot, blast and powdery mildew: Amistar Opti, Merivon, Folicur, Indofil M-45, Aliette and more, delivered to your door.',
    },
    insecticide: {
      seo_title: 'Buy Insecticides Online – Syngenta, Bayer, FMC | Kurinji Agro',
      seo_description: 'Buy insecticides (பூச்சிக்கொல்லி, பூச்சி மருந்து) online for sucking pests, caterpillars, borers and mites: Curacron, Marshal 25 EC, Jump, Fortenza Duo, Tricel Power and more, delivered to your door.',
    },
    herbicide: {
      seo_title: 'Buy Herbicides & Weedicides Online | Kurinji Agro',
      seo_description: 'Buy herbicides and weedicides (களைக்கொல்லி, களை மருந்து) online for weed control before and after weeds come up: Tabah, Stomp, Sencor, Oxygold, Tata Metri, Fusiflex and more, delivered to your door.',
    },
    'plant-growth-regulators': {
      seo_title: 'Plant Growth Regulators & Biostimulants Online | Kurinji Agro',
      seo_description: 'Buy plant growth regulators and biostimulants (பயிர் வளர்ச்சி ஊக்கி) online for better flowering, fruit set and crop growth: Isabion, Lihocin, Paushak Gold, Vidyut, Fantac Plus and more.',
    },
    nutrients: {
      seo_title: 'Buy Crop Nutrients & Humic Acid Granules Online | Kurinji Agro',
      seo_description: 'Buy crop nutrients online for healthy soil and plants, including NASA Gold humic acid granules (இயற்கை உரம்) from Tropical Agro, delivered to your door.',
    },
    fertilizer: {
      seo_title: 'Buy Fertilizers Online – NPK & Nano Urea | Kurinji Agro',
      seo_description: 'Buy fertilizers (உரம்) online: Tropical Agro TAG START, an NPK 25:16:12 fertilizer with micronutrients, and IFFCO Nano Urea (Liquid), delivered to your door.',
    },
    'nano-fertilizer': {
      seo_title: 'Buy IFFCO Nano Urea (Liquid) Online | Kurinji Agro',
      seo_description: 'Buy nano fertilizers (நானோ உரம்) online, including IFFCO Nano Urea (Liquid) (நானோ யூரியா), a spray that gives crops nitrogen through their leaves, delivered to your door.',
    },
    seeds: {
      seo_title: 'Buy Vegetable Seeds Online – Pea Seeds | Kurinji Agro',
      seo_description: 'Buy vegetable seeds (காய்கறி விதைகள்) online, including Nethra A. Kartik green pea seeds (பட்டாணி விதை), delivered to your door.',
    },
    'agri-tools': {
      seo_title: 'Buy Agri Tools & Mulching Sheets Online | Kurinji Agro',
      seo_description: 'Buy farm tools and supplies (விவசாய கருவிகள்) online, including mulching sheets for onion, garlic and vegetable beds, delivered to your door.',
    },
    'mulching-sheet': {
      seo_title: 'Mulching Sheet Online – 25 Micron Mulch Film | Kurinji Agro',
      seo_description: 'Buy agriculture mulching sheet (மல்ச்சிங் ஷீட்) online: 25 micron mulch film, 4 feet × 400 m, with holes for onion and garlic, to keep weeds down and save water.',
    },
  },
  hills: {
    tea: {
      seo_title: 'Nilgiris Tea Powder Online – CTC & Green Tea | Kurinji Roots',
      seo_description: 'Buy Nilgiris tea online (நீலகிரி டீ தூள்): strong CTC tea powder for milk tea, and Nilgiris green tea, from Kurinji Roots, delivered to your door.',
    },
    spices: {
      seo_title: 'Whole Spices Online – Cardamom, Pepper, Cloves | Kurinji Roots',
      seo_description: 'Buy whole spices online (மசாலா பொருட்கள்): green cardamom (ஏலக்காய்), Nilgiris black pepper (மிளகு), cloves, cinnamon, nutmeg, mace, Kerala kudampuli and Nilgiris bamboo rice.',
    },
    'hills-garlic': {
      seo_title: 'Malai Poondu – Kodaikanal Hill Garlic Online | Kurinji Roots',
      seo_description: 'Buy Kodaikanal hill garlic (மலைப்பூண்டு, malai poondu) online from Kurinji Roots, known for its strong aroma and taste, delivered to your door.',
    },
    'hills-honey': {
      seo_title: 'Hills Honey (Malai Then) & Farm Honey Online | Kurinji Roots',
      seo_description: 'Buy honey online (தேன்): Hills Honey (மலைத்தேன், malai then) and Farm Honey from Kurinji Roots, delivered to your door.',
    },
  },
};

// Puts the words into the categories of these shops, each box only where it is empty. Answers
// "<shop>: <category>" for each category that got any.
async function fillCategories(stores) {
  const changed = [];
  for (const store of stores) {
    for (const [slug, words] of Object.entries(WORDS[store] || {})) {
      const category = await col('categories').findOne({ store, slug }, { projection: { _id: 0, id: 1, name: 1, seo_title: 1, seo_description: 1 } });
      if (!category) continue;
      const set = Object.fromEntries(Object.entries(words).filter(([field]) => !String(category[field] || '').trim()));
      if (!Object.keys(set).length) continue;
      await col('categories').updateOne({ id: category.id }, { $set: set });
      changed.push(`${store}: ${category.name}`);
    }
  }
  return changed;
}

module.exports = { fillCategories, WORDS };
