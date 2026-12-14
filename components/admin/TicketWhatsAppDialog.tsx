'use client';

import { useState } from 'react';
import { Copy, ExternalLink, Globe, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { adminErrorToast, adminSuccessToast } from '@/components/admin/admin-toast';
import {
  ticketDownloadUrl,
  ticketWhatsAppMessage,
  whatsappDesktopLink,
  whatsappPhoneDigits,
  whatsappWebLink,
} from '@/lib/event-ticket-share';

export type TicketWhatsAppTarget = {
  key: string;
  name?: string | null;
  phone?: string | null;
  ticketName?: string | null;
  codes: string[];
};

type EventInfo = {
  title?: string | null;
  when?: string | null;
  location?: string | null;
};

const inputClass = 'w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground';

/**
 * Sends a buyer their ticket download link from the admin's own WhatsApp: the WhatsApp Desktop app
 * installed on this computer opens the buyer's chat with the message typed, ready to send.
 */
export default function TicketWhatsAppDialog({
  target,
  event,
  onClose,
}: {
  target: TicketWhatsAppTarget | null;
  event: EventInfo;
  onClose: () => void;
}) {
  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        {/* Keyed so each buyer starts with a fresh number and message. */}
        {target ? <TicketWhatsAppForm key={target.key} target={target} event={event} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function TicketWhatsAppForm({ target, event }: { target: TicketWhatsAppTarget; event: EventInfo }) {
  const [phone, setPhone] = useState(target.phone || '');
  const [message, setMessage] = useState(() =>
    ticketWhatsAppMessage({
      holderName: target.name,
      eventTitle: event.title,
      when: event.when,
      location: event.location,
      ticketName: target.ticketName,
      codes: target.codes,
    }),
  );

  const digits = whatsappPhoneDigits(phone);

  const openDesktop = () => {
    if (!digits) return;
    // whatsapp:// is handled by WhatsApp Desktop; the browser asks once to allow opening the app.
    window.location.href = whatsappDesktopLink(digits, message);
    adminSuccessToast('Opening WhatsApp… press Enter in the chat to send.');
  };

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      adminSuccessToast('Message copied.');
    } catch {
      adminErrorToast('Could not copy the message.');
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <MessageCircle className="h-5 w-5 text-emerald-600" /> Send ticket on WhatsApp
        </DialogTitle>
        <DialogDescription>
          {target ? `${target.name || 'Buyer'} · ${target.codes.length} ticket${target.codes.length === 1 ? '' : 's'}` : ''}
        </DialogDescription>
      </DialogHeader>

      <label className="grid gap-1 text-sm font-medium text-foreground">
        Buyer&apos;s WhatsApp number
        <input
          className={inputClass}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="e.g. 0991 234 567 or +265 991 234 567"
          inputMode="tel"
        />
        <span className={`text-xs font-normal ${digits ? 'text-foreground/60' : 'text-red-600'}`}>
          {digits ? `Will open chat with +${digits}` : 'Enter a valid number (Malawi numbers get +265 added).'}
        </span>
      </label>

      <label className="grid gap-1 text-sm font-medium text-foreground">
        Message
        <textarea className={`${inputClass} min-h-64 font-sans`} value={message} onChange={(e) => setMessage(e.target.value)} />
      </label>

      {target?.codes.length ? (
        <div className="flex flex-wrap gap-2 text-xs">
          {target.codes.map((code) => (
            <a
              key={code}
              href={ticketDownloadUrl(code)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              <ExternalLink className="h-3 w-3" /> Preview {code}
            </a>
          ))}
        </div>
      ) : null}

      <div className="grid gap-2">
        <Button
          type="button"
          className="w-full bg-emerald-600 text-white hover:bg-emerald-700"
          disabled={!digits || !message.trim()}
          onClick={openDesktop}
        >
          <MessageCircle className="h-4 w-4" /> Open in WhatsApp on this PC
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={!digits || !message.trim()}
            onClick={() => window.open(whatsappWebLink(digits, message), '_blank', 'noopener,noreferrer')}
          >
            <Globe className="h-4 w-4" /> WhatsApp Web
          </Button>
          <Button type="button" variant="outline" onClick={() => void copyMessage()}>
            <Copy className="h-4 w-4" /> Copy message
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        WhatsApp Desktop opens the buyer&apos;s chat with this message already typed — just press Send. No WhatsApp Desktop on this PC? Use
        WhatsApp Web.
      </p>
    </>
  );
}
