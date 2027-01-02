import type { ReactNode } from 'react';
import { ChevronRight, Loader2, type LucideIcon } from 'lucide-react';

export function SettingsSection({ id, title, icon: Icon, children }: {
  id: string;
  title: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-24 space-y-3">
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <Icon aria-hidden="true" className="size-[18px]" />
        </span>
        <h2 id={`${id}-heading`} className="text-[17px] font-semibold tracking-tight sm:text-lg">{title}</h2>
      </div>
      {children}
    </section>
  );
}

export function SettingsAction({ title, description, icon: Icon, onClick, busy }: {
  title: string;
  description: string;
  icon: LucideIcon;
  onClick: () => void;
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="flex min-h-[68px] w-full items-center gap-3 px-4 py-3 text-left transition-colors first:rounded-t-2xl last:rounded-b-2xl hover:bg-muted/70 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:opacity-70 sm:px-5"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted/80 text-muted-foreground">
        <Icon aria-hidden="true" className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-foreground">{title}</span>
        <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">{description}</span>
      </span>
      {busy
        ? <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin text-muted-foreground" />
        : <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
    </button>
  );
}
