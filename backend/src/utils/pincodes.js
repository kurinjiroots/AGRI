// Where a PIN code is: its state, district and town, and the other places its post offices serve,
// for the address forms to fill in. From India Post's All India Pincode Directory (data.gov.in,
// Government Open Data Licence - India), packed into pincodes.tsv.gz by scripts/pincodes.js; run
// that again with a newer copy of the list to bring it up to date.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

let lines = null;

// pincode -> its line of the file, read the first time a PIN code is asked about
function all() {
  if (!lines) {
    lines = new Map();
    const text = zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'pincodes.tsv.gz'))).toString('utf8');
    for (const line of text.split('\n')) if (line) lines.set(line.slice(0, 6), line);
  }
  return lines;
}

// { pincode, state, district, town, places: [the town first, then the other places] }, or null
// for a PIN code that is not on the list
function placeOf(pincode) {
  const line = /^\d{6}$/.test(String(pincode)) && all().get(String(pincode));
  if (!line) return null;
  const [pin, state, district, town, others] = line.split('\t');
  return { pincode: pin, state, district, town, places: [town, ...(others ? others.split('|') : [])] };
}

module.exports = { placeOf };
