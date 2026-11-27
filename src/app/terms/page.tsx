import { Metadata } from 'next';
import { Gavel } from 'lucide-react';
import { LegalLayout } from '@/components/legal/LegalLayout';
import { ChildSafetyStandards } from '@/components/legal/ChildSafetyStandards';

export const metadata: Metadata = {
  title: 'Nutzungsbedingungen - Activa',
  description: 'Nutzungsbedingungen und AGB für die Activa App.',
};

export default async function TermsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  if ((await searchParams).view === 'child-safety') return <LegalLayout title="Activa-Kinderschutzstandards" versionText="Stand 27.11.2026" icon={Gavel}><ChildSafetyStandards /></LegalLayout>;
  return (
    <LegalLayout
      title="Nutzungsbedingungen"
      versionText="Version 2.3 • Stand 27.11.2026"
      icon={Gavel}
    >
      <div className="space-y-4">
        <h3 className="text-slate-900 dark:text-white font-black uppercase text-sm tracking-wider">§ 1 Gegenstand</h3>
        <p>Activa vernetzt Nutzer für reale Freizeitaktivitäten. Die App bietet Funktionen zur Ortssuche, Aktivitätserstellung und Kommunikation.</p>
      </div>

      <div className="space-y-4">
        <h3 className="text-slate-900 dark:text-white font-black uppercase text-sm tracking-wider">§ 2 Zulassung</h3>
        <p>Das Mindestalter für die Nutzung beträgt 16 Jahre. Mit der Registrierung wird die Einhaltung des Mindestalters zugesichert.</p>
      </div>

      <div className="space-y-4">
        <h3 className="text-slate-900 dark:text-white font-black uppercase text-sm tracking-wider">§ 3 Nutzergenerierte Inhalte (UGC)</h3>
        <p>Hassrede, Gewalt, Pornografie und illegale Inhalte sind untersagt. Wir prüfen Meldungen und entfernen festgestellte Verstöße; je nach Schwere wird das betroffene Konto gesperrt.</p>
      </div>

      <div className="space-y-4">
        <h3 className="text-slate-900 dark:text-white font-black uppercase text-sm tracking-wider">§ 4 Haftung</h3>
        <p>Activa haftet nicht für Vorfälle bei physischen Treffen. Die Teilnahme an Aktivitäten erfolgt auf eigene Gefahr.</p>
      </div>
      <ChildSafetyStandards />
    </LegalLayout>
  );
}
