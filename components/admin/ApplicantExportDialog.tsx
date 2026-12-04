'use client';

import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { SchoolAdminDialogShell } from '@/components/admin/school-admin-dialog-shell';
import { adminErrorToast, adminSuccessToast } from '@/components/admin/admin-toast';
import { apiFetch } from '@/lib/api';
import { downloadReport, formatReportDateTime } from '@/lib/admin-reports';
import { normalizePortalConfig } from '@/lib/hr-portal';
import { cn } from '@/lib/utils';

const STATUSES = [
  { value: 'SUBMITTED', label: 'Submitted' },
  { value: 'UNDER_REVIEW', label: 'Under review' },
  { value: 'SHORTLISTED', label: 'Shortlisted' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'HIRED', label: 'Hired' },
  { value: 'WITHDRAWN', label: 'Withdrawn' },
] as const;

const STATUS_LABEL: Record<string, string> = Object.fromEntries(STATUSES.map((status) => [status.value, status.label]));

type ExportApplication = {
  id: string;
  status: string;
  createdAt?: string;
  reviewedAt?: string | null;
  reviewNotes?: string | null;
  interviewDate?: string | null;
  interviewTime?: string | null;
  coverLetter?: string | null;
  answers?: Record<string, unknown>;
  applicant?: { name?: string; email?: string; phone?: string };
  documents?: Array<{ label?: string; fileName?: string }>;
  vacancy?: { portalConfig?: unknown };
};

const humanizeKey = (key: string) =>
  key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^./, (char) => char.toUpperCase());

function answerText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.map(answerText).filter(Boolean).join('; ');
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).map(answerText).filter(Boolean).join(', ');
  }
  return String(value);
}

const malawiDay = (value?: string | null) =>
  value ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Blantyre', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value)) : '';

type ColumnGroup = 'applicant' | 'review' | 'answers';
type ColumnOption = { key: string; label: string; group: ColumnGroup };

const BASE_COLUMNS: ColumnOption[] = [
  { key: 'name', label: 'Applicant name', group: 'applicant' },
  { key: 'email', label: 'Email', group: 'applicant' },
  { key: 'phone', label: 'Phone', group: 'applicant' },
  { key: 'status', label: 'Status', group: 'applicant' },
  { key: 'submitted', label: 'Submitted', group: 'applicant' },
  { key: 'documents', label: 'Documents uploaded', group: 'applicant' },
  { key: 'interview', label: 'Interview date and time', group: 'review' },
  { key: 'reviewNotes', label: 'Review notes', group: 'review' },
  { key: 'coverLetter', label: 'Cover letter', group: 'review' },
];

const GROUP_LABELS: Record<ColumnGroup, string> = {
  applicant: 'Applicant details',
  review: 'Review',
  answers: 'Application form answers',
};

const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'vacancy';

