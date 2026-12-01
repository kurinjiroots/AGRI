import { useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useMoney } from '../hooks.js';
import { PageHeader, Panel } from '../components/ui.jsx';
import { shopCopy } from '../site.js';

// Each entry is one numbered section: a heading and its text
function sections({ name, delivery, contact }) {
  return [
    ['Orders and account', `By ordering from ${name} you agree to these terms. You need an account to order, and you are responsible for orders placed through it.`],
    ['Prices and payment', 'Prices are in Indian rupees (INR) and the price at checkout is the one that applies. An order is confirmed once payment is received. We do not store your card details.'],
    ['Delivery', `${delivery} We deliver to the address you choose at checkout. Delivery times are estimates.`],
    ['Cancellations and returns', `An order can be cancelled before it is shipped. If an item arrives damaged, wrong or missing, tell us within 7 days through Customer support and we will replace or refund it. ${shopCopy.noReturns}`],
    ['Using products', "Always follow the label and the manufacturer's instructions. Results depend on soil, weather and use, so we cannot promise a particular yield."],
    ['Contact', contact],
  ];
}

export default function Terms() {
  const settings = useSelector((state) => state.store.settings);
  const money = useMoney();

  const delivery = settings.shipping_fee > 0
    ? `Delivery costs ${money(settings.shipping_fee)} per order${settings.free_shipping_over > 0 ? ` and is free on orders over ${money(settings.free_shipping_over)}` : ''}.`
    : 'Delivery is free on every order.';
  const reach = [settings.contact_phone && `call ${settings.contact_phone}`, settings.contact_email && `write to ${settings.contact_email}`].filter(Boolean).join(' or ');
  const contact = reach ? `Questions? You can ${reach}, or use Customer support in your account.` : 'Questions? Use Customer support in your account.';
  const list = sections({ name: settings.store_name, delivery, contact });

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
