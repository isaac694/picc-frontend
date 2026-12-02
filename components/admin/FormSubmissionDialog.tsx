'use client';

import { useEffect, useState } from 'react';
import { HandHeart, Sparkles, UserPlus } from 'lucide-react';
import { SchoolAdminDialogShell } from '@/components/admin/school-admin-dialog-shell';
import { adminErrorToast, adminSuccessToast } from '@/components/admin/admin-toast';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';

export type FormKind = 'membership' | 'testimony' | 'prayer';

export type EditableSubmission = {
  id: string;
  kind: FormKind;
  fullName: string;
  email: string | null;
  phone: string | null;
  gender: string | null;
  city: string | null;
  country: string | null;
  category: string | null;
  message: string | null;
  status: string;
  createdAt: string;
};

type Draft = {
  kind: FormKind;
  fullName: string;
  email: string;
  phone: string;
  gender: string;
  city: string;
  country: string;
  category: string;
  message: string;
  status: string;
  receivedOn: string;
};

const KIND_OPTIONS: Array<{ value: FormKind; label: string; icon: typeof HandHeart }> = [
  { value: 'prayer', label: 'Prayer request', icon: HandHeart },
  { value: 'testimony', label: 'Testimony', icon: Sparkles },
  { value: 'membership', label: 'Membership', icon: UserPlus },
];

const COPY: Record<FormKind, { category: string; categoryHint: string; message: string; messageHint: string }> = {
  prayer: {
    category: 'Area of need',
    categoryHint: 'e.g. Healing, Finances, Family',
    message: 'Prayer request',
    messageHint: 'What would they like us to pray about?',
  },
  testimony: {
    category: 'Area of testimony',
    categoryHint: 'e.g. Healing, Breakthrough, Salvation',
    message: 'Testimony',
    messageHint: 'What has God done?',
  },
  membership: {
    category: 'Area',
    categoryHint: '',
    message: 'Notes',
    messageHint: 'Anything else to record',
  },
};

const todayInMalawi = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Blantyre', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

const toDraft = (kind: FormKind, entry?: EditableSubmission | null): Draft => ({
  kind: entry?.kind || kind,
  fullName: entry?.fullName || '',
  email: entry?.email || '',
  phone: entry?.phone || '',
  gender: entry?.gender || '',
  city: entry?.city || '',
  country: entry?.country || (entry ? '' : 'Malawi'),
  category: entry?.category || '',
  message: entry?.message || '',
  status: entry?.status || 'new',
  receivedOn: entry
    ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Blantyre', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(entry.createdAt))
    : todayInMalawi(),
});

const inputClass = 'h-9 w-full rounded-md border border-border bg-background px-3 text-sm';

