import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

interface SubscriptionRow {
  id: string;
  remote_user_id: string | null;
  tienda_remota_id: string | null;
  nombre_tienda: string | null;
  plan_codigo: string;
  meses_contratados: number;
  metodo_pago: string;
  estado: string;
  es_prueba_gratis: boolean;
  fecha_vencimiento: string;
  created_at: string;
}

interface RemoteStoreRow {
  id: string;
  nombre: string;
  plan_id: string | null;
  fecha_vencimiento: string;
  bloqueado: boolean;
  es_prueba_gratis: boolean;
  max_dispositivos: number;
}

interface MemberRow {
  tienda_id: string;
  usuario_id: string;
  rol: string;
  nombre: string;
  activo: boolean;
  created_at: string;
  pin_hash: string | null;
}

interface DeviceRow {
  id: string;
  tienda_id: string;
  hardware_id: string;
  nombre_dispositivo: string | null;
  es_cerebro: boolean | null;
  ultimo_acceso: string | null;
}

interface PaymentRow {
  suscripcion_id: string;
  concepto: string;
  meses_pagados: number;
  monto_pagado: number;
  metodo: string;
  estado: string;
  created_at: string;
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

const PIN_REGEX = /^[A-Z]{2}\d{4}$/;

function cifrarPinCompatible(pin: string, clave: string): string {
  if (!clave || [...clave].some(c => c.charCodeAt(0) > 255)) {
    throw new Error('STOCKIA_PIN_XOR_SECRET no está configurado correctamente en el servidor.');
  }
  let resultado = '';
  for (let i = 0; i < pin.length; i += 1) {
    resultado += String.fromCharCode(pin.charCodeAt(i) ^ clave.charCodeAt(i % clave.length));
  }
  return btoa(resultado);
}

function descifrarPinCompatible(pinHash: string | null, clave: string | undefined): string | null {
  if (!pinHash || !clave || [...clave].some(c => c.charCodeAt(0) > 255)) return null;
  try {
    const decoded = atob(pinHash);
    let resultado = '';
    for (let i = 0; i < decoded.length; i += 1) {
      resultado += String.fromCharCode(decoded.charCodeAt(i) ^ clave.charCodeAt(i % clave.length));
    }
    return PIN_REGEX.test(resultado) ? resultado : null;
  } catch {
    return null;
  }
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse(405, { error: 'Método no permitido.' });

  const masterUrl = Deno.env.get('SUPABASE_URL');
  const masterServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const tiendaUrl = Deno.env.get('STOCKIA_SUPABASE_URL') ?? Deno.env.get('MITIENDA_SUPABASE_URL');
  const tiendaServiceKey = Deno.env.get('STOCKIA_SERVICE_ROLE_KEY') ?? Deno.env.get('MITIENDA_SERVICE_ROLE_KEY');
  const pinSecret = Deno.env.get('STOCKIA_PIN_XOR_SECRET');

  if (!masterUrl || !masterServiceKey) {
    console.error('Falta configurar el entorno Supabase Master para mitienda-dashboard.');
    return jsonResponse(500, { error: 'El servicio de métricas no está configurado.' });
  }

  const authorization = request.headers.get('Authorization') ?? '';
  const token = authorization.replace(/^Bearer\s+/i, '').trim();
  if (!token) return jsonResponse(401, { error: 'Inicia sesión para consultar tus métricas.' });

  const masterAdmin = createClient(masterUrl, masterServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const { data: userData, error: userError } = await masterAdmin.auth.getUser(token);
  if (userError || !userData.user) {
    console.error('Error validando token en mitienda-dashboard:', userError?.message);
    return jsonResponse(401, { error: 'La sesión no es válida. Inicia sesión de nuevo.' });
  }

  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const action = typeof body.action === 'string' ? body.action : 'summary';

  const { data: subscriptionData, error: subscriptionError } = await masterAdmin
    .from('suscripciones_clientes')
    .select('id, remote_user_id, tienda_remota_id, nombre_tienda, plan_codigo, meses_contratados, metodo_pago, estado, es_prueba_gratis, fecha_vencimiento, created_at')
    .eq('user_id', userData.user.id)
    .eq('producto', 'STOCKIA')
    .order('created_at', { ascending: false });

  if (subscriptionError) {
    console.error('No se pudieron consultar las suscripciones Master:', subscriptionError.message);
    return jsonResponse(502, { error: 'No se pudieron consultar tus suscripciones.' });
  }

  const subscriptions = (subscriptionData ?? []) as SubscriptionRow[];
  const ownedStoreIds = new Set(
    subscriptions
      .map(subscription => subscription.tienda_remota_id)
      .filter((storeId): storeId is string => Boolean(storeId))
  );

  if (action === 'sync_password' && subscriptions.length === 0) {
    return jsonResponse(200, { ok: true, syncedProducts: [] });
  }

  if (!tiendaUrl || !tiendaServiceKey) {
    if (action === 'summary' && subscriptions.length === 0) {
      return jsonResponse(200, { stores: [], payments: [], accountEmail: userData.user.email ?? '' });
    }
    console.error('Falta configurar el acceso servidor a MiTienda para mitienda-dashboard.');
    return jsonResponse(500, { error: 'El acceso a MiTienda no está configurado en el servidor.' });
  }

  const tiendaAdmin = createClient(tiendaUrl, tiendaServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  if (action === 'reset_pin') {
    const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
    const newPin = typeof body.newPin === 'string' ? body.newPin.trim().toUpperCase() : '';

    if (!storeId || !ownedStoreIds.has(storeId)) {
      return jsonResponse(403, { error: 'No tienes permiso para modificar esta tienda.' });
    }
    if (!PIN_REGEX.test(newPin)) {
      return jsonResponse(400, { error: 'El PIN debe tener 2 letras seguidas de 4 números (ej. AB1234).' });
    }
    if (!pinSecret) {
      return jsonResponse(500, { error: 'Falta configurar STOCKIA_PIN_XOR_SECRET en el servidor.' });
    }

    let pinHash: string;
    try {
      pinHash = cifrarPinCompatible(newPin, pinSecret);
    } catch (err) {
      return jsonResponse(500, { error: err instanceof Error ? err.message : 'Error al cifrar el PIN.' });
    }

    const { data: updatedRows, error: updateError } = await tiendaAdmin
      .from('miembros_tienda')
      .update({ pin_hash: pinHash })
      .eq('tienda_id', storeId)
      .eq('rol', 'DUENO')
      .eq('activo', true)
      .select('usuario_id');

    if (updateError) {
      console.error('Error al actualizar PIN del dueño:', updateError.message);
      return jsonResponse(502, { error: 'No se pudo actualizar el PIN en MiTienda.' });
    }
    if (!updatedRows || updatedRows.length === 0) {
      return jsonResponse(404, { error: 'No se encontró un usuario Dueño activo para esta tienda.' });
    }

    return jsonResponse(200, { ok: true, storeId, pin: newPin });
  }

  if (action === 'unlink_device') {
    const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';

    if (!storeId || !ownedStoreIds.has(storeId)) {
      return jsonResponse(403, { error: 'No tienes permiso para modificar dispositivos de esta tienda.' });
    }
    if (!deviceId) {
      return jsonResponse(400, { error: 'Falta identificar el dispositivo a desvincular.' });
    }

    const { error: deleteError } = await tiendaAdmin
      .from('dispositivos_vinculados')
      .delete()
      .eq('id', deviceId)
      .eq('tienda_id', storeId);

    if (deleteError) {
      console.error('Error al desvincular dispositivo:', deleteError.message);
      return jsonResponse(502, { error: 'No se pudo desvincular el dispositivo.' });
    }

    return jsonResponse(200, { ok: true, storeId, deviceId });
  }

  if (action === 'sync_password') {
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (!/^(?=.*[A-Z])(?=.*[^A-Za-z0-9]).{8,128}$/.test(newPassword)) {
      return jsonResponse(400, {
        error: 'La contraseña debe tener al menos 8 caracteres, una mayúscula y un carácter especial.'
      });
    }

    const syncedProducts: string[] = [];
    const remoteUserIds = new Set(
      subscriptions
        .map(subscription => subscription.remote_user_id)
        .filter((id): id is string => Boolean(id))
    );

    if (remoteUserIds.size === 0 && userData.user.email) {
      const { data: legacyOwners, error: legacyOwnersError } = await tiendaAdmin
        .from('miembros_tienda')
        .select('usuario_id')
        .eq('correo_recuperacion', userData.user.email.toLowerCase())
        .eq('rol', 'DUENO');

      if (legacyOwnersError) {
        console.error('Error buscando usuarios legacy de MiTienda:', legacyOwnersError.message);
        return jsonResponse(502, { error: 'No se pudo localizar tu usuario en MiTienda.' });
      }

      for (const row of legacyOwners ?? []) {
        if (row.usuario_id) remoteUserIds.add(row.usuario_id);
      }
    }

    for (const remoteUserId of remoteUserIds) {
      const { error: syncError } = await tiendaAdmin.auth.admin.updateUserById(remoteUserId, {
        password: newPassword
      });
      if (syncError) {
        console.error('Error sincronizando contraseña en MiTienda:', syncError.message);
        return jsonResponse(502, {
          error: 'Tu contraseña se actualizó en Ahorra Tiempo, pero falló la sincronización con MiTienda.'
        });
      }
    }

    if (remoteUserIds.size > 0) syncedProducts.push('STOCKIA');
    return jsonResponse(200, { ok: true, syncedProducts });
  }

  const subscriptionIds = subscriptions.map(subscription => subscription.id);
  const storeIds = Array.from(ownedStoreIds);

  if (subscriptions.length === 0) {
    return jsonResponse(200, {
      stores: [],
      payments: [],
      accountEmail: userData.user.email ?? ''
    });
  }

  if (storeIds.length === 0) {
    return jsonResponse(200, {
      stores: [],
      payments: [],
      accountEmail: userData.user.email ?? '',
      warning: 'Las suscripciones aún no tienen tiendas MiTienda vinculadas.'
    });
  }

  const [storesResult, membersResult, devicesResult, paymentsResult] = await Promise.all([
    tiendaAdmin
      .from('tiendas')
      .select('id, nombre, plan_id, fecha_vencimiento, bloqueado, es_prueba_gratis, max_dispositivos')
      .in('id', storeIds),
    tiendaAdmin
      .from('miembros_tienda')
      .select('tienda_id, usuario_id, rol, nombre, activo, created_at, pin_hash')
      .in('tienda_id', storeIds)
      .order('created_at', { ascending: true }),
    tiendaAdmin
      .from('dispositivos_vinculados')
      .select('id, tienda_id, hardware_id, nombre_dispositivo, es_cerebro, ultimo_acceso')
      .in('tienda_id', storeIds)
      .order('ultimo_acceso', { ascending: false }),
    masterAdmin
      .from('pagos_clientes')
      .select('suscripcion_id, concepto, meses_pagados, monto_pagado, metodo, estado, created_at')
      .in('suscripcion_id', subscriptionIds)
      .order('created_at', { ascending: false })
      .limit(30)
  ]);

  if (storesResult.error || membersResult.error) {
    const message = storesResult.error?.message ?? membersResult.error?.message;
    console.error('No se pudieron consultar las tiendas o sus miembros en MiTienda:', message);
    return jsonResponse(502, { error: 'No se pudieron cargar las tiendas y sus usuarios.' });
  }
  if (paymentsResult.error) {
    console.error('No se pudieron consultar los pagos Master:', paymentsResult.error.message);
    return jsonResponse(502, { error: 'No se pudo cargar el historial de pagos.' });
  }

  let warning: string | undefined;
  if (devicesResult.error) {
    console.error('No se pudieron consultar dispositivos_vinculados:', devicesResult.error.message);
    warning = 'No se pudo consultar la lista de dispositivos conectados en este momento.';
  }

  const stores = (storesResult.data ?? []) as RemoteStoreRow[];
  const members = (membersResult.data ?? []) as MemberRow[];
  const devices = (devicesResult.error ? [] : (devicesResult.data ?? [])) as DeviceRow[];
  const payments = (paymentsResult.data ?? []) as PaymentRow[];
  const storeById = new Map(stores.map(store => [store.id, store]));

  return jsonResponse(200, {
    accountEmail: userData.user.email ?? '',
    warning,
    stores: subscriptions.map(subscription => {
      const store = subscription.tienda_remota_id
        ? storeById.get(subscription.tienda_remota_id) ?? null
        : null;
      const storeMembers = members.filter(member => member.tienda_id === subscription.tienda_remota_id);
      const ownerMember = storeMembers.find(member => member.rol === 'DUENO' && member.activo)
        ?? storeMembers.find(member => member.rol === 'DUENO')
        ?? null;

      const team = storeMembers.map(member => ({
        userId: member.usuario_id,
        name: member.nombre,
        role: member.rol,
        active: member.activo,
        createdAt: member.created_at
      }));

      const storeDevices = devices
        .filter(device => device.tienda_id === subscription.tienda_remota_id)
        .map(device => ({
          id: device.id,
          hardwareId: device.hardware_id,
          name: device.nombre_dispositivo || 'Equipo sin nombre',
          isBrain: Boolean(device.es_cerebro),
          lastAccess: device.ultimo_acceso
        }));

      return {
        subscriptionId: subscription.id,
        storeId: subscription.tienda_remota_id,
        name: store?.nombre ?? subscription.nombre_tienda ?? 'Tienda sin nombre',
        plan: subscription.plan_codigo,
        months: subscription.meses_contratados,
        paymentMethod: subscription.metodo_pago,
        status: subscription.estado,
        isFreeTrial: subscription.es_prueba_gratis || store?.es_prueba_gratis === true,
        expiresAt: store?.fecha_vencimiento ?? subscription.fecha_vencimiento,
        blocked: store?.bloqueado ?? false,
        maxDevices: store?.max_dispositivos ?? null,
        devices: storeDevices,
        deviceCount: storeDevices.length,
        team,
        activeTeamCount: team.filter(member => member.active).length,
        ownerName: ownerMember?.nombre ?? null,
        ownerPin: descifrarPinCompatible(ownerMember?.pin_hash ?? null, pinSecret)
      };
    }),
    payments
  });
});
