// Kurinji Roots' page frame (the 'boutique' style in brand.js): a quiet announcement line, the
// name in the middle of a cream header, a light menu of collections under it, and a deep violet
// footer that rises out of a range of hills. Agro uses components/Layout.jsx instead.
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink, Outlet, useLocation, useNavigate } from 'react-router';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Collapse from '@mui/material/Collapse';
import Container from '@mui/material/Container';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import InputBase from '@mui/material/InputBase';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useScrollTrigger from '@mui/material/useScrollTrigger';
import CloseIcon from '@mui/icons-material/Close';
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder';
import MenuIcon from '@mui/icons-material/Menu';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import SearchIcon from '@mui/icons-material/Search';
import ShoppingBagOutlinedIcon from '@mui/icons-material/ShoppingBagOutlined';
import AccountMenu from '../AccountMenu.jsx';
import { Enter } from '../motion.jsx';
import { useCategoryTree, useMoney } from '../../hooks.js';
import { selectCartCount } from '../../slices/cartSlice.js';
import { categoryPath } from '../../utils/format.js';
import { brand } from '../../brand.js';
import { displayFont, ease } from '../../theme.js';
import { shopCopy, siteUrl, STORES, SITE } from '../../site.js';
import { Bloom, HillRanges, Wordmark } from './parts.jsx';

const otherShop = STORES.find((store) => store.id !== SITE);

function SearchField({ autoFocus, onDone, sx }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  function search(event) {
    event.preventDefault();
    navigate(query.trim() ? `/shop?q=${encodeURIComponent(query.trim())}` : '/shop');
    if (onDone) onDone();
  }
  return (
    <Box component="form" role="search" onSubmit={search}
      sx={{ display: 'flex', alignItems: 'center', height: 42, pl: 2, pr: 0.5, borderRadius: 99, border: 1, borderColor: 'divider', bgcolor: brand.paper,
        transition: 'border-color .2s, box-shadow .2s', '&:focus-within': { borderColor: 'primary.light', boxShadow: `0 0 0 4px rgba(${brand.rgb.primary},.1)` }, ...sx }}>
      <InputBase type="search" placeholder={shopCopy.search} value={query} onChange={(e) => setQuery(e.target.value)} autoFocus={autoFocus}
        sx={{ flex: 1, fontSize: '.92rem' }} inputProps={{ 'aria-label': 'Search products' }} />
      <IconButton type="submit" size="small" aria-label="Search" sx={{ color: 'primary.main' }}><SearchIcon fontSize="small" /></IconButton>
    </Box>
  );
}

// A link in the menu under the name: ink, violet when it is the page open, with a honey dot under it
function MenuLink({ to, active, children }) {
  return (
    <Link component={RouterLink} to={to} underline="none" aria-current={active ? 'page' : undefined}
      sx={{ position: 'relative', py: 1.6, color: active ? 'primary.main' : 'text.primary', fontWeight: active ? 600 : 500, fontSize: '.93rem', letterSpacing: '.02em', whiteSpace: 'nowrap',
        transition: 'color .2s', '&:hover': { color: 'primary.main' },
        '&::after': { content: '""', position: 'absolute', left: '50%', bottom: 6, width: 5, height: 5, ml: '-2.5px', borderRadius: '50%', bgcolor: 'secondary.main',
          transform: active ? 'scale(1)' : 'scale(0)', transition: `transform .25s ${ease}` },
        '&:hover::after': { transform: 'scale(1)' } }}>
      {children}
    </Link>
  );
}

