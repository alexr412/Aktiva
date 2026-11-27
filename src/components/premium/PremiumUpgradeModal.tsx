'use client';

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/hooks/use-language';

interface PremiumUpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PremiumUpgradeModal({ isOpen, onClose }: PremiumUpgradeModalProps) {
  const language = useLanguage();
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md rounded-3xl">
        <DialogHeader>
          <DialogTitle>{language === 'de' ? 'Activa kostenlos nutzen' : 'Use Activa for free'}</DialogTitle>
          <DialogDescription>
            {language === 'de'
              ? 'Die erste Version von Activa startet kostenlos. Premium-Abos sind noch nicht verfügbar. Du kannst weiterhin Orte entdecken und Treffen planen.'
              : 'Activa launches for free. Premium subscriptions are not available yet. You can keep discovering places and planning meetups.'}
          </DialogDescription>
        </DialogHeader>
        <Button onClick={onClose}>{language === 'de' ? 'Weiter entdecken' : 'Keep exploring'}</Button>
      </DialogContent>
    </Dialog>
  );
}
