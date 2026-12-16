import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Brand } from '../components/UI';
import { useAppContext } from '../context/AppContext';
import { ic } from '../utils/icons';

export const Login = () => {
  const { authReady, loggedIn, isRecoveryMode, login, requestPasswordReset } = useAppContext();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    if (authReady && loggedIn && !isRecoveryMode) navigate('/cuenta', { replace: true });
  }, [authReady, loggedIn, isRecoveryMode, navigate]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage('');
    setIsSubmitting(true);

    try {
      await login(email, password);
      navigate('/cuenta', { replace: true });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'No se pudo iniciar sesión. Intenta de nuevo.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage('');
    setIsSubmitting(true);
    try {
      await requestPasswordReset(email);
      setResetSent(true);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'No se pudo enviar el correo de recuperación.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputStyle = {
    width: '100%',
    padding: '13px 15px',
    borderRadius: '10px',
    border: '1px solid var(--line)',
    background: 'rgba(255,255,255,0.82)',
    color: 'var(--ink)',
    fontSize: '15px'
  } as const;

  return (
    <div className="container flex min-h-[75vh] items-center justify-center py-16">
      <section className="glass w-full max-w-[460px] rounded-3xl p-6 shadow-xl sm:p-10">
        <div className="mb-10 inline-flex">
          <Brand />
        </div>
        <div className="mb-8">
          <h1 className="mb-2 text-3xl">{mode === 'login' ? 'Iniciar sesión' : 'Recuperar contraseña'}</h1>
          <p className="text-sm text-[var(--mut)]">
            {mode === 'login'
              ? 'Accede a las métricas y paquetes de tu cuenta.'
              : 'Te enviaremos un enlace para crear una contraseña nueva para Ahorra Tiempo y MiTienda.'}
          </p>
        </div>

        {mode === 'login' ? (
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <div>
              <label htmlFor="login-email" className="mb-2 block text-sm font-medium">Correo electrónico</label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                onChange={event => setEmail(event.currentTarget.value)}
                style={inputStyle}
                placeholder="tu@correo.com"
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <label htmlFor="login-password" className="text-sm font-medium">Contraseña</label>
                <button
                  type="button"
                  onClick={() => { setMode('forgot'); setResetSent(false); setErrorMessage(''); }}
                  className="text-xs font-semibold text-[var(--accent-d)] hover:underline"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  value={password}
                  onChange={event => setPassword(event.currentTarget.value)}
                  style={{ ...inputStyle, paddingRight: '52px' }}
                  placeholder="Tu contraseña"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword(visible => !visible)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-2 text-[var(--mut)] transition-colors hover:text-[var(--ink)] focus-visible:outline"
                >
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </div>

            {errorMessage && <p role="alert" className="text-sm text-red-700">{errorMessage}</p>}

            <button
              type="submit"
              disabled={isSubmitting || !authReady}
              style={{
                width: '100%',
                padding: '13px 16px',
                borderRadius: '999px',
                background: 'var(--coal)',
                color: 'var(--cream)',
                fontSize: '15px',
                fontWeight: 600,
                opacity: isSubmitting || !authReady ? 0.65 : 1
              }}
            >
              {isSubmitting ? 'Verificando…' : 'Iniciar sesión'}
            </button>
          </form>
        ) : resetSent ? (
          <div className="space-y-5">
            <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
              Si <strong>{email.trim().toLowerCase()}</strong> está registrado, recibirás un correo en menos de un minuto con el enlace para cambiar tu contraseña. Revisa también tu carpeta de spam.
            </div>
            <button
              type="button"
              onClick={() => { setMode('login'); setResetSent(false); setErrorMessage(''); }}
              className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--accent-d)]"
            >
              {ic('arrowL', 16)} Volver a iniciar sesión
            </button>
          </div>
        ) : (
          <form onSubmit={handleForgotSubmit} className="flex flex-col gap-5">
            <div>
              <label htmlFor="forgot-email" className="mb-2 block text-sm font-medium">Correo electrónico</label>
              <input
                id="forgot-email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                onChange={event => setEmail(event.currentTarget.value)}
                style={inputStyle}
                placeholder="tu@correo.com"
              />
            </div>

            {errorMessage && <p role="alert" className="text-sm text-red-700">{errorMessage}</p>}

            <button
              type="submit"
              disabled={isSubmitting || !authReady}
              style={{
                width: '100%',
                padding: '13px 16px',
                borderRadius: '999px',
                background: 'var(--coal)',
                color: 'var(--cream)',
                fontSize: '15px',
                fontWeight: 600,
                opacity: isSubmitting || !authReady ? 0.65 : 1
              }}
            >
              {isSubmitting ? 'Enviando enlace…' : 'Enviar enlace de recuperación'}
            </button>

            <button
              type="button"
              onClick={() => { setMode('login'); setErrorMessage(''); }}
              className="inline-flex items-center justify-center gap-2 text-sm font-semibold text-[var(--mut)] hover:text-[var(--ink)]"
            >
              {ic('arrowL', 16)} Volver a iniciar sesión
            </button>
          </form>
        )}

        <div className="mt-8 border-t border-[var(--line)] pt-6 text-sm text-[var(--mut)]">
          <p>¿Aún no tienes cuenta? Elige el producto y el plan que deseas contratar para iniciar tu registro.</p>
          <Link to="/" className="mt-4 inline-flex items-center gap-2 font-semibold text-[var(--accent-d)]">
            {ic('arrowL', 16)} Explorar productos
          </Link>
        </div>
      </section>
    </div>
  );
};
