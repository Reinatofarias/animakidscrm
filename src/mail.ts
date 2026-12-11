/**
 * Envio de e-mail pela API do Resend (https://resend.com).
 * Configure RESEND_API_KEY e, se quiser, MAIL_FROM. Sem a chave, nada é enviado.
 */
export const mailEnabled = () => Boolean(process.env.RESEND_API_KEY);

export async function sendMail(to: string[], subject: string, text: string) {
  const key = process.env.RESEND_API_KEY;
  const recipients = to.filter(address => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address));
  if (!key || !recipients.length) return false;
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.MAIL_FROM || 'Anima Kids Festa <onboarding@resend.dev>', to: recipients, subject, text }),
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) console.error('Falha ao enviar e-mail:', response.status, await response.text());
    return response.ok;
  } catch (error) {
    console.error('Falha ao enviar e-mail:', (error as Error).message);
    return false;
  }
}
