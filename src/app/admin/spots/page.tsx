'use client';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { canManageUsers } from '@/lib/permissions';
import { listPlaceModeration, moderatePlace, type ModerationList, type PlaceModerationAction } from '@/lib/firebase/place-moderation';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Ban, Check, RotateCcw, Star, Loader2 } from 'lucide-react';

export default function AdminSpotsPage() {
  const { userProfile } = useAuth();
  const allowed = canManageUsers(userProfile?.role);
  const { toast } = useToast();
  const [data, setData] = useState<ModerationList | null>(null), [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<{ id: string; name: string; action: PlaceModerationAction } | null>(null);
  const [reason, setReason] = useState(''), [saving, setSaving] = useState(false);
  const load = useCallback(async (cursor?: string) => {
    setLoading(true); setError('');
    try { setData(await listPlaceModeration(cursor)); }
    catch (error) { setError(error instanceof Error ? error.message : 'Prüfliste konnte nicht geladen werden.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { if (allowed) void load(); }, [allowed, load]);
  const apply = async () => {
    if (!selected) return;
    setSaving(true);
    try { await moderatePlace(selected.id, selected.action, reason); setSelected(null); await load(); toast({ title: 'Spot-Entscheidung gespeichert' }); }
    catch (error) { toast({ variant: 'destructive', title: 'Änderung fehlgeschlagen', description: error instanceof Error ? error.message : 'Bitte erneut versuchen.' }); }
    finally { setSaving(false); }
  };
  if (!allowed) return null;
  const select = (id: string, name: string, action: PlaceModerationAction) => { setReason(''); setSelected({ id, name, action }); };
  const title = selected?.action === 'ban' ? 'Spot für alle ausblenden' : selected?.action === 'restore' ? 'Sperre aufheben' : selected?.action === 'unhighlight' ? 'Activa-Tipp entfernen' : 'Spot geprüft – behalten';
  return <div className="space-y-7" data-admin-spot-moderation>
    <div className="flex items-start justify-between gap-4"><div><h1 className="text-2xl font-bold">Spots prüfen</h1><p className="mt-2 text-sm text-muted-foreground">Ab {data?.thresholds.minVotes ?? 20} Stimmen und {Math.round((data?.thresholds.negativeRatio ?? 0.8) * 100)} % Dislikes landet ein Spot hier zur Prüfung. Eine globale Sperre setzt ein Admin.</p></div><Button variant="outline" disabled={loading} onClick={() => void load()}><RotateCcw className="h-4 w-4 mr-2" />Aktualisieren</Button></div>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {loading && <p role="status" className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Prüfliste wird geladen …</p>}
    <section className="space-y-3"><h2 className="font-semibold">Zur Prüfung · {data?.reviews.length ?? 0}</h2>
      {!loading && !error && !data?.reviews.length && <p className="text-sm text-muted-foreground">Aktuell keine Spots zur Prüfung.</p>}
      {data?.reviews.map(review => <article key={review.id} className="rounded-2xl bg-card p-5 space-y-3"><div><h3 className="font-semibold">{review.name}</h3><p className="text-sm text-muted-foreground">{review.upvotes} Likes · {review.downvotes} Dislikes</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => select(review.id, review.name, 'keep')}><Check className="h-4 w-4 mr-2" />Geprüft – behalten</Button><Button variant="destructive" onClick={() => select(review.id, review.name, 'ban')}><Ban className="h-4 w-4 mr-2" />Für alle ausblenden</Button></div></article>)}
      {data?.nextCursor && <Button variant="outline" disabled={loading} onClick={() => void load(data.nextCursor!)}>Weitere bestehende Bewertungen prüfen</Button>}
    </section>
    <section className="space-y-3"><h2 className="font-semibold">Global gesperrte Spots</h2>{data?.policies.filter(policy => policy.banned).map(policy => <article key={policy.id} className="rounded-2xl bg-card p-5 flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">{policy.name || policy.placeId}</h3><p className="text-sm text-muted-foreground">{policy.address}</p></div><Button variant="outline" onClick={() => select(policy.id, policy.name || policy.placeId, 'restore')}>Sperre aufheben</Button></article>)}</section>
    <section className="space-y-3"><h2 className="font-semibold">Manuelle Activa-Tipps</h2><p className="text-sm text-muted-foreground">Neue Tipps kannst du direkt beim Spot über „Spot verwalten“ markieren.</p>{data?.policies.filter(policy => policy.highlighted && !policy.banned).map(policy => <article key={policy.id} className="rounded-2xl bg-card p-5 flex items-center justify-between gap-3"><span className="font-semibold">{policy.name || policy.placeId}</span><Button variant="outline" onClick={() => select(policy.id, policy.name || policy.placeId, 'unhighlight')}><Star className="h-4 w-4 mr-2" />Entfernen</Button></article>)}</section>
    <Dialog open={!!selected} onOpenChange={open => !open && !saving && setSelected(null)}><DialogContent className="max-w-md rounded-3xl"><DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{selected?.name}{selected?.action === 'ban' ? ' wird für alle aus dem Feed und der Karte entfernt. Die Entscheidung lässt sich hier wieder aufheben.' : ''}</DialogDescription></DialogHeader><label htmlFor="admin-spot-reason" className="text-sm font-medium">Begründung</label><Textarea id="admin-spot-reason" value={reason} onChange={event => setReason(event.target.value)} maxLength={1000} disabled={saving} /><Button variant={selected?.action === 'ban' ? 'destructive' : 'default'} disabled={saving || (['ban', 'restore'].includes(selected?.action || '') && reason.trim().length < 3)} onClick={() => void apply()}>{saving ? 'Wird gespeichert …' : title}</Button></DialogContent></Dialog>
  </div>;
}
