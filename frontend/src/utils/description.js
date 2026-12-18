// A product description as typed in the product form, read for its few marks of formatting (the
// way text written with ChatGPT and the like comes): "### " starts a heading, a line starting
// with "- " (or "* ", "• ") is a bullet point and "1. " a numbered one, **words** are bold and
// *words* in italics. Everything else is plain lines, kept line for line as typed.
// The backend reads it the same way, for search engines and Google (backend/src/utils/description.js).

// The text of a line, in runs: { text, bold, italic }. A [link](address) keeps only its words, and
// `code` its text: descriptions do not link out.
const INLINE = /(\*\*|__)(?=\S)([\s\S]*?\S)\1|\*(?=[^\s*])([^*]*?[^\s*])\*|`([^`]+)`|\[([^\]]+)\]\([^)\s]*\)/g;
export function inlineRuns(text, bold = false) {
  const runs = [];
  const plain = (t) => { if (t) runs.push({ text: t, bold, italic: false }); };
  let at = 0;
  for (const m of String(text).matchAll(INLINE)) {
    plain(text.slice(at, m.index));
    if (m[2] !== undefined) runs.push(...inlineRuns(m[2], true));
    else if (m[3] !== undefined) runs.push({ text: m[3], bold, italic: true });
    else plain(m[4] ?? m[5]);
    at = m.index + m[0].length;
  }
  plain(text.slice(at));
  return runs;
}

const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const BULLET = /^\s*[-*+•]\s+(.*)$/;
const NUMBERED = /^\s*(\d{1,3})[.)]\s+(.*)$/;

// Its blocks, in order: { type: 'heading', runs } | { type: 'list', ordered, start, items: [runs] }
// | { type: 'lines', lines: [runs] } (a paragraph: lines typed one under another) | { type: 'rule' }
export function descriptionBlocks(text) {
  const blocks = [];
  let open = null; // the paragraph or list the next line may join
  for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) { open = null; continue; }
    let m;
    if ((m = line.match(HEADING))) { blocks.push({ type: 'heading', runs: inlineRuns(m[2]) }); open = null; continue; }
    if (RULE.test(line)) { blocks.push({ type: 'rule' }); open = null; continue; }
    const bullet = line.match(BULLET);
    const numbered = !bullet && line.match(NUMBERED);
    if (bullet || numbered) {
      const ordered = !!numbered;
      if (!(open && open.type === 'list' && open.ordered === ordered)) {
        open = { type: 'list', ordered, start: ordered ? Number(numbered[1]) : 1, items: [] };
        blocks.push(open);
      }
      open.items.push(inlineRuns((bullet || numbered)[bullet ? 1 : 2].trim()));
      continue;
    }
    if (!(open && open.type === 'lines')) { open = { type: 'lines', lines: [] }; blocks.push(open); }
    open.lines.push(inlineRuns(line.trim()));
  }
  return blocks.filter((b) => b.type === 'rule' || (b.runs || b.items || b.lines).length);
}

// The description as plain sentences, its marks taken out: what search engines and Google are
// given. A heading, a bullet point or a line that ends without a stop gets one, so they do not run
// together ("Fungicide. Bayer XIVANA SMART is…").
const words = (runs) => runs.map((r) => r.text).join('').replace(/\s+/g, ' ').trim();
const stopped = (t) => (!t || /[.!?:;,…]$/.test(t) ? t : `${t}.`);
export function plainDescription(text) {
  const parts = [];
  for (const block of descriptionBlocks(text)) {
    if (block.type === 'heading') parts.push(stopped(words(block.runs)));
    else if (block.type === 'list') parts.push(...block.items.map((item) => stopped(words(item))));
    else if (block.type === 'lines') parts.push(...block.lines.map((line) => stopped(words(line))));
  }
  return parts.filter(Boolean).join(' ');
}
