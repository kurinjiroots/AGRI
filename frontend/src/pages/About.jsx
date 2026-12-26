import { useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import SpaOutlinedIcon from '@mui/icons-material/SpaOutlined';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import { useMoney } from '../hooks.js';
import { shopCopy } from '../site.js';
import { Reveal } from '../components/motion.jsx';
import { PageHeader, Panel } from '../components/ui.jsx';
import { hoverLift } from '../theme.js';
import { brand } from '../brand.js';

function Value({ icon, title, children }) {
  return (
    <Panel sx={{ height: '100%', ...hoverLift }}>
      <Box sx={{ display: 'grid', placeItems: 'center', width: 52, height: 52, borderRadius: 2.5, mb: 1.5, bgcolor: brand.tint, color: 'primary.main', '& svg': { fontSize: 28 } }}>{icon}</Box>
      <Typography variant="h3" sx={{ mb: 0.5 }}>{title}</Typography>
      <Typography color="text.secondary">{children}</Typography>
    </Panel>
  );
}

export default function About() {
  const settings = useSelector((state) => state.store.settings);
  const money = useMoney();
  const name = settings.store_name;
  const { story } = shopCopy;
  const named = (text) => text.replaceAll('{name}', name);

  const delivery = settings.shipping_fee > 0 && !settings.free_delivery_all
    ? `Delivery is ${money(settings.shipping_fee)} per order${settings.free_shipping_over > 0 ? `, and free on orders over ${money(settings.free_shipping_over)}` : ''}.`
    : 'Delivery is free on every order.';

  return (
    <>
      <PageHeader title="About us" />

      <Panel data-about sx={{ mb: 3, background: `linear-gradient(135deg, ${brand.tintSoft} 0%, #ffffff 60%)` }}>
        {story ? (
          // The shop's story in its own words (site.js)
          <>
            <Typography variant="h2" sx={{ mb: 1.5 }}>{named(story.title)}</Typography>
            <Stack spacing={1.5} sx={{ maxWidth: 820, '& p': { lineHeight: 1.7 } }}>
              <Typography sx={{ fontWeight: 600 }}>{named(story.intro)}</Typography>
              {story.body.map((line) => <Typography key={line}>{line}</Typography>)}
              <Typography sx={{ fontWeight: 700, color: 'primary.main' }} data-about-closing>{named(story.closing)}</Typography>
            </Stack>
          </>
        ) : (
          <>
            <Typography variant="h2" sx={{ mb: 1.5 }}>{shopCopy.aboutTitle}</Typography>
            <Stack spacing={1.5} sx={{ maxWidth: 820, '& p': { lineHeight: 1.7 } }}>
              <Typography>{name} {shopCopy.about}</Typography>
              <Typography>
                Every product on the store is listed with its pack size and price, and what you see in stock is what we can send.
                You order from your phone or computer, pay securely at checkout, and follow the order from your account until it arrives.
              </Typography>
            </Stack>
          </>
        )}
      </Panel>

      <Reveal>
        <Box sx={{ display: 'grid', gap: 2.5, mb: 3, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' } }}>
          {/* Each shop in its own words */}
          {brand.mark === 'hills'
            ? <Value icon={<SpaOutlinedIcon />} title="Straight from the hills">Spices, tea, coffee and honey from small growers on the hills, packed fresh in small batches.</Value>
            : <Value icon={<SpaOutlinedIcon />} title="Chosen for the field">Products picked for the crops and conditions our customers actually work with.</Value>}
          <Value icon={<VerifiedOutlinedIcon />} title="Clear prices">The price and pack size are on every product. No surprises at checkout.</Value>
          <Value icon={<LocalShippingOutlinedIcon />} title="Delivered to you">{delivery}</Value>
          <Value icon={<SupportAgentOutlinedIcon />} title="Help when you need it">Ask about an order, a delivery or a product from your account and we reply there.</Value>
        </Box>
      </Reveal>

      <Panel>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between' }}>
          <Box>
            <Typography variant="h2" sx={{ mb: 0.5 }}>Get in touch</Typography>
            <Typography color="text.secondary">
              {[settings.contact_phone && `Call ${settings.contact_phone}`, settings.contact_email && `write to ${settings.contact_email}`].filter(Boolean).join(' or ')
                || 'Send us a message from your account'}
              {(settings.contact_phone || settings.contact_email) && ', or send a message from your account.'}
            </Typography>
            {settings.sales_email && (
              <Typography color="text.secondary" sx={{ mt: 0.5 }} data-sales-email>
                For bulk and business orders, write to <Link href={`mailto:${settings.sales_email}`}>{settings.sales_email}</Link>.
              </Typography>
            )}
          </Box>
          <Stack direction="row" spacing={1.5} sx={{ flexShrink: 0 }}>
            <Button component={RouterLink} to="/shop" variant="contained">Browse products</Button>
            <Button component={RouterLink} to="/account?tab=support" variant="outlined">Customer support</Button>
          </Stack>
        </Stack>
      </Panel>
    </>
  );
}
