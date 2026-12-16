import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { syncAccountPassword } from '../lib/mitiendaDashboard';

type ToastType = 'success' | 'warn' | 'info';
interface ToastInfo { id: number; msg: string; type: ToastType; }

interface AccountUser {
  initials: string;
  name: string;
  email: string;
  plan: string;
}

export interface PromoPreviewResult {
  valid: boolean;
  code: string;
  planCode: 'BASICO' | 'ESTANDAR' | 'PLUS' | null;
  promoDays: number;
  remainingUses: number;
  note: string | null;
}

export interface PromotionalRegistration {
  email: string;
  password: string;
  fullName: string;
  storeName: string;
  pin: string;
  promoCode: string;
  planCode: 'BASICO' | 'ESTANDAR' | 'PLUS';
}

export interface RegistrationResult {
  storeId: string;
  planCode: string;
  promoDays: number;
  expiresAt: string;
  emailSent?: boolean;
}

interface AppContextType {
  toasts: ToastInfo[];
  addToast: (msg: string, type?: ToastType) => void;
  removeToast: (id: number) => void;
  authReady: boolean;
  loggedIn: boolean;
  isRecoveryMode: boolean;
  clearRecoveryMode: () => void;
  login: (email: string, password: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  completePasswordReset: (newPassword: string) => Promise<{ syncedProducts: string[]; syncWarning?: string }>;
  previewPromoCode: (promoCode: string, product?: string) => Promise<PromoPreviewResult>;
  registerWithPromotion: (registration: PromotionalRegistration) => Promise<RegistrationResult>;
  logout: () => Promise<void>;
  user: AccountUser | null;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

let toastId = 0;

const getAuthErrorMessage = (message: string) => {
  const normalizedMessage = message.toLowerCase();
  if (normalizedMessage.includes('invalid login credentials')) return 'El correo o la contraseña no son correctos.';
  if (normalizedMessage.includes('email not confirmed')) return 'Confirma tu correo antes de iniciar sesión.';
  return message;
};

const getFunctionErrorMessage = async (error: { message: string; context?: unknown }) => {
  if (error.context instanceof Response) {
    const body: unknown = await error.context.clone().json().catch(() => null);
    if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') {
      return body.error;
    }
  }
  return error.message || 'No se pudo completar la activación promocional.';
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastInfo[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isRecoveryMode, setIsRecoveryMode] = useState(() =>
    typeof window !== 'undefined' && window.location.hash.includes('type=recovery')
  );

  const removeToast = (id: number) => {
    setToasts(previous => previous.filter(toast => toast.id !== id));
  };

  const addToast = (msg: string, type: ToastType = 'info') => {
    const id = ++toastId;
    setToasts(previous => [...previous, { id, msg, type }]);
    setTimeout(() => removeToast(id), type === 'success' ? 3500 : 2800);
  };

  useEffect(() => {
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') setIsRecoveryMode(true);
      if (event === 'SIGNED_OUT') setIsRecoveryMode(false);
      setSession(nextSession);
      setAuthReady(true);
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        console.error('Error al restaurar la sesión de Supabase:', error);
        addToast('No se pudo restaurar la sesión. Intenta iniciar sesión de nuevo.', 'warn');
      }
      setSession(data.session);
      setAuthReady(true);
    }).catch((error: unknown) => {
      if (!active) return;
      console.error('Error al restaurar la sesión de Supabase:', error);
      addToast('No se pudo validar la sesión. Intenta iniciar sesión de nuevo.', 'warn');
      setAuthReady(true);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const login = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password
    });
    if (error) throw new Error(getAuthErrorMessage(error.message));
    addToast('Sesión iniciada correctamente', 'success');
  };

  const clearRecoveryMode = () => setIsRecoveryMode(false);

  const requestPasswordReset = async (email: string) => {
    const normalized = email.trim().toLowerCase();
    const { error } = await supabase.auth.resetPasswordForEmail(normalized, {
      redirectTo: `${window.location.origin}/`
    });
    if (error) throw new Error(getAuthErrorMessage(error.message));
  };

  const completePasswordReset = async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw new Error(getAuthErrorMessage(error.message));

    let syncedProducts: string[] = [];
    let syncWarning: string | undefined;

    try {
      const sync = await syncAccountPassword(newPassword);
      syncedProducts = sync.syncedProducts;
    } catch (syncError) {
      syncWarning = syncError instanceof Error
        ? syncError.message
        : 'Se actualizó tu clave en Ahorra Tiempo, pero no se pudo sincronizar con MiTienda.';
    }

    setIsRecoveryMode(false);
    addToast(
      syncedProducts.length > 0
        ? 'Contraseña actualizada y sincronizada con MiTienda.'
        : 'Contraseña actualizada correctamente.',
      syncWarning ? 'warn' : 'success'
    );
    return { syncedProducts, syncWarning };
  };

  const previewPromoCode = async (promoCode: string, product = 'STOCKIA'): Promise<PromoPreviewResult> => {
    const { data, error } = await supabase.functions.invoke<PromoPreviewResult>('mitienda-register-promotion', {
      body: {
        action: 'preview',
        promoCode: promoCode.trim().toUpperCase(),
        product
      }
    });
    if (error) throw new Error(await getFunctionErrorMessage(error));
    if (!data?.valid) throw new Error('El codigo promocional no es valido.');
    return data;
  };

  const registerWithPromotion = async (registration: PromotionalRegistration): Promise<RegistrationResult> => {
    const { data, error } = await supabase.functions.invoke<RegistrationResult>('mitienda-register-promotion', {
      body: {
        action: 'activate',
        email: registration.email.trim().toLowerCase(),
        password: registration.password,
        fullName: registration.fullName.trim(),
        storeName: registration.storeName.trim(),
        pin: registration.pin.trim().toUpperCase(),
        promoCode: registration.promoCode.trim().toUpperCase(),
        planCode: registration.planCode
      }
    });
    if (error) throw new Error(await getFunctionErrorMessage(error));
    if (!data?.storeId || !data.planCode || !data.promoDays || !data.expiresAt) {
      throw new Error('No se pudo confirmar la activacion de MiTienda.');
    }

    if (!session) {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: registration.email.trim().toLowerCase(),
        password: registration.password
      });
      if (signInError) {
        console.error('La tienda se creo, pero no se pudo iniciar sesion:', signInError.message);
        addToast('MiTienda se activo, pero no se pudo iniciar sesion automaticamente. Inicia sesion para continuar.', 'warn');
      }
    } else {
      const { error: refreshError } = await supabase.auth.refreshSession();
      if (refreshError) console.error('No se pudo actualizar la sesion despues de activar MiTienda:', refreshError);
    }
    addToast(
      data.emailSent === false
        ? 'MiTienda se activó, pero no se pudo enviar el correo de bienvenida.'
        : `MiTienda activada con ${data.promoDays} días de prueba.`,
      data.emailSent === false ? 'warn' : 'success'
    );
    return data;
  };

  const logout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(error.message);
    addToast('Sesión cerrada. ¡Hasta pronto!', 'info');
  };

  const authUser = session?.user ?? null;
  const user = useMemo<AccountUser | null>(() => {
    if (!authUser) return null;
    const metadata = authUser.user_metadata;
    const metadataName = typeof metadata.full_name === 'string' ? metadata.full_name.trim() : '';
    const name = metadataName || authUser.email?.split('@')[0] || 'Usuario';
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'U';
    const registrationStatus = authUser.app_metadata.registration_status;

    return {
      initials,
      name,
      email: authUser.email ?? '',
      plan: registrationStatus === 'trial_provisioning'
        ? 'Activación pendiente'
        : registrationStatus === 'trial_active'
          ? 'Prueba gratis'
          : registrationStatus === 'payment_pending'
            ? 'Pago pendiente'
            : 'Cuenta AhorraTiempo'
    };
  }, [authUser]);

  return (
    <AppContext.Provider value={{
      toasts, addToast, removeToast,
      authReady,
      loggedIn: Boolean(session),
      isRecoveryMode, clearRecoveryMode,
      login, requestPasswordReset, completePasswordReset,
      previewPromoCode, registerWithPromotion, logout,
      user
    }}>
      {children}
    </AppContext.Provider>
  );
}

export const useAppContext = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useAppContext must be used within AppProvider');
  return context;
};
