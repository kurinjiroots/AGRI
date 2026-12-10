const bcrypt = require('bcryptjs');
const Admin = require('../../models/adminModel');
const { text } = require('../../utils/helpers');

// Who is signed in: `stores`, the shops this login works on; `main`, whether it is the main login
const shown = (admin) => ({ email: admin.email, stores: Admin.shopsOf(admin), main: Admin.isMain(admin) });

exports.login = async (req, res) => {
  const body = req.body || {};
  const admin = await Admin.findByEmail(text(body.email, 160).toLowerCase());
  if (!admin || !bcrypt.compareSync(String(body.password || ''), admin.password_hash)) {
    return res.status(401).json({ error: 'Incorrect email or password' });
  }
  req.session.adminId = admin.id;
  res.json(shown(admin));
};

exports.logout = async (req, res) => {
  // Only the admin sign-in is dropped; a customer sign-in in the same browser is kept
  delete req.session.adminId;
  res.json({ ok: true });
};

exports.me = async (req, res) => res.json(shown(req.admin));

exports.changePassword = async (req, res) => {
  const body = req.body || {};
  if (!bcrypt.compareSync(String(body.current || ''), req.admin.password_hash)) {
    return res.status(422).json({ error: 'Current password is incorrect' });
  }
  if (String(body.next || '').length < 8) {
    return res.status(422).json({ error: 'New password must be at least 8 characters' });
  }
  await Admin.setPassword(req.admin.id, bcrypt.hashSync(String(body.next), 12));
  res.json({ ok: true });
};
