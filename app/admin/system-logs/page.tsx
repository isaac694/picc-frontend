'use client';

import type { ComponentType, ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Clock,
  Download,
  ExternalLink,
  Fingerprint,
  Globe2,
  KeyRound,
  LogIn,
  MapPin,
  Monitor,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Smartphone,
  Tablet,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAdminAuth } from '@/hooks/use-admin-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { adminErrorToast } from '@/components/admin/admin-toast';
import { MALAWI_TIME_ZONE } from '@/lib/timezone';
import { cn } from '@/lib/utils';

type LogAction = 'CREATE' | 'UPDATE' | 'DELETE' | 'LOGIN' | 'LOGIN_FAILED';

type LogEntry = {
  id: string;
  action: LogAction;
  method: string;
  path: string;
  resource: string;
  resourceId: string | null;
  summary: string | null;
  fields: string[] | null;
  statusCode: number;
  success: boolean;
  durationMs: number;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  userRole: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  deviceType: string | null;
  os: string | null;
  browser: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  countryCode: string | null;
  latitude: number | null;
  longitude: number | null;
  isp: string | null;
  createdAt: string;
};

type Stats = {
  total: number;
  failed: number;
  byAction: Partial<Record<LogAction, number>>;
  uniqueUsers: number;
  uniqueIps: number;
  topUsers: Array<{ userId: string | null; name: string | null; email: string | null; count: number; lastSeen: string | null }>;
  topLocations: Array<{ city: string | null; country: string | null; countryCode: string | null; count: number }>;
  devices: Record<string, number>;
  byHour: number[];
  byDay: Array<{ date: string; count: number }>;
};

type Person = { userId: string | null; name: string | null; email: string | null };

type Filters = {
  q: string;
  actions: LogAction[];
  userId: string;
  ip: string;
  failedOnly: boolean;
  range: RangeKey;
  from: string;
  to: string;
};

type RangeKey = 'today' | '7d' | '30d' | 'all' | 'custom';

const EMPTY_STATS: Stats = {
  total: 0,
  failed: 0,
  byAction: {},
  uniqueUsers: 0,
  uniqueIps: 0,
  topUsers: [],
  topLocations: [],
  devices: {},
  byHour: Array.from({ length: 24 }, () => 0),
  byDay: [],
};

