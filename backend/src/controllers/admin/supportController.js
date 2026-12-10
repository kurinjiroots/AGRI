const Support = require('../../models/supportModel');
const { text } = require('../../utils/helpers');
const { readList } = require('../../utils/listQuery');
const { adminMay } = require('../../middleware/auth');

// The request :id, when this login may open it (a shop's own login: its shop's only), else null
const ticketFor = async (req) => {
  const ticket = await Support.findForAdmin(Number(req.params.id));
  return adminMay(req, ticket) ? ticket : null;
};

const MESSAGE_MAX = 2000;

// The requests of the shop being managed (req.store). ?status=open|answered|closed, or everything;
// ?q searches them, and with ?page (and ?limit) the answer is one page: { rows, total, all, page, limit }.
exports.list = async (req, res) => {
  const status = Support.STATUSES.includes(req.query.status) ? req.query.status : null;
  res.json(await Support.search(status, req.store, readList(req.query)));
};

exports.show = async (req, res) => {
  const ticket = await ticketFor(req);
  if (!ticket) return res.status(404).json({ error: 'Request not found' });
  res.json(ticket);
};

exports.reply = async (req, res) => {
  const ticket = await ticketFor(req);
  if (!ticket) return res.status(404).json({ error: 'Request not found' });
  const message = text((req.body || {}).body, MESSAGE_MAX + 1);
  if (message.length < 2) return res.status(422).json({ error: 'Write a reply first' });
  if (message.length > MESSAGE_MAX) return res.status(422).json({ error: `Keep the reply under ${MESSAGE_MAX} characters` });
  await Support.addMessage(ticket.id, 'admin', message);
  res.json(await Support.findForAdmin(ticket.id));
};

// Close a request, or put it back in the queue
exports.setStatus = async (req, res) => {
  const ticket = await ticketFor(req);
  if (!ticket) return res.status(404).json({ error: 'Request not found' });
  const status = (req.body || {}).status;
  if (!Support.STATUSES.includes(status)) return res.status(422).json({ error: 'Unknown status' });
  await Support.setStatus(ticket.id, status);
  res.json(await Support.findForAdmin(ticket.id));
};
