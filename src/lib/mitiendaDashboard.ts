import { supabase } from './supabase';

export interface MitiendaTeamMember {
  userId: string;
  name: string;
  role: string;
  active: boolean;
  createdAt: string;
}

export interface MitiendaDevice {
  id: string;
  hardwareId: string;
  name: string;
  isBrain: boolean;
  lastAccess: string | null;
}

export interface MitiendaStoreMetrics {
  subscriptionId: string;
  storeId: string | null;
  name: string;
  plan: string;
  months: number;
  paymentMethod: string;
  status: string;
  isFreeTrial: boolean;
  expiresAt: string;
  blocked: boolean;
  maxDevices: number | null;
  devices: MitiendaDevice[];
  deviceCount: number;
  team: MitiendaTeamMember[];
  activeTeamCount: number;
  ownerName: string | null;
  ownerPin: string | null;
}

export interface MitiendaPayment {
  suscripcion_id: string;
  concepto: string;
  meses_pagados: number;
  monto_pagado: number;
  metodo: string;
  estado: string;
  created_at: string;
}

export interface MitiendaDashboardResponse {
  accountEmail: string;
  stores: MitiendaStoreMetrics[];
  payments: MitiendaPayment[];
  warning?: string;
}

async function parseFunctionError(error: { message?: string; context?: unknown }, fallback: string) {
  if (error.context instanceof Response) {
    const body: unknown = await error.context.clone().json().catch(() => null);
    if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') {
      return body.error;
    }
  }
  return error.message || fallback;
}

async function invokeDashboard<T>(body: Record<string, unknown>, fallback: string): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  const accessToken = session?.access_token;
  if (!accessToken) throw new Error('Tu sesión expiró. Inicia sesión de nuevo.');

  const { data, error } = await supabase.functions.invoke<T>('mitienda-dashboard', {
    body,
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (error) throw new Error(await parseFunctionError(error, fallback));
  return data as T;
}

export async function loadMitiendaDashboard(): Promise<MitiendaDashboardResponse> {
  const data = await invokeDashboard<MitiendaDashboardResponse>(
    { action: 'summary' },
    'No se pudieron cargar las métricas de MiTienda.'
  );
  if (!data || !Array.isArray(data.stores) || !Array.isArray(data.payments)) {
    throw new Error('El servicio de métricas devolvió una respuesta incompleta.');
  }
  return {
    ...data,
    stores: data.stores.map(store => {
      const devices = Array.isArray(store.devices) ? store.devices : [];
      const team = Array.isArray(store.team) ? store.team : [];
      return {
        ...store,
        devices,
        deviceCount: typeof store.deviceCount === 'number' && Number.isFinite(store.deviceCount)
          ? store.deviceCount
          : devices.length,
        team,
        activeTeamCount: typeof store.activeTeamCount === 'number' && Number.isFinite(store.activeTeamCount)
          ? store.activeTeamCount
          : team.filter(member => member.active).length,
        ownerPin: store.ownerPin ?? null
      };
    })
  };
}

export async function resetMitiendaOwnerPin(storeId: string, newPin: string): Promise<{ pin: string }> {
  const data = await invokeDashboard<{ ok: boolean; pin: string }>(
    {
      action: 'reset_pin',
      storeId,
      newPin: newPin.trim().toUpperCase()
    },
    'No se pudo restablecer el PIN.'
  );
  if (!data?.ok || !data.pin) throw new Error('No se confirmó el cambio de PIN.');
  return { pin: data.pin };
}

export async function unlinkMitiendaDevice(storeId: string, deviceId: string): Promise<void> {
  const data = await invokeDashboard<{ ok: boolean }>(
    {
      action: 'unlink_device',
      storeId,
      deviceId
    },
    'No se pudo desvincular el dispositivo.'
  );
  if (!data?.ok) throw new Error('No se confirmó la desvinculación del dispositivo.');
}

export async function syncAccountPassword(newPassword: string): Promise<{ syncedProducts: string[] }> {
  const data = await invokeDashboard<{ ok: boolean; syncedProducts: string[] }>(
    { action: 'sync_password', newPassword },
    'No se pudo sincronizar la contraseña con tus productos.'
  );
  if (!data?.ok) throw new Error('No se confirmó la sincronización de contraseña.');
  return { syncedProducts: Array.isArray(data.syncedProducts) ? data.syncedProducts : [] };
}
