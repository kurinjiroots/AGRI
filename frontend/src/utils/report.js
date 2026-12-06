// Downloading a list or a report as an Excel workbook or a PDF (utils/xlsx.js, utils/pdf.js, both
// loaded only when asked for). A report is
//   { title, subtitle, owner, filename, sections: [{ name, note, columns, rows, rowStyle }] }
// and each column { label, value(row), type, total }:
//   type   text (the default), money (paise: shown in rupees), number, percent (12.5 is 12.5%),
//          date (a day, or a stored time shown as its day) or datetime; days and times in India time
//   total  sum the column at the end (money and numbers)
//   excelOnly  in the Excel workbook only, left out of the PDF (keeps its pages readable)
// rowStyle(row) may make a row 'strong' (bold, a total) or a 'heading' (a section in a statement).

export const TYPES = ['text', 'money', 'number', 'date', 'datetime', 'percent'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const INDIA = 330 * 60000;
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const numbers = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });

// A stored time ('YYYY-MM-DD HH:MM:SS' in UTC, or ISO) or a day ('YYYY-MM-DD') as milliseconds
// whose UTC reading is the time in India
function indiaTime(value) {
  if (value instanceof Date) return value.getTime() + INDIA;
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return Date.parse(`${text}T00:00:00Z`);
  const iso = text.includes('T') ? text : text.replace(' ', 'T');
  const ms = Date.parse(/(Z|[+-]\d\d:?\d\d)$/i.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(ms) ? null : ms + INDIA;
}

const two = (n) => String(n).padStart(2, '0');
const dayText = (d) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;

// One cell of a column: `excel` its value in the workbook (a number for amounts, numbers and
// dates; text otherwise) and `shown` how it reads (the PDF)
export function cellOf(column, row) {
  const raw = column.value(row);
  if (raw === null || raw === undefined || raw === '' || (typeof raw === 'number' && Number.isNaN(raw))) return { excel: null, shown: '' };
  const type = column.type || 'text';
  if (type === 'money') {
    const amount = Number(raw) / 100 + 0; // + 0: no "-₹0.00"
    return { excel: Math.round(amount * 100) / 100, shown: rupees.format(amount) };
  }
  if (type === 'number') {
    const n = Number(raw) + 0;
    return Number.isFinite(n) ? { excel: n, shown: numbers.format(n) } : { excel: String(raw), shown: String(raw) };
  }
  if (type === 'percent') {
    const n = Number(raw);
    return { excel: Math.round(n * 1000) / 100000, shown: `${numbers.format(Math.round(n * 10) / 10)}%` };
  }
  if (type === 'date' || type === 'datetime') {
    const ms = indiaTime(raw);
    if (ms === null) return { excel: String(raw), shown: String(raw) };
    const when = new Date(ms);
    const serial = ms / 86400000 + 25569;
    if (type === 'date') return { excel: Math.floor(serial), shown: dayText(when) };
    return { excel: Math.round(serial * 86400) / 86400, shown: `${dayText(when)}, ${two(when.getUTCHours())}:${two(when.getUTCMinutes())}` };
  }
  const text = Array.isArray(raw) ? raw.filter(Boolean).join(', ') : String(raw);
  return { excel: text, shown: text };
}

// How a column's total reads, and its value
export function totalOf(column, rows) {
  const sum = rows.reduce((total, row) => total + (Number(cellOf(column, row).excel) || 0), 0);
  return cellOf({ ...column, value: () => (column.type === 'money' ? Math.round(sum * 100) : column.type === 'percent' ? sum * 100 : sum) }, {});
}

// "Downloaded 6 Dec 2026, 18:42" in India time
export function downloadedNote() {
  return `Downloaded ${cellOf({ type: 'datetime', value: () => new Date() }, {}).shown}`;
}

const fileName = (report, extension) => {
  const today = cellOf({ type: 'date', value: () => new Date() }, {}).excel;
  const day = new Date((today - 25569) * 86400000).toISOString().slice(0, 10);
  const base = (report.filename || report.title || 'report').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'report';
  // A report of dates of its own (accounts-2026-12-01-to-2026-12-06) is not given today's as well
  return /\d{4}-\d\d-\d\d/.test(base) ? `${base}.${extension}` : `${base}-${day}.${extension}`;
};

function save(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Builds the file in the browser and downloads it. format: 'xlsx' or 'pdf'.
export async function downloadReport(format, report) {
  if (format === 'pdf') {
    const { makePdf } = await import('./pdf.js');
    save(await makePdf(report), fileName(report, 'pdf'));
  } else {
    const { makeXlsx } = await import('./xlsx.js');
    save(await makeXlsx(report), fileName(report, 'xlsx'));
  }
}

// Every row of a list the server sends a page at a time (useServerTable's `load`), with the same
// search and filters, 100 at a time
export async function everyRow(load, params, most = 20000) {
  const rows = [];
  for (let page = 0; rows.length < most; page++) {
    const result = await load({ ...params, page, limit: 100 });
    // Asked past the end, the server answers with its last page again
    if (!Array.isArray(result) && result.page !== undefined && result.page < page) break;
    const got = Array.isArray(result) ? result : result.rows || [];
    rows.push(...got);
    if (Array.isArray(result) || !got.length || rows.length >= result.total) break;
  }
  return rows;
}
