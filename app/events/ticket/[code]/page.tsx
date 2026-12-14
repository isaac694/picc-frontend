'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Download, FileText, Loader2, Share2 } from 'lucide-react';
import Navigation from '@/components/Navigation';
import Footer from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api';
import { formatTicketWhen, type EventTicketLookup } from '@/components/events/TicketVerification';
import { publicSiteOrigin } from '@/lib/book-labels';

const WIDTH = 1080;
const HEIGHT = 1720;

function loadImage(src: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].replace(/\s+\S*$/, '')}…`;
    return kept;
  }
  return lines;
}

function statusBadge(ticket: EventTicketLookup) {
  if (ticket.revokedAt || ticket.status === 'revoked') return { label: 'REVOKED', color: '#dc2626' };
  if (ticket.checkedInAt) return { label: 'ALREADY CHECKED IN', color: '#b45309' };
  if (ticket.status !== 'completed') return { label: 'NOT PAID', color: '#dc2626' };
  return { label: 'VALID ENTRY PASS', color: '#059669' };
}

/** Draws the ticket as one image so the preview, the PNG and the PDF are exactly the same. */
async function drawTicket(ticket: EventTicketLookup) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw the ticket.');
  const font = (weight: number, size: number) => `${weight} ${size}px "Segoe UI", Arial, sans-serif`;

  // Backdrop and ticket card
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const cardX = 60;
  const cardY = 60;
  const cardW = WIDTH - 120;
  const cardH = HEIGHT - 120;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 48);
  ctx.clip();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cardX, cardY, cardW, cardH);

  // Header band
  const headerH = 520;
  const gradient = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + headerH);
  gradient.addColorStop(0, '#1e3a8a');
  gradient.addColorStop(0.55, '#4c1d95');
  gradient.addColorStop(1, '#b45309');
  ctx.fillStyle = gradient;
  ctx.fillRect(cardX, cardY, cardW, headerH);
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 6; i += 1) {
    ctx.beginPath();
    ctx.arc(cardX + cardW - 80, cardY + 60, 120 + i * 70, 0, Math.PI * 2);
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const logo = await loadImage('/logo.png');
  let textTop = cardY + 90;
  if (logo) {
    const size = 96;
    ctx.drawImage(logo, cardX + 70, cardY + 60, size, (size * logo.height) / logo.width || size);
    textTop = cardY + 220;
  }
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = font(600, 28);
  ctx.textAlign = 'left';
  ctx.fillText('P I C C   E V E N T   T I C K E T', cardX + (logo ? 190 : 70), cardY + 120);

  ctx.fillStyle = '#ffffff';
  ctx.font = font(800, 64);
  const titleLines = wrapLines(ctx, ticket.event.title || 'PICC Event', cardW - 140, 3);
  titleLines.forEach((line, index) => ctx.fillText(line, cardX + 70, textTop + 40 + index * 76));
  const afterTitle = textTop + 40 + titleLines.length * 76;
  ctx.font = font(500, 32);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(`📅  ${formatTicketWhen(ticket)}`, cardX + 70, Math.min(afterTitle + 20, cardY + headerH - 80));
  if (ticket.event.location) {
    const where = wrapLines(ctx, ticket.event.location, cardW - 200, 1)[0];
    ctx.fillText(`📍  ${where}`, cardX + 70, Math.min(afterTitle + 70, cardY + headerH - 30));
  }

  // Perforation between the header and the stub
  const perfY = cardY + headerH;
  ctx.restore();
  ctx.fillStyle = '#0b1220';
  ctx.beginPath();
  ctx.arc(cardX, perfY, 36, 0, Math.PI * 2);
  ctx.arc(cardX + cardW, perfY, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.setLineDash([18, 14]);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cardX + 56, perfY);
  ctx.lineTo(cardX + cardW - 56, perfY);
  ctx.stroke();
  ctx.setLineDash([]);

  // QR code (same check-in link as the emailed ticket)
  const QRCode = (await import('qrcode')).default;
  const checkInUrl = `${publicSiteOrigin()}/events/check-in/${encodeURIComponent(ticket.ticketCode)}`;
  const qrData = await QRCode.toDataURL(checkInUrl, {
    width: 520,
    margin: 1,
    errorCorrectionLevel: 'M',
  });
  const qr = await loadImage(qrData);
  const qrSize = 480;
  const qrY = perfY + 90;
  if (qr) ctx.drawImage(qr, (WIDTH - qrSize) / 2, qrY, qrSize, qrSize);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = font(600, 26);
  ctx.fillText('TICKET CODE', WIDTH / 2, qrY + qrSize + 70);
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 64px Consolas, "Courier New", monospace`;
  ctx.fillText(ticket.ticketCode, WIDTH / 2, qrY + qrSize + 145);

  ctx.font = font(700, 40);
  ctx.fillText(ticket.holderName || 'Ticket holder', WIDTH / 2, qrY + qrSize + 225);
  ctx.font = font(500, 32);
  ctx.fillStyle = '#475569';
  ctx.fillText(ticket.ticketName || 'Event ticket', WIDTH / 2, qrY + qrSize + 275);

  // Status pill
  const badge = statusBadge(ticket);
  ctx.font = font(800, 28);
  const pillW = ctx.measureText(badge.label).width + 80;
  const pillY = qrY + qrSize + 320;
  ctx.fillStyle = badge.color;
  ctx.beginPath();
  ctx.roundRect((WIDTH - pillW) / 2, pillY, pillW, 64, 32);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(badge.label, WIDTH / 2, pillY + 43);

  ctx.fillStyle = '#94a3b8';
  ctx.font = font(500, 24);
  ctx.fillText('Show this QR code at the entrance. One scan per ticket.', WIDTH / 2, cardY + cardH - 50);

  return canvas;
}

