import { useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Monitor,
  RefreshCw,
  Shuffle,
  Trash2,
  Users,
  X
} from 'lucide-react';
import {
  resetMitiendaOwnerPin,
  unlinkMitiendaDevice,
  type MitiendaStoreMetrics
} from '../lib/mitiendaDashboard';
import { useAppContext } from '../context/AppContext';

interface MitiendaStoreCardProps {
  store: MitiendaStoreMetrics;
  defaultOpenSection?: 'devices' | 'team' | null;
  onPinUpdated: (storeId: string, newPin: string) => void;
  onDeviceUnlinked: (storeId: string, deviceId: string) => void;
}

const planNames: Record<string, string> = {
  BASICO: 'Básico',
  ESTANDAR: 'Estándar',
  PLUS: 'Plus'
};

const paymentNames: Record<string, string> = {
  MP_DOMICILIADO: 'Mercado Pago domiciliado',
  OXXO: 'OXXO',
  PRUEBA_GRATIS: 'Prueba promocional',
  GRATIS_ADMIN: 'Prueba otorgada por Admin'
};

const roleName = (role: string) => {
  if (role === 'DUENO') return 'Dueño';
  if (role === 'SUPERVISOR') return 'Supervisor';
  if (role === 'TRABAJADOR') return 'Trabajador';
  return role;
};

const formatDateTime = (value: string | null) => {
  if (!value) return 'Sin registro';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Sin registro'
    : date.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
};

const formatDateShort = (value: string | null) => {
  if (!value) return 'Sin fecha';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Sin fecha' : date.toLocaleDateString('es-MX');
};

const getStatusBadge = (store: MitiendaStoreMetrics) => {
  if (store.blocked) return { label: 'Bloqueada', cls: 'bg-red-100 text-red-800 border-red-200' };
  if (new Date(store.expiresAt).getTime() <= Date.now()) return { label: 'Vencida', cls: 'bg-amber-100 text-amber-900 border-amber-200' };
  if (store.isFreeTrial) return { label: 'Prueba promocional', cls: 'bg-sky-100 text-sky-900 border-sky-200' };
  if (store.status === 'PENDIENTE_OXXO') return { label: 'Pago pendiente', cls: 'bg-amber-100 text-amber-900 border-amber-200' };
  return { label: 'Activa', cls: 'bg-emerald-100 text-emerald-900 border-emerald-200' };
};

const generateRandomPin = () => {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const l1 = letters[Math.floor(Math.random() * letters.length)];
  const l2 = letters[Math.floor(Math.random() * letters.length)];
  const digits = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
  return `${l1}${l2}${digits}`;
};

