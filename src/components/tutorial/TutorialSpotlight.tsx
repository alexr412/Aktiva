'use client';

import { useLayoutEffect, useState } from 'react';

interface SpotlightTarget {
  element: HTMLElement;
  rect: { top: number; left: number; width: number; height: number };
}

export function useSpotlightTarget(targetId: string | null) {
  const [target, setTarget] = useState<SpotlightTarget | null>(null);

  useLayoutEffect(() => {
    if (!targetId) {
      setTarget(null);
      return;
    }

    let observedElement: HTMLElement | undefined;
    let frame = 0;
    const resizeObserver = new ResizeObserver(scheduleUpdate);

    function update() {
      const element = Array.from(document.querySelectorAll<HTMLElement>(`[data-tutorial-id="${targetId}"]`))
        .find(node => node.offsetWidth > 0 && node.offsetHeight > 0 && getComputedStyle(node).visibility === 'visible');

      if (element !== observedElement) {
        resizeObserver.disconnect();
        observedElement = element;
        if (element) {
          element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
          resizeObserver.observe(element);
        }
      }

      if (!element) {
        setTarget(null);
        return;
      }

      const bounds = element.getBoundingClientRect();
      const left = Math.max(0, bounds.left);
      const top = Math.max(0, bounds.top);
      const width = Math.min(window.innerWidth, bounds.right) - left;
      const height = Math.min(window.innerHeight, bounds.bottom) - top;
      setTarget(previous => {
        if (width <= 0 || height <= 0) return null;
        if (previous?.element === element && previous.rect.top === top && previous.rect.left === left &&
            previous.rect.width === width && previous.rect.height === height) return previous;
        return { element, rect: { top, left, width, height } };
      });
    }

    function scheduleUpdate() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }

    update();
    const observer = new MutationObserver(records => {
      if (records.some(record => !(record.target as Element).closest?.('[data-tutorial-overlay]'))) scheduleUpdate();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', scheduleUpdate);
    window.addEventListener('scroll', scheduleUpdate, { capture: true, passive: true });

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      observer.disconnect();
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('scroll', scheduleUpdate, true);
    };
  }, [targetId]);

  return target?.element.dataset.tutorialId === targetId ? target : null;
}
