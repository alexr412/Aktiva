'use client';
import { useState } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { canManageUsers } from '@/lib/permissions';
import type { Place } from '@/lib/types';
import { moderatePlace } from '@/lib/firebase/place-moderation';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Ban, Star, ShieldCheck } from 'lucide-react';

export function AdminSpotControls({ place }: { place: Place }) {
  const { userProfile } = useAuth();
  const { toast } = useToast();
  const [open, setOpen] = useState(false), [reason, setReason] = useState(''), [busy, setBusy] = useState(false);
  if (!canManageUsers(userProfile?.role)) return null;
  const apply = async (action: 'ban' | 'highlight' | 'unhighlight') => {
    setBusy(true);
    try {
      await moderatePlace(place.id, action, reason, place);
      setOpen(false);
      toast({ title: action === 'ban' ? 'Spot für alle ausgeblendet' : 'Empfehlung aktualisiert' });
    } catch (error) { toast({ variant: 'destructive', title: 'Änderung fehlgeschlagen', description: error instanceof Error ? error.message : 'Bitte erneut versuchen.' }); }
    finally { setBusy(false); }
  };
  return <>
    <Button variant="ghost" onClick={() => setOpen(true)} className="w-full justify-start gap-2"><ShieldCheck className="h-4 w-4" />Spot verwalten</Button>
    <Dialog open={open} onOpenChange={value => !busy && setOpen(value)}><DialogContent className="max-w-md rounded-3xl">
      <DialogHeader><DialogTitle>{place.name}</DialogTitle><DialogDescription>Eine globale Sperre entfernt den Spot für alle aus Entdecken, Karte und gespeicherten Listen. Du kannst sie im Admin-Bereich wieder aufheben.</DialogDescription></DialogHeader>
      <label htmlFor="spot-moderation-reason" className="text-sm font-medium">Begründung für die Sperre</label>
      <Textarea id="spot-moderation-reason" value={reason} onChange={event => setReason(event.target.value)} maxLength={1000} placeholder="Zum Beispiel dauerhaft geschlossen oder falscher Eintrag" disabled={busy} />
      <Button variant="destructive" disabled={busy || reason.trim().length < 3} onClick={() => void apply('ban')}><Ban className="mr-2 h-4 w-4" />Für alle ausblenden</Button>
      <Button variant="outline" disabled={busy} onClick={() => void apply(place.isEditorialHighlight ? 'unhighlight' : 'highlight')}><Star className="mr-2 h-4 w-4" />{place.isEditorialHighlight ? 'Activa-Tipp entfernen' : 'Als Activa-Tipp hervorheben'}</Button>
    </DialogContent></Dialog>
  </>;
}
