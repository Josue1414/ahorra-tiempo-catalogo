import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../components/UI';
import { MitiendaStoreCard } from '../components/MitiendaStoreCard';
import { useAppContext } from '../context/AppContext';
import { loadMitiendaDashboard, type MitiendaDashboardResponse } from '../lib/mitiendaDashboard';
import { ic } from '../utils/icons';

export const AccountProduct = () => {
  const { id } = useParams();
  const { authReady, loggedIn, user } = useAppContext();
  const navigate = useNavigate();
  const [dashboard, setDashboard] = useState<MitiendaDashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (id !== 'stockia') navigate('/cuenta', { replace: true });
  }, [id, navigate]);

  useEffect(() => {
    if (authReady && !loggedIn) {
      navigate('/iniciar-sesion', { replace: true, state: { returnTo: `/cuenta/producto/${id}` } });
    }
  }, [authReady, loggedIn, navigate, id]);

  useEffect(() => {
    if (!authReady || !loggedIn || id !== 'stockia') return;
    let active = true;
    setIsLoading(true);
    setLoadError('');

    void loadMitiendaDashboard()
      .then(data => {
        if (active) setDashboard(data);
      })
      .catch(error => {
        if (!active) return;
        setLoadError(error instanceof Error ? error.message : 'No se pudieron cargar las métricas de MiTienda.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authReady, loggedIn, id]);

  if (!authReady || !loggedIn || !user || id !== 'stockia') return null;

  const stores = dashboard?.stores ?? [];
  const totalDevices = stores.reduce((total, store) => total + store.deviceCount, 0);
  const activeTeamCount = stores.reduce((total, store) => total + store.activeTeamCount, 0);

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

  return (
    <div className="container" style={{ paddingTop: 40, paddingBottom: 80 }}>
      <div className="mb-8 flex flex-wrap items-start justify-between gap-5">
        <div>
          <Link to="/cuenta" className="mb-5 inline-flex items-center gap-2 text-sm text-[var(--mut)] hover:text-[var(--ink)]">
            {ic('arrowL', 16)} Volver a mi cuenta
          </Link>
          <h1 className="text-3xl sm:text-4xl">Gestión de MiTienda</h1>
          <p className="mt-2 text-[var(--mut)]">PINs de dueño, dispositivos conectados y personal vinculados a {user.email}.</p>
        </div>
        <Button variant="glass" to="/producto/stockia">Descripción de producto</Button>
      </div>

      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          { label: 'Tiendas', value: isLoading ? '…' : String(stores.length) },
          { label: 'Dispositivos conectados', value: isLoading ? '…' : String(totalDevices) },
          { label: 'Usuarios activos', value: isLoading ? '…' : String(activeTeamCount) }
        ].map(metric => (
          <div key={metric.label} className="glass rounded-xl p-5">
            <div className="text-sm text-[var(--mut)]">{metric.label}</div>
            <div className="mt-1 text-2xl font-semibold">{metric.value}</div>
          </div>
        ))}
      </div>

      {dashboard?.warning && (
        <div role="status" className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          {dashboard.warning}
        </div>
      )}
      {isLoading && <p role="status" className="glass rounded-xl p-5 text-sm text-[var(--mut)]">Cargando las tiendas y sus usuarios…</p>}
      {loadError && <p role="alert" className="rounded-xl bg-red-50 p-5 text-sm text-red-800">{loadError}</p>}
      {!isLoading && !loadError && stores.length === 0 && (
        <div className="glass rounded-xl p-6">
          <p className="text-[var(--mut)]">No hay tiendas MiTienda vinculadas a esta cuenta.</p>
          <Link to="/producto/stockia" className="mt-4 inline-flex font-semibold text-[var(--accent-d)]">Ver MiTienda</Link>
        </div>
      )}

      {!isLoading && !loadError && stores.length > 0 && (
        <div className="grid gap-6">
          {stores.map(store => (
            <MitiendaStoreCard
              key={store.subscriptionId}
              store={store}
              defaultOpenSection="devices"
              onPinUpdated={handlePinUpdated}
              onDeviceUnlinked={handleDeviceUnlinked}
            />
          ))}
        </div>
      )}
    </div>
  );
};
