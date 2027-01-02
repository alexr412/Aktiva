const resendEndpoint = 'https://api.resend.com/emails';
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, character => entities[character]);
}

interface ReceiptDetails {
  ticketNumber: string;
  subject: string;
  message: string;
  language: unknown;
}

export function renderSupportReceipt({ ticketNumber, subject, message, language }: ReceiptDetails) {
  const english = language === 'en';
  const heading = english ? 'We received your request' : 'Deine Anfrage ist angekommen';
  const intro = english
    ? 'The Activa team will look into your request. Keep this ticket number for any follow-up.'
    : 'Das Activa-Team kümmert sich um dein Anliegen. Bewahre die Ticketnummer bitte für Rückfragen auf.';
  const ticketLabel = english ? 'Ticket number' : 'Ticketnummer';
  const subjectLabel = english ? 'Your subject' : 'Dein Betreff';
  const messageLabel = english ? 'Your message' : 'Deine Nachricht';

  return {
    subject: english ? `Activa received your support request ${ticketNumber}` : `Deine Anfrage bei Activa ${ticketNumber}`,
    text: [heading, intro, `${ticketLabel} ${ticketNumber}`, `${subjectLabel}\n${subject}`, `${messageLabel}\n${message}`].join('\n\n'),
    html: `<!doctype html>
<html lang="${english ? 'en' : 'de'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:#211642;color:#17132c;font-family:Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#35216b;background-image:linear-gradient(145deg,#322075 12%,#673dca 52%,#a72d86 100%);">
    <tr><td align="center" style="padding:28px 14px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:22px;">
        <tr><td style="padding:28px 26px 26px;">
          <p style="margin:0 0 20px;font-size:20px;font-weight:bold;color:#633bc1;">Activa</p>
          <h1 style="margin:0 0 12px;font-size:29px;line-height:1.2;">${heading}</h1>
          <p style="margin:0 0 20px;color:#403950;font-size:16px;line-height:1.55;">${intro}</p>
          <p style="margin:0 0 24px;color:#633bc1;font-size:15px;">${ticketLabel} <strong style="font-size:18px;">${escapeHtml(ticketNumber)}</strong></p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4efff;border-radius:12px;">
            <tr><td style="padding:16px 18px;font-size:15px;line-height:1.5;overflow-wrap:anywhere;word-break:break-word;">
              <p style="margin:0 0 4px;color:#4e3a79;font-size:13px;font-weight:bold;">${subjectLabel}</p>
              <p style="margin:0 0 14px;">${escapeHtml(subject)}</p>
              <p style="margin:0 0 4px;color:#4e3a79;font-size:13px;font-weight:bold;">${messageLabel}</p>
              <p style="margin:0;">${escapeHtml(message).replace(/\r\n|\r|\n/g, '<br>')}</p>
            </td></tr>
          </table>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`,
  };
}

export async function sendSupportReceipt(
  sender: { apiKey: string; from: string; to: string; eventKey: string },
  details: ReceiptDetails,
  sendRequest: typeof fetch = fetch,
) {
  const body = JSON.stringify({ from: sender.from, to: [sender.to], ...renderSupportReceipt(details) });

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await sendRequest(resendEndpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sender.apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `support-receipt/${sender.eventKey}`,
        },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
      });
      if (response.ok) return true;
      if (response.status < 500) break;
    } catch {
      // The first request may have been accepted before the connection failed.
    }
  }
  return false;
}
