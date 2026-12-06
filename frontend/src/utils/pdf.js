// PDF reports written in the browser, without a library: the report's tables (utils/report.js)
// laid out on A4 pages, upright or sideways as the columns need, with the headings again on each
// page, long text wrapped in its column, totals, and "Page 1 of 3". The text is real text (it can
// be searched and copied) in Roboto, embedded from the fonts the site already has, so the rupee
// sign shows; Roboto comes as a Latin part and an extended part (which has ₹), used as needed.
import latinRegular from '@fontsource/roboto/files/roboto-latin-400-normal.woff?url';
import extRegular from '@fontsource/roboto/files/roboto-latin-ext-400-normal.woff?url';
import latinBold from '@fontsource/roboto/files/roboto-latin-700-normal.woff?url';
import extBold from '@fontsource/roboto/files/roboto-latin-ext-700-normal.woff?url';
import { cellOf, downloadedNote, totalOf } from './report.js';

const encoder = new TextEncoder();

async function through(bytes, transform) {
  const stream = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
// zlib, as PDF's FlateDecode and WOFF fonts both use
const inflate = (bytes) => through(bytes, new DecompressionStream('deflate'));
const deflate = (bytes) => (typeof CompressionStream === 'undefined' ? null : through(bytes, new CompressionStream('deflate')));

// ---- fonts ----

// The character map of a TrueType font: code point -> glyph number
function readCmap(view) {
  const map = new Map();
  const count = view.getUint16(2);
  const tables = [];
  for (let i = 0; i < count; i++) tables.push({ platform: view.getUint16(4 + i * 8), encoding: view.getUint16(6 + i * 8), offset: view.getUint32(8 + i * 8) });
  const pick = tables.find((t) => t.platform === 3 && t.encoding === 10) || tables.find((t) => t.platform === 3 && t.encoding === 1) || tables.find((t) => t.platform === 0);
  if (!pick) return map;
  const at = pick.offset;
  const format = view.getUint16(at);
  if (format === 4) {
    const segments = view.getUint16(at + 6) / 2;
    const ends = at + 14;
    const starts = ends + segments * 2 + 2;
    const deltas = starts + segments * 2;
    const ranges = deltas + segments * 2;
    for (let s = 0; s < segments; s++) {
      const end = view.getUint16(ends + s * 2);
      const start = view.getUint16(starts + s * 2);
      const delta = view.getInt16(deltas + s * 2);
      const range = view.getUint16(ranges + s * 2);
      for (let code = start; code <= end && code !== 0xffff; code++) {
        let glyph;
        if (!range) glyph = (code + delta) & 0xffff;
        else {
          glyph = view.getUint16(ranges + s * 2 + range + (code - start) * 2);
          if (glyph) glyph = (glyph + delta) & 0xffff;
        }
        if (glyph) map.set(code, glyph);
      }
    }
  } else if (format === 12) {
    const groups = view.getUint32(at + 12);
    for (let g = 0; g < groups; g++) {
      const start = view.getUint32(at + 16 + g * 12);
      const end = view.getUint32(at + 20 + g * 12);
      const first = view.getUint32(at + 24 + g * 12);
      for (let code = start; code <= end; code++) map.set(code, first + code - start);
    }
  }
  return map;
}

// The tables PDF needs of a font (the layout tables for shaping are left out)
const LEFT_OUT = new Set(['GSUB', 'GPOS', 'GDEF', 'STAT', 'DSIG']);

class Font {
  constructor(name, flavor, tables) {
    this.name = name;
    this.flavor = flavor;
    this.tables = tables;
    const view = (tag) => new DataView(tables[tag].buffer, tables[tag].byteOffset, tables[tag].byteLength);
    const head = view('head');
    const hhea = view('hhea');
    const hmtx = view('hmtx');
    const scale = 1000 / head.getUint16(18);
    this.bbox = [36, 38, 40, 42].map((at) => Math.round(head.getInt16(at) * scale));
    this.ascent = Math.round(hhea.getInt16(4) * scale);
    this.descent = Math.round(hhea.getInt16(6) * scale);
    const os2 = tables['OS/2'] ? view('OS/2') : null;
    this.capHeight = os2 && os2.getUint16(0) >= 2 ? Math.round(os2.getInt16(88) * scale) : Math.round(this.ascent * 0.7);
    const metrics = hhea.getUint16(34);
    const glyphs = view('maxp').getUint16(4);
    this.widths = [];
    let last = 0;
    for (let g = 0; g < glyphs; g++) {
      if (g < metrics) last = hmtx.getUint16(g * 4);
      this.widths.push(Math.round(last * scale));
    }
    this.cmap = readCmap(view('cmap'));
    this.used = new Map(); // glyph -> the text it stands for (copying text out of the PDF)
  }

  static async load(name, url) {
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    const view = new DataView(bytes.buffer);
    if (view.getUint32(0) !== 0x774f4646) throw new Error('The report font could not be read');
    const tables = {};
    for (let i = 0; i < view.getUint16(12); i++) {
      const at = 44 + i * 20;
      const tag = String.fromCharCode(...bytes.subarray(at, at + 4));
      const offset = view.getUint32(at + 4);
      const packed = view.getUint32(at + 8);
      const size = view.getUint32(at + 12);
      const data = bytes.subarray(offset, offset + packed);
      tables[tag] = packed < size ? await inflate(data) : data.slice();
    }
    return new Font(name, view.getUint32(4), tables);
  }

  // The font as a TrueType file, to embed
  file() {
    const tags = Object.keys(this.tables).filter((tag) => !LEFT_OUT.has(tag)).sort();
    let size = 12 + tags.length * 16;
    const offsets = tags.map((tag) => {
      const at = size;
      size += (this.tables[tag].length + 3) & ~3;
      return at;
    });
    const out = new Uint8Array(size);
    const view = new DataView(out.buffer);
    const selector = Math.floor(Math.log2(tags.length));
    view.setUint32(0, this.flavor);
    view.setUint16(4, tags.length);
    view.setUint16(6, 2 ** selector * 16);
    view.setUint16(8, selector);
    view.setUint16(10, tags.length * 16 - 2 ** selector * 16);
    tags.forEach((tag, i) => {
      const data = this.tables[tag];
      out.set(data, offsets[i]);
      let sum = 0;
      for (let k = 0; k < ((data.length + 3) & ~3); k += 4) sum = (sum + view.getUint32(offsets[i] + k)) >>> 0;
      const at = 12 + i * 16;
      for (let k = 0; k < 4; k++) out[at + k] = tag.charCodeAt(k);
      view.setUint32(at + 4, sum);
      view.setUint32(at + 8, offsets[i]);
      view.setUint32(at + 12, data.length);
    });
    return out;
  }
}

let fontsLoading = null;
// [regular Latin, regular extended, bold Latin, bold extended]
const loadFonts = () => {
  fontsLoading ||= Promise.all([
    Font.load('Roboto-Regular', latinRegular), Font.load('Roboto-RegularExt', extRegular),
    Font.load('Roboto-Bold', latinBold), Font.load('Roboto-BoldExt', extBold),
  ]).catch((err) => { fontsLoading = null; throw err; });
  return fontsLoading;
};

// ---- text ----

class Type {
  constructor(fonts) {
    this.fonts = fonts;
    this.widthCache = new Map();
  }

  // The text in runs of one font each: [{ font, hex, width (at size 1) }]. A character neither
  // part of the font has (another script, say) shows as "?".
  runs(text, bold) {
    const family = bold ? [2, 3] : [0, 1];
    const runs = [];
    for (const char of String(text)) {
      const code = char.codePointAt(0);
      let index = family.find((i) => this.fonts[i].cmap.has(code));
      let shown = char;
      if (index === undefined) {
        if (/\s/.test(char)) { index = family[0]; shown = ' '; } else { index = family[0]; shown = '?'; }
      }
      const font = this.fonts[index];
      const glyph = font.cmap.get(shown.codePointAt(0)) || 0;
      font.used.set(glyph, shown);
      const last = runs[runs.length - 1];
      const hex = glyph.toString(16).padStart(4, '0');
      const width = font.widths[glyph] / 1000;
      if (last && last.font === index) {
        last.hex += hex;
        last.width += width;
      } else runs.push({ font: index, hex, width });
    }
    return runs;
  }

  width(text, bold) {
    const key = `${bold ? 1 : 0}${text}`;
    let width = this.widthCache.get(key);
    if (width === undefined) {
      width = 0;
      const family = bold ? [2, 3] : [0, 1];
      for (const char of String(text)) {
        const code = char.codePointAt(0);
        const font = this.fonts[family.find((i) => this.fonts[i].cmap.has(code)) ?? family[0]];
        width += font.widths[font.cmap.get(code) || font.cmap.get(63) || 0] / 1000;
      }
      if (this.widthCache.size < 50000) this.widthCache.set(key, width);
    }
    return width;
  }

  // The text in lines no wider than `max` at `size`: at spaces, or inside a word too long for a line
  wrap(text, max, size, bold, most = 12) {
    const lines = [];
    const fits = (line) => this.width(line, bold) * size <= max + 0.01;
    for (const paragraph of String(text).split(/\r?\n/)) {
      let line = '';
      for (const word of paragraph.split(/(\s+)/)) {
        if (!word) continue;
        const tried = line + word;
        if (fits(tried)) { line = tried; continue; }
        if (line.trim()) lines.push(line.trimEnd());
        line = /^\s+$/.test(word) ? '' : word;
        // A word longer than the line: cut it
        while (line && !fits(line)) {
          let cut = line.length - 1;
          while (cut > 1 && !fits(line.slice(0, cut))) cut--;
          lines.push(line.slice(0, cut));
          line = line.slice(cut);
        }
      }
      if (line.trim() || !lines.length) lines.push(line.trimEnd());
    }
    if (lines.length > most) {
      const kept = lines.slice(0, most);
      let end = `${kept[most - 1]}…`;
      while (end.length > 1 && !fits(end)) end = `${end.slice(0, -2)}…`;
      kept[most - 1] = end;
      return kept;
    }
    return lines;
  }
}

// ---- layout ----

const A4 = [595.28, 841.89];
const MARGIN = 36;
const PAD_X = 4;
const PAD_Y = 3.2;
const INK = [0.12, 0.15, 0.2];
const GREY = [0.42, 0.46, 0.53];
const RULE = [0.82, 0.85, 0.89];
const HEAD_FILL = [0.914, 0.929, 0.957];
const ZEBRA = [0.976, 0.98, 0.988];
const SECTION_FILL = [0.94, 0.95, 0.97];
const FIXED = new Set(['money', 'number', 'percent', 'date', 'datetime']);
const RIGHT = new Set(['money', 'number', 'percent']);

const n = (value) => (Math.round(value * 100) / 100).toString();
const rgb = (color) => color.map((c) => n(c)).join(' ');

// The widths of a table's columns across `width` at text `size`, or null if they do not fit.
// Amounts, numbers and dates keep their full width; text columns share what is left, from their
// longest word up to their longest text, and wrap.
function columnWidths(type, section, cells, totals, width, size) {
  const columns = section.columns.map((column, i) => {
    const fixed = FIXED.has(column.type);
    const words = String(column.label).split(/\s+/);
    const headWord = Math.max(...words.map((word) => type.width(word, true))) * size;
    const headLine = type.width(column.label, true) * size;
    let longest = totals[i] ? type.width(totals[i], true) * size : 0;
    let word = 0;
    for (const row of cells) {
      const text = row[i];
      if (!text) continue;
      const w = type.width(text, false) * size;
      if (w > longest) longest = w;
      if (!fixed && w > word) for (const part of text.split(/\s+/)) word = Math.max(word, type.width(part, false) * size);
    }
    if (fixed) return { fixed, need: Math.max(longest, headWord) + PAD_X * 2 };
    const natural = Math.min(Math.max(longest, headLine), 240) + PAD_X * 2;
    const least = Math.max(Math.min(Math.max(word, headWord), 110), 26) + PAD_X * 2;
    return { fixed, natural: Math.max(natural, least), least };
  });
  const fixedSum = columns.reduce((sum, c) => sum + (c.fixed ? c.need : 0), 0);
  const leastSum = columns.reduce((sum, c) => sum + (c.fixed ? 0 : c.least), 0);
  const naturalSum = columns.reduce((sum, c) => sum + (c.fixed ? 0 : c.natural), 0);
  if (fixedSum + leastSum > width) return null;
  const free = width - fixedSum;
  const texts = columns.filter((c) => !c.fixed);
  let widths;
  if (naturalSum <= free) {
    // Room to spare: spread it over the text columns (over all of them if there are none)
    const spare = free - naturalSum;
    const base = texts.length ? naturalSum : fixedSum;
    widths = columns.map((c) => (c.fixed ? c.need + (texts.length ? 0 : spare * (c.need / base)) : c.natural + spare * (c.natural / base)));
  } else {
    const stretch = naturalSum - leastSum;
    widths = columns.map((c) => (c.fixed ? c.need : c.least + (free - leastSum) * (stretch ? (c.natural - c.least) / stretch : 1 / texts.length)));
  }
  return { widths, comfortable: fixedSum + naturalSum * 0.7 <= width };
}

// Upright if every table sits well on an upright page at the usual size; sideways otherwise. The
// text gets smaller only when a table does not fit even sideways.
function plan(type, sections) {
  const prepared = sections.map((section) => {
    const cells = section.rows.map((row) => section.columns.map((column) => cellOf(column, row).shown));
    const hasTotals = section.rows.length && section.columns.some((c) => c.total);
    const totals = hasTotals ? section.columns.map((column, i) => (column.total ? totalOf(column, section.rows).shown : i === 0 ? 'Total' : '')) : null;
    return { section, cells, totals };
  });
  const portrait = A4[0] - MARGIN * 2;
  const landscape = A4[1] - MARGIN * 2;
  const upright = prepared.every(({ section, cells, totals }) => {
    if (section.columns.length > 7) return false;
    const fit = columnWidths(type, section, cells, totals || [], portrait, 8.5);
    return fit && fit.comfortable;
  });
  const width = upright ? portrait : landscape;
  return {
    size: upright ? A4 : [A4[1], A4[0]],
    tables: prepared.map((table) => {
      for (const size of [8.5, 8, 7.5, 7, 6.5, 6]) {
        const fit = columnWidths(type, table.section, table.cells, table.totals || [], width, size);
        if (fit) return { ...table, size, widths: fit.widths };
      }
      // Still too wide: equal shares
      return { ...table, size: 6, widths: table.section.columns.map(() => width / table.section.columns.length) };
    }),
  };
}

// ---- the document ----

export async function makePdf(report) {
  const fonts = await loadFonts();
  fonts.forEach((font) => font.used.clear());
  const type = new Type(fonts);
  // Columns marked `excelOnly` (details for working with the figures) are left out of the PDF
  const sections = report.sections.map((section) => ({ ...section, columns: section.columns.filter((column) => !column.excelOnly) }));
  const { size: [pageWidth, pageHeight], tables } = plan(type, sections);
  const accent = report.accent || [15, 118, 110];
  const accentColor = accent.map((c) => c / 255);
  const pages = [];
  let ops;
  let y;
  const bottom = MARGIN + 14;

  const text = (value, x, baseline, size, { bold = false, color = INK, align = 'left', width = 0 } = {}) => {
    if (value === '' || value === null || value === undefined) return;
    const shown = String(value);
    const start = align === 'right' ? x + width - type.width(shown, bold) * size : x;
    const runs = type.runs(shown, bold);
    ops.push(`${rgb(color)} rg BT ${n(start)} ${n(baseline)} Td ${runs.map((run) => `/F${run.font} ${n(size)} Tf <${run.hex}> Tj`).join(' ')} ET`);
  };
  const box = (x, top, w, h, color) => ops.push(`${rgb(color)} rg ${n(x)} ${n(top - h)} ${n(w)} ${n(h)} re f`);
  const rule = (x1, x2, at, color = RULE, weight = 0.5) => ops.push(`${rgb(color)} RG ${n(weight)} w ${n(x1)} ${n(at)} m ${n(x2)} ${n(at)} l S`);

  const newPage = () => {
    ops = [];
    pages.push(ops);
    y = pageHeight - MARGIN;
    if (pages.length === 1) {
      text(report.owner || '', MARGIN, y - 9, 9, { bold: true, color: accentColor });
      y -= 13;
      for (const line of type.wrap(report.title, pageWidth - MARGIN * 2, 17, true, 3)) {
        text(line, MARGIN, y - 15, 17, { bold: true });
        y -= 21;
      }
      const note = [report.subtitle, downloadedNote()].filter(Boolean).join(' · ');
      for (const line of type.wrap(note, pageWidth - MARGIN * 2, 8.5, false, 4)) {
        text(line, MARGIN, y - 9, 8.5, { color: GREY });
        y -= 11.5;
      }
      y -= 10;
    } else {
      text(`${report.owner ? `${report.owner} · ` : ''}${report.title}`, MARGIN, y - 8, 8, { color: GREY });
      y -= 18;
    }
  };

  newPage();
  for (const [index, table] of tables.entries()) {
    const { section, cells, totals, widths, size } = table;
    const lineHeight = size * 1.3;
    const x = widths.reduce((list, w) => [...list, list[list.length - 1] + w], [MARGIN]);
    const tableWidth = widths.reduce((sum, w) => sum + w, 0);
    const right = MARGIN + tableWidth;
    const align = (i) => (RIGHT.has(section.columns[i].type) ? 'right' : 'left');
    // Amounts, numbers and dates stay on one line (their column is wide enough); headings and text wrap
    const lines = (row, bold, all = false) => row.map((value, i) => (!all && FIXED.has(section.columns[i].type) ? [value] : type.wrap(value, widths[i] - PAD_X * 2, size, bold)));
    const heightOf = (wrapped) => Math.max(1, ...wrapped.map((l) => l.length)) * lineHeight + PAD_Y * 2;
    const drawRow = (wrapped, top, { bold = false, color = INK } = {}) => {
      wrapped.forEach((cellLines, i) => cellLines.forEach((line, k) => {
        text(line, x[i] + PAD_X, top - PAD_Y - size * 0.92 - k * lineHeight, size, { bold, color, align: align(i), width: widths[i] - PAD_X * 2 });
      }));
    };
    const header = lines(section.columns.map((c) => c.label), true, true);
    const headerHeight = heightOf(header);
    const drawHeader = () => {
      box(MARGIN, y, tableWidth, headerHeight, HEAD_FILL);
      drawRow(header, y, { bold: true });
      rule(MARGIN, right, y - headerHeight, accentColor, 0.8);
      y -= headerHeight;
    };

    // A section's own heading, when the report has several
    const named = report.sections.length > 1 && section.name;
    const firstRow = cells.length ? heightOf(lines(cells[0], false)) : lineHeight + PAD_Y * 2;
    if (y - ((named ? 22 : 0) + headerHeight + firstRow) < bottom) newPage();
    else if (index > 0) y -= 6;
    if (named) {
      text(section.name, MARGIN, y - 11, 11.5, { bold: true });
      y -= 16;
      if (section.note) {
        text(section.note, MARGIN, y - 8, 8, { color: GREY });
        y -= 12;
      }
      y -= 2;
    }
    drawHeader();
    if (!cells.length) {
      text('Nothing to show.', MARGIN + PAD_X, y - PAD_Y - size * 0.92, size, { color: GREY });
      y -= lineHeight + PAD_Y * 2;
    }
    cells.forEach((row, r) => {
      const look = section.rowStyle ? section.rowStyle(section.rows[r]) : null;
      const bold = look === 'strong' || look === 'heading';
      const wrapped = lines(row, bold);
      const height = heightOf(wrapped);
      if (y - height < bottom) {
        newPage();
        drawHeader();
      }
      if (look === 'heading') box(MARGIN, y, tableWidth, height, SECTION_FILL);
      else if (r % 2 === 1) box(MARGIN, y, tableWidth, height, ZEBRA);
      if (look === 'strong') rule(MARGIN, right, y, GREY, 0.6);
      drawRow(wrapped, y, { bold });
      y -= height;
    });
    if (totals) {
      const wrapped = lines(totals, true);
      const height = heightOf(wrapped);
      if (y - height < bottom) {
        newPage();
        drawHeader();
      }
      rule(MARGIN, right, y, INK, 0.8);
      drawRow(wrapped, y, { bold: true });
      y -= height;
    }
    rule(MARGIN, right, y, RULE, 0.5);
    y -= 14;
  }

  // Footers, now that the number of pages is known
  pages.forEach((page, i) => {
    ops = page;
    rule(MARGIN, pageWidth - MARGIN, MARGIN + 4, RULE, 0.5);
    text([report.owner, report.title].filter(Boolean).join(' · '), MARGIN, MARGIN - 6, 7.5, { color: GREY });
    text(`Page ${i + 1} of ${pages.length}`, MARGIN, MARGIN - 6, 7.5, { color: GREY, align: 'right', width: pageWidth - MARGIN * 2 });
  });

  return write(report, fonts, pages, pageWidth, pageHeight);
}

// ---- the file ----

const hexText = (value) => {
  let hex = 'FEFF';
  for (const char of String(value)) {
    const code = char.codePointAt(0);
    if (code > 0xffff) {
      const v = code - 0x10000;
      hex += ((v >> 10) + 0xd800).toString(16).padStart(4, '0') + ((v & 0x3ff) + 0xdc00).toString(16).padStart(4, '0');
    } else hex += code.toString(16).padStart(4, '0');
  }
  return `<${hex.toUpperCase()}>`;
};

async function write(report, fonts, pages, pageWidth, pageHeight) {
  const objects = [];
  const add = (body) => { objects.push(body); return objects.length; };
  const stream = async (bytes, dict = '') => {
    const packed = await deflate(bytes);
    const data = packed || bytes;
    return [encoder.encode(`<< /Length ${data.length}${packed ? ' /Filter /FlateDecode' : ''}${dict ? ` ${dict}` : ''} >>\nstream\n`), data, encoder.encode('\nendstream')];
  };

  const catalog = add('<< /Type /Catalog /Pages 2 0 R >>');
  add(null); // the page tree, once the pages are known

  // The fonts used, each embedded with its widths and a map back to the text
  const fontRefs = {};
  for (const [index, font] of fonts.entries()) {
    if (!font.used.size) continue;
    const file = font.file();
    const fileRef = add(await stream(file, `/Length1 ${file.length}`));
    const descriptor = add(`<< /Type /FontDescriptor /FontName /${font.name} /Flags 32 /FontBBox [${font.bbox.join(' ')}] /ItalicAngle 0 /Ascent ${font.ascent} /Descent ${font.descent} /CapHeight ${font.capHeight} /StemV ${index >= 2 ? 140 : 80} /FontFile2 ${fileRef} 0 R >>`);
    const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${font.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${descriptor} 0 R /W [0 [${font.widths.join(' ')}]] /CIDToGIDMap /Identity >>`);
    const entries = [...font.used].map(([glyph, char]) => `<${glyph.toString(16).padStart(4, '0')}> ${hexText(char).replace('FEFF', '')}`);
    const blocks = [];
    for (let i = 0; i < entries.length; i += 100) blocks.push(`${entries.slice(i, i + 100).length} beginbfchar\n${entries.slice(i, i + 100).join('\n')}\nendbfchar`);
    const cmap = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${blocks.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
    const toUnicode = add(await stream(encoder.encode(cmap)));
    fontRefs[index] = add(`<< /Type /Font /Subtype /Type0 /BaseFont /${font.name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${toUnicode} 0 R >>`);
  }
  const resources = `<< /Font << ${Object.entries(fontRefs).map(([index, ref]) => `/F${index} ${ref} 0 R`).join(' ')} >> >>`;

  const kids = [];
  for (const page of pages) {
    const content = add(await stream(encoder.encode(page.join('\n'))));
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(pageWidth)} ${n(pageHeight)}] /Resources ${resources} /Contents ${content} 0 R >>`));
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;

  const now = new Date(Date.now() + 330 * 60000).toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const info = add(`<< /Title ${hexText(report.title)} /Author ${hexText(report.owner || '')} /Producer (Kurinji Roots) /CreationDate (D:${now}+05'30') >>`);

  // Header, the objects, and the table of where each starts
  const parts = [encoder.encode('%PDF-1.7\n'), new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])];
  let offset = parts.reduce((sum, part) => sum + part.length, 0);
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(offset);
    const pieces = [encoder.encode(`${i + 1} 0 obj\n`), ...(Array.isArray(body) ? body : [encoder.encode(body)]), encoder.encode('\nendobj\n')];
    for (const piece of pieces) {
      parts.push(piece);
      offset += piece.length;
    }
  });
  const table = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  parts.push(encoder.encode(`${table}trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${offset}\n%%EOF\n`));
  return new Blob(parts, { type: 'application/pdf' });
}
