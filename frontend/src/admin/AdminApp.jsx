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
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PercentOutlinedIcon from '@mui/icons-material/PercentOutlined';
import StoreMallDirectoryOutlinedIcon from '@mui/icons-material/StoreMallDirectoryOutlined';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import ShoppingCartCheckoutOutlinedIcon from '@mui/icons-material/ShoppingCartCheckoutOutlined';
import LogoutIcon from '@mui/icons-material/Logout';
import MenuIcon from '@mui/icons-material/Menu';
import MenuOpenIcon from '@mui/icons-material/MenuOpen';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import PeopleAltOutlinedIcon from '@mui/icons-material/PeopleAltOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import SpaceDashboardOutlinedIcon from '@mui/icons-material/SpaceDashboardOutlined';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import LocalOfferOutlinedIcon from '@mui/icons-material/LocalOfferOutlined';
import CalculateOutlinedIcon from '@mui/icons-material/CalculateOutlined';
import RateReviewOutlinedIcon from '@mui/icons-material/RateReviewOutlined';
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined';
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined';
import MailOutlineIcon from '@mui/icons-material/MailOutlined';
import RequestQuoteOutlinedIcon from '@mui/icons-material/RequestQuoteOutlined';
import TravelExploreOutlinedIcon from '@mui/icons-material/TravelExploreOutlined';
import WarehouseOutlinedIcon from '@mui/icons-material/WarehouseOutlined';
import LocalMallOutlinedIcon from '@mui/icons-material/LocalMallOutlined';
import PointOfSaleOutlinedIcon from '@mui/icons-material/PointOfSaleOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined';
import { adminLogin, adminLogout, fetchAdmin } from '../slices/adminAuthSlice.js';
import { getInboxUnread, saveSharePicture, sharePicturesNeeded } from '../services/adminService.js';
import { makeSharePicturesSoon } from '../utils/sharePictures.js';
import { fetchDashboard } from '../slices/adminDashboardSlice.js';
import { Enter } from '../components/motion.jsx';
import { LogoMark } from '../components/Logo.jsx';
import { LOGO_MARKS } from '../components/logoMarks.js';
import { ErrorAlert, Loading } from '../components/ui.jsx';
import { admin as look, adminTheme, ease } from '../theme.js';
import { currentStore, siteUrl, storeLabel, STORES, switchAdminStore } from '../site.js';
import Dashboard from './Dashboard.jsx';
import { ProductList, ProductView } from './Products.jsx';
import Categories from './Categories.jsx';
import { OrderDetail, OrderList } from './Orders.jsx';
import { CustomerDetail, CustomerList } from './Customers.jsx';
import { SupportDetail, SupportList } from './Support.jsx';
import { SellerDetail, SellerList } from './Sellers.jsx';
import Banner from './Banner.jsx';
import Coupons from './Coupons.jsx';
import Reviews from './Reviews.jsx';
import Settings, { ChangePassword } from './Settings.jsx';
import RateCalculator from './RateCalculator.jsx';
import Offers from './Offers.jsx';
import Notifications from './Notifications.jsx';
import Inbox from './Inbox.jsx';
import Enquiries from './Enquiries.jsx';
import Stock from './Stock.jsx';
import Purchases from './Purchases.jsx';
import OfflineSales from './OfflineSales.jsx';
import SaleInvoice from './SaleInvoice.jsx';
import Expenses from './Expenses.jsx';
import Accounts from './Accounts.jsx';
import Logins from './Logins.jsx';
import { brand } from '../brand.js';
import PasswordField from '../components/PasswordField.jsx';

const WIDE = 264;
const NARROW = 78;
const TOPBAR = 64;
const SIDEBAR_KEY = 'adminSidebar';