function Header({ settings, categories, money, openPath, pathname, onMenu }) {
  const cartCount = useSelector(selectCartCount);
  const wishCount = useSelector((state) => state.wishlist.ids.length);
  const scrolled = useScrollTrigger({ disableHysteresis: true, threshold: 8 });
  const [searching, setSearching] = useState(false);
  const location = useLocation();
  useEffect(() => { setSearching(false); }, [location.pathname, location.search]);

  const announcement = settings.free_shipping_over > 0 ? `Free delivery on orders over ${money(settings.free_shipping_over)}` : 'Delivered from the hills to your door';
  const icon = { color: 'text.primary', '&:hover': { color: 'primary.main', bgcolor: `rgba(${brand.rgb.primary},.06)` } };

  return (
    <>
      <Box data-top-strip sx={{ bgcolor: brand.deep, color: 'rgba(255,255,255,.86)', fontSize: '.8rem', letterSpacing: '.04em' }}>
        <Container maxWidth="lg" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, minHeight: 34, textAlign: 'center' }}>
          <Bloom size={12} colour={brand.secondary.light} />
          <span>{announcement}</span>
          <Bloom size={12} colour={brand.secondary.light} />
        </Container>
      </Box>

      <Box component="header" sx={{ position: 'sticky', top: 0, zIndex: 1100, bgcolor: scrolled ? `${brand.paper}f2` : brand.paper, backdropFilter: scrolled ? 'blur(10px)' : 'none',
        borderBottom: 1, borderColor: 'divider', boxShadow: scrolled ? `0 10px 30px rgba(${brand.rgb.shadow},.08)` : 'none', transition: 'box-shadow .3s, background-color .3s' }}>
        <Container maxWidth="lg">
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', minHeight: { xs: 64, md: scrolled ? 72 : 88 }, transition: `min-height .3s ${ease}` }}>
            <Stack direction="row" sx={{ alignItems: 'center', minWidth: 0 }}>
              <IconButton aria-label="Open menu" onClick={onMenu} sx={{ ...icon, display: { md: 'none' }, ml: -1 }}><MenuIcon /></IconButton>
              <SearchField sx={{ display: { xs: 'none', md: 'flex' }, width: '100%', maxWidth: 280 }} />
            </Stack>

            <Link component={RouterLink} to="/" underline="none" aria-label={`${settings.store_name}, home`} sx={{ px: { xs: 1, md: 3 }, minWidth: 0 }}>
              <Wordmark name={settings.store_name} />
            </Link>

            <Stack direction="row" spacing={{ xs: 0, sm: 0.5 }} sx={{ alignItems: 'center', justifyContent: 'flex-end' }}>
              <Tooltip title="Search"><IconButton aria-label="Search" onClick={() => setSearching(!searching)} sx={{ ...icon, display: { md: 'none' } }}><SearchIcon /></IconButton></Tooltip>
              <Box sx={{ display: { xs: 'none', sm: 'block' } }}><AccountMenu /></Box>
              <Tooltip title="Wishlist">
                <IconButton component={RouterLink} to="/wishlist" aria-label={`Wishlist, ${wishCount} items`} sx={icon}>
                  <Badge badgeContent={wishCount} color="primary"><FavoriteBorderIcon /></Badge>
                </IconButton>
              </Tooltip>
              <Tooltip title="Cart">
                <IconButton component={RouterLink} to="/cart" aria-label={`Cart, ${cartCount} items`} sx={{ ...icon, mr: { xs: -1, md: 0 } }}>
                  <Badge key={cartCount} badgeContent={cartCount} color="secondary" sx={{ '& .MuiBadge-badge': { animation: `pop .45s ${ease}`, fontWeight: 700 } }}>
                    <ShoppingBagOutlinedIcon />
                  </Badge>
                </IconButton>
              </Tooltip>
            </Stack>
          </Box>
          <Collapse in={searching} sx={{ display: { md: 'none' } }}>
            <SearchField autoFocus={searching} onDone={() => setSearching(false)} sx={{ mb: 1.5 }} />
          </Collapse>
        </Container>

        <Box component="nav" aria-label="Collections" sx={{ display: { xs: 'none', md: 'block' }, borderTop: 1, borderColor: 'divider', bgcolor: brand.bg }}>
          <Stack direction="row" spacing={4} sx={{ justifyContent: 'center', overflowX: 'auto', px: 3 }}>
            <MenuLink to="/shop" active={pathname === '/shop' && !openPath.length}>Shop all</MenuLink>
            {categories.map((c) => <MenuLink key={c.id} to={`/shop?category=${c.slug}`} active={openPath[0] === c}>{c.name}</MenuLink>)}
            <MenuLink to="/about" active={pathname === '/about'}>Our story</MenuLink>
          </Stack>
        </Box>
      </Box>
    </>
  );
}

function FooterColumn({ title, children }) {
  return (
    <Box>
      <Typography component="h2" sx={{ color: brand.secondary.light, fontWeight: 600, fontSize: '.72rem', letterSpacing: '.22em', textTransform: 'uppercase', mb: 2 }}>{title}</Typography>
      <Stack spacing={1.1} sx={{ alignItems: 'flex-start' }}>{children}</Stack>
    </Box>
  );
}
const FooterLink = ({ to, href, children }) => (
  <Link {...(href ? { href } : { component: RouterLink, to })} underline="none"
    sx={{ color: 'rgba(255,255,255,.76)', fontSize: '.92rem', transition: 'color .2s, padding-left .25s', '&:hover': { color: '#fff', pl: 0.5 } }}>{children}</Link>
);

