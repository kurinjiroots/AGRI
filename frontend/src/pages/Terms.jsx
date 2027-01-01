import { useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useMoney } from '../hooks.js';
import { PageHeader, Panel } from '../components/ui.jsx';
import { deliveryCharge } from './Policies.jsx';

const Page = ({ to, children }) => <Link component={RouterLink} to={to}>{children}</Link>;

// Each entry is one numbered section: a heading and its text. `pixel`: the shop has a Meta Pixel
// (Settings › Meta ads), which Meta's terms ask shops to tell their visitors about.
function sections({ name, delivery, contact, pixel }) {
  return [
    ['Orders and account', `By ordering from ${name} you agree to these terms. You need an account to order, and you are responsible for orders placed through it.`],
    ['Emails', <>We email you about your orders. If you have an account, we may also remind you now and then of what you left in your cart or wishlist: each reminder has a link that stops them, or you can turn them off in <Page to="/account">your account</Page>. Offers and sale news come only if you asked for them.</>],
    ['Prices and payment', 'Prices are in Indian rupees (INR) and the price at checkout is the one that applies. An order is confirmed once payment is received. We do not store your card details.'],
    ['Delivery', <>{delivery} We deliver to the address you choose at checkout. Delivery times are estimates. See our <Page to="/delivery">Delivery policy</Page>.</>],
    ['Cancellations and returns', <>An order can be cancelled only until the shop approves it: once approved, it can no longer be cancelled. A return is possible only once Customer support approves it: contact them within 7 days of delivery, before sending anything back. See <Page to="/returns">Returns and refunds</Page>.</>],
    ['Using products', "Always follow the label and the manufacturer's instructions. Results depend on soil, weather and use, so we cannot promise a particular yield."],
    ...(pixel ? [['Cookies and ads', 'We use the Meta Pixel, which sets cookies, to see which of our Facebook and Instagram ads bring visitors and sales, and to show relevant ads. It tells Meta the pages you see and what you put in your cart or buy. When you buy, details of the order, with your email address and phone number in scrambled (hashed) form, are shared with Meta for this. You can choose which ads you see in your Facebook or Instagram ad settings.']] : []),
    ['Contact', contact],
  ];
}

export default function Terms() {
  const settings = useSelector((state) => state.store.settings);
  const money = useMoney();

  const delivery = deliveryCharge(settings, money);
  const reach = [settings.contact_phone && `call ${settings.contact_phone}`, settings.contact_email && `write to ${settings.contact_email}`].filter(Boolean).join(' or ');
  const contact = reach ? `Questions? You can ${reach}, or use Customer support in your account.` : 'Questions? Use Customer support in your account.';
  const list = sections({ name: settings.store_name, delivery, contact, pixel: !!settings.meta_pixel_id });

  return (
    <>
      <PageHeader title="Terms & conditions" subtitle={`The terms that apply when you shop with ${settings.store_name}`} />

      <Panel data-terms sx={{ maxWidth: 860 }}>
        <Stack spacing={2.5}>
          {list.map(([title, text], index) => (
            <Box key={title} component="section">
              <Typography variant="h2" sx={{ fontSize: '1.1rem', mb: 0.5 }}>{index + 1}. {title}</Typography>
              <Typography color="text.secondary" sx={{ lineHeight: 1.7 }}>{text}</Typography>
            </Box>
          ))}
          <Typography variant="body2" color="text.secondary" sx={{ pt: 2, borderTop: 1, borderColor: 'divider' }}>
            Need help with an order? Go to <Link component={RouterLink} to="/account?tab=support">Customer support</Link>.
          </Typography>
        </Stack>
      </Panel>
    </>
  );
}
