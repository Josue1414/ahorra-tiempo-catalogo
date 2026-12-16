// src/App.tsx
import { useEffect, useRef } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Home } from './views/Home';
import { ProductDetail } from './views/ProductDetail';
import { Account } from './views/Account';
import { Login } from './views/Login';
import { AccountProduct } from './views/AccountProduct';
import { ResetPassword } from './views/ResetPassword';
import { ToastList } from './components/UI';
import { Footer } from './components/Footer';
import { useAppContext } from './context/AppContext';

const RecoveryRedirect = () => {
  const { isRecoveryMode, addToast } = useAppContext();
  const location = useLocation();
  const navigate = useNavigate();
  const handledErrorPath = useRef<string | null>(null);

  useEffect(() => {
    const errorPath = `${location.pathname}${location.search}`;
    if (location.pathname.startsWith('/error=')) {
      if (handledErrorPath.current !== errorPath) {
        handledErrorPath.current = errorPath;
        addToast('El enlace de recuperación expiró o ya fue usado. Solicita uno nuevo.', 'warn');
      }
      navigate('/iniciar-sesion', { replace: true });
      return;
    }
    if (isRecoveryMode && location.pathname !== '/restablecer-contrasena') {
      navigate('/restablecer-contrasena', { replace: true });
    }
  }, [isRecoveryMode, location.pathname, location.search, navigate, addToast]);

  return null;
};

const UnknownRouteRedirect = () => {
  const location = useLocation();
  return location.pathname.startsWith('/error=') ? null : <Navigate to="/" replace />;
};

export const App = () => {
  return (
    <>
      <RecoveryRedirect />
      <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ flex: 1 }}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/producto/:id" element={<ProductDetail />} />
            <Route path="/cuenta" element={<Account />} />
            <Route path="/cuenta/producto/:id" element={<AccountProduct />} />
            <Route path="/iniciar-sesion" element={<Login />} />
            <Route path="/restablecer-contrasena" element={<ResetPassword />} />
            <Route path="*" element={<UnknownRouteRedirect />} />
          </Routes>
        </div>
        <Footer />
      </main>
      <ToastList />
    </>
  );
};