// The side menu, in the order the work is done: selling first, settings last. `badge` names a
// figure from the dashboard summary to show as a count on the item. `main`: for the main admin
// login only (a shop's own login sees its shop only, and sellers sell in either shop).
const NAV = [
  { items: [
    { to: '/', label: 'Dashboard', icon: <SpaceDashboardOutlinedIcon />, exact: true },
  ] },
  { group: 'Sales', items: [
    { to: '/orders', label: 'Orders', icon: <ReceiptLongOutlinedIcon />, badge: 'toFulfil' },
    { to: '/customers', label: 'Customers', icon: <PeopleAltOutlinedIcon /> },
    { to: '/support', label: 'Support', icon: <SupportAgentOutlinedIcon />, badge: 'supportOpen' },
    { to: '/enquiries', label: 'Bulk enquiries', icon: <RequestQuoteOutlinedIcon />, badge: 'enquiriesNew' },
    { to: '/inbox', label: 'Sales inbox', icon: <MailOutlineIcon />, badge: 'inboxUnread' },
  ] },
  { group: 'Catalogue', items: [
    { to: '/products', label: 'Products', icon: <Inventory2OutlinedIcon />, badge: 'pendingProducts' },
    { to: '/categories', label: 'Categories', icon: <CategoryOutlinedIcon /> },
    { to: '/reviews', label: 'Reviews', icon: <RateReviewOutlinedIcon />, badge: 'pendingReviews' },
    { to: '/sellers', label: 'Sellers', icon: <StoreMallDirectoryOutlinedIcon />, badge: 'pendingSellers', main: true },
  ] },
  { group: 'Inventory & accounts', items: [
    { to: '/stock', label: 'Stock', icon: <WarehouseOutlinedIcon /> },
    { to: '/purchases', label: 'Purchases', icon: <LocalMallOutlinedIcon /> },
    { to: '/sales', label: 'Offline sales', icon: <PointOfSaleOutlinedIcon /> },
    { to: '/expenses', label: 'Expenses', icon: <PaymentsOutlinedIcon /> },
    { to: '/accounts', label: 'Accounts', icon: <AccountBalanceOutlinedIcon /> },
  ] },
  { group: 'Marketing', items: [
    { to: '/banner', label: 'Home banners', icon: <ImageOutlinedIcon /> },
    { to: '/coupons', label: 'Discount codes', icon: <LocalOfferOutlinedIcon /> },
    { to: '/offers', label: 'Offers', icon: <CampaignOutlinedIcon /> },
  ] },
  { group: 'Settings', items: [
    { to: '/settings/store', label: 'Store details', icon: <StorefrontOutlinedIcon /> },
    { to: '/settings/orders', label: 'Online orders', icon: <ShoppingCartCheckoutOutlinedIcon /> },
    { to: '/settings/tax', label: 'Taxes', icon: <PercentOutlinedIcon /> },
    { to: '/settings/delivery', label: 'Shipping', icon: <LocalShippingOutlinedIcon /> },
    // Shiprocket's couriers and rates: only while the shop uses Shiprocket
    { to: '/rate-calculator', label: 'Rate calculator', icon: <CalculateOutlinedIcon />, shiprocket: true },
    { to: '/settings/notifications', label: 'Notifications', icon: <NotificationsActiveOutlinedIcon /> },
    { to: '/settings/search', label: 'Google search', icon: <TravelExploreOutlinedIcon /> },
    { to: '/logins', label: 'Logins', icon: <ManageAccountsOutlinedIcon />, main: true },
  ] },
];
const isActive = (item, pathname) => (item.exact ? pathname === item.to : pathname.startsWith(item.to));

// The shop being managed, and its own site for "View store"
const STORE = currentStore();
const STORE_URL = siteUrl(STORE);

