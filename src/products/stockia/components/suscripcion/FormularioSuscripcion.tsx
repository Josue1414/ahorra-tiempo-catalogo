import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ic } from '../../../../utils/icons';
import { useAppContext, type PromoPreviewResult } from '../../../../context/AppContext';
import { loadMitiendaDashboard, type MitiendaStoreMetrics } from '../../../../lib/mitiendaDashboard';
import {
  getStockiaQuote,
  type SubscriptionDuration,
  type SubscriptionPlan
} from '../../subscription';

export type PaymentMethod = 'domiciliado' | 'oxxo' | 'tarjeta';

interface FormularioSuscripcionProps {
  plan: SubscriptionPlan;
  planes: SubscriptionPlan[];
  alVolver: () => void;
  alCompletar: (metodo: PaymentMethod) => void;
  alCambiarPlan: (plan: SubscriptionPlan) => void;
}

const mesesDisponibles: SubscriptionDuration[] = [1, 3, 6, 12];

const money = (amount: number) =>
  amount.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

const planLabels: Record<string, string> = {
  BASICO: 'Básico',
  ESTANDAR: 'Estándar',
  PLUS: 'Plus'
};

const storeStatusLabel = (store: MitiendaStoreMetrics) => {
  if (store.blocked) return 'Bloqueada';
  if (new Date(store.expiresAt).getTime() <= Date.now()) return 'Vencida';
  if (store.isFreeTrial) return 'Prueba promocional';
  return 'Activa';
};

