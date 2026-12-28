// The look of the store's emails: the shop's colour and logo at the top, the message, and the
// shop's contact details at the bottom. Each part gives both versions of itself, HTML and plain
// text, so every email has both. Inline styles and tables only, as email programs need.
const { URLS } = require('../config/sites');

const COLOURS = {
  hills: { primary: '#5b3d8f', soft: '#f4f0fa', accent: '#d9a441' },
  agro: { primary: '#0f766e', soft: '#eef8f6', accent: '#84cc16' },
};

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Text with its line breaks kept
const escLines = (value) => esc(value).replace(/\r?\n/g, '<br>');

// ---- The parts of a message: each is { html, text } ----

const heading = (value) => ({ html: `<h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:#1f2430">${esc(value)}</h1>`, text: `${value}\n${'='.repeat(Math.min(String(value).length, 60))}` });
const para = (value) => ({ html: `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#374151">${escLines(value)}</p>`, text: String(value) });
const small = (value) => ({ html: `<p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#6b7280">${escLines(value)}</p>`, text: String(value) });

function button(label, url, colour) {
  return {
    html: `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px"><tr><td style="border-radius:10px;background:${colour}"><a href="${esc(url)}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:10px">${esc(label)}</a></td></tr></table>`,
    text: `${label}: ${url}`,
  };
}

// A highlighted line, e.g. a discount code or a tracking number
function box(label, value, colours) {
  return {
    html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 18px"><tr><td style="padding:14px 16px;border-radius:10px;background:${colours.soft};border:1px dashed ${colours.primary}">`
      + `<div style="font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:.06em">${esc(label)}</div>`
      + `<div style="font-size:20px;font-weight:bold;color:${colours.primary};letter-spacing:.04em;margin-top:2px">${esc(value)}</div></td></tr></table>`,
    text: `${label}: ${value}`,
  };
}

// A product's photo at the start of its row, 64 px wide; an empty tile of the same size for a
// product without one, so the names stay in line
const PHOTO = 64;
const photoCell = (image, alt) => `<td width="${PHOTO + 12}" valign="top" style="width:${PHOTO + 12}px;padding:9px 12px 9px 0;border-bottom:1px solid #eef0f3">`
  + (image
    ? `<img src="${esc(image)}" width="${PHOTO}" alt="${esc(alt)}" style="display:block;width:${PHOTO}px;max-width:${PHOTO}px;height:auto;border:0;border-radius:8px;background:#f3f4f7;font-size:10px;color:#9ca3af">`
    : `<div style="width:${PHOTO}px;height:${Math.round(PHOTO * 0.75)}px;border-radius:8px;background:#f3f4f7"></div>`)
  + '</td>';

// Rows of [left, right], e.g. the items of an order; `strong` rows (totals) in bold. Rows with an
// `image` key (a full https address, or null when there is none) start with the product's photo.
function rows(list, { title = '', colour = COLOURS.agro.primary } = {}) {
  const pictures = list.some((row) => 'image' in row);
  // `url`: the right-hand words are a link there (in `colour`)
  const right = (row) => (row.url ? `<a href="${esc(row.url)}" style="color:${colour};font-weight:bold;text-decoration:none">${esc(row.right)}</a>` : esc(row.right || ''));
  const cells = list.map(({ left, sub = '', strong = false, image = null, ...row }) => `<tr>`
    + (pictures ? photoCell(image, left) : '')
    + `<td valign="${pictures ? 'top' : 'middle'}" style="padding:9px 0;border-bottom:1px solid #eef0f3;font-size:14px;color:#1f2430;${strong ? 'font-weight:bold;' : ''}">${esc(left)}${sub ? `<div style="font-size:12px;color:#6b7280;margin-top:2px">${esc(sub)}</div>` : ''}</td>`
    + `<td align="right" valign="${pictures ? 'top' : 'middle'}" style="padding:9px 0 9px 12px;border-bottom:1px solid #eef0f3;font-size:14px;color:#1f2430;white-space:nowrap;${strong ? 'font-weight:bold;' : ''}">${right(row)}</td></tr>`).join('');
  return {
    html: `${title ? `<div style="margin:6px 0 4px;font-size:13px;font-weight:bold;color:#6b7280;text-transform:uppercase;letter-spacing:.05em">${esc(title)}</div>` : ''}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px">${cells}</table>`,
    text: `${title ? `${title}\n` : ''}${list.map(({ left, sub, right: words, url }) => `- ${left}${sub ? ` (${sub})` : ''}${words ? `: ${words}` : ''}${url ? ` ${url}` : ''}`).join('\n')}`,
  };
}

