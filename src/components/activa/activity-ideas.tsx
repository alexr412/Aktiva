'use client';

import { Footprints, Mountain, Bike, ShoppingBag, Dices, Coffee } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ACTIVITY_IDEAS, type ActivityIdea } from '@/lib/activity-ideas';

const icons = { walk: Footprints, hike: Mountain, cycle: Bike, shopping: ShoppingBag, boardgames: Dices, coffee: Coffee };

export function ActivityIdeas({ language, onSelect }: { language: string; onSelect: (idea: ActivityIdea) => void }) {
  return (
    <section aria-labelledby="activity-ideas-heading" className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <h2 id="activity-ideas-heading" className="w-full text-sm font-semibold sm:w-auto">
        {language === 'de' ? 'Ideen für ein Treffen' : 'Meetup ideas'}
      </h2>
      <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center">
        {[ACTIVITY_IDEAS.slice(0, 3), ACTIVITY_IDEAS.slice(3)].map((row, rowIndex) => (
          <div key={rowIndex} className="flex min-w-0 flex-wrap items-center gap-1.5 sm:contents">
            {row.map(idea => {
              const Icon = icons[idea.id];
              const label = language === 'de' ? idea.labelDe : idea.labelEn;
              return (
                <Button
                  key={idea.id}
                  type="button"
                  variant="outline"
                  className="h-auto min-h-11 max-w-full justify-start gap-1 whitespace-normal rounded-xl border-[#cbd9d0] bg-[#f2f7f4] px-2 py-2 text-left text-[13px] text-foreground hover:border-[#9db7a8] hover:bg-[#e7f1eb] hover:text-foreground sm:gap-1.5 sm:px-2.5 sm:text-sm dark:border-[#435653] dark:bg-[#192522] dark:hover:border-[#658a7e] dark:hover:bg-[#223532]"
                  onClick={() => onSelect(idea)}
                  aria-label={language === 'de' ? `${label} planen` : `Plan: ${label}`}
                >
                  <Icon className="h-4 w-4 shrink-0 text-[#2d6b50] dark:text-[#a1dec1]" aria-hidden="true" />
                  <span>{label}</span>
                </Button>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
