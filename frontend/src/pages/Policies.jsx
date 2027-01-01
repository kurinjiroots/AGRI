// The shop's delivery policy (/delivery) and its returns and refunds policy (/returns). The wording
// follows the shop's settings: its name, how delivery is charged, and how to reach it.
import { useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useMoney } from '../hooks.js';
import { PageHeader, Panel } from '../components/ui.jsx';
import { shopCopy } from '../site.js';

// How to reach the shop: "call 98765 43210 or write to help@shop.com"
const reachOf = (settings) => [settings.contact_phone && `call ${settings.contact_phone}`, settings.contact_email && `write to ${settings.contact_email}`].filter(Boolean).join(' or ');

const SupportLink = ({ children = 'Customer support' }) => <Link component={RouterLink} to="/account?tab=support">{children}</Link>;

// What delivery costs, in the shop's own terms
export function deliveryCharge(settings, money) {
  if (settings.free_delivery_all) return 'Delivery is free on every order, except for a product whose page says its delivery is always charged.';
  const free = settings.free_shipping_over > 0 ? ` Delivery is free on orders over ${money(settings.free_shipping_over)}, except for a product whose page says its delivery is always charged.` : '';
  if ((settings.delivery_mode || 'flat') !== 'flat') {
    return `The delivery charge depends on the weight of your order and where it goes. It is shown in your cart and at checkout, before you pay.${free}`;
  }
  if (settings.shipping_fee > 0) return `Delivery costs ${money(settings.shipping_fee)} per order.${free}`;
  return 'Delivery is free on every order.';
}

// One numbered section per entry: [heading, text (words or a paragraph with links)]
function PolicyPage({ title, subtitle, sections, data }) {
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      <Panel data-policy={data} sx={{ maxWidth: 860 }}>
        <Stack spacing={2.5}>
          {sections.map(([heading, text], index) => (
            <Box key={heading} component="section">
              <Typography variant="h2" sx={{ fontSize: '1.1rem', mb: 0.5 }}>{index + 1}. {heading}</Typography>
              <Typography color="text.secondary" sx={{ lineHeight: 1.7 }}>{text}</Typography>
            </Box>
          ))}
          <Typography variant="body2" color="text.secondary" sx={{ pt: 2, borderTop: 1, borderColor: 'divider' }}>
            See also our <Link component={RouterLink} to="/delivery">Delivery policy</Link>, <Link component={RouterLink} to="/returns">Returns and refunds</Link> and <Link component={RouterLink} to="/terms">Terms &amp; conditions</Link>.
          </Typography>
        </Stack>
      </Panel>
    </>
  );
}

export function DeliveryPolicy() {
  const settings = useSelector((state) => state.store.settings);
  const money = useMoney();
  const reach = reachOf(settings);
  const sections = [
    ['Where we deliver', 'We deliver across India, to every PIN code our courier partners reach. Check yours on any product’s page or in your cart before you order.'],
    ['What delivery costs', deliveryCharge(settings, money)],
    ['When your order is sent', 'We pack your order and hand it to the courier once your payment is received. Products sent from different places may come in separate parcels: each is tracked on its own.'],
    ['How long it takes', 'The expected delivery time is shown when you check your PIN code and at checkout. It is the courier’s estimate: weather, holidays and remote areas can make it take longer.'],
    ['Following your order', <>When your order is on its way we email you the courier’s name and the tracking number (and send them on WhatsApp, if you agreed). You can also follow it from <Link component={RouterLink} to="/account?tab=orders">My orders</Link>.</>],
    ['Your address and phone number', 'Please check them at checkout: the courier uses this phone number to reach you. If a parcel cannot be delivered because the address is wrong or nobody is there to receive it, it comes back to us, and we will contact you about sending it again.'],
    ['A damaged or opened parcel', <>If the parcel looks damaged or opened when it arrives, please take photos of it and tell us within 48 hours through <SupportLink />, so we can put it right. See <Link component={RouterLink} to="/returns">Returns and refunds</Link>.</>],
    ['Questions about delivery', <>{reach ? `You can ${reach}, or use ` : 'Use '}<SupportLink /> in your account.</>],
  ];
  return <PolicyPage data="delivery" title="Delivery policy" subtitle={`How ${settings.store_name} delivers your order`} sections={sections} />;
}

export function ReturnsPolicy() {
  const settings = useSelector((state) => state.store.settings);
  const reach = reachOf(settings);
  const sections = [
    ['Cancelling an order', <>You can cancel an order only until we approve it: contact <SupportLink /> with your order number{reach ? `, or ${reach}` : ''}. A paid order cancelled before it is approved is refunded in full. Once we approve an order, we pack it and book its delivery, so it can no longer be cancelled.</>],
    ['Returns need our approval first', <>Please contact <SupportLink /> within 7 days of delivery with your order number, what is wrong, and photos of the product and its packaging. A return is possible only once we approve it. Please do not send anything back before then: a parcel sent back without our approval cannot be accepted.</>],
    ['What we can take back', `We approve a return when an item arrives damaged, is not what you ordered, is missing from the parcel, or is faulty. ${shopCopy.noReturns}`],
    ['Once your return is approved', 'We tell you how to send the item back, or arrange for it to be collected, and whether we will replace it or refund it. When the mistake is ours, you do not pay for sending it back.'],
    ['Refunds', 'Refunds go back the way you paid (card, UPI, net banking or wallet). We start the refund once the return is approved, or once the item reaches us when we ask for it back, and email you when we do. Your bank usually takes 5–7 working days to show it.'],
    ['Questions', <>{reach ? `You can ${reach}, or use ` : 'Use '}<SupportLink /> in your account.</>],
  ];
  return <PolicyPage data="returns" title="Returns and refunds" subtitle={`Cancelling an order, and returns and refunds at ${settings.store_name}`} sections={sections} />;
}
