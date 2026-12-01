// Kurinji Roots' story page: where its things come from, how ordering works, and how to reach it
import { useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import { useMoney } from '../../hooks.js';
import { shopCopy } from '../../site.js';
import { Reveal } from '../../components/motion.jsx';
import { ArchArt, Bloom, eyebrowSx, SectionHeading, Seal } from '../../components/boutique/parts.jsx';
import { displayFont } from '../../theme.js';
import { brand } from '../../brand.js';

const STEPS = [
  ['Choose', 'Browse the collections and pick what you would like, in the pack size that suits you.'],
  ['Pay securely', 'Pay online at checkout. Your order is confirmed the moment the payment goes through.'],
  ['From the hills to you', 'We pack your order with care and send it on. Follow it from your account until it arrives.'],
];

export default function About() {
  const settings = useSelector((state) => state.store.settings);
  const money = useMoney();
  const name = settings.store_name;
  const delivery = settings.shipping_fee > 0
    ? `Delivery is ${money(settings.shipping_fee)} per order${settings.free_shipping_over > 0 ? `, free on orders over ${money(settings.free_shipping_over)}` : ''}.`
    : 'Delivery is free on every order.';
  const pillars = [
    ['Small growers', 'We buy straight from the families who grow and make it, and pay them fairly.'],
    ['Picked by hand', 'Gathered in season, a little at a time, the way it has always been done on the hills.'],
    ['Packed fresh', 'Sent out in small batches, so it reaches you at its best.'],
    ['Delivered to you', delivery],
  ];
  const contact = [settings.contact_phone && ['Call us', settings.contact_phone, `tel:${settings.contact_phone}`], settings.contact_email && ['Write to us', settings.contact_email, `mailto:${settings.contact_email}`]].filter(Boolean);

  return (
    <>
      {/* The story beside the arched picture */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1.1fr .9fr' }, gap: { xs: 5, md: 9 }, alignItems: 'center', mb: { xs: 8, md: 12 } }}>
        <Box>
          <Typography sx={{ ...eyebrowSx, mb: 1.5 }}>Our story</Typography>
          <Typography component="h1" sx={{ fontFamily: displayFont, fontWeight: 600, fontSize: 'clamp(2.3rem, 1.6rem + 2.6vw, 3.6rem)', lineHeight: 1.05, letterSpacing: '-.02em', color: brand.primary.dark, mb: 3 }}>
            Rooted in the hills
          </Typography>
          <Stack spacing={2} sx={{ color: 'text.secondary', fontSize: '1.08rem', lineHeight: 1.8, maxWidth: 560 }}>
            <Typography sx={{ font: 'inherit' }}>{name} {shopCopy.about}</Typography>
            <Typography sx={{ font: 'inherit' }}>
              We took our name from the Kurinji, the flower that turns the slopes of the Nilgiris blue-violet when it blooms, once every twelve years.
              Like the bloom, the best things from the hills come in their own time, and we would rather wait for them than hurry them.
            </Typography>
          </Stack>
          <Button component={RouterLink} to="/shop" variant="contained" size="large" endIcon={<ArrowForwardIcon />} sx={{ mt: 4, px: 3.5 }}>Shop the collections</Button>
        </Box>
        <Box sx={{ position: 'relative', justifySelf: 'center', width: '100%', maxWidth: { xs: 320, md: 420 } }}>
          <ArchArt />
          <Seal size={104} sx={{ position: 'absolute', left: { xs: -8, md: -44 }, bottom: { xs: 24, md: 48 } }} />
        </Box>
      </Box>

      {/* What we hold to */}
      <Reveal><SectionHeading eyebrow="What we hold to" title="Grown slowly, sent with care" /></Reveal>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' }, gap: { xs: 3, md: 4 }, mb: { xs: 8, md: 12 } }}>
        {pillars.map(([title, text], i) => (
          <Reveal key={title} delay={i * 70}>
            <Box sx={{ borderTop: 2, borderColor: i % 2 ? 'secondary.main' : 'primary.main', pt: 2.5 }}>
              <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mb: 1 }}>
                <Bloom size={16} />
                <Typography sx={{ fontFamily: displayFont, fontWeight: 600, fontSize: '1.2rem' }}>{title}</Typography>
              </Stack>
              <Typography color="text.secondary" sx={{ lineHeight: 1.7 }}>{text}</Typography>
            </Box>
          </Reveal>
        ))}
      </Box>

      {/* How ordering works */}
      <Box sx={{ bgcolor: brand.canvas, borderRadius: 6, px: { xs: 2.5, md: 6 }, py: { xs: 5, md: 7 }, mb: { xs: 8, md: 12 } }}>
        <Reveal><SectionHeading eyebrow="How it works" title="From our slopes to your door" /></Reveal>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: { xs: 4, md: 5 } }}>
          {STEPS.map(([title, text], i) => (
            <Reveal key={title} delay={i * 90}>
              <Box sx={{ textAlign: 'center' }}>
                <Typography sx={{ fontFamily: displayFont, fontStyle: 'italic', fontWeight: 500, fontSize: '3rem', lineHeight: 1, color: 'primary.light', mb: 1.5 }}>{i + 1}</Typography>
                <Typography sx={{ fontFamily: displayFont, fontWeight: 600, fontSize: '1.25rem', mb: 1 }}>{title}</Typography>
                <Typography color="text.secondary" sx={{ maxWidth: 300, mx: 'auto', lineHeight: 1.7 }}>{text}</Typography>
              </Box>
            </Reveal>
          ))}
        </Box>
      </Box>

      {/* Getting in touch */}
      <Box sx={{ textAlign: 'center', maxWidth: 640, mx: 'auto' }}>
        <SectionHeading eyebrow="Say hello" title="We would love to hear from you" text="Ask about an order, a delivery or a product. Write to us from your account and we reply there." />
        {contact.length > 0 && (
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 2, sm: 5 }} sx={{ justifyContent: 'center', mb: 3.5 }}>
            {contact.map(([label, value, href]) => (
              <Box key={label}>
                <Typography sx={{ ...eyebrowSx, color: 'text.secondary', mb: 0.5 }}>{label}</Typography>
                <Link href={href} underline="hover" sx={{ fontFamily: displayFont, fontWeight: 600, fontSize: '1.2rem', color: 'text.primary', wordBreak: 'break-word' }}>{value}</Link>
              </Box>
            ))}
          </Stack>
        )}
        <Stack direction="row" spacing={1.5} sx={{ justifyContent: 'center', flexWrap: 'wrap', rowGap: 1.5 }}>
          <Button component={RouterLink} to="/account?tab=support" variant="contained">Customer support</Button>
          <Button component={RouterLink} to="/shop" variant="outlined">Browse products</Button>
        </Stack>
      </Box>
    </>
  );
}
