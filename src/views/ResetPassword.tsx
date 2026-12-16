import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Brand } from '../components/UI';
import { useAppContext } from '../context/AppContext';
import { supabase } from '../lib/supabase';
import { ic } from '../utils/icons';

const verifiedHashes = new Set<string>();

export const ResetPassword = () => {
  const { authReady, loggedIn, completePasswordReset } = useAppContext();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [verifyingToken, setVerifyingToken] = useState(false);
  const [tokenError, setTokenError] = useState('');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [warningMessage, setWarningMessage] = useState('');

  useEffect(() => {
    const tokenHash = searchParams.get('token_hash');
    const type = searchParams.get('type');
    if (!tokenHash || type !== 'recovery' || verifiedHashes.has(tokenHash)) return;

    verifiedHashes.add(tokenHash);
    setVerifyingToken(true);
    setTokenError('');

    void supabase.auth
      .verifyOtp({ token_hash: tokenHash, type: 'recovery' })
      .then(({ error }) => {
        if (error) {
          setTokenError('Este enlace expiró o ya fue utilizado. Solicita uno nuevo.');
        } else {
          setSearchParams({}, { replace: true });
        }
      })
      .catch(() => {
        setTokenError('No se pudo verificar el enlace. Solicita uno nuevo.');
      })
      .finally(() => setVerifyingToken(false));
  }, [searchParams, setSearchParams]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage('');
    setWarningMessage('');

    if (!/^(?=.*[A-Z])(?=.*[^A-Za-z0-9]).{8,128}$/.test(password)) {
      setErrorMessage('La contraseña debe tener al menos 8 caracteres, una mayúscula y un carácter especial.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Las contraseñas no coinciden.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await completePasswordReset(password);
      if (result.syncWarning) {
        setWarningMessage(result.syncWarning);
        return;
      }
      navigate('/cuenta', { replace: true });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'No se pudo actualizar la contraseña.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputStyle = {
    width: '100%',
    padding: '13px 52px 13px 15px',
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
          <h1 className="mb-2 text-3xl">Nueva contraseña</h1>
          <p className="text-sm text-[var(--mut)]">
            Al guardarla se actualizará tanto en Ahorra Tiempo como en MiTienda.
          </p>
        </div>

        {!authReady || verifyingToken ? (
          <p className="text-sm text-[var(--mut)]">Verificando enlace de recuperación…</p>
        ) : tokenError ? (
          <div className="space-y-4">
            <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950">{tokenError}</p>
            <Link to="/iniciar-sesion" className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--accent-d)]">
              {ic('arrowL', 16)} Volver a iniciar sesión
            </Link>
          </div>
        ) : !loggedIn ? (
          <div className="space-y-4">
            <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
              Este enlace de recuperación expiró o no es válido. Solicita uno nuevo desde el inicio de sesión.
            </p>
            <Link to="/iniciar-sesion" className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--accent-d)]">
              {ic('arrowL', 16)} Volver a iniciar sesión
            </Link>
          </div>
        ) : warningMessage ? (
          <div className="space-y-4">
            <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
              {warningMessage}
            </p>
            <button
              type="button"
              onClick={() => navigate('/cuenta', { replace: true })}
              className="w-full rounded-full bg-[var(--coal)] px-4 py-3 text-sm font-semibold text-white"
            >
              Continuar a mi cuenta
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <div>
              <label htmlFor="reset-password" className="mb-1 block text-sm font-medium">Nueva contraseña</label>
              <p className="mb-2 text-xs text-[var(--mut)]">
                Mínimo 8 caracteres, una mayúscula y un carácter especial.
              </p>
              <div className="relative">
                <input
                  id="reset-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={password}
                  onChange={event => setPassword(event.currentTarget.value)}
                  style={inputStyle}
                  placeholder="Tu nueva contraseña"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  onClick={() => setShowPassword(value => !value)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-2 text-[var(--mut)] hover:text-[var(--ink)]"
                >
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="reset-password-confirm" className="mb-2 block text-sm font-medium">Confirmar contraseña</label>
              <div className="relative">
                <input
                  id="reset-password-confirm"
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={confirmPassword}
                  onChange={event => setConfirmPassword(event.currentTarget.value)}
                  style={inputStyle}
                  placeholder="Repite tu contraseña"
                />
                <button
                  type="button"
                  aria-label={showConfirm ? 'Ocultar confirmación' : 'Mostrar confirmación'}
                  onClick={() => setShowConfirm(value => !value)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-2 text-[var(--mut)] hover:text-[var(--ink)]"
                >
                  {showConfirm ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </div>

            {errorMessage && <p role="alert" className="text-sm text-red-700">{errorMessage}</p>}

            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                width: '100%',
                padding: '13px 16px',
                borderRadius: '999px',
                background: 'var(--coal)',
                color: 'var(--cream)',
                fontSize: '15px',
                fontWeight: 600,
                opacity: isSubmitting ? 0.65 : 1
              }}
            >
              {isSubmitting ? 'Guardando y sincronizando…' : 'Guardar nueva contraseña'}
            </button>
          </form>
        )}
      </section>
    </div>
  );
};