export default function FormSubmissionDialog({
  open,
  onOpenChange,
  token,
  defaultKind,
  entry,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  token: string;
  defaultKind: FormKind;
  entry: EditableSubmission | null;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(defaultKind, entry));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // Start from the chosen entry (or a blank form) every time the dialog opens.
    if (open) queueMicrotask(() => setDraft(toDraft(defaultKind, entry)));
  }, [open, defaultKind, entry]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const copy = COPY[draft.kind];
  const isEdit = Boolean(entry);

  const save = async () => {
    if (!draft.fullName.trim()) {
      adminErrorToast('Full name is required.');
      return;
    }
    if (draft.kind !== 'membership' && !draft.message.trim()) {
      adminErrorToast(`${copy.message} is required.`);
      return;
    }
    setSaving(true);
    try {
      // The date picked is a Malawi calendar day; keep the time of day for today's entries.
      const receivedAt = draft.receivedOn === todayInMalawi() && !isEdit
        ? new Date().toISOString()
        : new Date(`${draft.receivedOn}T12:00:00+02:00`).toISOString();
      const body = {
        kind: draft.kind,
        fullName: draft.fullName,
        email: draft.email,
        phone: draft.phone,
        gender: draft.kind === 'membership' ? draft.gender : null,
        city: draft.city,
        country: draft.country,
        category: draft.kind === 'membership' ? null : draft.category,
        message: draft.message,
        status: draft.status,
        ...(draft.receivedOn ? { createdAt: receivedAt } : {}),
      };
      const response = await apiFetch(isEdit ? `/api/admin/forms/submissions/${entry!.id}` : '/api/admin/forms/submissions', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        adminErrorToast(data?.error || 'Unable to save.');
        return;
      }
      adminSuccessToast(isEdit ? 'Changes saved.' : `${KIND_OPTIONS.find((option) => option.value === draft.kind)?.label} added.`);
      onOpenChange(false);
      onSaved();
    } catch {
      adminErrorToast('Unable to save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SchoolAdminDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? `Edit ${KIND_OPTIONS.find((option) => option.value === draft.kind)?.label.toLowerCase()}` : 'Add to the forms register'}
      description={isEdit ? 'Correct the details of this entry.' : 'Record a prayer request, testimony or membership form received in person, by phone or on paper.'}
      saving={saving}
      saveLabel={isEdit ? 'Save changes' : 'Add entry'}
      onSave={() => void save()}
      onCancel={() => onOpenChange(false)}
      maxWidthClass="sm:max-w-2xl"
    >
      <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
        {!isEdit ? (
          <div className="grid grid-cols-3 gap-2">
            {KIND_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => set('kind', option.value)}
                className={cn(
                  'flex flex-col items-center gap-1 rounded-xl border p-3 text-xs font-semibold transition-colors',
                  draft.kind === option.value ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:bg-muted',
                )}
              >
                <option.icon className="h-5 w-5" />
                {option.label}
              </button>
            ))}
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name" required>
            <input className={inputClass} value={draft.fullName} onChange={(event) => set('fullName', event.target.value)} autoFocus />
          </Field>
          <Field label="Phone number">
            <input className={inputClass} value={draft.phone} onChange={(event) => set('phone', event.target.value)} placeholder="e.g. 0991 234 567" />
          </Field>
          <Field label="Email">
            <input className={inputClass} type="email" value={draft.email} onChange={(event) => set('email', event.target.value)} />
          </Field>
          {draft.kind === 'membership' ? (
            <Field label="Gender">
              <select className={inputClass} value={draft.gender} onChange={(event) => set('gender', event.target.value)}>
                <option value="">Not given</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </Field>
          ) : (
            <Field label={copy.category}>
              <input className={inputClass} value={draft.category} onChange={(event) => set('category', event.target.value)} placeholder={copy.categoryHint} />
            </Field>
          )}
          <Field label="City">
            <input className={inputClass} value={draft.city} onChange={(event) => set('city', event.target.value)} />
          </Field>
          <Field label="Country">
            <input className={inputClass} value={draft.country} onChange={(event) => set('country', event.target.value)} />
          </Field>
          <Field label="Date received">
            <input className={inputClass} type="date" max={todayInMalawi()} value={draft.receivedOn} onChange={(event) => set('receivedOn', event.target.value)} />
          </Field>
          <Field label="Status">
            <select className={inputClass} value={draft.status} onChange={(event) => set('status', event.target.value)}>
              <option value="new">New</option>
              <option value="contacted">Contacted</option>
              <option value="closed">Closed</option>
            </select>
          </Field>
        </div>

        <Field label={copy.message} required={draft.kind !== 'membership'}>
          <textarea
            className="min-h-32 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            value={draft.message}
            onChange={(event) => set('message', event.target.value)}
            placeholder={copy.messageHint}
          />
        </Field>
      </div>
    </SchoolAdminDialogShell>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="grid gap-1 text-xs">
      <span className="font-medium text-muted-foreground">
        {label}
        {required ? <span className="text-destructive"> *</span> : null}
      </span>
      {children}
    </label>
  );
}
