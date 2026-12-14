import { publicSiteOrigin } from '@/lib/book-labels';

/** Public page where a buyer opens, saves and downloads one ticket. */
export const ticketDownloadUrl = (code: string) => `${publicSiteOrigin()}/events/ticket/${encodeURIComponent(code.trim().toUpperCase())}`;

/** International digits WhatsApp expects (no +). Bare Malawi numbers get the 265 prefix. */
export function whatsappPhoneDigits(phone?: string | null) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 9) return `265${digits}`;
  if (digits.length === 10 && digits.startsWith('0')) return `265${digits.slice(1)}`;
  return digits.length >= 10 ? digits : '';
}

/** Opens the WhatsApp app installed on this computer (WhatsApp Desktop) with the chat and message ready. */
export const whatsappDesktopLink = (phoneDigits: string, text: string) =>
  `whatsapp://send?phone=${phoneDigits}&text=${encodeURIComponent(text)}`;

/** Browser fallback for when WhatsApp Desktop is not installed. */
export const whatsappWebLink = (phoneDigits: string, text: string) =>
  `https://web.whatsapp.com/send?phone=${phoneDigits}&text=${encodeURIComponent(text)}`;

type TicketMessageInput = {
  holderName?: string | null;
  eventTitle?: string | null;
  when?: string | null;
  location?: string | null;
  ticketName?: string | null;
  codes: string[];
};

export function ticketWhatsAppMessage({ holderName, eventTitle, when, location, ticketName, codes }: TicketMessageInput) {
  const firstName =
    String(holderName || '')
      .trim()
      .split(/\s+/)[0] || 'friend';
  const title = eventTitle?.trim() || 'our event';
  const many = codes.length > 1;

  const details = [
    when ? `📅 ${when}` : '',
    location ? `📍 ${location}` : '',
    `🎫 ${ticketName || 'Event ticket'}${many ? ` × ${codes.length}` : ''}`,
  ].filter(Boolean);

  const links = many
    ? codes.map((code, index) => `*Ticket ${index + 1}* (${code})\n${ticketDownloadUrl(code)}`).join('\n\n')
    : `${ticketDownloadUrl(codes[0])}`;

  return [
    `🎉 *Hello ${firstName}, your ${many ? 'tickets are' : 'ticket is'} ready!*`,
    '',
    `Thank you for getting ${many ? 'your tickets' : 'a ticket'} for *${title}*. We can't wait to welcome you! 🙌`,
    '',
    ...details,
    '',
    `👇 *Tap to open & download your ${many ? 'tickets' : 'ticket'}:*`,
    links,
    '',
    `✅ Save it to your phone. At the entrance, just show the QR code${many ? ' on each ticket' : ''} and walk right in.`,
    '🔒 Please keep this link private: the QR code is your entry pass.',
    '',
    'See you there! 🙏',
    '_— PICC Events Team_',
  ].join('\n');
}