export default function EventTicketDownloadPage() {
  const params = useParams<{ code: string }>();
  const code = decodeURIComponent(String(params?.code || ''))
    .trim()
    .toUpperCase();
  const [ticket, setTicket] = useState<EventTicketLookup | null>(null);
  const [image, setImage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const response = await apiFetch(`/api/event-tickets/${encodeURIComponent(code)}`);
        const data = await response.json().catch(() => null);
        if (!active) return;
        if (!response.ok) {
          setError(data?.error || 'Ticket not found.');
          return;
        }
        const found = data.ticket as EventTicketLookup;
        setTicket(found);
        const canvas = await drawTicket(found);
        if (active) setImage(canvas.toDataURL('image/png'));
      } catch {
        if (active) setError('Could not load this ticket. Check your connection and try again.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [code]);

  const fileBase = `picc-ticket-${code}`;
  const usable = Boolean(ticket && !ticket.revokedAt && ticket.status !== 'revoked');

  const downloadPng = () => {
    const link = document.createElement('a');
    link.href = image;
    link.download = `${fileBase}.png`;
    link.click();
  };

  const downloadPdf = async () => {
    const { default: jsPDF } = await import('jspdf');
    const pageW = 105;
    const pageH = (pageW * HEIGHT) / WIDTH;
    const doc = new jsPDF({ unit: 'mm', format: [pageW, pageH] });
    doc.addImage(image, 'PNG', 0, 0, pageW, pageH);
    doc.save(`${fileBase}.pdf`);
  };

  const shareImage = async () => {
    try {
      const blob = await (await fetch(image)).blob();
      const file = new File([blob], `${fileBase}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: ticket?.event.title || 'My ticket',
        });
      } else {
        downloadPng();
      }
    } catch {
      /* the buyer closed the share sheet */
    }
  };

  return (
    <>
      <Navigation />
      <main className="min-h-screen bg-background px-4 py-16">
        <div className="mx-auto max-w-md">
          <h1 className="mb-1 text-2xl font-bold text-foreground">Your event ticket</h1>
          <p className="mb-6 text-sm text-foreground/60">Save it to your phone and show the QR code at the entrance.</p>
          {loading ? (
            <p className="flex items-center gap-2 text-sm text-foreground/60">
              <Loader2 className="h-4 w-4 animate-spin" /> Preparing your ticket...
            </p>
          ) : null}
          {error ? <p className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700">{error}</p> : null}
          {ticket && image ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt={`Ticket ${ticket.ticketCode} for ${ticket.event.title}`} className="w-full rounded-2xl shadow-xl" />
              {usable ? (
                <div className="mt-6 grid gap-2">
                  <Button type="button" size="lg" onClick={downloadPng}>
                    <Download className="h-4 w-4" /> Download ticket (image)
                  </Button>
                  <Button type="button" size="lg" variant="outline" onClick={() => void downloadPdf()}>
                    <FileText className="h-4 w-4" /> Download as PDF
                  </Button>
                  <Button type="button" size="lg" variant="ghost" onClick={() => void shareImage()}>
                    <Share2 className="h-4 w-4" /> Save to photos / share
                  </Button>
                </div>
              ) : (
                <p className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700">
                  This ticket has been revoked and can no longer be used. Please contact the PICC events team.
                </p>
              )}
            </>
          ) : null}
        </div>
      </main>
      <Footer />
    </>
  );
}
