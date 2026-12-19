// Builds src/utils/pincodes.tsv.gz, the PIN codes the address forms fill the town and state from,
// out of India Post's "All India Pincode Directory" (data.gov.in, Government Open Data Licence -
// India). Run it again with a newer copy of the list when there is one:
//
//   node scripts/pincodes.js path/to/pincode.csv
//
// The list is at data.gov.in/resource/all-india-pincode-directory-till-last-month (its CSV download;
// the free API key gives 10 rows at a time). This copy was built from the one kept at
// github.com/dropdevrahul/pincodes-india (pincode.csv, June 2024).
//
// One line per PIN code: pincode, state, district, town, the other places it serves ("|" between
// them). The town is the post office that delivers there (its head or sub office), or the city
// when the PIN code is a part of a city: one of India Post's city divisions ("Pune City East
// Division") or a district that is all one city (Chennai, Kolkata, Bengaluru Urban, Delhi).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, '..', 'src', 'utils', 'pincodes.tsv.gz');

// The states as the address forms write them (frontend/src/components/Address.jsx)
const STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir',
  'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];
const stateOf = new Map(STATES.map((name) => [name.toUpperCase(), name]));

// Districts that are one city: every PIN code in them is a part of it, so the city is the town
const CITIES = {
  CHENNAI: 'Chennai', MUMBAI: 'Mumbai', 'MUMBAI SUBURBAN': 'Mumbai', KOLKATA: 'Kolkata', HYDERABAD: 'Hyderabad',
  'BENGALURU URBAN': 'Bengaluru', CHANDIGARH: 'Chandigarh', 'NEW DELHI': 'New Delhi',
};
// The city of a PIN code whose office is in town (not a village's branch office), or null
function cityOf(state, row) {
  const city = CITIES[row.District.toUpperCase()] || (state === 'Delhi' ? 'Delhi' : null);
  if (city) return city;
  const division = /^(.+?) City\b/i.exec(row.DivisionName || '');
  return division && row.OfficeType !== 'BO' ? titled(division[1].trim()) : null;
}

// One line of the CSV file, with its quoted values
function parse(line) {
  const out = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { value += '"'; i += 1; } else if (c === '"') quoted = false; else value += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { out.push(value); value = ''; } else value += c;
  }
  out.push(value);
  return out;
}

const SMALL = new Set(['and', 'of', 'the', 'on', 'at', 'in']);
// "THE NILGIRIS" -> "The Nilgiris"; names already in mixed case are kept as they are
function titled(text) {
  if (/[a-z]/.test(text)) return text;
  return text.toLowerCase().replace(/[a-z]+/g, (word, at) => (at > 0 && SMALL.has(word) && text[at - 1] === ' ' ? word : word[0].toUpperCase() + word.slice(1)));
}

// "Udagamandalam H.O" -> "Udagamandalam", "Thygarayanagar South NDS.O" -> "Thygarayanagar South",
// "Kothrud S.O (Pune)" -> "Kothrud"; a counter in an office is no place (null)
function placeOf(office) {
  if (/COUNTER|\bEXTN\b|EXTENSION/i.test(office)) return null;
  const name = office
    .replace(/\([^)]*\)/g, ' ')
    .replace(/(^|[\s.])(?:N\.?D\.?\s?)?(?:[HSB]\.\s?O\.?|[HSB]O|GPO|G\.P\.O\.?|PO|P\.O\.?)(?=[\s']|$)/gi, ' ')
    .replace(/\s+/g, ' ').trim()
    .replace(/[\s,.-]+$/, '');
  return name ? titled(name) : null;
}

const GENERIC = /^(?:Industrial (?:Estate|Area|Town|Complex)|University(?: Campus)?|Railway (?:Station|Colony)|Head Post Office|Collectorate|Court Complex|Cantonment|Bazaa?r|Market|Town|City)$/i;

// The office whose place is the town: one that delivers, a head office before a sub office, a
// branch office (a village) only when there is no other
const RANK = { HO: 0, PO: 1, BO: 2 };
const rankOf = (row) => (RANK[row.OfficeType] ?? 3) * 2 + (/^delivery$/i.test(row.Delivery) ? 0 : 1);

function build(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
  const head = parse(lines[0]);
  const want = ['OfficeName', 'Pincode', 'OfficeType', 'Delivery', 'District', 'StateName', 'DivisionName'];
  const lower = head.map((name) => name.toLowerCase());
  const at = Object.fromEntries(want.map((name) => [name, lower.indexOf(name.toLowerCase())]));
  const missing = want.filter((name) => at[name] < 0 && name !== 'DivisionName');
  if (missing.length) throw new Error(`The file has no ${missing.join(', ')} column`);

  const pins = new Map();
  for (const line of lines.slice(1)) {
    const values = parse(line);
    const row = Object.fromEntries(want.map((name) => [name, (at[name] < 0 ? '' : values[at[name]] || '').trim()]));
    // PIN codes from 9 on are the Army Postal Service's, 999999 India Post's test office: not homes
    if (!/^[1-8]\d{5}$/.test(row.Pincode) || /^TEST OFFICE$/i.test(row.OfficeName)) continue;
    if (!pins.has(row.Pincode)) pins.set(row.Pincode, []);
    pins.get(row.Pincode).push(row);
  }

  const unknownStates = new Set();
  const out = [];
  for (const pin of [...pins.keys()].sort()) {
    const rows = pins.get(pin).map((row, order) => ({ ...row, order, place: placeOf(row.OfficeName) })).filter((row) => row.place);
    if (!rows.length) continue;
    const main = [...rows].sort((a, b) => rankOf(a) - rankOf(b) || a.order - b.order)[0];
    const state = stateOf.get(main.StateName.toUpperCase().replace(/^THE /, '').replace(/&/g, 'AND'));
    if (!state) { unknownStates.add(main.StateName); continue; }
    const district = titled(main.District.toUpperCase());
    const city = cityOf(state, main);
    // "Gudalur Bazaar", the market office of Gudalur, is in Gudalur
    // An office named for what it serves ("Industrial Estate") is in the district's town
    const town = city || (GENERIC.test(main.place) ? district.replace(/^The /, '') : main.place.replace(/\s+Baza+r$/i, ''));
    const seen = new Set([town.toLowerCase()]);
    const others = [];
    const add = (place) => { if (place && !seen.has(place.toLowerCase())) { seen.add(place.toLowerCase()); others.push(place); } };
    // The places that get post delivered first, then the others, then the district's own name
    rows.filter((row) => /^delivery$/i.test(row.Delivery)).forEach((row) => add(row.place));
    rows.forEach((row) => add(row.place));
    if (!city) add(district.replace(/^The /, ''));
    out.push([pin, state, district, town, others.join('|')].join('\t'));
  }
  if (unknownStates.size) throw new Error(`States not known to the shop: ${[...unknownStates].join(', ')}`);

  fs.writeFileSync(OUT, zlib.gzipSync(out.join('\n') + '\n', { level: 9 }));
  console.log(`${out.length} PIN codes written to ${path.relative(process.cwd(), OUT)} (${Math.round(fs.statSync(OUT).size / 1024)} KB)`);
}

if (require.main === module) {
  const file = process.argv[2];
  if (!file) {
    console.error('Usage: node scripts/pincodes.js path/to/pincode.csv');
    process.exit(1);
  }
  build(file);
}

module.exports = { placeOf, titled };
