import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AccountProvider, CartProvider, StoreProvider } from './context.jsx';
import Layout from './components/Layout.jsx';
import Home from './pages/Home.jsx';
import Shop from './pages/Shop.jsx';
import Product from './pages/Product.jsx';
import Cart from './pages/Cart.jsx';
import Checkout from './pages/Checkout.jsx';
import Login from './pages/Login.jsx';
import Account from './pages/Account.jsx';
import Order from './pages/Order.jsx';
import MockPay from './pages/MockPay.jsx';
import NotFound from './pages/NotFound.jsx';
import './styles.css';

// Shoppers never download the admin panel code
const AdminApp = lazy(() => import('./admin/AdminApp.jsx'));

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <StoreProvider>
        <AccountProvider>
          <CartProvider>
            <Routes>
              <Route path="/admin/*" element={<Suspense fallback={<div className="page-message">Loading…</div>}><AdminApp /></Suspense>} />
              <Route element={<Layout />}>
                <Route index element={<Home />} />
                <Route path="shop" element={<Shop />} />
                <Route path="product/:slug" element={<Product />} />
                <Route path="cart" element={<Cart />} />
                <Route path="checkout" element={<Checkout />} />
                <Route path="login" element={<Login />} />
                <Route path="register" element={<Login register />} />
                <Route path="account" element={<Account />} />
                <Route path="order/:token" element={<Order />} />
                <Route path="pay/mock/:token" element={<MockPay />} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
          </CartProvider>
        </AccountProvider>
      </StoreProvider>
    </BrowserRouter>
  </StrictMode>,
);
