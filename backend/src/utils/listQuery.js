// Search, filters and pages for the lists in the admin and seller panels. The panels send
// what is typed in a list's search box (?q=), its filters, and which page they want
// (?page=0&limit=10); the database does the searching, so a list never has to be loaded whole.
const { containing } = require('./helpers');

const MAX_LIMIT = 100;

// ?q, ?page and ?limit of a list request. `paged` is false for callers that want the whole
// (filtered) list as before, as a plain array.
function readList(query = {}) {
  const q = String(query.q ?? '').trim().slice(0, 100);
  const paged = query.page !== undefined;
  const limit = Math.min(MAX_LIMIT, Math.max(1, Math.floor(Number(query.limit)) || 10));
  const page = Math.max(0, Math.floor(Number(query.page)) || 0);
  return { q, paged, page, limit };
}

// The words of a search: every one of them has to be found
const wordsOf = (q) => String(q || '').trim().split(/\s+/).filter(Boolean).slice(0, 8);

// A search as a MongoDB condition: each word has to be found in one of `fields` (anywhere in
// it, ignoring case), or meet one of the conditions `more(word)` adds for it (for things kept
// elsewhere, such as a customer's name on their support requests). {} when nothing is typed.
async function matchWords(q, fields, more) {
  const words = wordsOf(q);
  if (!words.length) return {};
  const each = await Promise.all(words.map(async (word) => ({
    $or: [...fields.map((field) => ({ [field]: containing(word) })), ...(more ? await more(word) : [])],
  })));
  return { $and: each };
}

// A typed number as an id or an amount: "385" finds #385 and anything costing ₹385
const numberOf = (word) => (/^\d+(\.\d{1,2})?$/.test(word) ? Number(word) : null);

// All of the conditions together (the empty ones left out)
const allOf = (...conditions) => {
  const parts = conditions.filter((c) => c && Object.keys(c).length);
  if (!parts.length) return {};
  return parts.length === 1 ? parts[0] : { $and: parts };
};

// One page of a collection's rows: { rows, total, all, page, limit }.
//   scope   which rows the list is about at all (one shop's, say): `all` counts them
//   where   what the search and filters leave of them: `total` counts those
//   sort    the order; `rank` (an aggregation expression) puts some first, e.g. those waiting
//   project the fields to leave out, as { field: 0 }
//   shape   turns the rows of the page into what is sent (adds names, figures, ...)
// Without paging (`list.paged` false) the rows that match, up to `cap`, as a plain array.
async function pageOf(collection, { scope = {}, where = {}, sort = { id: -1 }, rank, project = {}, list, cap = 1000, shape }) {
  const match = allOf(scope, where);
  const steps = (skip, limit) => [
    { $match: match },
    ...(rank ? [{ $addFields: { _rank: rank } }, { $sort: { _rank: 1, ...sort } }] : [{ $sort: sort }]),
    { $skip: skip }, { $limit: limit },
    { $project: { _id: 0, ...(rank ? { _rank: 0 } : {}), ...project } },
  ];
  const finish = async (rows) => (shape ? shape(rows) : rows);

  if (!list.paged) return finish(await collection.aggregate(steps(0, cap)).toArray());

  const [total, all] = await Promise.all([
    collection.countDocuments(match),
    Object.keys(where).length ? collection.countDocuments(scope) : null,
  ]);
  // Past the end (the last rows were just deleted, say): the last page there is
  const page = Math.min(list.page, Math.max(0, Math.ceil(total / list.limit) - 1));
  const rows = total ? await collection.aggregate(steps(page * list.limit, list.limit)).toArray() : [];
  return { rows: await finish(rows), total, all: all ?? total, page, limit: list.limit };
}

// The same for rows already worked out in code (when what is filtered on is not stored)
function pageOfRows(rows, list) {
  if (!list.paged) return rows;
  const page = Math.min(list.page, Math.max(0, Math.ceil(rows.length / list.limit) - 1));
  return { rows: rows.slice(page * list.limit, (page + 1) * list.limit), total: rows.length, page, limit: list.limit };
}

module.exports = { readList, wordsOf, matchWords, numberOf, allOf, pageOf, pageOfRows };
