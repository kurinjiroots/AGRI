import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import Autocomplete from '@mui/material/Autocomplete';
import Avatar from '@mui/material/Avatar';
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
import RemoveShoppingCartOutlinedIcon from '@mui/icons-material/RemoveShoppingCartOutlined';
import LogoutIcon from '@mui/icons-material/Logout';
import MenuIcon from '@mui/icons-material/Menu';
import MenuOpenIcon from '@mui/icons-material/MenuOpen';
import NotificationsNoneOutlinedIcon from '@mui/icons-material/NotificationsNoneOutlined';
import SearchIcon from '@mui/icons-material/Search';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import TaskAltOutlinedIcon from '@mui/icons-material/TaskAltOutlined';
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
import AdsClickOutlinedIcon from '@mui/icons-material/AdsClickOutlined';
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
import { admin as look, adminTheme, displayFont, ease } from '../theme.js';
import { darkScroll, isActive, SideLink, SignInShell, TabBar, topBar, workspace, workspacePadding } from './panelFrame.jsx';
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
import Carts from './Carts.jsx';
import Notifications from './Notifications.jsx';
import Inbox from './Inbox.jsx';
import Enquiries from './Enquiries.jsx';
import Stock from './Stock.jsx';
import Purchases from './Purchases.jsx';
import OfflineSales from './OfflineSales.jsx';
import SaleInvoice from './SaleInvoice.jsx';
import OrderInvoice from './OrderInvoice.jsx';
import Expenses from './Expenses.jsx';
import Accounts from './Accounts.jsx';
import Logins from './Logins.jsx';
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
    { to: '/orders', label: 'Orders', icon: <ReceiptLongOutlinedIcon />, badge: 'ordersWaiting' },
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
    { to: '/carts', label: 'Carts & wishlists', icon: <RemoveShoppingCartOutlinedIcon /> },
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
    { to: '/settings/ads', label: 'Meta ads', icon: <AdsClickOutlinedIcon /> },
    { to: '/logins', label: 'Logins', icon: <ManageAccountsOutlinedIcon />, main: true },
  ] },
];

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
    return <Typography sx={{ fontWeight: 600, fontSize: '.85rem', color: 'text.primary', px: 1.5, py: 0.6, bgcolor: look.canvas, borderRadius: 2.5, border: 1, borderColor: 'divider', whiteSpace: 'nowrap' }}>{storeLabel(STORE)}</Typography>;
  }
  return (
    <ToggleButtonGroup exclusive size="small" value={STORE} aria-label="Shop being managed" data-store-switch
      onChange={(event, id) => { if (id && id !== STORE) switchAdminStore(id, target); }}
      sx={{ flexShrink: 0, '& .MuiToggleButton-root': { px: { xs: 1.1, sm: 1.5 }, py: 0.3, fontSize: '.82rem', whiteSpace: 'nowrap' } }}>
      {shops.map((store) => (
        <ToggleButton key={store.id} value={store.id} aria-label={`${store.name} shop`}>
          <Tooltip title={store.description}><span>{store.name}</span></Tooltip>
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

// The mark and name of the shop being managed. `light` is for the dark side menu.
function Brand({ name, compact, light = true }) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
      <LogoMark size={38} art={LOGO_MARKS[STORE] || LOGO_MARKS.hills} label={name} />
      {!compact && (
        <Box sx={{ minWidth: 0 }}>
          <Typography noWrap sx={{ fontFamily: displayFont, fontWeight: 700, fontSize: '.98rem', lineHeight: 1.25, color: light ? '#fff' : look.ink }}>{name}</Typography>
          <Typography sx={{ fontSize: '.75rem', lineHeight: 1.3, color: light ? look.sideMuted : look.muted }}>Admin panel</Typography>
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
    <SignInShell art={LOGO_MARKS[STORE] || LOGO_MARKS.hills} name={storeName} role="Admin panel" onSubmit={submit}
      headline="Run the whole shop from one place."
      points={['Orders, shipping and invoices', 'Products, stock and offers', 'Sales, customers and accounts']}
      footnote={`For the ${storeName || storeLabel(STORE)} team only.`}
      footer={<Link href={STORE_URL} color="inherit" underline="hover">Go to the {storeLabel(STORE)} shop</Link>}>
      <Typography variant="h1" sx={{ fontSize: '1.6rem', mb: 0.5 }}>Sign in</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>Use your admin email and password.</Typography>
      <Stack spacing={2}>
        {error && <ErrorAlert sx={{ mb: 0 }}>{error}</ErrorAlert>}
        <TextField name="email" label="Email" type="email" autoComplete="username" required size="medium" value={email} onChange={(e) => setEmail(e.target.value)} />
        <PasswordField name="password" label="Password" autoComplete="current-password" required size="medium" value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button type="submit" variant="contained" size="large" disabled={busy} sx={{ py: 1.25 }}>Sign in</Button>
      </Stack>
    </SignInShell>
  );
}

// The menu items this admin has, in their groups
function useMenu(main) {
  const shiprocketOn = useSelector((state) => state.store.settings.shiprocket) !== false;
  return useMemo(() => NAV.map((section) => ({
    ...section,
    items: section.items.filter((item) => (main || !item.main) && (shiprocketOn || !item.shiprocket)),
  })), [main, shiprocketOn]);
}

// The page being looked at: its menu item and that item's group ("Sales", "Catalogue").
// `inside`: on something within it (one order), so the item's name links back to the list.
function usePlace(menu) {
  const { pathname } = useLocation();
  for (const section of menu) {
    const item = section.items.find((one) => isActive(one, pathname));
    if (item) return { group: section.group || 'Overview', item, inside: pathname !== item.to };
  }
  if (pathname.startsWith('/settings/password')) return { group: 'Account', item: { to: pathname, label: 'Change password' } };
  return { group: 'Overview', item: null };
}

// `compact` shows icons only (with the names as tooltips)
function Sidebar({ storeName, compact, counts, menu, admin, onSignOut }) {
  const { pathname } = useLocation();

  return (
    <Stack sx={{ height: '100%', color: look.sideInk, background: look.side }}>
      <Box sx={{ px: compact ? 2 : 2.25, height: TOPBAR + 8, display: 'flex', alignItems: 'center', flexShrink: 0, borderBottom: `1px solid ${look.sideLine}` }}>
        <Brand name={storeName} compact={compact} />
      </Box>

      <Box component="nav" aria-label="Admin sections" sx={{ flex: 1, overflowY: 'auto', overscrollBehavior: 'contain', px: 1.5, py: 1.25, ...darkScroll }}>
        {menu.map((section, index) => (
          <Box key={section.group || index}>
            {section.group && (compact
              ? <Divider sx={{ borderColor: look.sideLine, my: 1.25, mx: 1 }} />
              : <Typography sx={{ px: 1.25, pt: 2, pb: 0.75, fontSize: '.75rem', fontWeight: 600, color: look.sideMuted }}>{section.group}</Typography>)}
            {section.items.map((item) => (
              <SideLink key={item.to} item={item} active={isActive(item, pathname)} count={item.badge ? counts?.[item.badge] || 0 : 0} compact={compact} />
            ))}
          </Box>
        ))}
      </Box>

      {/* Who is signed in, and their menu */}
      <Box sx={{ px: 1.25, py: 1.25, borderTop: `1px solid ${look.sideLine}`, flexShrink: 0 }}>
        <AccountButton admin={admin} onSignOut={onSignOut} side compact={compact} />
      </Box>
    </Stack>
  );
}

// The signed-in admin, opening their menu. `side`: in the dark side menu (with the email beside
// the letter); otherwise the letter alone, in the top bar of phones.
function AccountButton({ admin, onSignOut, side = false, compact = false }) {
  const [anchor, setAnchor] = useState(null);
  const close = () => setAnchor(null);
  const role = admin.main === false ? `${(admin.stores || []).map(storeLabel).join(' and ')} admin` : 'Main administrator';
  return (
    <>
      <Button onClick={(event) => setAnchor(event.currentTarget)} aria-haspopup="menu" aria-label="Admin account" color="inherit" data-admin-account={side ? 'side' : 'top'}
        sx={{ borderRadius: '9px', minWidth: 0, gap: 1.25, textTransform: 'none', textAlign: 'left',
          ...(side ? { width: '100%', justifyContent: compact ? 'center' : 'flex-start', px: compact ? 0 : 1, py: 0.75, color: '#fff', '&:hover': { bgcolor: 'rgba(255,255,255,.06)' } } : { p: 0.5 }) }}>
        <Avatar sx={{ width: 32, height: 32, fontSize: '.85rem', fontWeight: 700, bgcolor: side ? look.accent : 'primary.dark', color: side ? look.accentInk : '#fff' }}>{admin.email.charAt(0).toUpperCase()}</Avatar>
        {side && !compact && (
          <Box sx={{ minWidth: 0, lineHeight: 1.25 }}>
            <Typography noWrap sx={{ fontSize: '.82rem', fontWeight: 600, color: '#fff', maxWidth: 170 }}>{admin.email}</Typography>
            <Typography noWrap sx={{ fontSize: '.74rem', color: look.sideMuted, maxWidth: 170 }}>{role}</Typography>
          </Box>
        )}
      </Button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={close}
        anchorOrigin={side ? { vertical: 'top', horizontal: 'left' } : { vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={side ? { vertical: 'bottom', horizontal: 'left' } : { vertical: 'top', horizontal: 'right' }}
        sx={{ '& .MuiMenu-paper': { minWidth: 230, mt: side ? -1 : 1 } }}>
        <Box sx={{ px: 2, py: 1 }}>
          <Typography variant="caption" color="text.secondary">Signed in as</Typography>
          <Typography noWrap sx={{ fontWeight: 600, maxWidth: 250 }}>{admin.email}</Typography>
          <Typography variant="caption" color="text.secondary">{role}</Typography>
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

// "Go to a page": type a few letters of a menu item and press Enter. Ctrl K (⌘K) jumps here.
function QuickJump({ menu }) {
  const navigate = useNavigate();
  const input = useRef(null);
  const [text, setText] = useState('');
  const options = useMemo(() => menu.flatMap((section) => section.items.map((item) => ({ ...item, group: section.group || 'Overview' }))), [menu]);
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');

  useEffect(() => {
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <Autocomplete options={options} groupBy={(option) => option.group} getOptionLabel={(option) => option.label}
      value={null} inputValue={text} onInputChange={(event, next) => setText(next)}
      onChange={(event, item) => { if (item) { navigate(item.to); setText(''); input.current?.blur(); } }}
      autoHighlight openOnFocus blurOnSelect forcePopupIcon={false} disableClearable noOptionsText="No page by that name"
      slotProps={{ paper: { sx: { mt: 0.75, borderRadius: '12px', border: 1, borderColor: 'divider', boxShadow: look.shadowLifted } }, listbox: { sx: { maxHeight: 360 } } }}
      renderOption={({ key, ...props }, option) => (
        <Box component="li" key={key} {...props} sx={{ gap: 1.25, fontSize: '.9rem', '& svg': { fontSize: 18, color: 'text.secondary' } }}>{option.icon}{option.label}</Box>
      )}
      sx={{ width: { md: 240, lg: 300 } }}
      renderInput={(params) => (
        <TextField {...params} inputRef={input} placeholder="Go to a page…"
          slotProps={{
            ...params.slotProps,
            htmlInput: { ...params.slotProps.htmlInput, name: 'quick_jump', 'aria-label': 'Go to a page', 'data-quick-jump': true },
            input: {
              ...params.slotProps.input,
              startAdornment: <SearchIcon sx={{ fontSize: 18, color: 'text.secondary', ml: 0.25 }} />,
              endAdornment: <Box component="kbd" sx={{ fontFamily: 'inherit', fontSize: '.7rem', fontWeight: 600, px: 0.75, py: 0.25, borderRadius: '6px', border: 1, borderColor: 'divider', color: 'text.secondary', whiteSpace: 'nowrap', mr: 0.5 }}>{mac ? '⌘K' : 'Ctrl K'}</Box>,
              sx: { height: 38, borderRadius: '10px', bgcolor: `${look.canvas} !important`, fontSize: '.88rem', pr: '6px !important' },
            },
          }} />
      )} />
  );
}

// What is waiting for the admin, as on the dashboard: the bell in the top bar has a dot while
// anything is, and opens the list. [count, one, many, where, main login only]
const WAITING = [
  ['toApprove', 'New order to approve', 'New orders to approve', '/orders?filter=processing'],
  ['toFulfil', 'Order ready to ship', 'Orders ready to ship', '/orders?filter=ready'],
  ['supportOpen', 'Support request to answer', 'Support requests to answer', '/support'],
  ['enquiriesNew', 'Bulk enquiry to answer', 'Bulk enquiries to answer', '/enquiries'],
  ['inboxUnread', 'Unread email in the sales inbox', 'Unread emails in the sales inbox', '/inbox'],
  ['pendingProducts', 'Seller product to approve', 'Seller products to approve', '/products?show=pending'],
  ['pendingSellers', 'Seller application to review', 'Seller applications to review', '/sellers', true],
  ['pendingReviews', 'Customer review to approve', 'Customer reviews to approve', '/reviews'],
];

function Waiting({ counts, main }) {
  const [anchor, setAnchor] = useState(null);
  const close = () => setAnchor(null);
  const items = WAITING.filter(([key, , , , mainOnly]) => (counts?.[key] || 0) > 0 && (main || !mainOnly))
    .map(([key, one, many, to]) => ({ key, count: counts[key], label: counts[key] === 1 ? one : many, to }));
  return (
    <>
      <Tooltip title="Needs your attention">
        <IconButton aria-label={items.length ? `Needs your attention: ${items.length}` : 'Nothing needs your attention'} onClick={(event) => setAnchor(event.currentTarget)} data-waiting={items.length}
          sx={{ width: 38, height: 38, borderRadius: '10px', border: 1, borderColor: 'divider', bgcolor: '#fff', color: 'text.primary', flexShrink: 0 }}>
          <NotificationsNoneOutlinedIcon sx={{ fontSize: 20 }} />
          {items.length > 0 && <Box component="span" sx={{ position: 'absolute', top: 8, right: 9, width: 7, height: 7, borderRadius: '50%', bgcolor: look.accent, boxShadow: '0 0 0 2px #fff' }} />}
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={!!anchor} onClose={close} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        sx={{ '& .MuiMenu-paper': { width: 320, maxWidth: 'calc(100vw - 24px)', mt: 1 } }}>
        <Typography sx={{ px: 2, pt: 1, pb: 1, fontWeight: 600 }}>Needs your attention</Typography>
        <Divider sx={{ mb: 0.5 }} />
        {items.length === 0 && (
          <Stack direction="row" spacing={1.25} sx={{ px: 2, py: 1.5, alignItems: 'center', color: 'text.secondary' }}>
            <TaskAltOutlinedIcon sx={{ color: 'success.main' }} /><Typography variant="body2">All caught up.</Typography>
          </Stack>
        )}
        {items.map((item) => (
          <MenuItem key={item.key} component={RouterLink} to={item.to} onClick={close} sx={{ gap: 1.5, py: 1 }}>
            <Box component="span" sx={{ minWidth: 28, height: 24, px: 0.75, borderRadius: '7px', display: 'grid', placeItems: 'center', fontSize: '.8rem', fontWeight: 700, bgcolor: look.canvas, border: 1, borderColor: 'divider' }}>{item.count}</Box>
            <Box component="span" sx={{ flex: 1, fontSize: '.9rem', whiteSpace: 'normal' }}>{item.label}</Box>
            <ChevronRightIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

// Phones and tablets: the most used sections along the bottom, and "More" for the whole menu
const TABS = [
  { to: '/', label: 'Home', icon: <SpaceDashboardOutlinedIcon />, exact: true },
  { to: '/orders', label: 'Orders', icon: <ReceiptLongOutlinedIcon />, badge: 'ordersWaiting' },
  { to: '/products', label: 'Products', icon: <Inventory2OutlinedIcon /> },
  { to: '/stock', label: 'Stock', icon: <WarehouseOutlinedIcon /> },
];

function Shell() {
  const dispatch = useDispatch();
  const location = useLocation();
  const storeName = useSelector((state) => state.store.settings.store_name);
  const admin = useSelector((state) => state.adminAuth.admin);
  const summary = useSelector((state) => state.adminDashboard.summary.data);
  const [inboxUnread, setInboxUnread] = useState(0);
  const counts = { ...summary, inboxUnread };
  const main = admin.main !== false;
  const menu = useMenu(main);
  const place = usePlace(menu);
  const [menuOpen, setMenuOpen] = useState(false);
  const [compact, setCompact] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_KEY) === 'compact'; } catch { return false; }
  });
  const signOut = () => dispatch(adminLogout());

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
        <Sidebar storeName={storeName} counts={counts} menu={menu} admin={admin} onSignOut={signOut} />
      </Drawer>
      {/* Computers: always there, wide or icons only */}
      <Box sx={{ display: { xs: 'none', md: 'block' }, width, flexShrink: 0, transition: `width .25s ${ease}` }}>
        <Box data-admin-sidebar={compact ? 'compact' : 'wide'} sx={{ position: 'fixed', top: 0, bottom: 0, left: 0, width, transition: `width .25s ${ease}`, overflow: 'hidden' }}>
          <Sidebar storeName={storeName} compact={compact} counts={counts} menu={menu} admin={admin} onSignOut={signOut} />
        </Box>
      </Box>

      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <Box component="header" sx={topBar}>
          <IconButton aria-label="Open menu" onClick={() => setMenuOpen(true)} sx={{ display: { md: 'none' }, ml: -0.5 }}><MenuIcon /></IconButton>
          <Tooltip title={compact ? 'Show menu names' : 'Icons only'}>
            <IconButton aria-label={compact ? 'Expand menu' : 'Collapse menu'} onClick={toggleCompact} sx={{ display: { xs: 'none', md: 'inline-flex' }, ml: -1 }}>
              <MenuOpenIcon sx={{ transform: compact ? 'rotate(180deg)' : 'none', transition: `transform .25s ${ease}` }} />
            </IconButton>
          </Tooltip>
          {/* Where you are: the group and the page */}
          <Typography component="div" data-breadcrumb noWrap sx={{ display: { xs: 'none', sm: 'block' }, fontSize: '.88rem', color: 'text.secondary', minWidth: 0 }}>
            {place.group}
            {place.item && <><Box component="span" sx={{ mx: 0.75, opacity: 0.6 }}>/</Box>
              {place.inside
                ? <Link component={RouterLink} to={place.item.to} underline="hover" sx={{ fontWeight: 600, color: 'text.primary' }}>{place.item.label}</Link>
                : <Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>{place.item.label}</Box>}</>}
          </Typography>
          <StoreSwitcher admin={admin} />
          <Box sx={{ flex: 1 }} />
          <Box sx={{ display: { xs: 'none', md: 'block' }, minWidth: 0 }}><QuickJump menu={menu} /></Box>
          <Waiting counts={counts} main={main} />
          <Box sx={{ display: { md: 'none' } }}><AccountButton admin={admin} onSignOut={signOut} /></Box>
        </Box>

        <Box component="main" sx={{ flex: 1, minWidth: 0, ...workspacePadding, ...workspace }}>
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
              {main && <Route path="sellers" element={<SellerList />} />}
              {main && <Route path="sellers/:id" element={<SellerDetail />} />}
              {main && <Route path="logins" element={<Logins />} />}
              <Route path="support" element={<SupportList />} />
              <Route path="support/:id" element={<SupportDetail />} />
              <Route path="banner" element={<Banner />} />
              <Route path="coupons" element={<Coupons />} />
              <Route path="offers" element={<Offers />} />
              <Route path="carts" element={<Carts />} />
              <Route path="reviews" element={<Reviews />} />
              <Route path="settings" element={<Navigate to="/settings/store" replace />} />
              <Route path="settings/store" element={<Settings section="store" />} />
              <Route path="settings/orders" element={<Settings section="orders" />} />
              <Route path="settings/tax" element={<Settings section="tax" />} />
              <Route path="settings/delivery" element={<Settings section="delivery" />} />
              <Route path="settings/password" element={<ChangePassword />} />
              <Route path="settings/notifications" element={<Notifications />} />
              <Route path="settings/search" element={<Settings section="search" />} />
              <Route path="settings/ads" element={<Settings section="ads" />} />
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

      <TabBar tabs={TABS} counts={counts} onMore={() => setMenuOpen(true)} label="Main sections" />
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
          {/* A website order's invoice, from the moment the order is approved */}
          <Route path="orders/:id/invoice" element={<OrderInvoice />} />
          <Route path="*" element={<Shell />} />
        </Routes>
      ) : <Login />}
    </ThemeProvider>
  );
}