// Which shop the panel is working on. Products, categories, banners, orders, support and the
// shop's own settings all belong to one shop; sellers are shared by both.
// Switching starts the panel again on the other shop, in the same section (but not on an
// item of the shop being left, such as one order). A shop's own login has only its shop.
function StoreSwitcher({ admin }) {
  const { pathname } = useLocation();
  const target = pathname.startsWith('/settings') ? pathname : `/${pathname.split('/')[1] || ''}`;
  const shops = STORES.filter((store) => (admin.stores || []).includes(store.id));
  if (shops.length < 2) {
    return <Typography sx={{ fontWeight: 600, fontSize: '.9rem', color: 'primary.main', px: 1.25, py: 0.5, bgcolor: look.soft, borderRadius: 2, border: 1, borderColor: 'divider' }}>{storeLabel(STORE)}</Typography>;
  }
  return (
    <ToggleButtonGroup exclusive size="small" value={STORE} aria-label="Shop being managed" data-store-switch
      onChange={(event, id) => { if (id && id !== STORE) switchAdminStore(id, target); }}
      sx={{ bgcolor: look.soft, borderRadius: 2, p: 0.4, border: 1, borderColor: 'divider', flexShrink: 0,
        '& .MuiToggleButton-root': { border: 0, borderRadius: '6px !important', px: { xs: 1.25, sm: 1.75 }, py: 0.35, fontWeight: 600, fontSize: '.85rem', textTransform: 'none', color: 'text.secondary' },
        '& .MuiToggleButton-root.Mui-selected, & .MuiToggleButton-root.Mui-selected:hover': { color: 'primary.main', bgcolor: '#fff', boxShadow: '0 1px 2px rgba(15,23,42,.12)' } }}>
      {shops.map((store) => (
        <ToggleButton key={store.id} value={store.id} aria-label={`${store.name} shop`}>
          <Tooltip title={store.description}><span>{store.name}</span></Tooltip>
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

// A thin scrollbar that blends into the dark sidebar, shown only when the menu is taller than the window
const darkScroll = {
  scrollbarWidth: 'thin', scrollbarColor: 'rgba(148,163,184,.35) transparent',
  '&::-webkit-scrollbar': { width: 6 },
  '&::-webkit-scrollbar-track': { background: 'transparent' },
  '&::-webkit-scrollbar-thumb': { background: 'rgba(148,163,184,.35)', borderRadius: 3 },
  '&::-webkit-scrollbar-thumb:hover': { background: 'rgba(148,163,184,.6)' },
};

// The KR mark and name of the shop being managed. `light` is for the dark sidebar.
function Brand({ name, compact, light = true }) {
  return (
    <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', minWidth: 0 }}>
      <LogoMark size={36} art={LOGO_MARKS[STORE] || LOGO_MARKS.hills} label={name} />
      {!compact && (
        <Box sx={{ minWidth: 0 }}>
          <Typography noWrap sx={{ fontWeight: 700, fontSize: '.95rem', lineHeight: 1.25, color: light ? '#fff' : look.ink }}>{name}</Typography>
          <Typography sx={{ fontSize: '.75rem', lineHeight: 1.2, color: light ? '#94a3b8' : look.muted }}>Admin</Typography>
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

  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: { xs: 2, sm: 4 }, bgcolor: look.canvas }}>
      <Box sx={{ width: '100%', maxWidth: 400 }}>
        <Box component="form" onSubmit={submit} sx={{ p: { xs: 3, sm: 4 }, bgcolor: '#fff', border: 1, borderColor: 'divider', borderRadius: 3, boxShadow: look.shadow }}>
          <Box sx={{ mb: 3 }}><Brand name={storeName} light={false} /></Box>
          <Typography variant="h1" sx={{ fontSize: '1.35rem', mb: 0.5 }}>Sign in</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>Use your admin email and password.</Typography>
          <Stack spacing={2}>
            {error && <ErrorAlert sx={{ mb: 0 }}>{error}</ErrorAlert>}
            <TextField name="email" label="Email" type="email" autoComplete="username" required size="medium" value={email} onChange={(e) => setEmail(e.target.value)} />
            <PasswordField name="password" label="Password" autoComplete="current-password" required size="medium" value={password} onChange={(e) => setPassword(e.target.value)} />
            <Button type="submit" variant="contained" size="large" disabled={busy} sx={{ py: 1.2 }}>Sign in</Button>
          </Stack>
        </Box>
        <Typography variant="body2" sx={{ textAlign: 'center', mt: 2.5 }}>
          <Link href={STORE_URL} color="text.secondary" underline="hover">Go to the {storeLabel(STORE)} shop</Link>
        </Typography>
      </Box>
    </Box>
  );
}

// `compact` shows icons only (with the names as tooltips)
function Sidebar({ storeName, compact, counts, main }) {
  const { pathname } = useLocation();
  const shiprocketOn = useSelector((state) => state.store.settings.shiprocket) !== false;

  return (
    <Stack sx={{ height: '100%', color: '#cbd5e1', bgcolor: look.ink }}>
      <Box sx={{ px: compact ? 2.25 : 2.25, height: TOPBAR, display: 'flex', alignItems: 'center', flexShrink: 0, borderBottom: '1px solid rgba(148,163,184,.12)' }}>
        <Brand name={storeName} compact={compact} />
      </Box>

      <Box component="nav" aria-label="Admin sections" sx={{ flex: 1, overflowY: 'auto', overscrollBehavior: 'contain', px: 1.25, py: 1, ...darkScroll }}>
        {NAV.map((section, index) => (
          <Box key={section.group || index}>
            {section.group && (compact
              ? <Divider sx={{ borderColor: 'rgba(148,163,184,.14)', my: 1.25, mx: 1 }} />
              : <Typography sx={{ px: 1.5, pt: 2, pb: 0.5, fontSize: '.7rem', fontWeight: 600, letterSpacing: '.08em', color: '#64748b' }}>{section.group.toUpperCase()}</Typography>)}
            {section.items.filter((item) => (main || !item.main) && (shiprocketOn || !item.shiprocket)).map((item) => {
              const active = isActive(item, pathname);
              const count = item.badge ? counts?.[item.badge] || 0 : 0;
              const link = (
                <Box component={RouterLink} to={item.to} aria-current={active ? 'page' : undefined} aria-label={item.label}
                  sx={{
                    display: 'flex', alignItems: 'center', gap: 1.5, height: 38, px: compact ? 0 : 1.5, mb: 0.25, borderRadius: 1.5, textDecoration: 'none', position: 'relative',
                    justifyContent: compact ? 'center' : 'flex-start', fontWeight: active ? 600 : 500, fontSize: '.9rem',
                    color: active ? '#fff' : '#cbd5e1', transition: 'background-color .15s, color .15s',
                    ...(active
                      ? { bgcolor: 'rgba(148,163,184,.16)', '&::before': { content: '""', position: 'absolute', left: 0, top: 9, bottom: 9, width: 3, borderRadius: 2, bgcolor: brand.primary.light } }
                      : { '&:hover': { bgcolor: 'rgba(148,163,184,.08)', color: '#fff' } }),
                    '& svg': { fontSize: 20, flexShrink: 0, color: active ? brand.primary.light : 'inherit' },
                  }}>
                  {compact ? <Badge badgeContent={count} color="secondary" overlap="circular">{item.icon}</Badge> : item.icon}
                  {!compact && <Box component="span" sx={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.label}</Box>}
                  {!compact && count > 0 && (
                    <Box component="span" sx={{ minWidth: 20, height: 20, px: 0.75, borderRadius: 99, display: 'grid', placeItems: 'center', fontSize: '.72rem', fontWeight: 700, bgcolor: 'secondary.main', color: 'secondary.contrastText' }}>{count}</Box>
                  )}
                </Box>
              );
              return compact ? <Tooltip key={item.to} title={item.label} placement="right" arrow>{link}</Tooltip> : <Box key={item.to}>{link}</Box>;
            })}
          </Box>
        ))}
      </Box>
    </Stack>
  );
}

function AccountButton({ admin, onSignOut }) {
  const [anchor, setAnchor] = useState(null);
  const close = () => setAnchor(null);
  return (
    <>
      <Button onClick={(event) => setAnchor(event.currentTarget)} id="admin-account" aria-haspopup="menu" aria-label="Admin account" color="inherit"
        sx={{ borderRadius: 2, pl: 0.5, pr: { xs: 0.5, sm: 1.25 }, minWidth: 0, gap: 1, textTransform: 'none' }}>
        <Avatar sx={{ width: 32, height: 32, fontSize: '.9rem', fontWeight: 700, bgcolor: 'primary.main' }}>{admin.email.charAt(0).toUpperCase()}</Avatar>
        <Box sx={{ display: { xs: 'none', sm: 'block' }, textAlign: 'left', lineHeight: 1.2 }}>
          <Typography sx={{ fontSize: '.85rem', fontWeight: 600, maxWidth: 190 }} noWrap>{admin.email}</Typography>
          <Typography variant="caption" color="text.secondary">{admin.main === false ? `${(admin.stores || []).map(storeLabel).join(' and ')} admin` : 'Administrator'}</Typography>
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
  '& .MuiPaper-root': { borderRadius: '10px', borderColor: look.line, boxShadow: look.shadow },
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
  const summary = useSelector((state) => state.adminDashboard.summary.data);
  const [inboxUnread, setInboxUnread] = useState(0);
  const counts = { ...summary, inboxUnread };
  const [menuOpen, setMenuOpen] = useState(false);
  const [compact, setCompact] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_KEY) === 'compact'; } catch { return false; }
  });

  // Copies of the products' main photos for link previews that are still to make (utils/sharePictures.js)
  useEffect(() => makeSharePicturesSoon(sharePicturesNeeded, saveSharePicture), []);
  // Keeps the counts in the side menu fresh as the admin moves around
  useEffect(() => { dispatch(fetchDashboard()); }, [dispatch, location.pathname]);
  // The sales mailbox's unread emails: on moving around, and when the inbox reads or marks one
  useEffect(() => {
    let live = true;
    const check = () => getInboxUnread().then((answer) => { if (live) setInboxUnread(answer.unread || 0); }).catch(() => {});
    check();
    window.addEventListener('inbox-changed', check);
    return () => { live = false; window.removeEventListener('inbox-changed', check); };
  }, [location.pathname]);
  useEffect(() => { setMenuOpen(false); }, [location.pathname, location.search]);

  function toggleCompact() {
    setCompact((now) => {
      try { localStorage.setItem(SIDEBAR_KEY, now ? 'wide' : 'compact'); } catch { /* ignore */ }
      return !now;
    });
  }

  const width = compact ? NARROW : WIDE;

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default', color: 'text.primary' }}>
      {/* Phones and tablets: the menu slides in */}
      <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} sx={{ display: { md: 'none' }, '& .MuiDrawer-paper': { width: WIDE, border: 0 } }}>
        <Sidebar storeName={storeName} counts={counts} main={admin.main !== false} />
      </Drawer>
      {/* Computers: always there, wide or icons only */}
      <Box sx={{ display: { xs: 'none', md: 'block' }, width, flexShrink: 0, transition: `width .25s ${ease}` }}>
        <Box data-admin-sidebar={compact ? 'compact' : 'wide'} sx={{ position: 'fixed', top: 0, bottom: 0, left: 0, width, transition: `width .25s ${ease}`, overflow: 'hidden' }}>
          <Sidebar storeName={storeName} compact={compact} counts={counts} main={admin.main !== false} />
        </Box>
      </Box>

      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <Box component="header" sx={{ position: 'sticky', top: 0, zIndex: 1100, height: TOPBAR, display: 'flex', alignItems: 'center', gap: 1, px: { xs: 1.5, sm: 3 },
          bgcolor: '#fff', borderBottom: 1, borderColor: 'divider' }}>
          <IconButton aria-label="Open menu" onClick={() => setMenuOpen(true)} sx={{ display: { md: 'none' } }}><MenuIcon /></IconButton>
          <Tooltip title={compact ? 'Show menu names' : 'Icons only'}>
            <IconButton aria-label={compact ? 'Expand menu' : 'Collapse menu'} onClick={toggleCompact} sx={{ display: { xs: 'none', md: 'inline-flex' } }}>
              <MenuOpenIcon sx={{ transform: compact ? 'rotate(180deg)' : 'none', transition: `transform .25s ${ease}` }} />
            </IconButton>
          </Tooltip>
          <Typography variant="body2" color="text.secondary" sx={{ display: { xs: 'none', sm: 'block' }, ml: 1 }}>Shop</Typography>
          <StoreSwitcher admin={admin} />
          <Box sx={{ flex: 1 }} />
          <Button component="a" href={STORE_URL} target="_blank" rel="noreferrer" color="inherit" size="small" endIcon={<OpenInNewIcon sx={{ fontSize: '16px !important' }} />}
            sx={{ display: { xs: 'none', md: 'inline-flex' }, mr: 1, color: 'text.secondary', fontWeight: 500, textTransform: 'none' }}>View shop</Button>
          <AccountButton admin={admin} onSignOut={() => dispatch(adminLogout())} />
        </Box>

        <Box component="main" sx={{ flex: 1, minWidth: 0, p: { xs: 2, sm: 3, lg: 4 }, ...workspace }}>
          <Enter id={location.pathname} sx={{ maxWidth: 1280, mx: 'auto' }}>
            <Routes>
              <Route index element={<Dashboard />} />
              <Route path="orders" element={<OrderList />} />
              <Route path="orders/:id" element={<OrderDetail />} />
              <Route path="products" element={<ProductList />} />
              <Route path="products/:id" element={<ProductView />} />
              <Route path="categories" element={<Categories />} />
              <Route path="customers" element={<CustomerList />} />
              <Route path="customers/:id" element={<CustomerDetail />} />
              {admin.main !== false && <Route path="sellers" element={<SellerList />} />}
              {admin.main !== false && <Route path="sellers/:id" element={<SellerDetail />} />}
              {admin.main !== false && <Route path="logins" element={<Logins />} />}
              <Route path="support" element={<SupportList />} />
              <Route path="support/:id" element={<SupportDetail />} />
              <Route path="banner" element={<Banner />} />
              <Route path="coupons" element={<Coupons />} />
              <Route path="offers" element={<Offers />} />
              <Route path="reviews" element={<Reviews />} />
              <Route path="settings" element={<Navigate to="/settings/store" replace />} />
              <Route path="settings/store" element={<Settings section="store" />} />
              <Route path="settings/orders" element={<Settings section="orders" />} />
              <Route path="settings/tax" element={<Settings section="tax" />} />
              <Route path="settings/delivery" element={<Settings section="delivery" />} />
              <Route path="settings/password" element={<ChangePassword />} />
              <Route path="settings/notifications" element={<Notifications />} />
              <Route path="settings/search" element={<Settings section="search" />} />
              <Route path="inbox" element={<Inbox />} />
              <Route path="enquiries" element={<Enquiries />} />
              <Route path="stock" element={<Stock />} />
              <Route path="purchases" element={<Purchases />} />
              <Route path="sales" element={<OfflineSales />} />
              <Route path="expenses" element={<Expenses />} />
              <Route path="accounts" element={<Accounts />} />
              <Route path="rate-calculator" element={<RateCalculator />} />
              {/* Any other address (one typed by hand, or /login or /register signed in from) opens the dashboard, as in the seller panel */}
              <Route path="*" element={<Navigate to="/" replace />} />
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
  // A shop's own login opened on the other shop (the shop chosen last in this browser) starts again on its own
  const otherShop = !!admin && Array.isArray(admin.stores) && admin.stores.length > 0 && !admin.stores.includes(STORE);

  useEffect(() => { dispatch(fetchAdmin()); }, [dispatch]);
  useEffect(() => { if (otherShop) switchAdminStore(admin.stores[0], '/'); }, [otherShop, admin]);

  return (
    <ThemeProvider theme={adminTheme}>
      {!checked || otherShop ? <Loading fullPage /> : admin ? (
        <Routes>
          {/* An offline sale's invoice opens on its own, so only the invoice is printed */}
          <Route path="sales/:id/invoice" element={<SaleInvoice />} />
          <Route path="*" element={<Shell />} />
        </Routes>
      ) : <Login />}
    </ThemeProvider>
  );
}
