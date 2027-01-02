'use client';

import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { TUTORIAL_STEPS } from '@/lib/tutorial/tutorial-config';
import { useAppTutorial } from '@/lib/tutorial/tutorial-context';
import { useSpotlightTarget } from './TutorialSpotlight';
import { TutorialTooltipCard } from './TutorialTooltipCard';

export function TutorialOverlay() {
  const { isActive, stepIndex, dialogOpen, nextStep, prevStep, skipTutorial } = useAppTutorial();
  const pathname = usePathname();
  const step = TUTORIAL_STEPS[stepIndex];
  const visible = isActive && !dialogOpen && pathname === step.route;
  const target = useSpotlightTarget(visible ? step.targetId : null);

  if (!visible) return null;

  const onTry = step.action && target ? () => target.element.click() : undefined;
  return createPortal(
    <div data-tutorial-overlay className="fixed inset-0 z-[9998] isolate">
      <div className="absolute inset-0 touch-none" aria-hidden="true" />
      {target ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-xl outline outline-2 outline-emerald-400"
          style={{
            top: target.rect.top - 4,
            left: target.rect.left - 4,
            width: target.rect.width + 8,
            height: target.rect.height + 8,
            boxShadow: '0 0 0 200vmax rgb(2 10 8 / 74%)',
          }}
        />
      ) : (
        <div className="pointer-events-none absolute inset-0 bg-black/70" aria-hidden="true" />
      )}
      {onTry && target && (
        <button type="button" aria-hidden="true" tabIndex={-1} onMouseDown={event => event.preventDefault()}
          onClick={onTry} className="absolute cursor-pointer" style={target.rect} />
      )}
      <TutorialTooltipCard
        step={step}
        stepIndex={stepIndex}
        totalSteps={TUTORIAL_STEPS.length}
        targetRect={target?.rect ?? null}
        onNext={nextStep}
        onPrev={prevStep}
        onSkip={skipTutorial}
        onTry={onTry}
      />
    </div>,
    document.body,
  );
}
