import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, Navigate, Route, Routes, useLocation } from 'react-router';
import Avatar from '@mui/material/Avatar';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import ListItemIcon from '@mui/material/ListItemIcon';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { ThemeProvider } from '@mui/material/styles';
import CategoryOutlinedIcon from '@mui/icons-material/CategoryOutlined';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import InsightsOutlinedIcon from '@mui/icons-material/InsightsOutlined';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PercentOutlinedIcon from '@mui/icons-material/PercentOutlined';
import StoreMallDirectoryOutlinedIcon from '@mui/icons-material/StoreMallDirectoryOutlined';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import LogoutIcon from '@mui/icons-material/Logout';
import MenuIcon from '@mui/icons-material/Menu';
import MenuOpenIcon from '@mui/icons-material/MenuOpen';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import PeopleAltOutlinedIcon from '@mui/icons-material/PeopleAltOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import BrandIcon from '../components/BrandIcon.jsx';
import SpaceDashboardOutlinedIcon from '@mui/icons-material/SpaceDashboardOutlined';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import LocalOfferOutlinedIcon from '@mui/icons-material/LocalOfferOutlined';
import RateReviewOutlinedIcon from '@mui/icons-material/RateReviewOutlined';
import { adminLogin, adminLogout, fetchAdmin } from '../slices/adminAuthSlice.js';
import { fetchDashboard } from '../slices/adminDashboardSlice.js';
import { Enter } from '../components/motion.jsx';
import { ErrorAlert, Loading } from '../components/ui.jsx';
import { admin as look, adminTheme, ease } from '../theme.js';
import { currentStore, siteUrl, storeLabel, STORES, switchAdminStore } from '../site.js';
import Dashboard from './Dashboard.jsx';
import { EditProduct, NewProduct, ProductList } from './Products.jsx';
import Categories from './Categories.jsx';
import { OrderDetail, OrderList } from './Orders.jsx';
import { CustomerDetail, CustomerList } from './Customers.jsx';
import { SupportDetail, SupportList } from './Support.jsx';
import { SellerDetail, SellerList } from './Sellers.jsx';
import Banner from './Banner.jsx';
import Coupons from './Coupons.jsx';
import Reviews from './Reviews.jsx';
import Settings, { ChangePassword } from './Settings.jsx';
import { brand } from '../brand.js';

const WIDE = 264;
const NARROW = 78;
const TOPBAR = 64;
const SIDEBAR_KEY = 'adminSidebar';

// `badge` names a figure from the dashboard summary to show as a count on the item
const NAV = [
  { group: 'Overview', items: [
    { to: '/', label: 'Dashboard', icon: <SpaceDashboardOutlinedIcon />, exact: true },
  ] },
  { group: 'Catalogue', items: [
    { to: '/products', label: 'Products', icon: <Inventory2OutlinedIcon />, badge: 'pendingProducts' },
    { to: '/categories', label: 'Categories', icon: <CategoryOutlinedIcon /> },
    { to: '/banner', label: 'Home banners', icon: <ImageOutlinedIcon /> },
    { to: '/reviews', label: 'Reviews', icon: <RateReviewOutlinedIcon /> },
  ] },
  { group: 'Settings', items: [
    { to: '/settings/store', label: 'Store config', icon: <StorefrontOutlinedIcon /> },
    { to: '/settings/tax', label: 'Tax config', icon: <PercentOutlinedIcon /> },
    { to: '/settings/delivery', label: 'Delivery config', icon: <LocalShippingOutlinedIcon /> },
  ] },
  { group: 'Sales', items: [
    { to: '/orders', label: 'Orders & payments', icon: <ReceiptLongOutlinedIcon />, badge: 'toFulfil' },
    { to: '/coupons', label: 'Discount codes', icon: <LocalOfferOutlinedIcon /> },
    { to: '/customers', label: 'Customers', icon: <PeopleAltOutlinedIcon /> },
    { to: '/sellers', label: 'Sellers', icon: <StoreMallDirectoryOutlinedIcon />, badge: 'pendingSellers' },
    { to: '/support', label: 'Customer support', icon: <SupportAgentOutlinedIcon />, badge: 'supportOpen' },
  ] },
];
const ALL_ITEMS = NAV.flatMap((section) => section.items);
const isActive = (item, pathname) => (item.exact ? pathname === item.to : pathname.startsWith(item.to));

