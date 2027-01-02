'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ChevronDown, Inbox, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { onSnapshot } from 'firebase/firestore';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAdminMetrics } from '@/contexts/admin-metrics-context';
import { useAuth } from '@/hooks/use-auth';
import { useToast } from '@/hooks/use-toast';
import { db } from '@/lib/firebase/client';
import { changeSupportStatus, supportInboxQuery } from '@/lib/firebase/support-tickets';
import { canManageSupport } from '@/lib/permissions';
import {
  SUPPORT_CATEGORIES,
  SUPPORT_STATUSES,
  formatSupportTicketNumber,
  type SupportCategory,
  type SupportStatus,
  type SupportTicket,
} from '@/lib/support-tickets';
import { cn } from '@/lib/utils';

const dateFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
const categoryOptions = Object.entries(SUPPORT_CATEGORIES);
const statusOptions = Object.entries(SUPPORT_STATUSES);
const platformLabels = { android: 'Android', ios: 'iOS', web: 'Web' };
const selectStyle = 'h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring';

function isActive(status: SupportStatus) {
  return status === 'open' || status === 'in_progress';
}

function isPriority(ticket: SupportTicket) {
  return ticket.category === 'safety' && isActive(ticket.status);
}

function TicketRow({ ticket }: { ticket: SupportTicket }) {
  const { toast } = useToast();
  const { refreshSupportCount } = useAdminMetrics();
  const [selection, setSelection] = useState<{ previous: SupportStatus; next: SupportStatus } | null>(null);
  const [saving, setSaving] = useState(false);
  const nextStatus = selection?.previous === ticket.status ? selection.next : ticket.status;
  const priority = isPriority(ticket);

  async function saveStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || saving || nextStatus === ticket.status) return;

    setSaving(true);
    try {
      const result = await changeSupportStatus(db, ticket.id, ticket.status, nextStatus);
      setSelection(null);
      if (result === 'saved') {
        refreshSupportCount();
        toast({ title: 'Status gespeichert', description: SUPPORT_STATUSES[nextStatus] });
      } else {
        toast({
          title: result === 'conflict' ? 'Der Status wurde inzwischen geändert' : 'Ticket nicht mehr verfügbar',
          variant: 'destructive',
        });
      }
    } catch {
      toast({ title: 'Status konnte nicht gespeichert werden', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className={cn(
      'group rounded-2xl border bg-card text-card-foreground',
      priority && 'border-amber-500/60',
    )}>
      <summary className="flex cursor-pointer list-none items-start gap-3 rounded-2xl px-4 py-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden sm:px-5">
        {priority && <ShieldAlert aria-hidden="true" className="mt-1 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />}
        <div className="min-w-0 flex-1 space-y-2">
          <span className="block break-words font-semibold">{ticket.subject}</span>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={priority ? 'outline' : 'secondary'} className={cn(
              priority && 'border-amber-500/50 text-amber-800 dark:text-amber-300',
            )}>{SUPPORT_CATEGORIES[ticket.category]}</Badge>
            <Badge variant="outline">{SUPPORT_STATUSES[ticket.status]}</Badge>
            {ticket.createdAt && (
              <time className="text-xs text-muted-foreground" dateTime={ticket.createdAt.toDate().toISOString()}>
                {dateFormat.format(ticket.createdAt.toDate())}
              </time>
            )}
          </div>
        </div>
        <ChevronDown aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-muted-foreground group-open:rotate-180" />
      </summary>
      <div className="space-y-4 border-t px-4 py-4 sm:px-5">
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{ticket.message}</p>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">
          <div className="min-w-0">
            <dt className="font-semibold">Ticketnummer</dt>
            <dd className="break-all font-mono">{formatSupportTicketNumber(ticket.id)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="font-semibold">Konto</dt>
            <dd>
              <Link className="break-all font-mono underline" href={{ pathname: '/admin/users', query: { search: ticket.userId } }}>
                {ticket.userId}
              </Link>
            </dd>
          </div>
          {ticket.platform && (
            <div>
              <dt className="font-semibold">Plattform</dt>
              <dd>{platformLabels[ticket.platform]}{ticket.appVersion && ` · ${ticket.appVersion}`}</dd>
            </div>
          )}
        </dl>
        <form className="flex flex-wrap items-end gap-2" onSubmit={saveStatus}>
          <label className="grid flex-1 gap-1 text-sm font-medium sm:max-w-52">
            Ticketstatus
            <select
              className={selectStyle}
              value={nextStatus}
              disabled={saving}
              onChange={event => setSelection({ previous: ticket.status, next: event.target.value as SupportStatus })}
            >
              {statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <Button type="submit" disabled={saving || nextStatus === ticket.status}>
            {saving ? 'Speichert …' : 'Status speichern'}
          </Button>
        </form>
      </div>
    </details>
  );
}

function SupportInbox() {
  const [tickets, setTickets] = useState<SupportTicket[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<SupportStatus | 'active' | 'all'>('active');
  const [category, setCategory] = useState<SupportCategory | 'all'>('all');

  useEffect(() => {
    if (!db) {
      setLoadError(true);
      return;
    }

    return onSnapshot(supportInboxQuery(db), { includeMetadataChanges: true }, snapshot => {
      if (snapshot.metadata.fromCache) return;
      setTickets(snapshot.docs.map(ticket => ({
        ...ticket.data(),
        id: ticket.id,
      } as SupportTicket)));
    }, () => {
      setTickets(null);
      setLoadError(true);
    });
  }, [attempt]);

  const visibleTickets = tickets
    ?.filter(ticket =>
      (category === 'all' || ticket.category === category) &&
      (status === 'all' || (status === 'active' ? isActive(ticket.status) : ticket.status === status)),
    )
    .sort((first, second) => Number(isPriority(second)) - Number(isPriority(first)));

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <header className="flex items-start gap-3">
        <span className="rounded-xl bg-primary/10 p-2.5 text-primary"><Inbox aria-hidden="true" className="h-5 w-5" /></span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Support-Posteingang</h1>
          <p className="mt-1 text-sm text-muted-foreground">Anfragen aus Hilfe &amp; Support</p>
        </div>
      </header>

      <div className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-medium">
          Status filtern
          <select className={selectStyle} value={status} onChange={event => setStatus(event.target.value as typeof status)}>
            <option value="active">Offen und in Bearbeitung</option>
            <option value="all">Alle Status</option>
            {statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Kategorie filtern
          <select className={selectStyle} value={category} onChange={event => setCategory(event.target.value as typeof category)}>
            <option value="all">Alle Kategorien</option>
            {categoryOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>

      {loadError ? (
        <div className="space-y-3 rounded-2xl border bg-card p-5">
          <p role="alert" className="text-sm">Supportanfragen konnten nicht geladen werden.</p>
          <Button variant="outline" onClick={() => { setLoadError(false); setAttempt(value => value + 1); }}>
            Erneut laden
          </Button>
        </div>
      ) : !visibleTickets ? (
        <p role="status" className="text-sm text-muted-foreground">Anfragen werden geladen …</p>
      ) : visibleTickets.length === 0 ? (
        <p role="status" className="rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">
          {tickets?.length ? 'Keine Anfragen für diese Filter.' : 'Noch keine Supportanfragen vorhanden.'}
        </p>
      ) : (
        <ul className="space-y-3">
          {visibleTickets.map(ticket => <li key={ticket.id}><TicketRow ticket={ticket} /></li>)}
        </ul>
      )}
    </section>
  );
}

export default function AdminSupportPage() {
  const { userProfile, loading } = useAuth();
  if (loading) return null;
  if (!canManageSupport(userProfile?.role)) {
    return <p role="status" className="text-sm text-muted-foreground">Für den Support-Posteingang fehlen dir die Berechtigungen.</p>;
  }

  return <SupportInbox key={userProfile?.uid} />;
}
