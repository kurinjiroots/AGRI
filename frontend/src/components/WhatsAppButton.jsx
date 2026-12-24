import { useSelector } from 'react-redux';
import { Link as RouterLink, useLocation } from 'react-router';
import Fab from '@mui/material/Fab';
import Tooltip from '@mui/material/Tooltip';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutlineOutlined';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import { contacted } from '../utils/metaPixel.js';

// The shop's WhatsApp number for wa.me links: the WhatsApp number from the settings, or else the
// contact phone; a 10-digit Indian number gets its country code. Empty when there is neither.
export function whatsappNumber(settings) {
  const digits = String(settings.whatsapp || settings.contact_phone || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return /^91\d{10}$/.test(digits) ? digits : '';
}

// A link that opens a WhatsApp chat with the shop, the message already typed
export function whatsappLink(settings, message) {
  const number = whatsappNumber(settings);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : '';
}

// Where "Chat with us" goes: WhatsApp when the shop has a number, otherwise the shop's own
// customer support (messages from the account page). Props for a Button, Link or Fab.
export function chatProps(settings, message = `Hi ${settings.store_name}, `) {
  const href = whatsappLink(settings, message);
  // Opening the chat counts as getting in touch, for the shop's Meta Pixel
  return href
    ? { component: 'a', href, target: '_blank', rel: 'noopener noreferrer', 'data-chat': 'whatsapp', onClick: contacted }
    : { component: RouterLink, to: '/account?tab=support', 'data-chat': 'support' };
}

// The round chat button in the corner of every shop page: green WhatsApp when the shop has a
// number, otherwise the shop's colour opening customer support. On a product's page the WhatsApp
// message names the product, so the shop knows what the question is about.
export default function WhatsAppButton() {
  const settings = useSelector((state) => state.store.settings);
  const product = useSelector((state) => state.products.detail.data);
  const { pathname } = useLocation();
  const onProduct = pathname.startsWith('/product/') && product && pathname === `/product/${product.slug}`;
  const message = onProduct
    ? `Hi ${settings.store_name}, I have a question about ${product.name}: ${window.location.origin}/product/${product.slug}`
    : `Hi ${settings.store_name}, `;
  const whatsapp = !!whatsappNumber(settings);
  // Not on the checkout and payment pages, where it would cover the buttons, nor on an invoice
  if (/^\/(checkout|pay)/.test(pathname) || /^\/order\/[^/]+\/invoice/.test(pathname)) return null;
  return (
    <Tooltip title="Chat with us" placement="left">
      <Fab {...chatProps(settings, message)} aria-label="Chat with us" data-whatsapp={whatsapp || undefined}
        sx={{
          // Never on paper
          '@media print': { display: 'none' },
          position: 'fixed', right: { xs: 14, md: 24 }, bottom: { xs: onProduct ? 86 : 18, md: 24 }, zIndex: 1200, color: '#fff',
          ...(whatsapp
            ? { bgcolor: '#25d366', boxShadow: '0 10px 24px rgba(37,211,102,.45)', '&:hover': { bgcolor: '#1ebe5b' } }
            : { bgcolor: 'primary.main', boxShadow: '0 10px 24px rgba(0,0,0,.25)', '&:hover': { bgcolor: 'primary.dark' } }),
        }}>
        {whatsapp ? <WhatsAppIcon sx={{ fontSize: 30 }} /> : <ChatBubbleOutlineIcon sx={{ fontSize: 26 }} />}
      </Fab>
    </Tooltip>
  );
}
