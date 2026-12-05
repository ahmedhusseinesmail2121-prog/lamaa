import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AppProviders, { homeForRole, useAuth } from './context/AppProviders';
import StoreLayout from './layouts/StoreLayout';
import HomePage from './pages/store/HomePage';
import RestaurantPage from './pages/store/RestaurantPage';
import SearchPage from './pages/store/SearchPage';
import CartPage from './pages/store/CartPage';
import AuthPage, { ForgotPasswordPage, NotFoundPage, ResetPasswordPage } from './pages/store/AuthPage';
import { HelpPage, PrivacyPage, TermsPage } from './pages/store/InfoPages';
import { PageLoader } from './components/ui';
import ErrorBoundary from './components/ErrorBoundary';

const HomeKitchensPage = lazy(() => import('./pages/store/HomeKitchensPage'));
const GroupOrderPage = lazy(() => import('./pages/store/GroupOrderPage'));
const BanquetsPage = lazy(() => import('./pages/store/BanquetsPage'));
const OrdersPage = lazy(() => import('./pages/store/OrdersPage'));
const OrderDetailPage = lazy(() => import('./pages/store/OrderDetailPage'));
const AccountPage = lazy(() => import('./pages/store/AccountPage'));
const WalletPage = lazy(() => import('./pages/store/WalletPage'));
const RewardsPage = lazy(() => import('./pages/store/RewardsPage'));
const PartnerPage = lazy(() => import('./pages/store/PartnerPage'));
const RestaurantPortal = lazy(() => import('./pages/restaurant/RestaurantPortal'));
const CourierApp = lazy(() => import('./pages/courier/CourierApp'));
const AdminPortal = lazy(() => import('./pages/admin/AdminPortal'));

function RequireAuth({ roles, children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeForRole(user.role)} replace />;
  return children;
}

function GuestOnly({ children }) {
  const { user } = useAuth();
  return user ? <Navigate to={homeForRole(user.role)} replace /> : children;
}

export default function App() {
  return <AppProviders><ErrorBoundary>
    <BrowserRouter>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route element={<StoreLayout />}>
            <Route index element={<HomePage />} />
            <Route path="r/:id" element={<RestaurantPage />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="home-kitchens" element={<HomeKitchensPage />} />
            <Route path="lamma/:code" element={<RequireAuth><GroupOrderPage /></RequireAuth>} />
            <Route path="banquets" element={<RequireAuth><BanquetsPage /></RequireAuth>} />
            <Route path="cart" element={<CartPage />} />
            <Route path="orders" element={<RequireAuth><OrdersPage /></RequireAuth>} />
            <Route path="orders/:id" element={<RequireAuth><OrderDetailPage /></RequireAuth>} />
            <Route path="account" element={<RequireAuth><AccountPage /></RequireAuth>} />
            <Route path="wallet" element={<RequireAuth><WalletPage /></RequireAuth>} />
            <Route path="rewards" element={<RequireAuth><RewardsPage /></RequireAuth>} />
            <Route path="help" element={<HelpPage />} />
            <Route path="partners" element={<PartnerPage />} />
            <Route path="terms" element={<TermsPage />} />
            <Route path="privacy" element={<PrivacyPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
          <Route path="login" element={<GuestOnly><AuthPage /></GuestOnly>} />
          <Route path="register" element={<GuestOnly><AuthPage /></GuestOnly>} />
          <Route path="forgot-password" element={<GuestOnly><ForgotPasswordPage /></GuestOnly>} />
          <Route path="reset-password" element={<ResetPasswordPage />} />
          <Route path="restaurant/*" element={<RequireAuth roles={['Restaurant', 'Admin']}><RestaurantPortal /></RequireAuth>} />
          <Route path="courier/*" element={<RequireAuth roles={['Courier']}><CourierApp /></RequireAuth>} />
          <Route path="admin/*" element={<RequireAuth roles={['Admin']}><AdminPortal /></RequireAuth>} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </ErrorBoundary></AppProviders>;
}