// The shop being managed, and its own site for "View store"
const STORE = currentStore();
const STORE_URL = siteUrl(STORE);

// Which shop the panel is working on. Products, categories, banners, orders, support and the
// shop's own settings all belong to one shop; customers and sellers are shared by both.
// Switching starts the panel again on the other shop, in the same section (but not on an
// item of the shop being left, such as one order).
function StoreSwitcher() {
  const { pathname } = useLocation();
  const target = pathname.startsWith('/settings') ? pathname : `/${pathname.split('/')[1] || ''}`;
  return (
    <ToggleButtonGroup exclusive size="small" value={STORE} aria-label="Shop being managed" data-store-switch
      onChange={(event, id) => { if (id && id !== STORE) switchAdminStore(id, target); }}
      sx={{ bgcolor: '#fff', borderRadius: 99, p: 0.4, border: 1, borderColor: 'divider', flexShrink: 0,
        '& .MuiToggleButton-root': { border: 0, borderRadius: '99px !important', px: { xs: 1.25, sm: 1.75 }, py: 0.4, fontWeight: 600, textTransform: 'none', color: 'text.secondary' },
        '& .MuiToggleButton-root.Mui-selected': { color: '#fff', background: `linear-gradient(135deg, ${brand.primary.main}, ${brand.primary.mid})`, boxShadow: `0 4px 12px rgba(${brand.rgb.primary},.3)` },
        '& .MuiToggleButton-root.Mui-selected:hover': { background: `linear-gradient(135deg, ${brand.primary.main}, ${brand.primary.mid})` } }}>
      {STORES.map((store) => (
        <ToggleButton key={store.id} value={store.id} aria-label={`${store.name} shop`}>
          <Tooltip title={store.description}><span>{store.name}</span></Tooltip>
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

function Brand({ name, compact }) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
      <Box sx={{ display: 'grid', placeItems: 'center', width: 40, height: 40, borderRadius: 2.5, flexShrink: 0, color: '#fff', background: `linear-gradient(135deg, ${brand.primary.main}, ${brand.primary.light})`, boxShadow: `0 8px 18px rgba(${brand.rgb.primary},.45)` }}>
        <BrandIcon />
      </Box>
      {!compact && (
        <Box sx={{ minWidth: 0 }}>
          <Typography noWrap sx={{ fontWeight: 700, lineHeight: 1.2, color: '#fff' }}>{name}</Typography>
          <Typography variant="caption" sx={{ color: '#94a3b8', letterSpacing: '.12em' }}>ADMIN PANEL</Typography>
        </Box>
      )}
    </Stack>
  );
}

function Login() {
  const dispatch = useDispatch();
  const storeName = useSelector((state) => state.store.settings.store_name);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await dispatch(adminLogin({ email, password })).unwrap();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const points = [
    [<InsightsOutlinedIcon key="i" />, 'Sales at a glance', 'Revenue, orders and best sellers on one dashboard.'],
    [<Inventory2OutlinedIcon key="p" />, 'Your catalogue', 'Products, categories, stock and home page banners.'],
    [<LocalShippingOutlinedIcon key="s" />, 'Orders to the door', 'Follow every order from payment to delivery.'],
  ];

  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1.05fr) minmax(0, 1fr)' }, bgcolor: look.canvas }}>
      <Box sx={{ display: { xs: 'none', md: 'flex' }, flexDirection: 'column', justifyContent: 'space-between', p: 6, color: '#fff', position: 'relative', overflow: 'hidden',
        background: `radial-gradient(circle at 85% 12%, rgba(${brand.rgb.primaryLight},.45), transparent 42%), radial-gradient(circle at 10% 95%, rgba(${brand.rgb.glow},.22), transparent 40%), linear-gradient(160deg, ${look.ink}, #132238)` }}>
        <Brand name={storeName} />
        <Box sx={{ maxWidth: 460 }}>
          <Typography sx={{ fontSize: '2.5rem', fontWeight: 700, lineHeight: 1.12, letterSpacing: '-.02em', mb: 4, animation: `fadeUp .7s ${ease} both` }}>Run your store from one place.</Typography>
          <Stack spacing={2.5}>
            {points.map(([icon, title, text], i) => (
              <Stack key={title} direction="row" spacing={2} sx={{ animation: `fadeUp .7s ${ease} ${150 + i * 110}ms both` }}>
                <Box sx={{ display: 'grid', placeItems: 'center', width: 44, height: 44, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,.09)', border: '1px solid rgba(255,255,255,.14)', flexShrink: 0 }}>{icon}</Box>
                <Box>
                  <Typography sx={{ fontWeight: 600 }}>{title}</Typography>
                  <Typography variant="body2" sx={{ color: '#94a3b8' }}>{text}</Typography>
                </Box>
              </Stack>
            ))}
          </Stack>
        </Box>
        <Typography variant="caption" sx={{ color: '#64748b' }}>© {new Date().getFullYear()} {storeName}</Typography>
      </Box>

      <Box sx={{ display: 'grid', placeItems: 'center', p: { xs: 2.5, sm: 5 } }}>
        <Box component="form" onSubmit={submit} sx={{ width: '100%', maxWidth: 400, animation: `fadeUp .6s ${ease} both` }}>
          <Box sx={{ display: { md: 'none' }, mb: 4, '& p': { color: `${look.ink} !important` } }}><Brand name={storeName} /></Box>
          <Typography variant="h1" sx={{ fontSize: '1.9rem', mb: 0.75 }}>Welcome back</Typography>
          <Typography color="text.secondary" sx={{ mb: 3.5 }}>Sign in to the {storeName} admin panel.</Typography>
          <Stack spacing={2.25}>
            {error && <ErrorAlert sx={{ mb: 0 }}>{error}</ErrorAlert>}
            <TextField name="email" label="Email" type="email" autoComplete="username" required size="medium" value={email} onChange={(e) => setEmail(e.target.value)} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff' } }} />
            <TextField name="password" label="Password" type="password" autoComplete="current-password" required size="medium" value={password} onChange={(e) => setPassword(e.target.value)} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff' } }} />
            <Button type="submit" variant="contained" size="large" disabled={busy} sx={{ py: 1.4 }}>Sign in</Button>
            <Link href={STORE_URL} sx={{ textAlign: 'center' }}>Go to the {storeLabel(STORE)} shop</Link>
          </Stack>
        </Box>
      </Box>
    </Box>
  );
}

// `compact` shows icons only (with the names as tooltips)
function Sidebar({ storeName, compact, counts }) {
  const { pathname } = useLocation();

  return (
    <Stack sx={{ height: '100%', color: '#cbd5e1', background: `linear-gradient(180deg, ${look.ink} 0%, #111c30 100%)` }}>
      <Box sx={{ px: compact ? 2.25 : 2.5, height: TOPBAR, display: 'flex', alignItems: 'center', flexShrink: 0 }}>
        <Brand name={storeName} compact={compact} />
      </Box>

      <Box component="nav" aria-label="Admin sections" sx={{ flex: 1, overflowY: 'auto', px: 1.5, pb: 2 }}>
        {NAV.map((section) => (
          <Box key={section.group}>
            {compact
              ? <Divider sx={{ borderColor: 'rgba(148,163,184,.16)', my: 1.5, mx: 1 }} />
              : <Typography sx={{ px: 1.5, pt: 2.5, pb: 0.75, fontSize: '.7rem', fontWeight: 700, letterSpacing: '.12em', color: '#64748b' }}>{section.group.toUpperCase()}</Typography>}
            {section.items.map((item) => {
              const active = isActive(item, pathname);
              const count = item.badge ? counts?.[item.badge] || 0 : 0;
              const link = (
                <Box component={RouterLink} to={item.to} aria-current={active ? 'page' : undefined} aria-label={item.label}
                  sx={{
                    display: 'flex', alignItems: 'center', gap: 1.5, height: 44, px: compact ? 0 : 1.5, mb: 0.5, borderRadius: 2.5, textDecoration: 'none', position: 'relative',
                    justifyContent: compact ? 'center' : 'flex-start', fontWeight: active ? 600 : 500, fontSize: '.95rem',
                    color: active ? '#fff' : '#cbd5e1', transition: `background-color .2s, color .2s, transform .2s ${ease}`,
                    ...(active
                      ? { background: `linear-gradient(135deg, ${brand.primary.main}, ${brand.primary.mid})`, boxShadow: `0 8px 20px rgba(${brand.rgb.primary},.4)` }
                      : { '&:hover': { bgcolor: 'rgba(148,163,184,.12)', color: '#fff', transform: compact ? 'none' : 'translateX(3px)' } }),
                    '& svg': { fontSize: 22, flexShrink: 0 },
                  }}>
                  {compact ? <Badge badgeContent={count} color="secondary" overlap="circular">{item.icon}</Badge> : item.icon}
                  {!compact && <Box component="span" sx={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.label}</Box>}
                  {!compact && count > 0 && (
                    <Box component="span" sx={{ minWidth: 22, height: 22, px: 0.75, borderRadius: 99, display: 'grid', placeItems: 'center', fontSize: '.75rem', fontWeight: 700, bgcolor: active ? 'rgba(255,255,255,.22)' : 'secondary.main', color: active ? '#fff' : '#1a2e05' }}>{count}</Box>
                  )}
                </Box>
              );
              return compact ? <Tooltip key={item.to} title={item.label} placement="right" arrow>{link}</Tooltip> : <Box key={item.to}>{link}</Box>;
            })}
          </Box>
        ))}
      </Box>

      {!compact && (
        <Box sx={{ m: 1.5, p: 2, borderRadius: 3, bgcolor: 'rgba(148,163,184,.1)', border: '1px solid rgba(148,163,184,.14)' }}>
          <Typography sx={{ color: '#fff', fontWeight: 600, fontSize: '.9rem' }}>See it as a shopper</Typography>
          <Typography variant="caption" sx={{ color: '#94a3b8', display: 'block', mb: 1.25 }}>Open the {storeLabel(STORE)} shop in a new tab.</Typography>
          <Button component="a" href={STORE_URL} target="_blank" rel="noreferrer" size="small" variant="contained" endIcon={<OpenInNewIcon />} fullWidth>View {storeLabel(STORE)} shop</Button>
        </Box>
      )}
    </Stack>
  );
}

function AccountButton({ admin, onSignOut }) {
  const [anchor, setAnchor] = useState(null);
  const close = () => setAnchor(null);
  return (
    <>
      <Button onClick={(event) => setAnchor(event.currentTarget)} id="admin-account" aria-haspopup="menu" aria-label="Admin account" color="inherit"
        sx={{ borderRadius: 99, pl: 0.5, pr: { xs: 0.5, sm: 1.5 }, minWidth: 0, gap: 1, textTransform: 'none' }}>
        <Avatar sx={{ width: 36, height: 36, fontSize: '1rem', fontWeight: 700, background: `linear-gradient(135deg, ${brand.primary.main}, ${brand.primary.light})` }}>{admin.email.charAt(0).toUpperCase()}</Avatar>
        <Box sx={{ display: { xs: 'none', sm: 'block' }, textAlign: 'left', lineHeight: 1.2 }}>
          <Typography sx={{ fontSize: '.85rem', fontWeight: 600, maxWidth: 190 }} noWrap>{admin.email}</Typography>
          <Typography variant="caption" color="text.secondary">Administrator</Typography>
        </Box>
      </Button>
      <Menu id="admin-account-menu" anchorEl={anchor} open={!!anchor} onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        sx={{ '& .MuiMenu-paper': { minWidth: 220, mt: 1, border: 1, borderColor: 'divider', boxShadow: look.shadowLifted } }}>
        <Box sx={{ px: 2, py: 1 }}>
          <Typography variant="caption" color="text.secondary">Signed in as</Typography>
          <Typography noWrap sx={{ fontWeight: 600, maxWidth: 240 }}>{admin.email}</Typography>
        </Box>
        <Divider sx={{ my: 0.5 }} />
        <MenuItem component={RouterLink} to="/settings/store" onClick={close}><ListItemIcon><SettingsOutlinedIcon fontSize="small" /></ListItemIcon>Store config</MenuItem>
        <MenuItem component={RouterLink} to="/settings/password" onClick={close}><ListItemIcon><LockOutlinedIcon fontSize="small" /></ListItemIcon>Change password</MenuItem>
        <MenuItem component="a" href={STORE_URL} target="_blank" rel="noreferrer" onClick={close}><ListItemIcon><OpenInNewIcon fontSize="small" /></ListItemIcon>View {storeLabel(STORE)} shop</MenuItem>
        <Divider sx={{ my: 0.5 }} />
        <MenuItem onClick={() => { close(); onSignOut(); }}><ListItemIcon><LogoutIcon fontSize="small" /></ListItemIcon>Sign out</MenuItem>
      </Menu>
    </>
  );
}

// The look of cards and tables everywhere inside the admin workspace
const workspace = {
  '& .MuiPaper-root': { borderRadius: '14px', borderColor: look.line, boxShadow: look.shadow },
  '& .MuiTableHead-root .MuiTableCell-root': { bgcolor: look.soft, color: look.muted, borderBottom: `1px solid ${look.line}`, py: 1.5 },
  '& .MuiTableBody-root .MuiTableCell-root': { borderColor: '#eef1f6' },
  '& .MuiTableBody-root .MuiTableRow-hover:hover': { bgcolor: `${look.soft} !important` },
  '& .MuiOutlinedInput-root': { bgcolor: '#fff' },
};

function Shell() {
  const dispatch = useDispatch();
  const location = useLocation();
  const storeName = useSelector((state) => state.store.settings.store_name);
  const admin = useSelector((state) => state.adminAuth.admin);
  const counts = useSelector((state) => state.adminDashboard.summary.data);
  const [menuOpen, setMenuOpen] = useState(false);
  const [compact, setCompact] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_KEY) === 'compact'; } catch { return false; }
  });

  // Keeps the "waiting to ship" count fresh as the admin moves around
  useEffect(() => { dispatch(fetchDashboard()); }, [dispatch, location.pathname]);
  useEffect(() => { setMenuOpen(false); }, [location.pathname, location.search]);

  function toggleCompact() {
    setCompact((now) => {
      try { localStorage.setItem(SIDEBAR_KEY, now ? 'wide' : 'compact'); } catch { /* ignore */ }
      return !now;
    });
  }

  const current = ALL_ITEMS.find((item) => isActive(item, location.pathname));
  const width = compact ? NARROW : WIDE;
  const waiting = counts?.toFulfil || 0;

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default', color: 'text.primary' }}>
      {/* Phones and tablets: the menu slides in */}
      <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} sx={{ display: { md: 'none' }, '& .MuiDrawer-paper': { width: WIDE, border: 0 } }}>
        <Sidebar storeName={storeName} counts={counts} />
      </Drawer>
      {/* Computers: always there, wide or icons only */}
      <Box sx={{ display: { xs: 'none', md: 'block' }, width, flexShrink: 0, transition: `width .25s ${ease}` }}>
        <Box data-admin-sidebar={compact ? 'compact' : 'wide'} sx={{ position: 'fixed', top: 0, bottom: 0, left: 0, width, transition: `width .25s ${ease}`, overflow: 'hidden', boxShadow: '4px 0 24px rgba(15,23,42,.12)' }}>
          <Sidebar storeName={storeName} compact={compact} counts={counts} />
        </Box>
      </Box>

      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <Box component="header" sx={{ position: 'sticky', top: 0, zIndex: 1100, height: TOPBAR, display: 'flex', alignItems: 'center', gap: 1, px: { xs: 1.5, sm: 3 },
          bgcolor: 'rgba(255,255,255,.86)', backdropFilter: 'saturate(160%) blur(12px)', borderBottom: 1, borderColor: 'divider' }}>
          <IconButton aria-label="Open menu" onClick={() => setMenuOpen(true)} sx={{ display: { md: 'none' } }}><MenuIcon /></IconButton>
          <Tooltip title={compact ? 'Show menu names' : 'Icons only'}>
            <IconButton aria-label={compact ? 'Expand menu' : 'Collapse menu'} onClick={toggleCompact} sx={{ display: { xs: 'none', md: 'inline-flex' } }}>
              <MenuOpenIcon sx={{ transform: compact ? 'rotate(180deg)' : 'none', transition: `transform .25s ${ease}` }} />
            </IconButton>
          </Tooltip>
          <Stack direction="row" spacing={0.5} aria-label="You are here" sx={{ alignItems: 'center', minWidth: 0, fontSize: '.92rem', color: 'text.secondary' }}>
            <Link component={RouterLink} to="/" underline="hover" color="inherit" sx={{ display: { xs: 'none', sm: 'inline' } }}>Admin</Link>
            <ChevronRightIcon sx={{ fontSize: 18, display: { xs: 'none', sm: 'block' } }} />
            <Typography noWrap sx={{ fontWeight: 600, color: 'text.primary' }}>{current ? current.label : 'Admin'}</Typography>
          </Stack>
          <Box sx={{ flex: 1 }} />
          <StoreSwitcher />
          <Tooltip title={waiting ? `${waiting} order${waiting === 1 ? '' : 's'} waiting to ship` : 'No orders waiting to ship'}>
            <IconButton component={RouterLink} to="/orders?filter=processing" aria-label="Orders waiting to ship">
              <Badge badgeContent={waiting} color="secondary"><LocalShippingOutlinedIcon /></Badge>
            </IconButton>
          </Tooltip>
          <Button component="a" href={STORE_URL} target="_blank" rel="noreferrer" variant="outlined" size="small" endIcon={<OpenInNewIcon />} sx={{ display: { xs: 'none', lg: 'inline-flex' }, mx: 1 }}>View shop</Button>
          <AccountButton admin={admin} onSignOut={() => dispatch(adminLogout())} />
        </Box>

        <Box component="main" sx={{ flex: 1, minWidth: 0, p: { xs: 2, sm: 3, lg: 4 }, ...workspace }}>
          <Enter id={location.pathname} sx={{ maxWidth: 1280, mx: 'auto' }}>
            <Routes>
              <Route index element={<Dashboard />} />
              <Route path="orders" element={<OrderList />} />
              <Route path="orders/:id" element={<OrderDetail />} />
              <Route path="products" element={<ProductList />} />
              <Route path="products/new" element={<NewProduct />} />
              <Route path="products/:id" element={<EditProduct />} />
              <Route path="categories" element={<Categories />} />
              <Route path="customers" element={<CustomerList />} />
              <Route path="customers/:id" element={<CustomerDetail />} />
              <Route path="sellers" element={<SellerList />} />
              <Route path="sellers/:id" element={<SellerDetail />} />
              <Route path="support" element={<SupportList />} />
              <Route path="support/:id" element={<SupportDetail />} />
              <Route path="banner" element={<Banner />} />
              <Route path="coupons" element={<Coupons />} />
              <Route path="reviews" element={<Reviews />} />
              <Route path="settings" element={<Navigate to="/settings/store" replace />} />
              <Route path="settings/store" element={<Settings section="store" />} />
              <Route path="settings/tax" element={<Settings section="tax" />} />
              <Route path="settings/delivery" element={<Settings section="delivery" />} />
              <Route path="settings/password" element={<ChangePassword />} />
              <Route path="*" element={<Typography>Page not found. <Link component={RouterLink} to="/">Back to dashboard</Link></Typography>} />
            </Routes>
          </Enter>
        </Box>
      </Box>
    </Box>
  );
}

export default function AdminApp() {
  const dispatch = useDispatch();
  const { admin, checked } = useSelector((state) => state.adminAuth);

  useEffect(() => { dispatch(fetchAdmin()); }, [dispatch]);

  return (
    <ThemeProvider theme={adminTheme}>
      {!checked ? <Loading fullPage /> : admin ? <Shell /> : <Login />}
    </ThemeProvider>
  );
}