export default function ApplicantExportDialog({
  open,
  onOpenChange,
  token,
  vacancy,
  initialStatus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  token: string;
  vacancy: { id: string; title: string } | null;
  initialStatus?: string;
}) {
  const [applications, setApplications] = useState<ExportApplication[]>([]);
  const [loading, setLoading] = useState(false);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  // Columns left out of the file; everything except the long cover letter is included until unticked.
  const [hidden, setHidden] = useState<string[]>(['coverLetter']);
  const [format, setFormat] = useState<'excel' | 'pdf'>('excel');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !vacancy) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setStatuses(initialStatus && initialStatus !== 'ALL' ? [initialStatus] : []);
      setFrom('');
      setTo('');
      setSearch('');
      setLoading(true);
    });
    apiFetch(`/api/admin/hr/vacancies/${vacancy.id}/applications`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (cancelled) return;
        if (!response.ok) {
          adminErrorToast(data.error || 'Unable to load applicants.');
          setApplications([]);
          return;
        }
        setApplications(Array.isArray(data.applications) ? data.applications : []);
      })
      .catch(() => {
        if (!cancelled) adminErrorToast('Unable to load applicants.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, vacancy, token, initialStatus]);

  const matching = useMemo(() => {
    const term = search.trim().toLowerCase();
    return applications.filter((application) => {
      if (statuses.length && !statuses.includes(application.status)) return false;
      const day = malawiDay(application.createdAt);
      if (from && day < from) return false;
      if (to && day > to) return false;
      if (term) {
        const haystack = [application.applicant?.name, application.applicant?.email, application.applicant?.phone, answerText(application.answers)]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
  }, [applications, statuses, from, to, search]);

  const columnOptions = useMemo<ColumnOption[]>(() => {
    // Answer columns follow the vacancy's application form, labelled as applicants saw them.
    const labels = new Map<string, string>();
    const portal = normalizePortalConfig(applications.find((application) => application.vacancy?.portalConfig)?.vacancy?.portalConfig);
    const order: string[] = [];
    for (const section of portal?.sections || []) {
      for (const field of section.fields || []) {
        if (!field.key) continue;
        labels.set(field.key, field.label || humanizeKey(field.key));
        order.push(field.key);
      }
    }
    const answered = new Set(
      applications.flatMap((application) => Object.keys(application.answers || {}).filter((key) => answerText(application.answers?.[key]))),
    );
    const keys = [...order.filter((key) => answered.has(key)), ...[...answered].filter((key) => !order.includes(key))];
    return [...BASE_COLUMNS, ...keys.map((key) => ({ key: `answer:${key}`, label: labels.get(key) || humanizeKey(key), group: 'answers' as const }))];
  }, [applications]);

  const chosenColumns = columnOptions.filter((option) => !hidden.includes(option.key));
  const toggleColumn = (key: string) =>
    setHidden((current) => (current.includes(key) ? current.filter((value) => value !== key) : [...current, key]));
  const setGroup = (group: ColumnGroup, include: boolean) => {
    const keys = columnOptions.filter((option) => option.group === group).map((option) => option.key);
    setHidden((current) => (include ? current.filter((key) => !keys.includes(key)) : [...new Set([...current, ...keys])]));
  };

  const countFor = (status: string) => applications.filter((application) => application.status === status).length;

  const toggleStatus = (status: string) =>
    setStatuses((current) => (current.includes(status) ? current.filter((value) => value !== status) : [...current, status]));

  const download = async () => {
    if (!vacancy) return;
    if (!matching.length) {
      adminErrorToast('No applicants match these filters.');
      return;
    }
    setSaving(true);
    try {
      if (!chosenColumns.length) {
        adminErrorToast('Choose at least one field to include.');
        return;
      }
      const columns = chosenColumns.map((option) => ({ key: option.key, label: option.label }));
      const rows = matching.map((application) => ({
        name: application.applicant?.name || '',
        email: application.applicant?.email || '',
        phone: application.applicant?.phone || '',
        status: STATUS_LABEL[application.status] || application.status,
        submitted: formatReportDateTime(application.createdAt),
        interview: [application.interviewDate ? malawiDay(application.interviewDate) : '', application.interviewTime || ''].filter(Boolean).join(' '),
        reviewNotes: application.reviewNotes || '',
        coverLetter: (application.coverLetter || '').slice(0, format === 'pdf' ? 300 : 32000),
        documents: (application.documents || []).map((document) => document.label || document.fileName).filter(Boolean).join('; '),
        ...Object.fromEntries(
          chosenColumns
            .filter((option) => option.group === 'answers')
            .map((option) => [option.key, answerText(application.answers?.[option.key.slice('answer:'.length)]).slice(0, format === 'pdf' ? 200 : 32000)]),
        ),
      }));
      const statusName = statuses.length ? statuses.map((status) => STATUS_LABEL[status]).join(', ') : 'All statuses';
      const counts = STATUSES.map((status) => [status.label, matching.filter((application) => application.status === status.value).length] as [string, number])
        .filter(([, count]) => count > 0);
      await downloadReport({
        format,
        title: `${vacancy.title}: applicants (${statusName})`,
        fileName: `applicants-${slug(vacancy.title)}-${malawiDay(new Date().toISOString())}`,
        columns,
        rows,
        summary: [['TOTAL', matching.length], ...counts],
      });
      adminSuccessToast(`Downloaded ${matching.length} applicant${matching.length === 1 ? '' : 's'}.`);
      onOpenChange(false);
    } catch {
      adminErrorToast('Unable to build the export.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SchoolAdminDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title="Export applicants"
      description={vacancy ? `Choose which applicants for “${vacancy.title}” to download.` : ''}
      saving={saving}
      saveLabel={loading ? 'Loading…' : `Download ${matching.length} applicant${matching.length === 1 ? '' : 's'}`}
      onSave={() => void download()}
      onCancel={() => onOpenChange(false)}
      maxWidthClass="sm:max-w-xl"
    >
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading applicants…
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status</p>
              <button type="button" className="text-xs text-primary hover:underline" onClick={() => setStatuses([])}>
                All statuses
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {STATUSES.map((status) => {
                const active = statuses.includes(status.value);
                return (
                  <button
                    key={status.value}
                    type="button"
                    onClick={() => toggleStatus(status.value)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                      active ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:bg-muted',
                    )}
                  >
                    {status.label} <span className="opacity-70">{countFor(status.value)}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-muted-foreground">{statuses.length ? 'Only the selected statuses are exported.' : 'Every status is exported.'}</p>
          </section>

          <section className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-xs">
              <span className="font-medium text-muted-foreground">Submitted from</span>
              <input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} className="h-9 rounded-md border border-border bg-background px-2 text-sm" />
            </label>
            <label className="grid gap-1 text-xs">
              <span className="font-medium text-muted-foreground">Submitted to</span>
              <input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} className="h-9 rounded-md border border-border bg-background px-2 text-sm" />
            </label>
            <label className="grid gap-1 text-xs sm:col-span-2">
              <span className="font-medium text-muted-foreground">Name, email, phone or answer contains</span>
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Optional, e.g. Lilongwe or Degree" className="h-9 rounded-md border border-border bg-background px-3 text-sm" />
            </label>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Fields in the file <span className="font-normal normal-case">({chosenColumns.length} of {columnOptions.length})</span>
              </p>
              <div className="flex gap-3 text-xs">
                <button type="button" className="text-primary hover:underline" onClick={() => setHidden([])}>All</button>
                <button type="button" className="text-primary hover:underline" onClick={() => setHidden(columnOptions.map((option) => option.key))}>None</button>
              </div>
            </div>
            <div className="max-h-56 space-y-3 overflow-y-auto rounded-lg border border-border/60 p-3">
              {(['applicant', 'review', 'answers'] as const).map((group) => {
                const options = columnOptions.filter((option) => option.group === group);
                if (!options.length) return null;
                const allOn = options.every((option) => !hidden.includes(option.key));
                return (
                  <div key={group} className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-semibold text-foreground/80">{GROUP_LABELS[group]}</p>
                      <button type="button" className="text-[11px] text-primary hover:underline" onClick={() => setGroup(group, !allOn)}>
                        {allOn ? 'Untick all' : 'Tick all'}
                      </button>
                    </div>
                    <div className="grid gap-x-3 gap-y-1 sm:grid-cols-2">
                      {options.map((option) => (
                        <label key={option.key} className="flex min-w-0 items-center gap-2 text-xs">
                          <input type="checkbox" checked={!hidden.includes(option.key)} onChange={() => toggleColumn(option.key)} />
                          <span className="truncate" title={option.label}>{option.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Format</p>
            <div className="grid grid-cols-2 gap-2">
              {([
                ['excel', 'Excel', FileSpreadsheet],
                ['pdf', 'PDF', FileText],
              ] as const).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFormat(value)}
                  className={cn(
                    'flex items-center justify-center gap-2 rounded-lg border p-2.5 text-sm font-medium',
                    format === value ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:bg-muted',
                  )}
                >
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </div>
          </section>

          <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs">
            <span className="font-semibold">{matching.length}</span> of {applications.length} applicants match these filters.
          </p>
        </div>
      )}
    </SchoolAdminDialogShell>
  );
}