export default function FormularioSuscripcion({
  plan,
  planes,
  alVolver,
  alCompletar,
  alCambiarPlan
}: FormularioSuscripcionProps) {
  const { loggedIn, user, login, logout, previewPromoCode, registerWithPromotion } = useAppContext();

  const [planListOpen, setPlanListOpen] = useState(false);
  const [storesSectionOpen, setStoresSectionOpen] = useState(false);

  // Login inline y tiendas existentes
  const [inlineEmail, setInlineEmail] = useState('');
  const [inlinePassword, setInlinePassword] = useState('');
  const [showInlinePassword, setShowInlinePassword] = useState(false);
  const [inlineLoading, setInlineLoading] = useState(false);
  const [inlineError, setInlineError] = useState('');
  const [existingStores, setExistingStores] = useState<MitiendaStoreMetrics[]>([]);
  const [loadingStores, setLoadingStores] = useState(false);
  const [storesError, setStoresError] = useState('');

  // Código promocional
  const [hasPromoCode, setHasPromoCode] = useState(false);
  const [promoCode, setPromoCode] = useState('');
  const [promoPreview, setPromoPreview] = useState<PromoPreviewResult | null>(null);
  const [validatingPromo, setValidatingPromo] = useState(false);
  const [promoError, setPromoError] = useState('');

  // Formulario principal
  const [months, setMonths] = useState<SubscriptionDuration>(1);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('oxxo');
  const [showPin, setShowPin] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showPasswordConfirmation, setShowPasswordConfirmation] = useState(false);
  const [formError, setFormError] = useState('');
  const [activationSuccess, setActivationSuccess] = useState<{ days: number; expiresAt: string } | null>(null);
  const [isRegistering, setIsRegistering] = useState(false);

  const [form, setForm] = useState({
    email: '',
    emailConfirmation: '',
    username: '',
    storeName: '',
    pin: '',
    password: '',
    passwordConfirmation: ''
  });

  const quote = getStockiaQuote(plan, months);
  const planLockedByPromo = Boolean(hasPromoCode && promoPreview?.planCode);
  const needsPasswordField = !loggedIn || existingStores.length === 0;

  const fetchUserStores = useCallback(async () => {
    setLoadingStores(true);
    setStoresError('');
    try {
      const data = await loadMitiendaDashboard();
      setExistingStores(data.stores);
    } catch (error) {
      setStoresError(error instanceof Error ? error.message : 'No se pudieron cargar tus tiendas.');
    } finally {
      setLoadingStores(false);
    }
  }, []);

  useEffect(() => {
    if (!loggedIn || !user?.email) {
      setExistingStores([]);
      return;
    }
    setForm((current) => ({
      ...current,
      email: user.email,
      emailConfirmation: user.email,
      username: current.username || user.name
    }));
    setStoresSectionOpen(true);
    void fetchUserStores();
  }, [loggedIn, user?.email, user?.name, fetchUserStores]);

  const handleInlineLogin = async () => {
    if (!inlineEmail.trim() || !inlinePassword) {
      setInlineError('Ingresa tu correo y contraseña.');
      return;
    }
    setInlineLoading(true);
    setInlineError('');
    try {
      await login(inlineEmail, inlinePassword);
      setInlinePassword('');
    } catch (error) {
      setInlineError(error instanceof Error ? error.message : 'No se pudo iniciar sesión.');
    } finally {
      setInlineLoading(false);
    }
  };

  const handleValidatePromo = async () => {
    if (!promoCode.trim()) {
      setPromoError('Escribe tu código promocional.');
      return;
    }
    setValidatingPromo(true);
    setPromoError('');
    setPromoPreview(null);
    try {
      const preview = await previewPromoCode(promoCode, 'STOCKIA');
      setPromoPreview(preview);
      if (preview.planCode) {
        const matched = planes.find((p) => p.code === preview.planCode);
        if (matched) alCambiarPlan(matched);
      }
    } catch (error) {
      setPromoError(error instanceof Error ? error.message : 'El código promocional no es válido.');
    } finally {
      setValidatingPromo(false);
    }
  };

  const updateField = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.currentTarget;
    const normalizedValue = name === 'pin'
      ? value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
      : name === 'email' || name === 'emailConfirmation'
        ? value.trimStart()
        : value;

    setForm((current) => ({ ...current, [name]: normalizedValue }));
    setFormError('');
  };

  const submitForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');

    if (!loggedIn && form.email.trim().toLowerCase() !== form.emailConfirmation.trim().toLowerCase()) {
      setFormError('Los correos electrónicos no coinciden.');
      return;
    }
    if (!/^[A-Z]{2}\d{4}$/.test(form.pin)) {
      setFormError('El PIN debe tener exactamente 2 letras y 4 números (por ejemplo, AB1234).');
      return;
    }
    if (!loggedIn) {
      if (!/^(?=.*[A-Z])(?=.*[^A-Za-z0-9]).{8,128}$/.test(form.password)) {
        setFormError('La contraseña debe tener al menos 8 caracteres, una mayúscula y un carácter especial.');
        return;
      }
      if (form.password !== form.passwordConfirmation) {
        setFormError('Las contraseñas no coinciden.');
        return;
      }
    } else if (existingStores.length === 0 && form.password.length < 8) {
      setFormError('Ingresa la contraseña de tu cuenta para vincular MiTienda.');
      return;
    }

    if (hasPromoCode) {
      if (!promoCode.trim()) {
        setFormError('Escribe tu código promocional.');
        return;
      }

      setIsRegistering(true);
      try {
        let planToActivate = plan.code;
        if (!promoPreview) {
          const preview = await previewPromoCode(promoCode, 'STOCKIA');
          setPromoPreview(preview);
          if (preview.planCode) {
            const matched = planes.find((p) => p.code === preview.planCode);
            if (matched) alCambiarPlan(matched);
            planToActivate = preview.planCode;
          }
        } else if (promoPreview.planCode) {
          planToActivate = promoPreview.planCode;
        }

        const result = await registerWithPromotion({
          email: form.email,
          password: form.password,
          fullName: form.username,
          storeName: form.storeName,
          pin: form.pin,
          promoCode,
          planCode: planToActivate
        });

        setActivationSuccess({ days: result.promoDays, expiresAt: result.expiresAt });
        setForm((current) => ({ ...current, storeName: '', pin: '', password: '', passwordConfirmation: '' }));
        setPromoCode('');
        await fetchUserStores();
      } catch (error) {
        setFormError(error instanceof Error ? error.message : 'No se pudo activar la tienda con el código.');
      } finally {
        setIsRegistering(false);
      }
      return;
    }

    alCompletar(paymentMethod);
  };

  const inputStyle = {
    width: '100%',
    padding: '12px 16px',
    borderRadius: '8px',
    border: '1px solid var(--line)',
    background: 'rgba(255,255,255,0.8)',
    color: 'var(--ink)',
    fontSize: '15px',
    outline: 'none'
  } as const;
  const labelStyle = {
    display: 'block',
    fontSize: '14px',
    fontWeight: 500,
    color: 'var(--mut)',
    marginBottom: '8px'
  } as const;
  const sectionHeadingStyle = {
    fontSize: '1.2rem',
    marginBottom: '16px',
    borderBottom: '1px solid var(--line)',
    paddingBottom: '8px'
  } as const;
  const secretFieldStyle = { ...inputStyle, paddingRight: '48px' } as const;
  const visibilityButtonStyle = {
    position: 'absolute' as const,
    right: '12px',
    top: '50%',
    transform: 'translateY(-50%)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'var(--mut)',
    padding: '4px'
  };

  return (
    <div className="glass" style={{ maxWidth: '720px', margin: '0 auto', borderRadius: '24px', padding: 'clamp(20px, 5vw, 40px)', textAlign: 'left' }}>
      <button
        type="button"
        onClick={alVolver}
        style={{ color: 'var(--mut)', display: 'inline-flex', alignItems: 'center', gap: '8px', marginBottom: '24px', fontSize: '14px' }}
      >
        {ic('arrowL', 16)} Volver a los planes
      </button>

      <div style={{ marginBottom: '24px' }}>
        <h3 style={{ fontSize: '1.5rem', marginBottom: '8px' }}>
          {hasPromoCode ? 'Activar prueba promocional de MiTienda' : 'Crear una tienda MiTienda'}
        </h3>
        <p style={{ color: 'var(--mut)', fontSize: '14px' }}>
          {hasPromoCode
            ? 'Ingresa tu código promocional para activar tu tienda sin pago inicial durante el periodo asignado.'
            : 'Completa los datos del dueño y del comercio. Un mismo correo puede tener varias tiendas.'}
        </p>
      </div>

      {/* SELECTOR DE PLAN */}
      <div style={{ background: 'rgba(var(--prgb), 0.1)', borderRadius: '12px', marginBottom: '24px', border: '1px solid rgba(var(--prgb), 0.2)', overflow: 'hidden' }}>
        <button
          type="button"
          disabled={planLockedByPromo}
          aria-expanded={planListOpen}
          onClick={() => setPlanListOpen((open) => !open)}
          style={{ width: '100%', padding: '18px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', textAlign: 'left', opacity: planLockedByPromo ? 0.85 : 1, cursor: planLockedByPromo ? 'default' : 'pointer' }}
        >
          <span>
            <span style={{ display: 'block', fontSize: '12px', color: 'var(--pc)', fontWeight: 600, textTransform: 'uppercase' }}>
              {planLockedByPromo ? 'Plan fijado por código promocional' : 'Plan seleccionado'}
            </span>
            <span style={{ display: 'block', fontSize: '18px', fontWeight: 600, color: 'var(--ink)' }}>{plan.name}</span>
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <strong style={{ fontSize: '20px', color: 'var(--ink)' }}>
              {money(plan.monthlyPrice)}<small style={{ fontSize: '13px', color: 'var(--mut)', fontWeight: 400 }}> / mes</small>
            </strong>
            {!planLockedByPromo && ic('chevD', 20)}
          </span>
        </button>
        {planListOpen && !planLockedByPromo && (
          <div style={{ borderTop: '1px solid rgba(var(--prgb), 0.2)', padding: '12px 20px', background: 'rgba(255,255,255,0.5)' }}>
            {planes.map((option) => (
              <button
                key={option.code}
                type="button"
                aria-pressed={option.code === plan.code}
                onClick={() => {
                  alCambiarPlan(option);
                  setPlanListOpen(false);
                }}
                style={{ width: '100%', display: 'flex', justifyContent: 'space-between', padding: '12px', borderRadius: '8px', background: option.code === plan.code ? 'var(--cream)' : 'transparent', textAlign: 'left' }}
              >
                <span style={{ fontWeight: option.code === plan.code ? 700 : 500 }}>{option.name}</span>
                <span>{money(option.monthlyPrice)} / mes</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* SECCIÓN: ¿YA TIENES TIENDAS? CON LOGIN INLINE */}
      <div style={{ marginBottom: '28px', border: '1px solid var(--line)', borderRadius: '12px', padding: '16px', background: 'rgba(255,255,255,0.45)' }}>
        <button
          type="button"
          aria-expanded={storesSectionOpen}
          onClick={() => setStoresSectionOpen((open) => !open)}
          style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', textAlign: 'left', fontWeight: 600 }}
        >
          <span>
            {loggedIn
              ? `Tus tiendas MiTienda (${existingStores.length})`
              : '¿Ya tienes tiendas MiTienda con tu correo?'}
          </span>
          {ic('chevD', 18)}
        </button>

        {storesSectionOpen && (
          <div style={{ marginTop: '14px' }}>
            {!loggedIn ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <p style={{ fontSize: '13px', color: 'var(--mut)' }}>
                  Inicia sesión aquí para consultar tus tiendas actuales y vincular una nueva sucursal a la misma cuenta.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                  <div>
                    <label htmlFor="inline-login-email" style={labelStyle}>Correo electrónico</label>
                    <input
                      id="inline-login-email"
                      type="email"
                      value={inlineEmail}
                      onChange={(e) => { setInlineEmail(e.target.value); setInlineError(''); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleInlineLogin(); } }}
                      style={inputStyle}
                      placeholder="tu@correo.com"
                    />
                  </div>
                  <div>
                    <label htmlFor="inline-login-password" style={labelStyle}>Contraseña</label>
                    <div style={{ position: 'relative' }}>
                      <input
                        id="inline-login-password"
                        type={showInlinePassword ? 'text' : 'password'}
                        value={inlinePassword}
                        onChange={(e) => { setInlinePassword(e.target.value); setInlineError(''); }}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleInlineLogin(); } }}
                        style={secretFieldStyle}
                        placeholder="Tu contraseña"
                      />
                      <button
                        type="button"
                        onClick={() => setShowInlinePassword((v) => !v)}
                        aria-label={showInlinePassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        style={visibilityButtonStyle}
                      >
                        {showInlinePassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>
                </div>
                {inlineError && <p role="alert" style={{ color: '#b42318', fontSize: '13px' }}>{inlineError}</p>}
                <div>
                  <button
                    type="button"
                    disabled={inlineLoading}
                    onClick={() => void handleInlineLogin()}
                    style={{ background: 'var(--coal)', color: '#fff', padding: '10px 18px', borderRadius: '8px', fontWeight: 600, fontSize: '14px', opacity: inlineLoading ? 0.65 : 1 }}
                  >
                    {inlineLoading ? 'Verificando…' : 'Iniciar sesión y ver mis tiendas'}
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
                  <span style={{ color: 'var(--mut)' }}>Sesión activa: <strong style={{ color: 'var(--ink)' }}>{user?.email}</strong></span>
                  <div style={{ display: 'flex', gap: '12px' }}>
                    <Link to="/cuenta/producto/stockia" style={{ color: 'var(--accent-d)', fontWeight: 600 }}>Ver panel completo</Link>
                    <button type="button" onClick={() => void logout()} style={{ color: 'var(--mut)', textDecoration: 'underline', fontSize: '13px' }}>Cambiar cuenta</button>
                  </div>
                </div>

                {loadingStores && <p style={{ fontSize: '13px', color: 'var(--mut)' }}>Cargando tus tiendas…</p>}
                {storesError && <p role="alert" style={{ fontSize: '13px', color: '#b42318' }}>{storesError}</p>}
                {!loadingStores && !storesError && existingStores.length === 0 && (
                  <p style={{ fontSize: '13px', color: 'var(--mut)' }}>Aún no tienes tiendas MiTienda registradas con esta cuenta. La que crees abajo quedará ligada a tu correo.</p>
                )}
                {!loadingStores && existingStores.length > 0 && (
                  <ul style={{ display: 'grid', gap: '8px', margin: 0, padding: 0 }}>
                    {existingStores.map((store) => (
                      <li key={store.subscriptionId} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '10px 12px', borderRadius: '8px', background: '#fff', border: '1px solid var(--line)', fontSize: '13px' }}>
                        <div>
                          <strong style={{ display: 'block', color: 'var(--ink)' }}>{store.name}</strong>
                          <span style={{ color: 'var(--mut)' }}>
                            Plan {planLabels[store.plan] ?? store.plan} · vence {new Date(store.expiresAt).toLocaleDateString('es-MX')}
                          </span>
                        </div>
                        <span style={{ padding: '3px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: 600, background: 'rgba(14,159,110,0.12)', color: 'var(--ok)' }}>
                          {storeStatusLabel(store)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* FORMULARIO DE CONTRATACIÓN / ACTIVACIÓN */}
      <form onSubmit={submitForm} style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
        {/* CÓDIGO PROMOCIONAL */}
        <section style={{ border: '1px solid var(--line)', borderRadius: '12px', padding: '16px', background: 'rgba(255,255,255,0.45)' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 600, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={hasPromoCode}
              onChange={(event) => {
                const checked = event.currentTarget.checked;
                setHasPromoCode(checked);
                setPromoCode('');
                setPromoPreview(null);
                setPromoError('');
                setFormError('');
                setActivationSuccess(null);
              }}
            />
            Tengo un código promocional
          </label>

          {hasPromoCode && (
            <div style={{ marginTop: '14px' }}>
              <label htmlFor="promo-code" style={labelStyle}>Código promocional</label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  id="promo-code"
                  type="text"
                  autoComplete="one-time-code"
                  required
                  maxLength={40}
                  value={promoCode}
                  onChange={(event) => {
                    setPromoCode(event.currentTarget.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''));
                    setPromoPreview(null);
                    setPromoError('');
                    setFormError('');
                  }}
                  style={{ ...inputStyle, flex: '1 1 200px', fontFamily: 'monospace', fontWeight: 700 }}
                  placeholder="EJ: PROMO15DIAS"
                />
                <button
                  type="button"
                  disabled={validatingPromo || !promoCode.trim()}
                  onClick={() => void handleValidatePromo()}
                  style={{ background: 'var(--coal)', color: '#fff', padding: '12px 18px', borderRadius: '8px', fontWeight: 600, fontSize: '14px', opacity: validatingPromo || !promoCode.trim() ? 0.6 : 1 }}
                >
                  {validatingPromo ? 'Validando…' : 'Validar código'}
                </button>
              </div>
              {promoError && <p role="alert" style={{ marginTop: '8px', color: '#b42318', fontSize: '13px' }}>{promoError}</p>}
              {promoPreview && (
                <p role="status" style={{ marginTop: '10px', padding: '10px 12px', borderRadius: '8px', background: 'rgba(11,122,80,0.1)', color: 'var(--ok)', fontSize: '13px', fontWeight: 600 }}>
                  Código válido: +{promoPreview.promoDays} {promoPreview.promoDays === 1 ? 'día' : 'días'} gratis sin pago inicial
                  {promoPreview.planCode ? ` · Aplica para paquete ${planLabels[promoPreview.planCode] ?? promoPreview.planCode}` : ' · Aplica para cualquier paquete'}.
                </p>
              )}
            </div>
          )}
        </section>

        {!hasPromoCode && (
          <section>
            <h3 style={sectionHeadingStyle}>Duración y precio</h3>
            <fieldset style={{ border: 0, padding: 0 }}>
              <legend style={{ ...labelStyle, marginBottom: '12px' }}>Elige el periodo que quieres contratar</legend>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '8px' }}>
                {mesesDisponibles.map((duration) => {
                  const optionQuote = getStockiaQuote(plan, duration);
                  return (
                    <label key={duration} style={{ border: months === duration ? '2px solid var(--pc)' : '1px solid var(--line)', background: months === duration ? 'rgba(var(--prgb), 0.05)' : '#fff', borderRadius: '8px', padding: '12px 8px', textAlign: 'center', cursor: paymentMethod === 'tarjeta' && duration !== 1 ? 'not-allowed' : 'pointer', opacity: paymentMethod === 'tarjeta' && duration !== 1 ? 0.55 : 1 }}>
                      <input
                        type="radio"
                        name="duration"
                        value={duration}
                        checked={months === duration}
                        disabled={paymentMethod === 'tarjeta' && duration !== 1}
                        onChange={() => setMonths(duration)}
                      />
                      <span style={{ display: 'block', fontWeight: 600 }}>{duration} {duration === 1 ? 'mes' : 'meses'}</span>
                      <span style={{ display: 'block', fontSize: '13px' }}>{money(optionQuote.total)}</span>
                      {optionQuote.discount > 0 && (
                        <span style={{ display: 'block', fontSize: '12px', color: 'var(--ok)' }}>Ahorras {money(optionQuote.discount)}</span>
                      )}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </section>
        )}

        <section>
          <h3 style={sectionHeadingStyle}>Datos de la cuenta y del comercio</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
            <div>
              <label htmlFor="subscription-email" style={labelStyle}>Correo electrónico</label>
              <input id="subscription-email" type="email" name="email" autoComplete="email" required maxLength={254} value={form.email} onChange={updateField} readOnly={loggedIn} style={{ ...inputStyle, opacity: loggedIn ? 0.75 : 1 }} placeholder="tu@correo.com" />
            </div>
            {!loggedIn && (
              <div>
                <label htmlFor="subscription-email-confirmation" style={labelStyle}>Confirmar correo electrónico</label>
                <input id="subscription-email-confirmation" type="email" name="emailConfirmation" autoComplete="email" required maxLength={254} value={form.emailConfirmation} onChange={updateField} style={inputStyle} placeholder="Repite tu correo" />
              </div>
            )}
            <div>
              <label htmlFor="subscription-username" style={labelStyle}>Nombre de usuario / dueño</label>
              <input id="subscription-username" type="text" name="username" autoComplete="name" required minLength={2} maxLength={80} value={form.username} onChange={updateField} style={inputStyle} placeholder="Nombre del dueño" />
            </div>
            <div>
              <label htmlFor="subscription-store-name" style={labelStyle}>Nombre del comercio</label>
              <input id="subscription-store-name" type="text" name="storeName" required minLength={2} maxLength={120} value={form.storeName} onChange={updateField} style={inputStyle} placeholder="Ej. Abarrotes La Esperanza" />
            </div>
            <div>
              <label htmlFor="subscription-pin" style={labelStyle}>PIN del dueño (2 letras y 4 números)</label>
              <p id="subscription-pin-help" style={{ marginBottom: '8px', color: 'var(--mut)', fontSize: '13px' }}>
                PIN rápido para operar como dueño dentro de MiTienda.
              </p>
              <div style={{ position: 'relative' }}>
                <input id="subscription-pin" type={showPin ? 'text' : 'password'} name="pin" autoComplete="off" required minLength={6} maxLength={6} pattern="[A-Za-z]{2}[0-9]{4}" title="Escribe 2 letras seguidas de 4 números, por ejemplo AB1234" aria-describedby="subscription-pin-help" value={form.pin} onChange={updateField} style={secretFieldStyle} placeholder="AB1234" />
                <button type="button" onClick={() => setShowPin((v) => !v)} aria-label={showPin ? 'Ocultar PIN' : 'Mostrar PIN'} style={visibilityButtonStyle}>
                  {showPin ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {needsPasswordField && (
              <div>
                <label htmlFor="subscription-password" style={labelStyle}>
                  {loggedIn ? 'Contraseña de tu cuenta (para vincular MiTienda)' : 'Contraseña'}
                </label>
                {!loggedIn && (
                  <p id="subscription-password-help" style={{ marginBottom: '8px', color: 'var(--mut)', fontSize: '13px' }}>
                    Mínimo 8 caracteres, una mayúscula y un carácter especial.
                  </p>
                )}
                <div style={{ position: 'relative' }}>
                  <input id="subscription-password" type={showPassword ? 'text' : 'password'} name="password" autoComplete={loggedIn ? 'current-password' : 'new-password'} required minLength={8} maxLength={128} value={form.password} onChange={updateField} style={secretFieldStyle} placeholder="Mínimo 8 caracteres" />
                  <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} style={visibilityButtonStyle}>
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
            )}

            {!loggedIn && (
              <div>
                <label htmlFor="subscription-password-confirmation" style={labelStyle}>Confirmar contraseña</label>
                <div style={{ position: 'relative' }}>
                  <input id="subscription-password-confirmation" type={showPasswordConfirmation ? 'text' : 'password'} name="passwordConfirmation" autoComplete="new-password" required minLength={8} maxLength={128} value={form.passwordConfirmation} onChange={updateField} style={secretFieldStyle} placeholder="Repite tu contraseña" />
                  <button type="button" onClick={() => setShowPasswordConfirmation((v) => !v)} aria-label={showPasswordConfirmation ? 'Ocultar confirmación' : 'Mostrar confirmación'} style={visibilityButtonStyle}>
                    {showPasswordConfirmation ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {!hasPromoCode && (
          <section>
            <h3 style={sectionHeadingStyle}>Forma de pago</h3>
            <fieldset style={{ border: 0, padding: 0, display: 'grid', gap: '12px' }}>
              <legend style={{ ...labelStyle, marginBottom: '12px' }}>Selecciona cómo pagarás</legend>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', border: paymentMethod === 'domiciliado' ? '2px solid var(--pc)' : '1px solid var(--line)', borderRadius: '10px', padding: '14px', cursor: 'pointer', background: '#fff' }}>
                <input type="radio" name="paymentMethod" value="domiciliado" checked={paymentMethod === 'domiciliado'} onChange={() => setPaymentMethod('domiciliado')} />
                <span><strong>Pago domiciliado</strong><span style={{ display: 'block', color: 'var(--mut)', fontSize: '13px' }}>Cargo automático cada {months} {months === 1 ? 'mes' : 'meses'}.</span></span>
              </label>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', border: paymentMethod === 'oxxo' ? '2px solid var(--pc)' : '1px solid var(--line)', borderRadius: '10px', padding: '14px', cursor: 'pointer', background: '#fff' }}>
                <input type="radio" name="paymentMethod" value="oxxo" checked={paymentMethod === 'oxxo'} onChange={() => setPaymentMethod('oxxo')} />
                <span><strong>Pago único en OXXO</strong><span style={{ display: 'block', color: 'var(--mut)', fontSize: '13px' }}>Pagas este periodo con una ficha; sin renovación automática.</span></span>
              </label>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', border: paymentMethod === 'tarjeta' ? '2px solid var(--pc)' : '1px solid var(--line)', borderRadius: '10px', padding: '14px', cursor: 'pointer', background: '#fff' }}>
                <input type="radio" name="paymentMethod" value="tarjeta" checked={paymentMethod === 'tarjeta'} onChange={() => { setPaymentMethod('tarjeta'); setMonths(1); }} />
                <span><strong>Tarjeta · un solo mes</strong><span style={{ display: 'block', color: 'var(--mut)', fontSize: '13px' }}>Pago único por un mes, sin renovación automática.</span></span>
              </label>
            </fieldset>
          </section>
        )}

        <section aria-label="Resumen de la contratación" style={{ border: '1px solid var(--line)', borderRadius: '12px', padding: '18px', background: 'rgba(255,255,255,0.55)' }}>
          <h3 style={{ ...sectionHeadingStyle, marginBottom: '12px' }}>Resumen</h3>
          <div style={{ display: 'grid', gap: '6px', fontSize: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '16px' }}>
              <span>
                Plan {plan.name} · {hasPromoCode
                  ? (promoPreview ? `Prueba promocional (${promoPreview.promoDays} días)` : 'Prueba promocional')
                  : `${months} ${months === 1 ? 'mes' : 'meses'}`}
              </span>
              <span>{hasPromoCode ? money(0) : money(quote.subtotal)}</span>
            </div>
            {!hasPromoCode && quote.discount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--ok)' }}>
                <span>Descuento del paquete</span>
                <span>-{money(quote.discount)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--line)', paddingTop: '10px', marginTop: '4px', fontWeight: 700, fontSize: '18px' }}>
              <span>{hasPromoCode ? 'Pago inicial' : 'Total a pagar'}</span>
              <span>{hasPromoCode ? money(0) : money(quote.total)}</span>
            </div>
            <span style={{ color: 'var(--mut)', fontSize: '13px' }}>
              {hasPromoCode
                ? 'Al vencer el periodo promocional, MiTienda te redirigirá aquí para iniciar sesión y contratar tu renovación.'
                : paymentMethod === 'domiciliado'
                  ? `Renovación domiciliada cada ${months} ${months === 1 ? 'mes' : 'meses'}`
                  : paymentMethod === 'oxxo' ? 'Pago único en OXXO' : 'Pago único con tarjeta · un mes'}
            </span>
          </div>
        </section>

        {formError && <p role="alert" style={{ color: '#b42318', fontSize: '14px' }}>{formError}</p>}

        {activationSuccess && (
          <div role="status" style={{ borderRadius: '12px', padding: '16px', background: 'rgba(11,122,80,0.12)', color: 'var(--ok)', fontSize: '14px' }}>
            <strong>¡Tu tienda quedó activada!</strong> Tienes {activationSuccess.days} días de acceso gratuito (vence el {new Date(activationSuccess.expiresAt).toLocaleDateString('es-MX')}).
            <div style={{ marginTop: '10px' }}>
              <Link to="/cuenta/producto/stockia" style={{ fontWeight: 700, textDecoration: 'underline' }}>
                Ir a ver mis tiendas →
              </Link>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={isRegistering}
          style={{ width: '100%', background: 'var(--coal)', color: '#fff', padding: '14px', borderRadius: '8px', fontWeight: 600, fontSize: '16px', opacity: isRegistering ? 0.65 : 1 }}
        >
          {isRegistering
            ? 'Activando tienda…'
            : hasPromoCode
              ? 'Activar tienda con código promocional'
              : 'Validar datos y continuar'}
        </button>
      </form>
    </div>
  );
}