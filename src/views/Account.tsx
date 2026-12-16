import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Badge, Button } from '../components/UI';
import { MitiendaStoreCard } from '../components/MitiendaStoreCard';
import { loadMitiendaDashboard, type MitiendaDashboardResponse } from '../lib/mitiendaDashboard';
import { ic } from '../utils/icons';

const formatDate = (value: string | null) => {
  if (!value) return 'Sin fecha';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Sin fecha' : date.toLocaleDateString('es-MX');
};

const formatMoney = (value: number) => value.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

export const Account = () => {
  const { authReady, loggedIn, user, logout, addToast } = useAppContext();
  const navigate = useNavigate();
  const [dashboard, setDashboard] = useState<MitiendaDashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (authReady && !loggedIn) {
      navigate('/iniciar-sesion', { replace: true, state: { returnTo: '/cuenta' } });
    }
  }, [authReady, loggedIn, navigate]);

  const fetchDashboard = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const data = await loadMitiendaDashboard();
      setDashboard(data);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'No se pudieron cargar las métricas de MiTienda.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady || !loggedIn) return;
    void fetchDashboard();
  }, [authReady, loggedIn, fetchDashboard]);

  const stores = dashboard?.stores ?? [];
  const activeTeamCount = useMemo(
    () => stores.reduce((total, store) => total + store.activeTeamCount, 0),
    [stores]
  );
  const deviceSummary = useMemo(() => {
    const connected = stores.reduce((total, store) => total + store.deviceCount, 0);
    const maxTotal = stores.reduce((total, store) => total + (store.maxDevices ?? 0), 0);
    return maxTotal > 0 ? `${connected} / ${maxTotal}` : String(connected);
  }, [stores]);
  const nextExpiration = useMemo(() => {
    const now = Date.now();
    return stores
      .map(store => store.expiresAt)
      .filter(expiration => new Date(expiration).getTime() >= now)
      .sort((left, right) => new Date(left).getTime() - new Date(right).getTime())[0] ?? null;
  }, [stores]);

  const handlePinUpdated = (storeId: string, newPin: string) => {
    setDashboard(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        stores: prev.stores.map(store =>
          store.storeId === storeId ? { ...store, ownerPin: newPin } : store
        )
      };
    });
  };

  const handleDeviceUnlinked = (storeId: string, deviceId: string) => {
    setDashboard(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        stores: prev.stores.map(store => {
          if (store.storeId !== storeId) return store;
          const nextDevices = store.devices.filter(device => device.id !== deviceId);
          return { ...store, devices: nextDevices, deviceCount: nextDevices.length };
        })
      };
    });
  };

  if (!authReady || !loggedIn || !user) return null;

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/iniciar-sesion', { replace: true });
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'No se pudo cerrar la sesión.', 'warn');
    }
  };

  const metrics = [
    { icon: 'box', label: 'Tiendas', value: isLoading ? '…' : String(stores.length) },
    { icon: 'smartphone', label: 'Dispositivos conectados', value: isLoading ? '…' : deviceSummary },
    { icon: 'users', label: 'Usuarios activos', value: isLoading ? '…' : String(activeTeamCount) },
    { icon: 'calendar', label: 'Próximo vencimiento', value: isLoading ? '…' : formatDate(nextExpiration) }
  ] as const;

  return (
    <div className="container account-view-transition" style={{ paddingTop: 40, paddingBottom: 80 }}>
      <div className="flex flex-wrap items-start justify-between gap-6" style={{ marginBottom: 40 }}>
        <div>
          <Link to="/" style={{ color: 'var(--mut)', display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 24 }}>
            {ic('arrowL', 16)} Volver al inicio
          </Link>
          <div className="flex items-center gap-4 sm:gap-5">
            <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'var(--accent)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 700 }}>
              {user.initials}
            </div>
            <div>
              <h1 style={{ fontSize: '2rem', margin: 0 }}>Hola, {user.name.split(' ')[0]}</h1>
              <p style={{ color: 'var(--mut)' }}>{user.email} · {user.plan}</p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="glass" onClick={() => void fetchDashboard()} disabled={isLoading}>
            <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} /> Actualizar
          </Button>
          <Button variant="glass" onClick={handleLogout}>{ic('logout', 16)} Cerrar sesión</Button>
        </div>
      </div>

      {user.plan === 'Activación pendiente' && (
        <div role="status" className="mb-8 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          Tu registro está creado, pero MiTienda todavía no termina de activarse. Cierra sesión e inicia de nuevo para reintentar; si el problema continúa, contacta soporte.
        </div>
      )}

      {dashboard?.warning && (
        <div role="status" className="mb-8 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          {dashboard.warning}
        </div>
      )}

      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {metrics.map(metric => (
          <div key={metric.label} className="glass flex items-center gap-3.5 rounded-2xl p-4 sm:p-5">
            <span className="text-[var(--accent)]">{ic(metric.icon, 22)}</span>
            <div className="min-w-0">
              <div className="truncate text-xs text-[var(--mut)] sm:text-sm">{metric.label}</div>
              <div className="text-lg font-semibold text-[var(--ink)] sm:text-xl">{metric.value}</div>
            </div>
          </div>
        ))}
      </div>

      <section className="glass rounded-3xl p-5 sm:p-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-6">
          <div className="flex items-center gap-3.5">
            <Badge text="POS" color="#0e9f6e" />
            <div>
              <h2 className="text-2xl">MiTienda · Punto de Venta</h2>
              <p className="text-sm text-[var(--mut)]">
                Consulta tus PINs de dueño, administra tus dispositivos conectados y revisa tus sucursales.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="glass" to="/producto/stockia">+ Nueva tienda</Button>
            <a
              href="https://mitienda.ahorratiempo.com.mx"
              target="_blank"
              rel="noreferrer"
              aria-label="Ir a MiTienda en mitienda.ahorratiempo.com.mx"
              className="inline-flex items-center gap-3 rounded-2xl px-5 py-3 text-white shadow-md transition hover:brightness-110"
              style={{
                background: 'var(--ok)',
                textDecoration: 'none'
              }}
            >
              <span>
                <span className="block text-sm font-bold leading-tight">Abrir MiTienda</span>
                <span className="block text-xs text-white/85">mitienda.ahorratiempo.com.mx</span>
              </span>
              {ic('arrowR', 18)}
            </a>
          </div>
        </div>

        {isLoading && <p role="status" className="py-6 text-sm text-[var(--mut)]">Cargando tus tiendas, PINs y dispositivos…</p>}
        {loadError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{loadError}</p>}
        {!isLoading && !loadError && stores.length === 0 && (
          <div className="rounded-2xl border border-[var(--line)] bg-white/50 p-6">
            <p className="mb-4 text-sm text-[var(--mut)]">Aún no hay tiendas MiTienda vinculadas a esta cuenta.</p>
            <Button variant="dark" to="/producto/stockia">Conocer MiTienda</Button>
          </div>
        )}

        {!isLoading && !loadError && stores.length > 0 && (
          <div className="grid gap-5">
            {stores.map((store, index) => (
              <MitiendaStoreCard
                key={store.subscriptionId}
                store={store}
                defaultOpenSection={index === 0 ? 'devices' : null}
                onPinUpdated={handlePinUpdated}
                onDeviceUnlinked={handleDeviceUnlinked}
              />
            ))}
          </div>
        )}
      </section>

      <section className="mt-12">
        <h2 className="mb-5 text-2xl">Pagos recientes</h2>
        {isLoading && <p role="status" className="text-sm text-[var(--mut)]">Cargando pagos…</p>}
        {!isLoading && !loadError && !dashboard?.payments.length && (
          <p className="glass rounded-xl p-5 text-sm text-[var(--mut)]">No hay pagos registrados para tus tiendas.</p>
        )}
        {!isLoading && !loadError && Boolean(dashboard?.payments.length) && (
          <div className="glass overflow-x-auto rounded-2xl">
            <table className="w-full border-collapse text-left">
              <thead className="bg-black/[0.03]">
                <tr>
                  <th className="px-5 py-4 text-sm font-semibold">Fecha</th>
                  <th className="px-5 py-4 text-sm font-semibold">Concepto</th>
                  <th className="px-5 py-4 text-sm font-semibold">Método</th>
                  <th className="px-5 py-4 text-right text-sm font-semibold">Importe</th>
                  <th className="px-5 py-4 text-sm font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody>
                {dashboard?.payments.map((payment, index) => (
                  <tr key={`${payment.suscripcion_id}-${payment.created_at}-${index}`} className="border-t border-[var(--line)]">
                    <td className="px-5 py-4 text-sm">{formatDate(payment.created_at)}</td>
                    <td className="px-5 py-4 text-sm">{payment.concepto}</td>
                    <td className="px-5 py-4 text-sm">{payment.metodo}</td>
                    <td className="px-5 py-4 text-right text-sm font-semibold">{formatMoney(payment.monto_pagado)}</td>
                    <td className="px-5 py-4 text-sm">{payment.estado}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