function Footer({ settings, categories }) {
  const customer = useSelector((state) => state.account.customer);
  return (
    <Box component="footer" sx={{ mt: { xs: 4, md: 6 }, color: 'rgba(255,255,255,.76)' }}>
      {/* The hills the footer rises out of */}
      <Box sx={{ position: 'relative', height: { xs: 60, md: 110 }, bgcolor: brand.bg, overflow: 'hidden' }} aria-hidden>
        <HillRanges colour={brand.deep} strength={5.5} stretch sx={{ height: "100%" }} />
      </Box>
      <Box sx={{ bgcolor: brand.deep }}>
        <Container maxWidth="lg" sx={{ pt: { xs: 3, md: 4 }, pb: { xs: 4, md: 6 } }}>
          <Box sx={{ display: 'grid', gap: { xs: 4, md: 6 }, gridTemplateColumns: { xs: '1fr 1fr', md: '1.5fr 1fr 1fr 1fr' } }}>
            <Box sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }}>
              <Wordmark name={settings.store_name} light size="lg" />
              <Typography sx={{ mt: 2, mb: 2.5, maxWidth: 340, fontSize: '.95rem', lineHeight: 1.7 }}>{settings.tagline}</Typography>
              <Stack spacing={1} sx={{ '& svg': { fontSize: 18, color: brand.secondary.light } }}>
                {settings.contact_phone && <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}><PhoneOutlinedIcon /><FooterLink href={`tel:${settings.contact_phone}`}>{settings.contact_phone}</FooterLink></Stack>}
                {settings.contact_email && <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}><EmailOutlinedIcon /><FooterLink href={`mailto:${settings.contact_email}`}>{settings.contact_email}</FooterLink></Stack>}
              </Stack>
            </Box>
            <FooterColumn title="Shop">
              <FooterLink to="/shop">Shop all</FooterLink>
              {categories.map((c) => <FooterLink key={c.id} to={`/shop?category=${c.slug}`}>{c.name}</FooterLink>)}
            </FooterColumn>
            <FooterColumn title="Help">
              {customer ? <FooterLink to="/account">My account</FooterLink> : <FooterLink to="/login">Sign in</FooterLink>}
              <FooterLink to={customer ? '/account?tab=orders' : '/register'}>{customer ? 'My orders' : 'Create an account'}</FooterLink>
              <FooterLink to="/account?tab=support">Customer support</FooterLink>
              <FooterLink to="/terms">Terms &amp; conditions</FooterLink>
            </FooterColumn>
            <FooterColumn title={settings.store_name}>
              <FooterLink to="/about">Our story</FooterLink>
              <FooterLink href={siteUrl('seller', '/register')}>Sell with us</FooterLink>
              {otherShop && <FooterLink href={siteUrl(otherShop.id)}>Visit our {otherShop.name} shop</FooterLink>}
            </FooterColumn>
          </Box>
        </Container>
        <Divider sx={{ borderColor: 'rgba(255,255,255,.12)' }} />
        <Container maxWidth="lg" sx={{ py: 2.5, display: 'flex', flexWrap: 'wrap', gap: 1, justifyContent: 'space-between', fontSize: '.84rem' }}>
          <span>© {new Date().getFullYear()} {settings.store_name}. All rights reserved.</span>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}><Bloom size={12} colour={brand.secondary.light} /><span>Grown with care in the hills</span></Stack>
        </Container>
      </Box>
    </Box>
  );
}

function MobileMenu({ open, onClose, settings, categories, openPath }) {
  return (
    <Drawer open={open} onClose={onClose} sx={{ '& .MuiDrawer-paper': { width: 300, maxWidth: '86vw', bgcolor: brand.bg } }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', p: 2 }}>
        <Wordmark name={settings.store_name} />
        <IconButton aria-label="Close menu" onClick={onClose}><CloseIcon /></IconButton>
      </Stack>
      <Divider />
      <Stack component="nav" aria-label="Collections" sx={{ p: 1 }}>
        {[{ id: 'all', name: 'Shop all', to: '/shop' }, ...categories.map((c) => ({ ...c, to: `/shop?category=${c.slug}` })), { id: 'about', name: 'Our story', to: '/about' }].map((entry) => (
          <Link key={entry.id} component={RouterLink} to={entry.to} underline="none" onClick={onClose}
            sx={{ px: 2, py: 1.4, borderRadius: 2, fontFamily: displayFont, fontSize: '1.15rem', color: openPath[0] && openPath[0].id === entry.id ? 'primary.main' : 'text.primary', '&:hover': { bgcolor: `rgba(${brand.rgb.primary},.06)` } }}>
            {entry.name}
          </Link>
        ))}
      </Stack>
      <Divider sx={{ mx: 2 }} />
      <Box sx={{ p: 2 }}><AccountMenu /></Box>
    </Drawer>
  );
}

export default function BoutiqueLayout() {
  const settings = useSelector((state) => state.store.settings);
  const categories = useCategoryTree();
  const money = useMoney();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname, location.search]);

  const openCategory = new URLSearchParams(location.search).get('category');
  const openPath = openCategory ? categoryPath(categories, openCategory) : [];
  // The home page runs edge to edge; every other page sits in the usual column
  const home = location.pathname === '/';

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', bgcolor: 'background.default' }}>
      <Header settings={settings} categories={categories} money={money} openPath={openPath} pathname={location.pathname} onMenu={() => setMenuOpen(true)} />
      <MobileMenu open={menuOpen} onClose={() => setMenuOpen(false)} settings={settings} categories={categories} openPath={openPath} />
      <Box component="main" sx={{ flex: 1 }}>
        {home
          ? <Enter id={location.pathname}><Outlet /></Enter>
          : <Container maxWidth="lg" sx={{ py: { xs: 3, md: 5 } }}><Enter id={location.pathname}><Outlet /></Enter></Container>}
      </Box>
      <Footer settings={settings} categories={categories} />
    </Box>
  );
}
