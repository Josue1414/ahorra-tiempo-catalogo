export const EMAIL_CONFIG = {
  brandName: 'Ahorra Tiempo',
  siteUrl: 'https://ahorratiempo.com.mx',
  accountUrl: 'https://ahorratiempo.com.mx/#/cuenta',
  mitiendaUrl: 'https://mitienda.ahorratiempo.com.mx',
  supportEmail: 'hola.ahorratiempo@gmail.com',
  colors: {
    primary: '#0b7a50',
    dark: '#262b33',
    bg: '#f4ede1',
    accent: '#2b82c6',
    text: '#232a36',
    muted: '#737d8c',
  },
  planLabels: {
    BASICO: 'Básico',
    ESTANDAR: 'Estándar',
    PLUS: 'Plus',
  } as Record<string, string>,
};

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

function renderEmailLayout(title: string, bodyHtml: string): string {
  const { brandName, colors } = EMAIL_CONFIG;
  return `
    <!doctype html>
    <html lang="es">
      <body style="margin:0;padding:24px;background:${colors.bg};font-family:Inter,Arial,sans-serif;color:${colors.text};">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e7dfd2;">
          <tr>
            <td style="background:${colors.dark};padding:26px 28px;color:#f5f1e8;">
              <div style="font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#8cc4f0;font-weight:700;">${brandName}</div>
              <h1 style="margin:6px 0 0;font-size:22px;font-weight:700;color:#ffffff;">${title}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;line-height:1.65;font-size:15px;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="background:#faf7f0;padding:16px 28px;border-top:1px solid #eee7da;font-size:12px;color:${colors.muted};text-align:center;">
              © ${new Date().getFullYear()} ${brandName} · ahorratiempo.com.mx
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
}

export async function sendBrevoEmail(params: {
  toEmail: string;
  toName?: string;
  subject: string;
  htmlContent: string;
}): Promise<boolean> {
  const apiKey = Deno.env.get('BREVO_API_KEY');
  const senderEmail = Deno.env.get('BREVO_SENDER_EMAIL');
  if (!apiKey || !senderEmail) {
    console.warn('BREVO_API_KEY o BREVO_SENDER_EMAIL no configurados.');
    return false;
  }

  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: EMAIL_CONFIG.brandName, email: senderEmail },
        to: [{ email: params.toEmail, name: params.toName || params.toEmail }],
        subject: params.subject,
        htmlContent: params.htmlContent,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      console.error('Error Brevo:', response.status, await response.text());
      return false;
    }
    return true;
  } catch (error) {
    console.error('Excepción Brevo:', error);
    return false;
  }
}

export async function sendMitiendaActivationEmail(params: {
  toEmail: string;
  toName: string;
  storeName: string;
  planCode: string;
  promoDays: number;
  expiresAt: string;
}): Promise<boolean> {
  const planName = EMAIL_CONFIG.planLabels[params.planCode] ?? params.planCode;
  const parsedExpiresAt = new Date(params.expiresAt);
  const formattedDate = Number.isNaN(parsedExpiresAt.getTime())
    ? 'Por confirmar'
    : parsedExpiresAt.toLocaleDateString('es-MX', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  const toName = escapeHtml(params.toName);
  const storeName = escapeHtml(params.storeName);
  const toEmail = escapeHtml(params.toEmail);
  const safePlanName = escapeHtml(planName);
  const { colors } = EMAIL_CONFIG;

  const bodyHtml = `
    <p style="margin:0 0 14px;">Hola <strong>${toName}</strong>,</p>
    <p style="margin:0 0 18px;">Tu tienda en <strong>MiTienda</strong> ya quedó activada.</p>
    <table width="100%" cellspacing="0" cellpadding="0" style="background:#f9f6ef;border-radius:12px;margin:0 0 22px;">
      <tr><td style="padding:10px 14px;color:${colors.muted};">Comercio</td><td style="padding:10px 14px;font-weight:600;">${storeName}</td></tr>
      <tr><td style="padding:10px 14px;color:${colors.muted};">Plan</td><td style="padding:10px 14px;font-weight:600;">${safePlanName}</td></tr>
      <tr><td style="padding:10px 14px;color:${colors.muted};">Periodo promocional</td><td style="padding:10px 14px;font-weight:600;">${params.promoDays} días gratis</td></tr>
      <tr><td style="padding:10px 14px;color:${colors.muted};">Vence el</td><td style="padding:10px 14px;font-weight:600;">${formattedDate}</td></tr>
      <tr><td style="padding:10px 14px;color:${colors.muted};">Correo de acceso</td><td style="padding:10px 14px;font-weight:600;">${toEmail}</td></tr>
    </table>
    <p style="margin:0 0 22px;text-align:center;">
      <a href="${EMAIL_CONFIG.mitiendaUrl}" style="display:inline-block;background:${colors.primary};color:#ffffff;padding:13px 26px;border-radius:999px;text-decoration:none;font-weight:600;">
        Abrir MiTienda →
      </a>
    </p>
    <p style="margin:0;font-size:13px;color:${colors.muted};">
      Puedes consultar o restablecer tu PIN de dueño y administrar tus dispositivos desde
      <a href="${EMAIL_CONFIG.accountUrl}" style="color:${colors.accent};">tu cuenta de Ahorra Tiempo</a>.
    </p>
  `;

  return sendBrevoEmail({
    toEmail: params.toEmail,
    toName: params.toName,
    subject: `Tu tienda "${params.storeName}" ya está activa en MiTienda`,
    htmlContent: renderEmailLayout('¡Tu tienda está lista!', bodyHtml),
  });
}