const ACTION_META: Record<LogAction, { label: string; verb: string; icon: ComponentType<{ className?: string }>; dot: string; chip: string }> = {
  CREATE: {
    label: 'Created',
    verb: 'created',
    icon: Plus,
    dot: 'bg-emerald-500 text-white ring-emerald-500/20',
    chip: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  UPDATE: {
    label: 'Updated',
    verb: 'updated',
    icon: Pencil,
    dot: 'bg-sky-500 text-white ring-sky-500/20',
    chip: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  DELETE: {
    label: 'Deleted',
    verb: 'deleted',
    icon: Trash2,
    dot: 'bg-rose-500 text-white ring-rose-500/20',
    chip: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  },
  LOGIN: {
    label: 'Signed in',
    verb: 'signed in',
    icon: LogIn,
    dot: 'bg-violet-500 text-white ring-violet-500/20',
    chip: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
  },
  LOGIN_FAILED: {
    label: 'Failed sign-in',
    verb: 'failed to sign in',
    icon: ShieldAlert,
    dot: 'bg-amber-500 text-white ring-amber-500/20',
    chip: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
};

const ACTION_ORDER: LogAction[] = ['CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGIN_FAILED'];

const RANGES: Array<{ key: RangeKey; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: 'all', label: 'All time' },
];

const PAGE_SIZE = 50;

const DEFAULT_FILTERS: Filters = { q: '', actions: [], userId: '', ip: '', failedOnly: false, range: '7d', from: '', to: '' };

const malawiDate = (value: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: MALAWI_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);

const formatTime = (value: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: MALAWI_TIME_ZONE, hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(value));

const formatFull = (value: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: MALAWI_TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(value));

function dayHeading(dayKey: string) {
  const today = malawiDate(new Date());
  const yesterday = malawiDate(new Date(Date.now() - 24 * 60 * 60 * 1000));
  if (dayKey === today) return 'Today';
  if (dayKey === yesterday) return 'Yesterday';
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${dayKey}T00:00:00Z`));
}

function relativeTime(value: string | null) {
  if (!value) return '';
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function flagEmoji(countryCode: string | null) {
  if (!countryCode || !/^[a-z]{2}$/i.test(countryCode)) return '🌐';
  return countryCode
    .toUpperCase()
    .split('')
    .map((char) => String.fromCodePoint(127397 + char.charCodeAt(0)))
    .join('');
}

const placeLabel = (entry: Pick<LogEntry, 'city' | 'country'>) =>
  [entry.city, entry.country].filter(Boolean).join(', ') || 'Unknown location';

const resourceLabel = (resource: string) =>
  resource
    .split(' › ')
    .map((part) => (part.length <= 3 ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1)))
    .join(' › ');

const initials = (name: string | null, email: string | null) => {
  const source = (name || email || '?').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : source.slice(0, 2)).toUpperCase();
};

const AVATAR_COLORS = ['bg-emerald-500', 'bg-sky-500', 'bg-violet-500', 'bg-amber-500', 'bg-rose-500', 'bg-teal-500', 'bg-indigo-500', 'bg-fuchsia-500'];
const avatarColor = (key: string | null) => {
  const text = key || '?';
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
};

const DeviceIcon = ({ type, className }: { type: string | null; className?: string }) => {
  if (type === 'Mobile') return <Smartphone className={className} />;
  if (type === 'Tablet') return <Tablet className={className} />;
  return <Monitor className={className} />;
};

function rangeDates(filters: Filters) {
  if (filters.range === 'custom') return { from: filters.from, to: filters.to };
  if (filters.range === 'all') return { from: '', to: '' };
  const days = filters.range === 'today' ? 0 : filters.range === '7d' ? 6 : 29;
  return { from: malawiDate(new Date(Date.now() - days * 24 * 60 * 60 * 1000)), to: '' };
}

function buildQuery(filters: Filters, page: number, pageSize = PAGE_SIZE) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  const { from, to } = rangeDates(filters);
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (filters.q.trim()) params.set('q', filters.q.trim());
  if (filters.actions.length) params.set('action', filters.actions.join(','));
  if (filters.userId) params.set('userId', filters.userId);
  if (filters.ip) params.set('ip', filters.ip);
  if (filters.failedOnly) params.set('success', 'false');
  return params.toString();
}

const csvCell = (value: unknown) => {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export default function SystemLogsPage() {
  const { token } = useAdminAuth();
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [searchDraft, setSearchDraft] = useState('');
  const [items, setItems] = useState<LogEntry[]>([]);
  const [stats, setStats] = useState<Stats>(EMPTY_STATS);
  const [people, setPeople] = useState<Person[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [selected, setSelected] = useState<LogEntry | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async (nextPage: number, quiet = false) => {
    if (!token) return;
    const id = ++requestId.current;
    if (nextPage === 1 && !quiet) setLoading(true);
    if (nextPage > 1) setLoadingMore(true);
    try {
      const response = await apiFetch(`/api/admin/system-logs?${buildQuery(filters, nextPage)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json().catch(() => ({}));
      if (id !== requestId.current) return;
      if (!response.ok) {
        if (!quiet) adminErrorToast(data.error || 'Unable to load system logs.');
        return;
      }
      const nextItems = Array.isArray(data.items) ? (data.items as LogEntry[]) : [];
      setItems((current) => (nextPage === 1 ? nextItems : [...current, ...nextItems]));
      setStats({ ...EMPTY_STATS, ...(data.stats || {}) });
      setPeople(Array.isArray(data.people) ? data.people : []);
      setPage(nextPage);
      setLastUpdated(new Date());
    } catch {
      if (!quiet) adminErrorToast('Unable to load system logs.');
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [filters, token]);

  // Reload whenever the filters change (scheduled, so quick successive changes load once).
  useEffect(() => {
    const timer = window.setTimeout(() => void load(1), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  // Live feed: refresh the first page every 30 seconds while nobody is paging through older entries.
  useEffect(() => {
    if (!autoRefresh || page > 1) return;
    const timer = window.setInterval(() => void load(1, true), 30000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, load, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((current) => (current.q === searchDraft ? current : { ...current, q: searchDraft }));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [searchDraft]);

  const update = (patch: Partial<Filters>) => setFilters((current) => ({ ...current, ...patch }));

  const toggleAction = (action: LogAction) =>
    setFilters((current) => ({
      ...current,
      actions: current.actions.includes(action)
        ? current.actions.filter((value) => value !== action)
        : [...current.actions, action],
    }));

  const exportCsv = async () => {
    if (!token) return;
    setExporting(true);
    try {
      const response = await apiFetch(`/api/admin/system-logs?${buildQuery(filters, 1, 2000)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        adminErrorToast(data.error || 'Unable to export system logs.');
        return;
      }
      const rows = (Array.isArray(data.items) ? data.items : []) as LogEntry[];
      const header = ['Time (Malawi)', 'Action', 'User', 'Email', 'Role', 'Section', 'Record ID', 'Details', 'Status', 'IP address', 'City', 'Region', 'Country', 'Network', 'Device', 'OS', 'Browser', 'Method', 'Path'];
      const lines = rows.map((row) => [
        formatFull(row.createdAt), ACTION_META[row.action]?.label || row.action, row.userName, row.userEmail, row.userRole,
        resourceLabel(row.resource), row.resourceId, row.summary, row.statusCode, row.ipAddress, row.city, row.region,
        row.country, row.isp, row.deviceType, row.os, row.browser, row.method, row.path,
      ].map(csvCell).join(','));
      const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `system-logs-${malawiDate(new Date())}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      adminErrorToast('Unable to export system logs.');
    } finally {
      setExporting(false);
    }
  };

  const groups = useMemo(() => {
    const map = new Map<string, LogEntry[]>();
    for (const entry of items) {
      const key = malawiDate(new Date(entry.createdAt));
      map.set(key, [...(map.get(key) || []), entry]);
    }
    return [...map.entries()];
  }, [items]);

  const changes = (stats.byAction.CREATE || 0) + (stats.byAction.UPDATE || 0) + (stats.byAction.DELETE || 0);
  const selectedPerson = people.find((person) => person.userId === filters.userId);
  const hasFilters = Boolean(filters.q || filters.actions.length || filters.userId || filters.ip || filters.failedOnly);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-gradient-to-br from-primary/10 via-card to-card p-4 shadow-sm">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-primary/10 blur-2xl" />
        <div className="relative flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Fingerprint className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-semibold">System Logs</h1>
                <button
                  type="button"
                  onClick={() => setAutoRefresh((value) => !value)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors',
                    autoRefresh
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-border bg-muted text-muted-foreground',
                  )}
                  title={autoRefresh ? 'Live: refreshes every 30 seconds. Click to pause.' : 'Paused. Click to go live.'}
                >
                  <span className="relative flex h-2 w-2">
                    {autoRefresh ? <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-60" /> : null}
                    <span className={cn('relative inline-flex h-2 w-2 rounded-full', autoRefresh ? 'bg-emerald-500' : 'bg-muted-foreground')} />
                  </span>
                  {autoRefresh ? 'Live' : 'Paused'}
                </button>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Every create, update, delete and sign-in in the admin portal: who, when, where and on what device.
                {lastUpdated ? ` Updated ${formatTime(lastUpdated.toISOString())}.` : ''}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-border/60 bg-background p-0.5">
              {RANGES.map((range) => (
                <button
                  key={range.key}
                  type="button"
                  onClick={() => update({ range: range.key })}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    filters.range === range.key ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {range.label}
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" onClick={() => void load(1)} loading={loading}>
              <RefreshCw className="h-4 w-4" />
              Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} loading={exporting}>
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard icon={Activity} label="Recorded events" value={stats.total} tone="text-primary">
          <ChangeMix byAction={stats.byAction} total={changes} />
        </KpiCard>
        <KpiCard icon={Users} label="People active" value={stats.uniqueUsers} tone="text-violet-500">
          <p className="text-[11px] text-muted-foreground">{stats.byAction.LOGIN || 0} successful sign-ins</p>
        </KpiCard>
        <KpiCard icon={Globe2} label="IP addresses" value={stats.uniqueIps} tone="text-sky-500">
          <DeviceSplit devices={stats.devices} />
        </KpiCard>
        <KpiCard
          icon={AlertTriangle}
          label="Failed or refused"
          value={stats.failed}
          tone={stats.failed ? 'text-amber-500' : 'text-muted-foreground'}
          highlight={stats.failed > 0}
        >
          <button
            type="button"
            className="text-[11px] font-medium text-amber-700 underline-offset-2 hover:underline disabled:no-underline disabled:opacity-60 dark:text-amber-300"
            disabled={!stats.failed}
            onClick={() => update({ failedOnly: true })}
          >
            {stats.byAction.LOGIN_FAILED || 0} wrong-password attempts · show failures
          </button>
        </KpiCard>
      </div>

      {/* Rhythm, people and places */}
      <div className="grid gap-3 xl:grid-cols-3">
        <Panel title="Activity rhythm" subtitle="Events per day, and the hours people work (Malawi time)">
          <DayChart days={stats.byDay} />
          <HourStrip hours={stats.byHour} />
        </Panel>
        <Panel title="Most active people" subtitle="Click someone to see only their actions">
          {stats.topUsers.length ? (
            <ul className="space-y-2">
              {stats.topUsers.map((person) => {
                const max = stats.topUsers[0]?.count || 1;
                const active = filters.userId && filters.userId === person.userId;
                return (
                  <li key={`${person.userId}-${person.email}`}>
                    <button
                      type="button"
                      onClick={() => update({ userId: active ? '' : person.userId || '' })}
                      disabled={!person.userId}
                      className={cn(
                        'flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-muted/60',
                        active && 'bg-primary/10 ring-1 ring-primary/30',
                      )}
                    >
                      <Avatar name={person.name} email={person.email} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="truncate text-xs font-semibold">{person.name || person.email || 'Unknown user'}</p>
                          <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{person.count}</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-primary/70" style={{ width: `${(person.count / max) * 100}%` }} />
                        </div>
                        <p className="mt-0.5 text-[10px] text-muted-foreground">Last seen {relativeTime(person.lastSeen)}</p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyHint text="No one has done anything in this period." />
          )}
        </Panel>
        <Panel title="Where actions come from" subtitle="Approximate location of each IP address">
          {stats.topLocations.length ? (
            <ul className="space-y-1.5">
              {stats.topLocations.map((place) => {
                const share = stats.total ? Math.round((place.count / stats.total) * 100) : 0;
                return (
                  <li key={`${place.city}-${place.country}`} className="flex items-center gap-2.5 rounded-lg p-1.5">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-muted text-lg leading-none">{flagEmoji(place.countryCode)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="truncate text-xs font-semibold">{placeLabel(place)}</p>
                        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{share}%</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-sky-500/70" style={{ width: `${share}%` }} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyHint text="Locations appear once actions are recorded." />
          )}
        </Panel>
      </div>

      {/* Filters */}
      <div className="sticky top-0 z-10 space-y-2 rounded-2xl border border-border/60 bg-card/95 p-3 shadow-sm backdrop-blur">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder="Search people, sections, IP addresses, places, browsers…"
              className="pl-8"
            />
          </div>
          <select
            value={filters.userId}
            onChange={(event) => update({ userId: event.target.value })}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            aria-label="Person"
          >
            <option value="">Everyone</option>
            {people.filter((person) => person.userId).map((person) => (
              <option key={person.userId} value={person.userId || ''}>
                {person.name || person.email}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1.5 text-xs">
            <input
              type="date"
              value={filters.range === 'custom' ? filters.from : ''}
              onChange={(event) => update({ range: 'custom', from: event.target.value })}
              className="h-9 rounded-md border border-input bg-background px-2"
              aria-label="From date"
            />
            <span className="text-muted-foreground">to</span>
            <input
              type="date"
              value={filters.range === 'custom' ? filters.to : ''}
              onChange={(event) => update({ range: 'custom', to: event.target.value })}
              className="h-9 rounded-md border border-input bg-background px-2"
              aria-label="To date"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {ACTION_ORDER.map((action) => {
            const meta = ACTION_META[action];
            const Icon = meta.icon;
            const active = filters.actions.includes(action);
            return (
              <button
                key={action}
                type="button"
                onClick={() => toggleAction(action)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all',
                  active ? meta.chip : 'border-border/70 text-muted-foreground hover:border-border hover:text-foreground',
                )}
              >
                <Icon className="h-3 w-3" />
                {meta.label}
                <span className="tabular-nums opacity-70">{stats.byAction[action] || 0}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => update({ failedOnly: !filters.failedOnly })}
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all',
              filters.failedOnly ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300' : 'border-border/70 text-muted-foreground hover:text-foreground',
            )}
          >
            <AlertTriangle className="h-3 w-3" />
            Failures only
          </button>
          {filters.ip ? (
            <FilterTag label={`IP ${filters.ip}`} onClear={() => update({ ip: '' })} />
          ) : null}
          {selectedPerson ? (
            <FilterTag label={selectedPerson.name || selectedPerson.email || 'Person'} onClear={() => update({ userId: '' })} />
          ) : null}
          {hasFilters ? (
            <button
              type="button"
              onClick={() => {
                setSearchDraft('');
                setFilters((current) => ({ ...DEFAULT_FILTERS, range: current.range, from: current.from, to: current.to }));
              }}
              className="ml-auto text-[11px] font-medium text-muted-foreground hover:text-foreground"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      </div>

      {/* Timeline */}
      <div className="rounded-2xl border border-border/60 bg-card shadow-sm">
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
          <h2 className="text-sm font-semibold">Activity timeline</h2>
          <p className="text-[11px] text-muted-foreground">
            Showing {items.length} of {stats.total}
          </p>
        </div>
        {loading && !items.length ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="h-14 animate-pulse rounded-xl bg-muted/60" />
            ))}
          </div>
        ) : items.length ? (
          <div className="px-3 pb-3 sm:px-4">
            {groups.map(([day, entries]) => (
              <section key={day}>
                <div className="flex items-center gap-2 py-2">
                  <span className="text-xs font-semibold">{dayHeading(day)}</span>
                  <span className="h-px flex-1 bg-border/70" />
                  <span className="text-[11px] text-muted-foreground">{entries.length} events</span>
                </div>
                <ol className="relative ml-4 border-l border-dashed border-border">
                  {entries.map((entry) => (
                    <TimelineRow key={entry.id} entry={entry} onOpen={() => setSelected(entry)} />
                  ))}
                </ol>
              </section>
            ))}
            {items.length < stats.total ? (
              <div className="pt-3 text-center">
                <Button variant="outline" size="sm" onClick={() => void load(page + 1)} loading={loadingMore}>
                  Load older events
                </Button>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
            <div className="grid h-12 w-12 place-items-center rounded-full bg-muted">
              <Clock className="h-5 w-5 text-muted-foreground" />
            </div>
            <p className="text-sm font-semibold">Nothing recorded {hasFilters ? 'for these filters' : 'in this period'}</p>
            <p className="max-w-sm text-xs text-muted-foreground">
              Actions are recorded from the moment this feature went live. Try a longer period or clear the filters.
            </p>
          </div>
        )}
      </div>

      <DetailSheet
        entry={selected}
        onClose={() => setSelected(null)}
        onFilterUser={(userId) => {
          update({ userId });
          setSelected(null);
        }}
        onFilterIp={(ip) => {
          update({ ip });
          setSelected(null);
        }}
      />
    </div>
  );
}

function TimelineRow({ entry, onOpen }: { entry: LogEntry; onOpen: () => void }) {
  const meta = ACTION_META[entry.action] || ACTION_META.UPDATE;
  const Icon = meta.icon;
  const isSignIn = entry.action === 'LOGIN' || entry.action === 'LOGIN_FAILED';
  return (
    <li className="relative pb-1 pl-6">
      <span className={cn('absolute -left-[13px] top-3 grid h-6 w-6 place-items-center rounded-full ring-4', meta.dot)}>
        <Icon className="h-3 w-3" />
      </span>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          'group w-full rounded-xl border border-transparent p-2.5 text-left transition-all hover:border-border/70 hover:bg-muted/40 hover:shadow-sm',
          !entry.success && 'bg-amber-500/5',
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <p className="min-w-0 text-[13px] leading-snug">
            <span className="font-semibold">{entry.userName || entry.userEmail || 'Unknown user'}</span>{' '}
            <span className="text-muted-foreground">{meta.verb}</span>
            {!isSignIn ? (
              <>
                {' '}
                <span className="font-medium">{resourceLabel(entry.resource)}</span>
              </>
            ) : null}
            {entry.summary && !isSignIn ? <span className="text-muted-foreground"> · “{entry.summary}”</span> : null}
          </p>
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">{formatTime(entry.createdAt)}</span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          <Meta>
            <span className="leading-none">{flagEmoji(entry.countryCode)}</span>
            {placeLabel(entry)}
          </Meta>
          <Meta>
            <DeviceIcon type={entry.deviceType} className="h-3 w-3" />
            {[entry.os, entry.browser].filter(Boolean).join(' · ') || entry.deviceType || 'Unknown device'}
          </Meta>
          {entry.ipAddress ? <Meta className="font-mono">{entry.ipAddress}</Meta> : null}
          {!entry.success ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 font-medium text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-3 w-3" />
              {entry.action === 'LOGIN_FAILED' ? 'Wrong credentials' : `Failed (${entry.statusCode})`}
            </span>
          ) : null}
        </div>
      </button>
    </li>
  );
}

function DetailSheet({
  entry,
  onClose,
  onFilterUser,
  onFilterIp,
}: {
  entry: LogEntry | null;
  onClose: () => void;
  onFilterUser: (userId: string) => void;
  onFilterIp: (ip: string) => void;
}) {
  const meta = entry ? ACTION_META[entry.action] || ACTION_META.UPDATE : null;
  const Icon = meta?.icon || Activity;
  const hasCoordinates = entry && entry.latitude !== null && entry.longitude !== null;
  return (
    <Sheet open={Boolean(entry)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        {entry && meta ? (
          <>
            <SheetHeader className="border-b border-border/60 pb-4">
              <div className="flex items-center gap-3">
                <span className={cn('grid h-10 w-10 place-items-center rounded-xl ring-4', meta.dot)}>
                  <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <SheetTitle className="text-base">{meta.label}</SheetTitle>
                  <SheetDescription className="text-xs">
                    {formatFull(entry.createdAt)} · {relativeTime(entry.createdAt)}
                  </SheetDescription>
                </div>
              </div>
            </SheetHeader>
            <div className="space-y-4 p-4 text-sm">
              <DetailBlock icon={Users} title="Who">
                <div className="flex items-center gap-3">
                  <Avatar name={entry.userName} email={entry.userEmail} large />
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{entry.userName || 'Unknown user'}</p>
                    <p className="truncate text-xs text-muted-foreground">{entry.userEmail || '—'}</p>
                    {entry.userRole ? <p className="mt-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">{entry.userRole.replace('_', ' ')}</p> : null}
                  </div>
                </div>
                {entry.userId ? (
                  <Button variant="outline" size="sm" className="mt-2 w-full" onClick={() => onFilterUser(entry.userId || '')}>
                    Show everything this person did
                  </Button>
                ) : null}
              </DetailBlock>

              <DetailBlock icon={Activity} title="What">
                <Row label="Section" value={entry.action === 'LOGIN' || entry.action === 'LOGIN_FAILED' ? 'Admin sign-in' : resourceLabel(entry.resource)} />
                {entry.summary ? <Row label="Details" value={entry.summary} /> : null}
                {entry.resourceId ? <Row label="Record ID" value={entry.resourceId} mono /> : null}
                <Row label="Result" value={entry.success ? `Succeeded (${entry.statusCode})` : `Failed (${entry.statusCode})`} />
                {entry.durationMs ? <Row label="Took" value={`${entry.durationMs} ms`} /> : null}
                {entry.fields?.length ? (
                  <div className="pt-1">
                    <p className="mb-1 text-[11px] text-muted-foreground">Fields sent</p>
                    <div className="flex flex-wrap gap-1">
                      {entry.fields.map((field) => (
                        <span key={field} className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px]">{field}</span>
                      ))}
                    </div>
                  </div>
                ) : null}
              </DetailBlock>

              <DetailBlock icon={MapPin} title="Where">
                <div className="flex items-center gap-3 rounded-lg bg-gradient-to-br from-sky-500/10 to-transparent p-2.5">
                  <span className="text-3xl leading-none">{flagEmoji(entry.countryCode)}</span>
                  <div className="min-w-0">
                    <p className="font-semibold">{placeLabel(entry)}</p>
                    <p className="text-xs text-muted-foreground">{entry.region || '—'}</p>
                  </div>
                </div>
                <Row label="IP address" value={entry.ipAddress || '—'} mono />
                {entry.isp ? <Row label="Network" value={entry.isp} /> : null}
                {hasCoordinates ? (
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${entry.latitude}&mlon=${entry.longitude}#map=11/${entry.latitude}/${entry.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                  >
                    View approximate area on map
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : null}
                {entry.ipAddress ? (
                  <Button variant="outline" size="sm" className="mt-2 w-full" onClick={() => onFilterIp(entry.ipAddress || '')}>
                    Show everything from this IP address
                  </Button>
                ) : null}
                <p className="text-[10px] text-muted-foreground">Location is estimated from the IP address and is usually accurate to the city.</p>
              </DetailBlock>

              <DetailBlock icon={Monitor} title="Device">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-muted">
                    <DeviceIcon type={entry.deviceType} className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-semibold">{entry.deviceType || 'Unknown device'}</p>
                    <p className="text-xs text-muted-foreground">{[entry.os, entry.browser].filter(Boolean).join(' · ') || '—'}</p>
                  </div>
                </div>
                {entry.userAgent ? (
                  <p className="mt-2 break-all rounded-md bg-muted/60 p-2 font-mono text-[10px] leading-relaxed text-muted-foreground">{entry.userAgent}</p>
                ) : null}
              </DetailBlock>

              <DetailBlock icon={KeyRound} title="Request">
                <Row label="Method" value={entry.method} mono />
                <Row label="Path" value={entry.path} mono />
              </DetailBlock>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  tone,
  highlight,
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  value: number;
  tone: string;
  highlight?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={cn('rounded-2xl border border-border/60 bg-card p-3.5 shadow-sm', highlight && 'border-amber-500/40 bg-amber-500/5')}>
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <Icon className={cn('h-4 w-4', tone)} />
      </div>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value.toLocaleString()}</p>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function ChangeMix({ byAction, total }: { byAction: Stats['byAction']; total: number }) {
  const parts: Array<{ key: LogAction; className: string }> = [
    { key: 'CREATE', className: 'bg-emerald-500' },
    { key: 'UPDATE', className: 'bg-sky-500' },
    { key: 'DELETE', className: 'bg-rose-500' },
  ];
  return (
    <div>
      <div className="flex h-1.5 overflow-hidden rounded-full bg-muted">
        {total
          ? parts.map((part) => (
              <div key={part.key} className={part.className} style={{ width: `${((byAction[part.key] || 0) / total) * 100}%` }} />
            ))
          : null}
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        {byAction.CREATE || 0} created · {byAction.UPDATE || 0} updated · {byAction.DELETE || 0} deleted
      </p>
    </div>
  );
}

function DeviceSplit({ devices }: { devices: Record<string, number> }) {
  const entries: Array<[string, number]> = [
    ['Desktop', devices.Desktop || 0],
    ['Mobile', devices.Mobile || 0],
    ['Tablet', devices.Tablet || 0],
  ];
  return (
    <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
      {entries.map(([type, count]) => (
        <span key={type} className="inline-flex items-center gap-1">
          <DeviceIcon type={type} className="h-3 w-3" />
          {count}
        </span>
      ))}
    </div>
  );
}

function DayChart({ days }: { days: Stats['byDay'] }) {
  const max = Math.max(...days.map((day) => day.count), 1);
  if (!days.length) return <EmptyHint text="No activity yet." />;
  return (
    <div>
      <div className="flex h-24 items-end gap-[3px]">
        {days.map((day) => (
          <div key={day.date} className="group relative flex h-full flex-1 items-end">
            <div
              className={cn('w-full rounded-t-sm transition-colors', day.count ? 'bg-primary/60 group-hover:bg-primary' : 'bg-muted')}
              style={{ height: `${Math.max((day.count / max) * 100, day.count ? 6 : 3)}%` }}
            />
            <span className="pointer-events-none absolute -top-6 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded bg-foreground px-1.5 py-0.5 text-[10px] text-background group-hover:block">
              {day.date.slice(5)} · {day.count}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
        <span>{days[0]?.date.slice(5)}</span>
        <span>{days[days.length - 1]?.date.slice(5)}</span>
      </div>
    </div>
  );
}

function HourStrip({ hours }: { hours: number[] }) {
  const max = Math.max(...hours, 1);
  const busiest = hours.indexOf(Math.max(...hours));
  return (
    <div className="mt-4">
      <div className="mb-1 flex items-center justify-between text-[11px]">
        <span className="font-medium text-muted-foreground">Hour of day</span>
        {hours.some(Boolean) ? (
          <span className="text-muted-foreground">
            Busiest around <span className="font-semibold text-foreground">{String(busiest).padStart(2, '0')}:00</span>
          </span>
        ) : null}
      </div>
      <div className="grid gap-[2px]" style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}>
        {hours.map((count, hour) => (
          <div
            key={hour}
            title={`${String(hour).padStart(2, '0')}:00 – ${count} events`}
            className={cn('h-6 rounded-[3px]', count ? 'bg-violet-500' : 'bg-muted')}
            style={count ? { opacity: 0.25 + (count / max) * 0.75 } : undefined}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
        <span>00</span>
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>23</span>
      </div>
    </div>
  );
}

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-sm">
      <h2 className="text-sm font-semibold">{title}</h2>
      {subtitle ? <p className="mb-3 mt-0.5 text-[11px] text-muted-foreground">{subtitle}</p> : null}
      {children}
    </div>
  );
}

function DetailBlock({ icon: Icon, title, children }: { icon: ComponentType<{ className?: string }>; title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 rounded-xl border border-border/60 p-3">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />
        {title}
      </p>
      {children}
    </section>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 text-xs">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className={cn('min-w-0 break-all text-right font-medium', mono && 'font-mono text-[11px]')}>{value}</span>
    </div>
  );
}

function Meta({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-md bg-muted/70 px-1.5 py-0.5', className)}>{children}</span>;
}

function FilterTag({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary">
      {label}
      <button type="button" onClick={onClear} aria-label={`Remove ${label} filter`}>
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

function Avatar({ name, email, large }: { name: string | null; email: string | null; large?: boolean }) {
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center rounded-full font-semibold text-white',
        large ? 'h-11 w-11 text-sm' : 'h-8 w-8 text-[11px]',
        avatarColor(email || name),
      )}
    >
      {initials(name, email)}
    </span>
  );
}

function EmptyHint({ text }: { text: string }) {
  return <p className="py-6 text-center text-xs text-muted-foreground">{text}</p>;
}
