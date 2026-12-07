// The bulk enquiries of the shop being managed (req.store): the list, and where each one stands
const Enquiry = require('../../models/enquiryModel');
const { text } = require('../../utils/helpers');
const { readList } = require('../../utils/listQuery');

const NOTE_MAX = 1000;

// ?status=new|contacted|closed, or everything; ?q searches them, and with ?page (and ?limit) the
// answer is one page: { rows, total, all, page, limit }
exports.list = async (req, res) => {
  const status = Enquiry.STATUSES.includes(req.query.status) ? req.query.status : null;
  res.json(await Enquiry.search(status, req.store, readList(req.query)));
};

// { status?, note? }
exports.update = async (req, res) => {
  const id = Number(req.params.id);
  if (!await Enquiry.find(id, req.store)) return res.status(404).json({ error: 'Enquiry not found' });
  const body = req.body || {};
  const changes = {};
  if (body.status !== undefined) {
    if (!Enquiry.STATUSES.includes(body.status)) return res.status(422).json({ error: 'Unknown status' });
    changes.status = body.status;
  }
  if (body.note !== undefined) {
    const note = text(body.note, NOTE_MAX + 1);
    if (note.length > NOTE_MAX) return res.status(422).json({ error: `Keep the note under ${NOTE_MAX} characters`, errors: { note: `Keep it under ${NOTE_MAX} characters` } });
    changes.note = note;
  }
  res.json(await Enquiry.update(id, req.store, changes));
};

exports.remove = async (req, res) => {
  if (!await Enquiry.remove(Number(req.params.id), req.store)) return res.status(404).json({ error: 'Enquiry not found' });
  res.json({ ok: true });
};
