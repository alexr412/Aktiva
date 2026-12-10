'use client';

import { useAuth } from '@/hooks/use-auth';
import { useActivePremium } from '@/hooks/use-active-premium';
import { cn } from '@/lib/utils';

export function StatusBorder() {
  const { userProfile, actualRole, simulatedRole, setSimulatedRole } = useAuth();
  const { isPremium } = useActivePremium();

  if (!userProfile) return null;

  const isEligible = actualRole === 'admin' || actualRole === 'supporter';

  const { isCreator, role } = userProfile;

  // Priority: Premium > Creator > Support/Admin (based on simulated/active role)
  let statusColor = '';
  let label = '';

  if (isPremium) {
    statusColor = 'bg-amber-500/10 text-amber-800 dark:text-amber-200';
    label = 'Premium';
  } else if (isCreator) {
    statusColor = 'bg-[#A855F7] text-white';
    label = 'Creator';
  } else if (role === 'admin' || role === 'supporter') {
    statusColor = 'bg-[#3B82F6] text-white';
    label = role === 'admin' ? 'Admin' : 'Support';
  }

  return (
    <>
      {(statusColor || isEligible) && (
        <div data-account-status className="fixed top-0 right-12 z-[100001] pointer-events-auto">
          {isEligible ? (
            <button
              onClick={() => {
                const targetRole = simulatedRole === 'user' ? (actualRole || 'user') : 'user';
                setSimulatedRole(targetRole);
              }}
              title={simulatedRole === 'user' ? "Zurück zur Admin-/Supporter-Ansicht wechseln" : "Zur User-Ansicht wechseln"}
              className={cn(
                "px-3 py-1 rounded-b-lg text-[10px] font-black uppercase tracking-widest transition-all duration-300",
                "cursor-pointer hover:brightness-110 active:scale-95 select-none",
                simulatedRole === 'user' 
                  ? "bg-slate-600/80 border border-t-0 border-slate-500 text-slate-200" 
                  : (statusColor || 'bg-[#3B82F6] text-white')
              )}
            >
              {simulatedRole === 'user' 
                ? (actualRole === 'admin' ? 'ADMIN (USER VIEW)' : 'SUPPORT (USER VIEW)') 
                : (role === 'admin' ? 'ADMIN' : 'SUPPORT')
              }
            </button>
          ) : (
            <div className={cn(
              "px-3 py-1 rounded-b-lg text-[10px] font-black uppercase tracking-widest",
              statusColor
            )}>
              {label}
            </div>
          )}
        </div>
      )}
    </>
  );
}

