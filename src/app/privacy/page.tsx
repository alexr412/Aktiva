import { Metadata } from 'next';
import { Shield } from 'lucide-react';
import { LegalLayout } from '@/components/legal/LegalLayout';
import { AccountDeletionInfo } from '@/components/legal/AccountDeletionInfo';

export const metadata: Metadata = {
  title: 'Datenschutzerklärung - Activa',
  description: 'Datenschutzerklärung und Informationen zur Datenverarbeitung für die Activa App.',
};

export default async function PrivacyPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const deletionView = (await searchParams).view === 'delete-account';
  if (deletionView) return <LegalLayout title="Activa-Konto und Daten löschen" versionText="Stand 27.11.2026" icon={Shield}><AccountDeletionInfo /></LegalLayout>;
  return (
    <LegalLayout
      title="Datenschutzerklärung"
      versionText="Stand 27.11.2026"
      icon={Shield}
    >
      <p>Deine Privatsphäre ist unser höchstes Gut. Diese Erklärung informiert über die Verarbeitung personenbezogener Daten in der App Activa.</p>
      <p><a className="font-semibold underline" href="/privacy?view=delete-account#konto-loeschen">Activa-Konto und zugehörige Daten löschen</a></p>
      
      <div className="space-y-4">
        <h3 className="text-slate-900 dark:text-white font-black uppercase text-sm tracking-wider">1. Verantwortlicher</h3>
        <p>Alexander Rötz, E-Mail: roetzbusiness@gmail.com (vollständige Anschrift siehe Impressum).</p>
      </div>

      <div className="space-y-4">
        <h3 className="text-slate-900 dark:text-white font-black uppercase text-sm tracking-wider">2. Erfasste Datenpunkte & Zweck</h3>
        <ul className="list-disc pl-5 space-y-2 text-sm">
          <li><strong>Identitätsdaten:</strong> Name, E-Mail-Adresse, Profilfoto (Zweck: Authentifizierung via Firebase).</li>
          <li><strong>Profildaten:</strong> Benutzername, Bio, Geburtsdatum, Alter, Geschlecht, Interessen, "Social Battery" (Zweck: Personalisierung und Prüfung des Mindestalters von 16 Jahren).</li>
          <li><strong>Standortdaten:</strong> Präzise GPS-Koordinaten (Zweck: Ermittlung lokaler Aktivitäten via Geoapify).</li>
          <li><strong>Soziale Daten:</strong> Chat-Nachrichten, Freundesliste, Aktivitätsteilnahmen (Zweck: In-App-Interaktion).</li>
          <li><strong>Supportdaten:</strong> Ticketnummer, Kategorie, Betreff, Nachricht, Kontokennung, Bearbeitungsstatus, Zeitstempel und gegebenenfalls Geräteplattform und App-Version. Wir nutzen diese Daten, um deine Anfrage zu bearbeiten.</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h3 className="text-slate-900 dark:text-white font-black uppercase text-sm tracking-wider">3. Drittanbieter-Technologien</h3>
        <ul className="list-disc pl-5 space-y-2 text-sm">
          <li><strong>Google Firebase:</strong> Authentifizierung, Firestore-Datenbank, Dateiablage und serverseitige Funktionen. Cloud Functions werden auch in der US-Region us-central1 ausgeführt.</li>
          <li><strong>Geoapify:</strong> Ortssuche und Geokodierung. Dafür werden Suchbegriffe beziehungsweise Standortkoordinaten verarbeitet und Antworten zwischengespeichert.</li>
          <li><strong>MapTiler und OpenFreeMap:</strong> Darstellung von Karten. Beim Laden werden unter anderem die angeforderte Kartenregion und die IP-Adresse an den jeweiligen Anbieter übertragen.</li>
          <li><strong>Groq und Google Gemini:</strong> Optionale Auswertung von Suchtexten beziehungsweise numerische Aufbereitung von Aktivitätstexten für die Suche. Einfache Suchanfragen werden nach Möglichkeit ohne KI verarbeitet.</li>
          <li><strong>Vercel Inc.:</strong> Hosting der API und Web-Komponenten.</li>
          <li><strong>Resend:</strong> Versand von Registrierungs- und Supportbestätigungen. Für eine Supportbestätigung erhält der Versanddienst die bestätigte E-Mail-Adresse, die Ticketnummer, den Betreff und den Nachrichtentext.</li>
        </ul>
      </div>
      <AccountDeletionInfo />

      <div className="space-y-4">
        <h3 className="text-slate-900 dark:text-white font-black uppercase text-sm tracking-wider">4. Rechtsgrundlage</h3>
        <p>Die Verarbeitung erfolgt auf Basis von Art. 6 Abs. 1 lit. b DSGVO (Vertragserfüllung) sowie Art. 6 Abs. 1 lit. a DSGVO (Einwilligung bei Standortdaten).</p>
      </div>
    </LegalLayout>
  );
}
