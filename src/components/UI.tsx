// src/components/UI.tsx
import React from 'react';
import { Link } from 'react-router-dom';
import { ic } from '../utils/icons';
import { useAppContext } from '../context/AppContext';

export const Brand = ({ cream = false }: { cream?: boolean }) => (
  <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: cream ? 'var(--cream)' : 'var(--ink)', fontWeight: 600, fontSize: '19px', textShadow: cream ? '0 2px 4px rgba(0,0,0,0.1)' : 'none' }}>
    Ahorra <span style={{ color: 'var(--accent)' }}>{ic('clock', 20)}</span> Tiempo
  </Link>
);

export const Badge = ({ text, color }: { text: string; color: string }) => (
  <div style={{ background: color, color: '#fff', width: 28, height: 28, borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700 }}>
    {text}
  </div>
);

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'dark'|'cream'|'ghost-dark'|'glass'|'blue';
  href?: string;
  to?: string;
  onClick?: () => void;
  children: React.ReactNode;
}

export const Button = ({ variant = 'dark', href, to, children, style, ...props }: ButtonProps) => {
  const baseStyle: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '10px 20px',
    borderRadius: '999px', fontSize: '15px', fontWeight: 600, transition: 'all 0.2s',
    cursor: 'pointer', border: '1px solid transparent', textDecoration: 'none'
  };
  
  let varStyle: React.CSSProperties = {};
  if (variant === 'dark') varStyle = { background: 'var(--coal)', color: 'var(--cream)', boxShadow: '0 10px 20px rgba(0,0,0,0.15)' };
  if (variant === 'cream') varStyle = { background: 'var(--cream)', color: 'var(--ink)', boxShadow: '0 10px 20px rgba(0,0,0,0.1)' };
  if (variant === 'ghost-dark') varStyle = { background: 'rgba(20,30,40,0.4)', color: 'var(--cream)', backdropFilter: 'blur(10px)', border: '1px solid rgba(255,255,255,0.2)' };
  if (variant === 'glass') varStyle = { background: 'rgba(255,255,255,0.5)', color: 'var(--ink)', border: '1px solid var(--glass-brd)' };
  if (variant === 'blue') varStyle = { background: 'var(--accent)', color: '#fff' };

  const merged = { ...baseStyle, ...varStyle, ...style };
  
  if (to) return <Link to={to} style={merged} {...(props as any)}>{children}</Link>;
  if (href) return <a href={href} style={merged} {...(props as any)}>{children}</a>;
  return <button style={merged} {...props}>{children}</button>;
};

export const ToastList = () => {
  const { toasts } = useAppContext();
  const successToasts = toasts.filter(toast => toast.type === 'success');
  const standardToasts = toasts.filter(toast => toast.type !== 'success');

  return (
    <>
      {successToasts.length > 0 && (
        <div
          aria-live="polite"
          style={{
            position: 'fixed',
            top: 24,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 9999,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            width: 'min(440px, calc(100vw - 32px))'
          }}
        >
          {successToasts.map(toast => (
            <div
              key={toast.id}
              role="status"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '16px 20px',
                border: '1px solid #f0d7a8',
                borderRadius: 18,
                background: 'rgba(255, 250, 239, 0.97)',
                color: '#28352f',
                boxShadow: '0 18px 50px rgba(58, 45, 25, 0.2)',
                backdropFilter: 'blur(14px)',
                animation: 'successToastIn 0.45s cubic-bezier(0.2, 0.8, 0.2, 1) both'
              }}
            >
              <span style={{
                width: 40,
                height: 40,
                flex: '0 0 40px',
                borderRadius: '50%',
                display: 'grid',
                placeItems: 'center',
                background: '#e1f3e8',
                color: '#168052'
              }}>
                {ic('check', 22)}
              </span>
              <span>
                <strong style={{ display: 'block', fontSize: 15 }}>¡Todo listo!</strong>
                <span style={{ display: 'block', fontSize: 14, lineHeight: 1.4 }}>{toast.msg}</span>
              </span>
            </div>
          ))}
        </div>
      )}
      <div style={{ position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 9999, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {standardToasts.map(t => (
          <div key={t.id} style={{ background: '#242b37', color: '#fff', padding: '12px 20px', borderRadius: 999, fontSize: 14, display: 'flex', alignItems: 'center', gap: 8, boxShadow: '0 10px 25px rgba(0,0,0,0.2)', animation: 'slideUp 0.3s ease-out' }}>
            <span style={{ color: t.type === 'warn' ? '#fbbf24' : 'var(--accent)' }}>
              {ic('info', 18)}
            </span>
            {t.msg}
          </div>
        ))}
      </div>
      <style>{`
        @keyframes slideUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes successToastIn { from { opacity: 0; transform: translateY(-14px) scale(0.97); } to { opacity: 1; transform: translateY(0) scale(1); } }
      `}</style>
    </>
  );
};