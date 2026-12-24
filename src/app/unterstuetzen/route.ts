export const dynamic = 'force-static';

const profilePath = /^\/[\w.-]+\/?$/;

// Set ACTIVA_SUPPORT_<KEY>_URL to an Activa-owned page before rebuilding.
const sections = [
  {
    heading: 'Einmalig unterstützen',
    providers: [
      { key: 'PAYPAL', name: 'PayPal.Me', hosts: ['paypal.me', 'www.paypal.me'], path: /^\/(?!aktiva\/?$)[a-z0-9]{1,20}\/?$/i },
      { key: 'KOFI', name: 'Ko-fi', hosts: ['ko-fi.com', 'www.ko-fi.com'], path: profilePath },
      { key: 'BUY_ME_A_COFFEE', name: 'Buy Me a Coffee', hosts: ['buymeacoffee.com', 'www.buymeacoffee.com'], path: profilePath },
      { key: 'TIPEEE', name: 'Tipeee', hosts: ['tipeee.com', 'www.tipeee.com', 'de.tipeee.com', 'en.tipeee.com', 'fr.tipeee.com'], path: profilePath },
      { key: 'STRIPE', name: 'Stripe', hosts: ['buy.stripe.com'], path: /^\/[a-z0-9]+\/?$/i },
    ],
  },
  {
    heading: 'Kampagnen',
    providers: [
      { key: 'GOFUNDME', name: 'GoFundMe', hosts: ['gofundme.com', 'www.gofundme.com'], path: /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?f\/[\w-]+\/?$/i },
      { key: 'STARTNEXT', name: 'Startnext', hosts: ['startnext.com', 'www.startnext.com'], path: profilePath },
      { key: 'KICKSTARTER', name: 'Kickstarter', hosts: ['kickstarter.com', 'www.kickstarter.com'], path: /^\/projects\/[\w-]+\/[\w-]+\/?$/ },
      { key: 'INDIEGOGO', name: 'Indiegogo', hosts: ['indiegogo.com', 'www.indiegogo.com'], path: /^\/projects\/[\w-]+(?:\/[\w-]+)?\/?$/ },
    ],
  },
  {
    heading: 'Regelmäßig unterstützen',
    providers: [
      { key: 'LIBERAPAY', name: 'Liberapay', hosts: ['liberapay.com', 'en.liberapay.com', 'de.liberapay.com'], path: profilePath },
      { key: 'PATREON', name: 'Patreon', hosts: ['patreon.com', 'www.patreon.com'], path: /^\/(?:c\/)?[\w.-]+\/?$/ },
      { key: 'STEADY', name: 'Steady', hosts: ['steady.page', 'www.steady.page', 'steadyhq.com', 'www.steadyhq.com'], path: /^\/(?:[a-z]{2}\/)?[\w.-]+\/?$/i },
    ],
  },
];

type Provider = typeof sections[number]['providers'][number];

function getProviderLink({ key, hosts, path }: Provider): string | undefined {
  const configured = process.env[`ACTIVA_SUPPORT_${key}_URL`]?.trim();
  if (!configured) return;

  try {
    const url = new URL(configured);
    if (url.protocol !== 'https:' || !hosts.includes(url.hostname) || url.username || url.password || url.port || !path.test(url.pathname)) {
      return;
    }
    return url.origin + url.pathname;
  } catch {
    return;
  }
}

export function GET() {
  const providerSections = sections.map(({ heading, providers }) => {
    const links = providers.flatMap(provider => {
      const href = getProviderLink(provider);
      return href ? [`<li><a class="provider" href="${href}" rel="noreferrer">${provider.name}<span aria-hidden="true">↗</span></a></li>`] : [];
    });
    return links.length ? `<section class="group"><h2>${heading}</h2><ul>${links.join('')}</ul></section>` : '';
  }).join('');

  return new Response(`<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="Unterstütze den Betrieb und die Weiterentwicklung von Activa mit einem freiwilligen Beitrag.">
  <meta name="theme-color" content="#141126">
  <title>Activa unterstützen</title>
  <link rel="icon" href="/favicon.ico">
  <link rel="stylesheet" href="/activa-support.css">
</head>
<body>
  <div class="shell">
    <header><a class="brand" href="/"><img src="/icon-192.png" width="36" height="36" alt="">Activa</a></header>
    <main>
      <div class="intro">
        <h1>Activa <span>unterstützen</span></h1>
        <p>Mit einem freiwilligen Beitrag hilfst du uns, Activa zu betreiben, weiterzuentwickeln und in deiner Stadt bekannter zu machen.</p>
      </div>
      <div class="options">
        ${providerSections || `<section class="group empty"><h2>Unterstützung kommt bald</h2><p>Wir richten gerade die Zahlungswege ein. Bei Fragen kannst du uns gerne schreiben.</p><a class="provider" href="mailto:activa.app.mail@gmail.com">Kontakt aufnehmen <span aria-hidden="true">↗</span></a></section>`}
        ${providerSections ? '<p class="note">Dein Beitrag ist freiwillig. Die Zahlung läuft über den von dir gewählten Anbieter. Der Funktionsumfang von Activa ist unabhängig von deinem Beitrag.</p>' : ''}
      </div>
    </main>
    <footer><a href="/imprint">Impressum</a><a href="/privacy">Datenschutz</a></footer>
  </div>
</body>
</html>`, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