export const MitiendaStoreCard = ({
  store,
  defaultOpenSection = 'devices',
  onPinUpdated,
  onDeviceUnlinked
}: MitiendaStoreCardProps) => {
  const { addToast } = useAppContext();

  const [showPin, setShowPin] = useState(false);
  const [copiedPin, setCopiedPin] = useState(false);
  const [openSection, setOpenSection] = useState<'devices' | 'team' | null>(defaultOpenSection);

  // Modal de restablecimiento de PIN
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [newPinInput, setNewPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  // Confirmación en dos pasos para desvincular dispositivo
  const [confirmUnlinkId, setConfirmUnlinkId] = useState<string | null>(null);
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);

  const badge = getStatusBadge(store);
  const devices = store.devices ?? [];
  const team = store.team ?? [];
  const deviceCount = typeof store.deviceCount === 'number' && Number.isFinite(store.deviceCount)
    ? store.deviceCount
    : devices.length;
  const activeTeamCount = typeof store.activeTeamCount === 'number' && Number.isFinite(store.activeTeamCount)
    ? store.activeTeamCount
    : team.filter(member => member.active).length;
  const maxDevicesText = store.maxDevices !== null ? `${deviceCount}/${store.maxDevices}` : String(deviceCount);
  const deviceLimitReached = store.maxDevices !== null && deviceCount >= store.maxDevices;

  const handleCopyPin = async () => {
    if (!store.ownerPin) return;
    try {
      await navigator.clipboard.writeText(store.ownerPin);
      setCopiedPin(true);
      addToast(`PIN de ${store.name} copiado`, 'info');
      window.setTimeout(() => setCopiedPin(false), 1800);
    } catch {
      addToast('No se pudo copiar al portapapeles', 'warn');
    }
  };

  const openResetModal = () => {
    setNewPinInput('');
    setPinError('');
    setPinModalOpen(true);
  };

  const handleResetPin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!store.storeId) return;

    const normalized = newPinInput.trim().toUpperCase();
    if (!/^[A-Z]{2}\d{4}$/.test(normalized)) {
      setPinError('Usa exactamente 2 letras y 4 números (ejemplo: AB1234).');
      return;
    }

    setSavingPin(true);
    setPinError('');
    try {
      const result = await resetMitiendaOwnerPin(store.storeId, normalized);
      onPinUpdated(store.storeId, result.pin);
      setShowPin(true);
      setPinModalOpen(false);
      addToast(`PIN actualizado para ${store.name}.`, 'success');
    } catch (error) {
      setPinError(error instanceof Error ? error.message : 'No se pudo actualizar el PIN.');
    } finally {
      setSavingPin(false);
    }
  };

  const handleUnlinkDevice = async (deviceId: string, deviceName: string) => {
    if (!store.storeId) return;
    if (confirmUnlinkId !== deviceId) {
      setConfirmUnlinkId(deviceId);
      return;
    }

    setUnlinkingId(deviceId);
    try {
      await unlinkMitiendaDevice(store.storeId, deviceId);
      onDeviceUnlinked(store.storeId, deviceId);
      setConfirmUnlinkId(null);
      addToast(`Se desvinculó "${deviceName}".`, 'success');
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'No se pudo desvincular el dispositivo.', 'warn');
    } finally {
      setUnlinkingId(null);
    }
  };

  return (
    <>
      <article className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white/75 shadow-sm transition-shadow hover:shadow-md">
        {/* Cabecera de tienda */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--line)] bg-white/60 p-5 sm:p-6">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-xl font-semibold text-[var(--ink)] sm:text-2xl">{store.name}</h3>
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>
                {badge.label}
              </span>
              <span className="rounded-full bg-black/[0.05] px-2.5 py-0.5 text-xs font-semibold text-[var(--ink)]">
                Plan {planNames[store.plan] ?? store.plan}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-[var(--mut)]">
              Dueño: <strong className="text-[var(--ink)]">{store.ownerName ?? 'Sin asignar'}</strong>
              {' · '}
              {paymentNames[store.paymentMethod] ?? store.paymentMethod}
              {' · '}
              {store.isFreeTrial ? 'Prueba hasta' : 'Vence'}: <strong className="text-[var(--ink)]">{formatDateShort(store.expiresAt)}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${deviceLimitReached ? 'bg-amber-100 text-amber-900' : 'bg-emerald-50 text-emerald-900'}`}>
              <Monitor size={14} />
              Equipos {maxDevicesText}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              <Users size={14} />
              {activeTeamCount} {activeTeamCount === 1 ? 'usuario' : 'usuarios'}
            </span>
          </div>
        </div>

        {/* Barra de acceso rápido al PIN del dueño */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] bg-[#f9f6ef] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-700">
              <KeyRound size={20} />
            </div>
            <div>
              <div className="text-xs font-medium text-[var(--mut)]">PIN de acceso del dueño</div>
              {store.ownerPin ? (
                <div className="mt-0.5 flex items-center gap-2">
                  <span className="font-mono text-lg font-bold tracking-[0.2em] text-[var(--ink)]">
                    {showPin ? store.ownerPin : '••••••'}
                  </span>
                </div>
              ) : (
                <div className="mt-0.5 text-sm font-medium text-amber-800">
                  No disponible en texto claro — genera uno nuevo
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {store.ownerPin && (
              <>
                <button
                  type="button"
                  onClick={() => setShowPin(visible => !visible)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-black/[0.03]"
                >
                  {showPin ? <EyeOff size={15} /> : <Eye size={15} />}
                  {showPin ? 'Ocultar' : 'Ver PIN'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyPin()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-black/[0.03]"
                >
                  {copiedPin ? <Check size={15} className="text-emerald-700" /> : <Copy size={15} />}
                  {copiedPin ? 'Copiado' : 'Copiar'}
                </button>
              </>
            )}
            <button
              type="button"
              disabled={!store.storeId}
              onClick={openResetModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--coal)] px-3.5 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <RefreshCw size={14} />
              Restablecer PIN
            </button>
          </div>
        </div>

        {/* Acordeones de Dispositivos y Personal */}
        <div className="divide-y divide-[var(--line)]">
          {/* Dispositivos conectados */}
          <div>
            <button
              type="button"
              aria-expanded={openSection === 'devices'}
              onClick={() => setOpenSection(current => (current === 'devices' ? null : 'devices'))}
              className="flex w-full items-center justify-between px-5 py-3.5 text-left transition-colors hover:bg-black/[0.02] sm:px-6"
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                <Monitor size={16} className="text-[var(--accent-d)]" />
                Dispositivos conectados ({maxDevicesText} permitidos)
              </span>
              {openSection === 'devices' ? <ChevronUp size={18} className="text-[var(--mut)]" /> : <ChevronDown size={18} className="text-[var(--mut)]" />}
            </button>

            {openSection === 'devices' && (
              <div className="px-5 pb-5 pt-1 sm:px-6">
                {devices.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[var(--line)] bg-white/50 p-4 text-sm text-[var(--mut)]">
                    Aún no hay dispositivos vinculados a esta tienda. Al iniciar sesión en MiTienda aparecerán aquí.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {devices.map(device => {
                      const isConfirming = confirmUnlinkId === device.id;
                      const isRemoving = unlinkingId === device.id;
                      return (
                        <div
                          key={device.id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-[var(--line)] bg-white p-3.5"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-sm font-semibold text-[var(--ink)]">{device.name}</span>
                              {device.isBrain && (
                                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-800">
                                  Cerebro LAN
                                </span>
                              )}
                            </div>
                            <div className="mt-1 truncate font-mono text-[11px] text-[var(--mut)]">
                              ID: {device.hardwareId}
                            </div>
                            <div className="mt-1 text-xs text-[var(--mut)]">
                              Última conexión: {formatDateTime(device.lastAccess)}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {isConfirming && (
                              <button
                                type="button"
                                onClick={() => setConfirmUnlinkId(null)}
                                className="rounded-lg border border-[var(--line)] px-2 py-1.5 text-xs font-medium text-[var(--mut)] hover:text-[var(--ink)]"
                              >
                                Cancelar
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isRemoving}
                              onClick={() => void handleUnlinkDevice(device.id, device.name)}
                              title="Desvincular equipo"
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                                isConfirming
                                  ? 'bg-red-600 text-white hover:bg-red-700'
                                  : 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                              }`}
                            >
                              <Trash2 size={14} />
                              {isRemoving ? 'Quitando…' : isConfirming ? 'Confirmar' : 'Desvincular'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Personal de la tienda */}
          <div>
            <button
              type="button"
              aria-expanded={openSection === 'team'}
              onClick={() => setOpenSection(current => (current === 'team' ? null : 'team'))}
              className="flex w-full items-center justify-between px-5 py-3.5 text-left transition-colors hover:bg-black/[0.02] sm:px-6"
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                <Users size={16} className="text-emerald-700" />
                Personal de la tienda ({activeTeamCount} de {team.length} activos)
              </span>
              {openSection === 'team' ? <ChevronUp size={18} className="text-[var(--mut)]" /> : <ChevronDown size={18} className="text-[var(--mut)]" />}
            </button>

            {openSection === 'team' && (
              <div className="px-5 pb-5 pt-1 sm:px-6">
                {team.length === 0 ? (
                  <p className="text-sm text-[var(--mut)]">No hay usuarios registrados en esta tienda.</p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-[var(--line)] bg-white">
                    <table className="w-full border-collapse text-left">
                      <thead className="bg-black/[0.03]">
                        <tr>
                          <th className="px-4 py-2.5 text-xs font-semibold text-[var(--mut)]">Nombre</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-[var(--mut)]">Rol</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-[var(--mut)]">Estado</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-[var(--mut)]">Alta</th>
                        </tr>
                      </thead>
                      <tbody>
                        {team.map(member => (
                          <tr key={member.userId} className="border-t border-[var(--line)]">
                            <td className="px-4 py-2.5 text-sm font-medium text-[var(--ink)]">{member.name}</td>
                            <td className="px-4 py-2.5 text-sm text-[var(--ink)]">{roleName(member.role)}</td>
                            <td className="px-4 py-2.5 text-xs">
                              <span className={`rounded-full px-2 py-0.5 font-semibold ${member.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                                {member.active ? 'Activo' : 'Inactivo'}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-xs text-[var(--mut)]">{formatDateShort(member.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </article>

      {/* Modal para restablecer PIN */}
      {pinModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`reset-pin-title-${store.subscriptionId}`}
          className="fixed inset-0 z-[9000] flex items-center justify-center p-4"
        >
          <div
            className="absolute inset-0 bg-slate-950/45 backdrop-blur-sm"
            onClick={() => !savingPin && setPinModalOpen(false)}
          />
          <div className="relative w-full max-w-md rounded-2xl border border-[var(--line)] bg-[#fcfaf5] p-6 shadow-2xl">
            <button
              type="button"
              aria-label="Cerrar"
              disabled={savingPin}
              onClick={() => setPinModalOpen(false)}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-[var(--mut)] hover:bg-black/5 hover:text-[var(--ink)]"
            >
              <X size={20} />
            </button>

            <h3 id={`reset-pin-title-${store.subscriptionId}`} className="text-xl font-semibold text-[var(--ink)]">
              Restablecer PIN del dueño
            </h3>
            <p className="mt-1 text-sm text-[var(--mut)]">
              Tienda: <strong className="text-[var(--ink)]">{store.name}</strong>. El cambio se aplica de inmediato en MiTienda.
            </p>

            <form onSubmit={handleResetPin} className="mt-5 flex flex-col gap-4">
              <div>
                <label
                  htmlFor={`new-pin-${store.subscriptionId}`}
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[var(--mut)]"
                >
                  Nuevo PIN (2 letras + 4 números)
                </label>
                <div className="flex gap-2">
                  <input
                    id={`new-pin-${store.subscriptionId}`}
                    type="text"
                    autoFocus
                    required
                    maxLength={6}
                    value={newPinInput}
                    onChange={event => {
                      const val = event.currentTarget.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
                      setNewPinInput(val);
                      setPinError('');
                    }}
                    placeholder="EJ: AB1234"
                    className="w-full rounded-xl border border-[var(--line)] bg-white px-4 py-3 font-mono text-lg font-bold tracking-[0.2em] text-[var(--ink)]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setNewPinInput(generateRandomPin());
                      setPinError('');
                    }}
                    title="Generar PIN aleatorio"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-white px-3 text-xs font-semibold text-[var(--ink)] hover:bg-black/[0.03]"
                  >
                    <Shuffle size={16} />
                    Sugerir
                  </button>
                </div>
              </div>

              {pinError && (
                <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {pinError}
                </p>
              )}

              <div className="mt-1 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={savingPin}
                  onClick={() => setPinModalOpen(false)}
                  className="rounded-xl border border-[var(--line)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--ink)] hover:bg-black/[0.03]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingPin || newPinInput.length < 6}
                  className="rounded-xl bg-[var(--coal)] px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-55"
                >
                  {savingPin ? 'Guardando…' : 'Guardar nuevo PIN'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};