// A few lines under a small title, e.g. an address
const block = (title, lines) => ({
  html: `<div style="margin:0 0 16px"><div style="font-size:13px;font-weight:bold;color:#6b7280;text-transform:uppercase;letter-spacing:.05em;margin-bottom:4px">${esc(title)}</div>`
    + `<div style="font-size:14px;line-height:1.6;color:#1f2430">${lines.filter(Boolean).map(esc).join('<br>')}</div></div>`,
  text: `${title}\n${lines.filter(Boolean).join('\n')}`,
});

// The whole email for one shop. `parts` are the pieces above; `footer` extra lines at the bottom
// (an unsubscribe link for offers). Answers { html, text }.
function render({ store, shop, preheader = '', parts, contact = {}, footer = [] }) {
  const colours = COLOURS[store] || COLOURS.agro;
  const site = URLS[store] || URLS.agro;
  const reach = [contact.email, contact.phone].filter(Boolean);
  const footHtml = [
    `<strong style="color:#374151">${esc(shop)}</strong> · <a href="${esc(site)}" style="color:${colours.primary}">${esc(site.replace(/^https?:\/\//, ''))}</a>`,
    ...(reach.length ? [`Questions? ${reach.map(esc).join(' · ')}`] : []),
    ...footer.map((line) => (line.url ? `${esc(line.text)} <a href="${esc(line.url)}" style="color:${colours.primary}">${esc(line.link)}</a>` : esc(line.text))),
  ].join('<br>');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(shop)}</title></head>`
    + `<body style="margin:0;padding:0;background:#f3f4f7;font-family:Arial,Helvetica,sans-serif">`
    + `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f7;padding:24px 10px"><tr><td align="center">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e6e8ee">`
    // The shop's full logo (frontend/public/<shop>/email-logo.png, 1200 × 229 on the shop's colour,
    // made by brand/source/build.js), narrower on a small phone; its name instead while pictures are off
    + `<tr><td align="center" style="background:${colours.primary};padding:22px 26px">`
    + `<img src="${esc(site)}/email-logo.png" width="400" height="76" alt="${esc(shop)}" style="display:block;margin:0 auto;width:400px;max-width:100%;height:auto;border:0;color:#ffffff;font-size:20px;font-weight:bold;letter-spacing:.02em"></td></tr>`
    + `<tr><td style="height:4px;background:${colours.accent};font-size:0;line-height:0">&nbsp;</td></tr>`
    + `<tr><td style="padding:28px 26px 12px">${parts.map((p) => p.html).join('')}</td></tr>`
    + `<tr><td style="padding:16px 26px 22px;background:#fafafc;border-top:1px solid #eef0f3;font-size:12px;line-height:1.7;color:#6b7280">${footHtml}</td></tr>`
    + `</table></td></tr></table></body></html>`;
  const text = [
    ...parts.map((p) => p.text),
    '--',
    `${shop} · ${site}`,
    ...(reach.length ? [`Questions? ${reach.join(' · ')}`] : []),
    ...footer.map((line) => (line.url ? `${line.text} ${line.url}` : line.text)),
  ].join('\n\n');
  return { html, text };
}

module.exports = { COLOURS, render, heading, para, small, button, box, rows, block, esc };
