// WhatsApp messages through Meta's WhatsApp Cloud API (graph.facebook.com). A message the business
// starts has to use a template approved in WhatsApp Manager (see TEMPLATES in notifyService.js
// for the ones this store uses and their exact wording).
//
// backend/.env:
//   WHATSAPP_TOKEN            a permanent access token (a System User's, in Meta Business settings)
//   WHATSAPP_PHONE_NUMBER_ID  the sending number's "Phone number ID" (WhatsApp Manager › API setup)
//   WHATSAPP_TEMPLATE_LANG    the language the templates were made in (en, "English", by default)
//   WHATSAPP_API_VERSION      the Graph API version (v21.0 by default)
//   WHATSAPP_MODE=log         nothing is sent: messages only go in the notifications log
const config = () => ({
  token: String(process.env.WHATSAPP_TOKEN || '').trim(),
  phoneId: String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim(),
  lang: String(process.env.WHATSAPP_TEMPLATE_LANG || 'en').trim(),
  version: String(process.env.WHATSAPP_API_VERSION || 'v21.0').trim(),
});
const logOnly = () => String(process.env.WHATSAPP_MODE || '').trim().toLowerCase() === 'log';

function configError() {
  if (logOnly()) return null;
  const c = config();
  if (!c.token || !c.phoneId) return 'WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID are not set in backend/.env';
  return null;
}

const status = () => ({ ready: !configError(), mode: logOnly() ? 'log' : 'cloud', lang: config().lang, error: configError() });

// An Indian mobile number as WhatsApp wants it (91 and ten digits), or null
function toNumber(phone) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) return digits;
  return null;
}

// What WhatsApp accepts in a template's {{n}}: one line, no long runs of spaces, never empty
const param = (value) => String(value ?? '').replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ').trim().slice(0, 900) || '-';

// Sends the approved template `template` to `to`, its {{1}}, {{2}}… filled with `params`.
// Answers { id, to } (or { logged: true, to } with WHATSAPP_MODE=log); throws with Meta's reason.
async function sendTemplate({ to, template, params = [], lang }) {
  const number = toNumber(to);
  if (!number) throw new Error(`Not a mobile number WhatsApp can reach: ${to || '(none)'}`);
  const problem = configError();
  if (problem) throw new Error(problem);
  if (logOnly()) return { logged: true, to: number };
  const c = config();
  const body = {
    messaging_product: 'whatsapp', to: number, type: 'template',
    template: { name: template, language: { code: lang || c.lang }, ...(params.length ? { components: [{ type: 'body', parameters: params.map((p) => ({ type: 'text', text: param(p) })) }] } : {}) },
  };
  let res;
  try {
    res = await fetch(`https://graph.facebook.com/${c.version}/${encodeURIComponent(c.phoneId)}/messages`, {
      method: 'POST', headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    throw new Error(`WhatsApp could not be reached: ${err.message}`);
  }
  const answer = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = answer.error || {};
    const details = error.error_data && error.error_data.details ? ` (${error.error_data.details})` : '';
    throw new Error(`WhatsApp refused the message: ${error.message || `status ${res.status}`}${details}`);
  }
  return { id: (answer.messages && answer.messages[0] && answer.messages[0].id) || '', to: number };
}

module.exports = { sendTemplate, status, configError, toNumber, param };
