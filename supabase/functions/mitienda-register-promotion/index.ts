import { createClient } from 'npm:@supabase/supabase-js@2';
import { sendMitiendaActivationEmail } from '../_shared/emailConfig.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface ReservedPromo {
  uso_id: string;
  codigo_id: string;
  plan_efectivo: string;
  dias_prueba: number;
}

interface ProvisionedStore {
  tienda_id: string;
  fecha_vencimiento: string;
  dia_corte_ancla: number;
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function cifrarPinCompatible(pin: string, clave: string): string {
  if (!clave || [...clave].some((c) => c.charCodeAt(0) > 255)) {
    throw new Error('STOCKIA_PIN_XOR_SECRET no esta configurado correctamente en el servidor.');
  }
  let resultado = '';
  for (let i = 0; i < pin.length; i += 1) {
    resultado += String.fromCharCode(pin.charCodeAt(i) ^ clave.charCodeAt(i % clave.length));
  }
  return btoa(resultado);
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse(405, { error: 'Metodo no permitido.' });

  const masterUrl = Deno.env.get('SUPABASE_URL');
  const masterAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const masterServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const tiendaUrl = Deno.env.get('STOCKIA_SUPABASE_URL') ?? Deno.env.get('MITIENDA_SUPABASE_URL');
  const tiendaServiceKey = Deno.env.get('STOCKIA_SERVICE_ROLE_KEY') ?? Deno.env.get('MITIENDA_SERVICE_ROLE_KEY');
  const tiendaAnonKey = Deno.env.get('STOCKIA_SUPABASE_ANON_KEY') ?? Deno.env.get('MITIENDA_SUPABASE_ANON_KEY');
  const pinSecret = Deno.env.get('STOCKIA_PIN_XOR_SECRET');

  if (!masterUrl || !masterAnonKey || !masterServiceKey || !tiendaUrl || !tiendaServiceKey || !pinSecret) {
    console.error('Faltan secretos en Edge Function mitienda-register-promotion.');
    return jsonResponse(500, { error: 'El servicio de activacion promocional no esta configurado en el servidor.' });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return jsonResponse(400, { error: 'Solicitud invalida.' });
  }

  const masterAdmin = createClient(masterUrl, masterServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let authenticatedUser: { id: string; email: string } | null = null;
  const authorization = request.headers.get('Authorization');
  if (authorization) {
    const userClient = createClient(masterUrl, masterAnonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData } = await userClient.auth.getUser();
    if (userData.user?.email) {
      authenticatedUser = { id: userData.user.id, email: userData.user.email.toLowerCase() };
    }
  }

  const action = typeof body.action === 'string' ? body.action : 'activate';
  const promoCode = typeof body.promoCode === 'string' ? body.promoCode.trim().toUpperCase() : '';
  const product = typeof body.product === 'string' ? body.product.trim().toUpperCase() : 'STOCKIA';

  if (!promoCode) return jsonResponse(400, { error: 'Escribe un codigo promocional.' });

  if (action === 'preview') {
    const { data: codeRow, error: codeError } = await masterAdmin
      .from('codigos_promocionales_saas')
      .select('id, plan_codigo, dias_prueba, max_usos, usos_actuales, activo, expires_at, nota')
      .eq('codigo', promoCode)
      .eq('producto', product)
      .maybeSingle();

    if (codeError) return jsonResponse(502, { error: 'No se pudo validar el codigo.' });
    if (!codeRow) return jsonResponse(404, { error: 'El codigo promocional no existe para este producto.' });
    if (!codeRow.activo) return jsonResponse(400, { error: 'Este codigo promocional esta desactivado.' });
    if (codeRow.expires_at && new Date(codeRow.expires_at).getTime() <= Date.now()) {
      return jsonResponse(400, { error: 'Este codigo promocional ya expiro.' });
    }
    if (codeRow.usos_actuales >= codeRow.max_usos) {
      return jsonResponse(400, { error: 'Este codigo promocional ya alcanzo su limite de usos.' });
    }

    if (authenticatedUser) {
      const { data: alreadyUsed } = await masterAdmin
        .from('codigos_promocionales_usos')
        .select('id')
        .eq('codigo_id', codeRow.id)
        .eq('user_id', authenticatedUser.id)
        .maybeSingle();
      if (alreadyUsed) return jsonResponse(409, { error: 'Ya utilizaste este codigo promocional en tu cuenta.' });
    }

    return jsonResponse(200, {
      valid: true,
      code: promoCode,
      planCode: codeRow.plan_codigo,
      promoDays: codeRow.dias_prueba,
      remainingUses: codeRow.max_usos - codeRow.usos_actuales,
      note: codeRow.nota || null,
    });
  }

  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const storeName = typeof body.storeName === 'string' ? body.storeName.trim() : '';
  const pin = typeof body.pin === 'string' ? body.pin.trim().toUpperCase() : '';
  const selectedPlan = typeof body.planCode === 'string' ? body.planCode.trim().toUpperCase() : '';
  const inputEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (fullName.length < 2 || fullName.length > 120 || storeName.length < 2 || storeName.length > 120) {
    return jsonResponse(400, { error: 'Completa el nombre del dueno y el nombre de tu tienda.' });
  }
  if (!/^[A-Z]{2}\d{4}$/.test(pin)) {
    return jsonResponse(400, { error: 'El PIN debe tener 2 letras seguidas de 4 numeros (ej. AB1234).' });
  }

  let pinHash: string;
  try {
    pinHash = cifrarPinCompatible(pin, pinSecret);
  } catch (err) {
    return jsonResponse(500, { error: err instanceof Error ? err.message : 'Error al cifrar PIN.' });
  }

  let masterUserId = authenticatedUser?.id ?? null;
  let customerEmail = authenticatedUser?.email ?? inputEmail;
  let createdMasterUser = false;
  let reservedUsoId: string | null = null;

  const cleanupOnFailure = async () => {
    if (reservedUsoId) await masterAdmin.rpc('liberar_uso_codigo_promocional', { p_uso_id: reservedUsoId });
    if (createdMasterUser && masterUserId) await masterAdmin.auth.admin.deleteUser(masterUserId);
  };

  try {
    const { data: precheck } = await masterAdmin
      .from('codigos_promocionales_saas')
      .select('id, plan_codigo, activo, expires_at, usos_actuales, max_usos')
      .eq('codigo', promoCode)
      .eq('producto', 'STOCKIA')
      .maybeSingle();

    if (!precheck || !precheck.activo) return jsonResponse(400, { error: 'El codigo promocional no es valido o esta desactivado.' });
    if (precheck.expires_at && new Date(precheck.expires_at).getTime() <= Date.now()) {
      return jsonResponse(400, { error: 'El codigo promocional ya expiro.' });
    }
    if (precheck.usos_actuales >= precheck.max_usos) {
      return jsonResponse(400, { error: 'El codigo promocional ya alcanzo su limite de usos.' });
    }

    if (!masterUserId) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
        return jsonResponse(400, { error: 'Escribe un correo electronico valido.' });
      }
      if (!/^(?=.*[A-Z])(?=.*[^A-Za-z0-9]).{8,128}$/.test(password)) {
        return jsonResponse(400, { error: 'La contraseña debe tener al menos 8 caracteres, una mayuscula y un caracter especial.' });
      }

      const { data: created, error: createError } = await masterAdmin.auth.admin.createUser({
        email: customerEmail,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });
      if (createError || !created.user) {
        const msg = (createError?.message ?? '').toLowerCase();
        if (msg.includes('already') || msg.includes('registered') || msg.includes('exists')) {
          return jsonResponse(409, { error: 'Ya existe una cuenta con este correo. Inicia sesion para activar tu nueva tienda.' });
        }
        return jsonResponse(400, { error: createError?.message ?? 'No se pudo crear la cuenta.' });
      }
      masterUserId = created.user.id;
      createdMasterUser = true;
    }

    const { data: reservedData, error: reserveError } = await masterAdmin.rpc('reservar_codigo_promocional', {
      p_codigo: promoCode,
      p_producto: 'STOCKIA',
      p_plan_elegido: selectedPlan,
      p_user_id: masterUserId,
      p_email: customerEmail,
    });
    const reserved = Array.isArray(reservedData) ? reservedData[0] as ReservedPromo | undefined : undefined;
    if (reserveError || !reserved) {
      await cleanupOnFailure();
      return jsonResponse(400, { error: reserveError?.message ?? 'No se pudo aplicar el codigo promocional.' });
    }
    reservedUsoId = reserved.uso_id;

    const tiendaAdmin = createClient(tiendaUrl, tiendaServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    let remoteUserId: string | null = null;

    const { data: linkedSub } = await masterAdmin
      .from('suscripciones_clientes')
      .select('remote_user_id')
      .eq('user_id', masterUserId)
      .eq('producto', 'STOCKIA')
      .not('remote_user_id', 'is', null)
      .limit(1)
      .maybeSingle();
    remoteUserId = linkedSub?.remote_user_id ?? null;

    if (!remoteUserId) {
      const { data: existingOwner } = await tiendaAdmin
        .from('miembros_tienda')
        .select('usuario_id')
        .eq('correo_recuperacion', customerEmail)
        .eq('rol', 'DUENO')
        .limit(1)
        .maybeSingle();
      remoteUserId = existingOwner?.usuario_id ?? null;
    }

    if (!remoteUserId) {
      if (password.length < 8) {
        await cleanupOnFailure();
        return jsonResponse(400, { error: 'Escribe tu contraseña de cuenta para vincular tu acceso a MiTienda.' });
      }
      const { data: createdRemote, error: createRemoteErr } = await tiendaAdmin.auth.admin.createUser({
        email: customerEmail,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });
      remoteUserId = createdRemote?.user?.id ?? null;

      if (!remoteUserId && tiendaAnonKey) {
        const tiendaAuth = createClient(tiendaUrl, tiendaAnonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: signInData } = await tiendaAuth.auth.signInWithPassword({ email: customerEmail, password });
        remoteUserId = signInData.user?.id ?? null;
      }
      if (!remoteUserId) {
        await cleanupOnFailure();
        return jsonResponse(409, { error: createRemoteErr?.message ?? 'No se pudo vincular tu usuario en MiTienda.' });
      }
    }

    const { data: provisionData, error: provisionError } = await tiendaAdmin.rpc(
      'puente_provisionar_tienda_catalogo',
      {
        p_registro_catalogo_id: reserved.uso_id,
        p_usuario_id: remoteUserId,
        p_email_dueno: customerEmail,
        p_nombre_dueno: fullName,
        p_nombre_tienda: storeName,
        p_pin_hash: pinHash,
        p_plan_id: reserved.plan_efectivo,
        p_dias_prueba_gratis: reserved.dias_prueba,
      },
    );
    const provisioned = Array.isArray(provisionData) ? provisionData[0] as ProvisionedStore | undefined : undefined;
    if (provisionError || !provisioned?.tienda_id) {
      await cleanupOnFailure();
      return jsonResponse(502, { error: provisionError?.message ?? 'No se pudo crear la tienda en MiTienda.' });
    }

    const { error: subError } = await masterAdmin
      .from('suscripciones_clientes')
      .upsert({
        user_id: masterUserId,
        remote_user_id: remoteUserId,
        email_cliente: customerEmail,
        nombre_tienda: storeName,
        producto: 'STOCKIA',
        tienda_remota_id: provisioned.tienda_id,
        plan_codigo: reserved.plan_efectivo,
        meses_contratados: 0,
        dia_corte_ancla: provisioned.dia_corte_ancla,
        metodo_pago: 'PRUEBA_GRATIS',
        estado: 'PRUEBA_GRATIS',
        es_prueba_gratis: true,
        fecha_vencimiento: provisioned.fecha_vencimiento,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'producto,tienda_remota_id' });

    if (subError) {
      console.error('Error al registrar suscripcion en Master:', subError.message);
      return jsonResponse(502, { error: 'La tienda se creo en MiTienda, pero fallo el registro en Master.' });
    }

    await masterAdmin
      .from('codigos_promocionales_usos')
      .update({ estado: 'ACTIVADO', tienda_remota_id: provisioned.tienda_id })
      .eq('id', reserved.uso_id);

    const emailSent = await sendMitiendaActivationEmail({
      toEmail: customerEmail,
      toName: fullName,
      storeName,
      planCode: reserved.plan_efectivo,
      promoDays: reserved.dias_prueba,
      expiresAt: provisioned.fecha_vencimiento,
    });

    return jsonResponse(200, {
      status: 'trial_active',
      storeId: provisioned.tienda_id,
      planCode: reserved.plan_efectivo,
      promoDays: reserved.dias_prueba,
      expiresAt: provisioned.fecha_vencimiento,
      emailSent,
    });
  } catch (error) {
    await cleanupOnFailure();
    console.error('Error en mitienda-register-promotion:', error);
    return jsonResponse(502, { error: 'Ocurrio un error al activar la tienda con el codigo promocional.' });
  }
});
