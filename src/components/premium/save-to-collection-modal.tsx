'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useCollections } from '@/hooks/use-collections';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Check, Folder, Plus, X } from 'lucide-react';
import { useLanguage } from '@/hooks/use-language';
import { PremiumUpgradeModal } from './PremiumUpgradeModal';

interface SaveToCollectionModalProps {
  placeId: string;
  placeName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SaveToCollectionModal({ placeId, placeName, open, onOpenChange }: SaveToCollectionModalProps) {
  const language = useLanguage();
  const german = language === 'de';
  const {
    collections,
    loading,
    createCollection,
    addPlaceToCollection,
    isPremium,
    maxCollections
  } = useCollections();

  const [newCollectionName, setNewCollectionName] = useState('');
  const [isUpsellOpen, setIsUpsellOpen] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const atLimit = collections.length >= maxCollections;

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newCollectionName.trim();
    if (loading || atLimit || !name) return;
    const success = await createCollection(name);
    if (success) {
      setNewCollectionName('');
    }
  };

  const handleSaveToCol = async (colId: string) => {
    const success = await addPlaceToCollection(colId, placeId);
    if (success) {
      onOpenChange(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          hideCloseButton
          overlayClassName="bg-black/50"
          className="max-w-[420px] gap-4 rounded-[22px] border-[#e4eae5] bg-white p-5 text-[#24342c] dark:border-[#2b3d40] dark:bg-[#142126] dark:text-[#edf4f1] sm:p-6"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            titleRef.current?.focus();
          }}
        >
          <DialogClose
            aria-label={german ? 'Schließen' : 'Close'}
            className="absolute right-3 top-3 grid size-11 place-items-center rounded-xl text-muted-foreground outline-offset-2 hover:bg-[#eef4ef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring dark:hover:bg-[#1c3332]"
          >
            <X className="size-5" aria-hidden="true" />
          </DialogClose>

          <DialogHeader className="pr-10 text-left">
            <DialogTitle ref={titleRef} tabIndex={-1} className="text-xl leading-tight focus:outline-none">
              {german ? 'Zur Liste hinzufügen' : 'Add to a list'}
            </DialogTitle>
            <DialogDescription className="break-words">{placeName}</DialogDescription>
          </DialogHeader>

          {loading ? (
            <p role="status" className="text-sm text-muted-foreground">
              {german ? 'Listen werden geladen …' : 'Loading lists…'}
            </p>
          ) : collections.length === 0 ? (
            <p className="text-sm text-muted-foreground">{german ? 'Du hast noch keine Listen.' : 'You don’t have any lists yet.'}</p>
          ) : (
            <ul className="max-h-[min(36dvh,240px)] space-y-1 overflow-y-auto">
              {collections.map((collection) => {
                const alreadySaved = collection.places.includes(placeId);
                return (
                  <li key={collection.id}>
                    <button
                      type="button"
                      onClick={() => handleSaveToCol(collection.id)}
                      disabled={alreadySaved}
                      className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring enabled:hover:bg-[#eef4ef] dark:enabled:hover:bg-[#1c3332]"
                    >
                      <Folder className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 flex-1 break-words text-sm font-medium">{collection.name}</span>
                      {alreadySaved ? (
                        <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                          <Check className="size-4" aria-hidden="true" />
                          {german ? 'Gespeichert' : 'Saved'}
                        </span>
                      ) : (
                        <Plus className="size-4 shrink-0 text-[#2d6b50] dark:text-[#a1dec1]" aria-hidden="true" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {!atLimit && (
            <form onSubmit={handleCreate} className="flex min-w-0 gap-2">
              <Input
                aria-label={german ? 'Name der neuen Liste' : 'New list name'}
                placeholder={german ? 'Neue Liste' : 'New list'}
                value={newCollectionName}
                onChange={(event) => setNewCollectionName(event.target.value)}
                className="h-11 min-w-0 rounded-xl border-[#e4eae5] bg-[#f7faf8] focus-visible:ring-1 focus-visible:ring-offset-0 dark:border-[#2b3d40] dark:bg-[#1c2b2d]"
              />
              <Button
                type="submit"
                disabled={loading || !newCollectionName.trim()}
                className="h-11 rounded-xl bg-[#2d6b50] px-3 text-sm text-white hover:bg-[#24583f] disabled:bg-[#eef4ef] disabled:text-[#52685c] disabled:opacity-100 dark:bg-[#246b54] dark:hover:bg-[#2e7d63] dark:disabled:bg-[#1c3332] dark:disabled:text-[#a4b6b2]"
              >
                {german ? 'Erstellen' : 'Create'}
              </Button>
            </form>
          )}

          {!isPremium && !loading && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs text-muted-foreground">
              <span>{german ? `${collections.length} von ${maxCollections} Listen` : `${collections.length} of ${maxCollections} lists`}</span>
              <Button
                type="button"
                variant="link"
                onClick={() => setIsUpsellOpen(true)}
                className="h-11 px-0 text-xs text-[#2d6b50] dark:text-[#a1dec1]"
              >
                {german ? 'Mehr Listen mit Premium' : 'More lists with Premium'}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <PremiumUpgradeModal 
        isOpen={isUpsellOpen} 
        onClose={() => setIsUpsellOpen(false)} 
      />
    </>
  );
}
