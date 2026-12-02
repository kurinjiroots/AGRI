import { useSelector } from 'react-redux';
import { useLocation } from 'react-router';
import Fab from '@mui/material/Fab';
import Tooltip from '@mui/material/Tooltip';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';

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

// The round green chat button in the corner of every shop page. On a product's page the message
// names the product, so the shop knows what the question is about.
export default function WhatsAppButton() {
  const settings = useSelector((state) => state.store.settings);
  const product = useSelector((state) => state.products.detail.data);
  const { pathname } = useLocation();
  const onProduct = pathname.startsWith('/product/') && product && pathname === `/product/${product.slug}`;
  const message = onProduct
    ? `Hi ${settings.store_name}, I have a question about ${product.name}: ${window.location.origin}/product/${product.slug}`
    : `Hi ${settings.store_name}, `;
  const href = whatsappLink(settings, message);
  // Not on the checkout and payment pages, where it would cover the buttons
  if (!href || /^\/(checkout|pay)/.test(pathname)) return null;
  return (
    <Tooltip title="Chat with us on WhatsApp" placement="left">
      <Fab component="a" href={href} target="_blank" rel="noopener noreferrer" aria-label="Chat with us on WhatsApp" data-whatsapp
        sx={{
          position: 'fixed', right: { xs: 14, md: 24 }, bottom: { xs: onProduct ? 86 : 18, md: 24 }, zIndex: 1200,
          bgcolor: '#25d366', color: '#fff', boxShadow: '0 10px 24px rgba(37,211,102,.45)', '&:hover': { bgcolor: '#1ebe5b' },
        }}>
        <WhatsAppIcon sx={{ fontSize: 30 }} />
      </Fab>
    </Tooltip>
  );
}
