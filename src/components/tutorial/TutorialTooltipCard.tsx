'use client';

import { useId, useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/hooks/use-language';
import { translateAppString } from '@/lib/tag-config';
import type { TutorialStepConfig } from '@/lib/tutorial/tutorial-config';

type Rect = { top: number; left: number; width: number; height: number };

interface TutorialTooltipCardProps {
  step: TutorialStepConfig;
  stepIndex: number;
  totalSteps: number;
  targetRect: Rect | null;
  onNext: () => void;
  onPrev: () => void;
  onSkip: () => void;
  onTry?: () => void;
}

export function TutorialTooltipCard({
  step, stepIndex, totalSteps, targetRect, onNext, onPrev, onSkip, onTry,
}: TutorialTooltipCardProps) {
  const language = useLanguage();
  const copy = step[language];
  const titleId = useId();
  const descriptionId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const isLast = stepIndex === totalSteps - 1;
  const progress = translateAppString('tutorial.progress', language, stepIndex + 1, totalSteps);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;

    const position = () => {
      const { offsetWidth: width, offsetHeight: height } = card;
      const margin = 12;
      const gap = 16;
      const maxLeft = window.innerWidth - width - margin;
      const maxTop = window.innerHeight - height - margin;
      let left = (window.innerWidth - width) / 2;
      let top = (window.innerHeight - height) / 2;

      if (targetRect) {
        const bottom = targetRect.top + targetRect.height;
        const right = targetRect.left + targetRect.width;
        left = targetRect.left + (targetRect.width - width) / 2;
        if (bottom + gap <= maxTop) {
          top = bottom + gap;
        } else if (targetRect.top - gap - height >= margin) {
          top = targetRect.top - gap - height;
        } else if (right + gap <= maxLeft) {
          left = right + gap;
          top = targetRect.top;
        } else if (targetRect.left - gap - width >= margin) {
          left = targetRect.left - gap - width;
          top = targetRect.top;
        } else {
          top = targetRect.top > window.innerHeight / 2 ? margin : maxTop;
        }
      }

      card.style.left = `${Math.max(margin, Math.min(maxLeft, left))}px`;
      card.style.top = `${Math.max(margin, Math.min(maxTop, top))}px`;
    };

    position();
    const observer = new ResizeObserver(position);
    observer.observe(card);
    window.addEventListener('resize', position);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', position);
    };
  }, [targetRect]);

  useLayoutEffect(() => {
    const card = cardRef.current;
    const previousFocus = document.activeElement;
    const focusTitle = () => titleRef.current?.focus({ preventScroll: true });
    focusTitle();
    const keepFocusInCard = (event: FocusEvent) => {
      if (!card?.contains(event.target as Node)) focusTitle();
    };
    document.addEventListener('focusin', keepFocusInCard);
    return () => {
      document.removeEventListener('focusin', keepFocusInCard);
      if (card?.contains(document.activeElement) && previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [stepIndex]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onSkip();
    } else if (event.key === 'ArrowRight' && !isLast) {
      event.preventDefault();
      onNext();
    } else if (event.key === 'ArrowLeft' && stepIndex > 0) {
      event.preventDefault();
      onPrev();
    } else if (event.key === 'Tab') {
      const buttons = event.currentTarget.querySelectorAll('button:not(:disabled)');
      const first = buttons[0] as HTMLButtonElement;
      const last = buttons[buttons.length - 1] as HTMLButtonElement;
      const fromTitle = event.target === titleRef.current;
      if (event.shiftKey && (fromTitle || event.target === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (fromTitle || event.target === last)) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onKeyDown={handleKeyDown}
      className="fixed z-10 max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-[390px] overflow-y-auto overscroll-contain rounded-2xl border border-primary/25 bg-card text-card-foreground shadow-2xl"
      style={{ '--tour-progress': `${((stepIndex + 1) / totalSteps) * 100}%` } as CSSProperties}
      data-tutorial-tooltip-card
    >
      <div className="h-1 overflow-hidden bg-primary/10" aria-hidden="true">
        <div className="h-full w-[var(--tour-progress)] rounded-r-full bg-primary transition-[width] motion-reduce:transition-none" />
      </div>
      <div className="px-4 pb-4 pt-2.5 sm:px-5 sm:pb-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-muted-foreground" aria-live="polite">
            {language === 'de' ? 'Schritt' : 'Step'} {progress}
          </span>
          <Button type="button" variant="ghost" size="icon" className="h-11 w-11 rounded-full" onClick={onSkip}
            aria-label={language === 'de' ? 'Tour beenden' : 'End tour'}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>
        <h2 id={titleId} ref={titleRef} tabIndex={-1} className="text-lg font-bold leading-tight tracking-tight outline-none">
          {copy.title}
        </h2>
        <p id={descriptionId} className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {copy.description}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {stepIndex > 0 && (
            <Button type="button" variant="ghost" className="mr-auto min-h-11 gap-1 px-2.5" onClick={onPrev}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              {translateAppString('tutorial.back', language)}
            </Button>
          )}
          {onTry && (
            <Button type="button" variant="outline" className="min-h-11 px-2.5" onClick={onTry}>
              {copy.actionLabel}
            </Button>
          )}
          <Button type="button" className="min-h-11 gap-1.5 px-3" onClick={onNext}>
            {translateAppString(isLast ? 'tutorial.finish' : 'tutorial.next', language)}
            {!isLast && <ArrowRight className="size-4" aria-hidden="true" />}
          </Button>
        </div>
      </div>
    </div>
  );
}
