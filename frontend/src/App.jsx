import { lazy, Suspense, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Route, Routes } from 'react-router';
import Alert from '@mui/material/Alert';
import Container from '@mui/material/Container';
import { fetchStore } from './slices/storeSlice.js';
import { fetchAccount } from './slices/accountSlice.js';
import { Loading } from './components/ui.jsx';
import { TopProgress } from './components/Loader.jsx';
import Layout from './components/Layout.jsx';
import Home from './pages/Home.jsx';
import Shop from './pages/Shop.jsx';
import Categories from './pages/Categories.jsx';
import Product from './pages/Product.jsx';
import Cart from './pages/Cart.jsx';
import Wishlist from './pages/Wishlist.jsx';
import Checkout from './pages/Checkout.jsx';
import Login from './pages/Login.jsx';
import Account from './pages/Account.jsx';
import Review from './pages/Review.jsx';
import Order from './pages/Order.jsx';
import MockPay from './pages/MockPay.jsx';
import About from './pages/About.jsx';
import Terms from './pages/Terms.jsx';
import { DeliveryPolicy, ReturnsPolicy } from './pages/Policies.jsx';
import ConfirmEmail from './pages/ConfirmEmail.jsx';
import { ForgotPassword, ResetPassword } from './pages/PasswordReset.jsx';
import Invoice from './pages/Invoice.jsx';
import Unsubscribe from './pages/Unsubscribe.jsx';
import NotFound from './pages/NotFound.jsx';
import PageMeta from './components/PageMeta.jsx';
import WhatsAppButton from './components/WhatsAppButton.jsx';
import MetaPixel from './components/MetaPixel.jsx';
import { BUSINESS_NAME, isShop, SITE } from './site.js';

// Both shops share the page frame and pages (the modern premium look); each brings its own
// colours, words and logo (brand.js)
const ShopFrame = Layout;
const HomePage = Home;
const CategoriesPage = Categories;
const AboutPage = About;

// Each panel is its own site (admin.kurinjiroots.com, seller.kurinjiroots.com) and only its own build
// loads it; the shops never download them.
const AdminApp = SITE === 'admin' ? lazy(() => import('./admin/AdminApp.jsx')) : null;
const SellerApp = SITE === 'seller' ? lazy(() => import('./seller/SellerApp.jsx')) : null;

// A new public page here also goes in PAGES in backend/src/seo.js, so search engines get its title
function ShopRoutes() {
  return (
    <>
      <PageMeta />
      <MetaPixel />
      <WhatsAppButton />
      <Routes>
        <Route path="/order/:token/invoice" element={<Invoice />} />
        <Route element={<ShopFrame />}>
          <Route index element={<HomePage />} />
          <Route path="shop" element={<Shop />} />
          <Route path="categories" element={<CategoriesPage />} />
          <Route path="product/:slug" element={<Product />} />
          <Route path="cart" element={<Cart />} />
          <Route path="wishlist" element={<Wishlist />} />
          <Route path="checkout" element={<Checkout />} />
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Login register />} />
          <Route path="forgot-password" element={<ForgotPassword />} />
          <Route path="reset-password" element={<ResetPassword />} />
          <Route path="account" element={<Account />} />
          <Route path="review/:slug" element={<Review />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="terms" element={<Terms />} />
          <Route path="delivery" element={<DeliveryPolicy />} />
          <Route path="returns" element={<ReturnsPolicy />} />
          <Route path="confirm-email" element={<ConfirmEmail />} />
          <Route path="unsubscribe" element={<Unsubscribe />} />
          <Route path="order/:token" element={<Order />} />
          <Route path="pay/mock/:token" element={<MockPay />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </>
  );
}

export default function App() {
  const dispatch = useDispatch();
  const { loaded, error, settings } = useSelector((state) => state.store);

  useEffect(() => {
    // The panels use the shop settings too (currency, tax rates, the shop being managed)
    dispatch(fetchStore());
    if (isShop) dispatch(fetchAccount());
  }, [dispatch]);

  // The shops' page titles come from the server, one per page (PageMeta)
  useEffect(() => {
    if (!settings) return;
    if (SITE === 'admin') document.title = `Admin · ${settings.store_name}`;
    else if (SITE === 'seller') document.title = `Seller panel · ${BUSINESS_NAME}`;
  }, [settings]);

  if (!loaded) {
    if (!error) return <Loading fullPage label={isShop ? 'Getting the store ready…' : undefined} />;
    return (
      <Container maxWidth="sm" sx={{ py: 10 }}>
        <Alert severity="error">Could not load the {isShop ? 'store' : 'page'}. Please refresh the page.</Alert>
      </Container>
    );
  }

  return (
    <>
      <TopProgress />
      {AdminApp && <Suspense fallback={<Loading fullPage />}><AdminApp /></Suspense>}
      {SellerApp && <Suspense fallback={<Loading fullPage />}><SellerApp /></Suspense>}
      {isShop && <ShopRoutes />}
    </>
  );
}
