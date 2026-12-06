// Excel workbooks (.xlsx) written in the browser, without a library: an .xlsx file is a zip of a
// few XML files. Each sheet is one table of a report (utils/report.js): its title and what it
// shows at the top, the column headings (frozen, with Excel's filter buttons), the rows with
// amounts, numbers and dates as real numbers Excel can add up, and a totals row whose sums follow
// the filters (SUBTOTAL).
import { cellOf, downloadedNote, TYPES } from './report.js';

const encoder = new TextEncoder();

// ---- zip ----

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// Compressed when the browser can (every current one), stored as is otherwise
async function deflateRaw(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// files: [{ name, text }] -> the zip's bytes
export async function zip(files) {
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = encoder.encode(file.text);
    const packed = await deflateRaw(data);
    const body = packed || data;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(8, packed ? 8 : 0, true);
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, body.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, body);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(10, packed ? 8 : 0, true);
    entry.setUint16(12, time, true);
    entry.setUint16(14, date, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, body.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + body.length;
  }
  const size = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

// ---- the workbook ----

const xml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // Characters XML does not allow
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); // eslint-disable-line no-control-regex

// A1-style column letters: 0 -> A, 26 -> AA
function letters(index) {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

// The cell formats: one per kind of value (TYPES order), plain and bold (bold also has a line
// above: totals), then the headings, the title, the line under it, and a section heading row
const NUMBER_FORMATS = { money: 164, date: 165, datetime: 166, percent: 167, text: 0, number: 0 };
const BOLD = TYPES.length;
const HEADER = TYPES.length * 2;
const TITLE = HEADER + 1;
const NOTE = HEADER + 2;
const SECTION = HEADER + 3;

function styles() {
  const xf = (type, font, border = 0, more = '') => `<xf numFmtId="${NUMBER_FORMATS[type]}" fontId="${font}" fillId="0" borderId="${border}" xfId="0"${NUMBER_FORMATS[type] ? ' applyNumberFormat="1"' : ''}${font ? ' applyFont="1"' : ''}${border ? ' applyBorder="1"' : ''}${more}`;
  const cells = [
    ...TYPES.map((type) => `${xf(type, 0)}/>`),
    ...TYPES.map((type) => `${xf(type, 1, 1)}/>`),
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>',
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
    '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
    '<xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>',
  ];
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4"><numFmt numFmtId="164" formatCode="&quot;₹&quot;#,##0.00;[Red]\\-&quot;₹&quot;#,##0.00"/><numFmt numFmtId="165" formatCode="d mmm yyyy"/><numFmt numFmtId="166" formatCode="d mmm yyyy h:mm"/><numFmt numFmtId="167" formatCode="0.0%"/></numFmts>
<fonts count="4"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="15"/><name val="Calibri"/><family val="2"/></font><font><sz val="10"/><color rgb="FF5F6B7A"/><name val="Calibri"/><family val="2"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9EDF4"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF4F6FA"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF8A94A6"/></top><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF8A94A6"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${cells.length}">${cells.join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
}

// Sheet names: at most 31 characters, none of []:*?/\ and each different
function sheetNames(sections) {
  const used = new Set();
  return sections.map((section, index) => {
    const base = (section.name || `Sheet ${index + 1}`).replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31) || `Sheet ${index + 1}`;
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
    used.add(name.toLowerCase());
    return name;
  });
}

function sheet(report, section) {
  const { columns } = section;
  const lines = [];
  const widths = columns.map((column) => Math.min(60, Math.max(8, String(column.label).length + 2)));
  const cell = (ref, value, type, style) => {
    if (value === null || value === undefined || value === '') return style ? `<c r="${ref}" s="${style}"/>` : '';
    if (type === 'text' || typeof value === 'string') return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
    return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
  };
  const row = (number, cells, height) => `<row r="${number}"${height ? ` ht="${height}" customHeight="1"` : ''}>${cells.join('')}</row>`;

  lines.push(row(1, [cell('A1', report.title + (section.name && section.name !== report.title && report.sections.length > 1 ? ` · ${section.name}` : ''), 'text', TITLE)], 22));
  const notes = [report.subtitle, section.note, downloadedNote()].filter(Boolean).join(' · ');
  lines.push(row(2, [cell('A2', notes, 'text', NOTE)]));
  const head = 4;
  lines.push(row(head, columns.map((column, i) => cell(`${letters(i)}${head}`, column.label, 'text', HEADER)), 20));

  let number = head;
  for (const item of section.rows) {
    number += 1;
    const look = section.rowStyle ? section.rowStyle(item) : null;
    lines.push(row(number, columns.map((column, i) => {
      const { excel, shown } = cellOf(column, item);
      if (shown) widths[i] = Math.min(60, Math.max(widths[i], String(shown).length + 2));
      const type = column.type || 'text';
      const style = look === 'heading' ? SECTION : TYPES.indexOf(type) + (look === 'strong' ? BOLD : 0);
      return cell(`${letters(i)}${number}`, excel, type, style);
    })));
  }
  const last = number;
  // Totals of the columns that have them, following Excel's filters
  if (section.rows.length && columns.some((column) => column.total)) {
    number += 1;
    lines.push(row(number, columns.map((column, i) => {
      const ref = `${letters(i)}${number}`;
      const type = column.type || 'text';
      if (i === 0 && !column.total) return cell(ref, 'Total', 'text', BOLD);
      if (!column.total) return `<c r="${ref}" s="${BOLD}"/>`;
      const sum = section.rows.reduce((total, item) => total + (Number(cellOf(column, item).excel) || 0), 0);
      return `<c r="${ref}" s="${TYPES.indexOf(type) + BOLD}"><f>SUBTOTAL(9,${letters(i)}${head + 1}:${letters(i)}${last})</f><v>${Math.round(sum * 1e6) / 1e6}</v></c>`;
    })));
  }
  const lastColumn = letters(Math.max(0, columns.length - 1));
  return {
    range: `$A$${head}:$${lastColumn}$${Math.max(last, head)}`,
    text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${head}" topLeftCell="A${head + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${widths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>
<sheetData>${lines.join('')}</sheetData>
${filtered(section) ? `<autoFilter ref="A${head}:${lastColumn}${last}"/>` : ''}
<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>
<pageSetup orientation="${columns.length > 6 ? 'landscape' : 'portrait'}" fitToHeight="0"/>
</worksheet>`,
  };
}

// report: { title, subtitle, sections: [{ name, note, columns, rows, rowStyle }] } -> a Blob
// Filter buttons on the header of a list; none on a statement, whose rows are headings and totals
const filtered = (section) => section.rows.length > 0 && !section.rowStyle;

export async function makeXlsx(report) {
  const names = sheetNames(report.sections);
  const sheets = report.sections.map((section) => sheet(report, section));
  // The filter buttons' ranges, as Excel itself names them
  const filters = sheets.map((s, i) => (filtered(report.sections[i]) ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xml(names[i].replace(/'/g, "''"))}'!${s.range}</definedName>` : '')).join('');
  const files = [
    { name: '[Content_Types].xml', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
    { name: '_rels/.rels', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
    { name: 'docProps/core.xml', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(report.title)}</dc:title><dc:creator>${xml(report.owner || '')}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</dcterms:created></cp:coreProperties>` },
    { name: 'xl/workbook.xml', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${names.map((name, i) => `<sheet name="${xml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${filters ? `<definedNames>${filters}</definedNames>` : ''}</workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', text: styles() },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, text: s.text })),
  ];
  return zip(files);
}
