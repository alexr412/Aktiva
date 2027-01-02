export const CURRENT_APP_TUTORIAL_VERSION = 1;

export type TutorialAction = 'filters' | 'create';

export interface TutorialStepConfig {
  route: string;
  targetId: string;
  action?: TutorialAction;
  de: { title: string; description: string; actionLabel?: string };
  en: { title: string; description: string; actionLabel?: string };
}

export const TUTORIAL_STEPS: readonly TutorialStepConfig[] = [
  {
    route: '/',
    targetId: 'header-location',
    de: {
      title: 'Wähle deine Umgebung',
      description: 'Die Stadt oben bestimmt, welche Spots und Aktivitäten du siehst. Tippe auf den Ort, um in einer anderen Stadt zu stöbern.',
    },
    en: {
      title: 'Choose your area',
      description: 'The city at the top determines which spots and activities you see. Tap the location to browse another city.',
    },
  },
  {
    route: '/',
    targetId: 'feed-search',
    de: {
      title: 'Suche nach einem Spot',
      description: 'Suchst du ein Café, einen Basketballplatz oder einen bestimmten Ort? Gib deinen Wunsch ein und stell den Umkreis neben dem Suchfeld ein.',
    },
    en: {
      title: 'Search for a spot',
      description: 'Looking for a café, a basketball court or a specific venue? Enter what you have in mind and set the radius next to the search field.',
    },
  },
  {
    route: '/',
    targetId: 'feed-filter-trigger',
    action: 'filters',
    de: {
      title: 'Passe deinen Feed an',
      description: 'Unter „Filter“ findest du aktive Treffen, Community-Aktivitäten und Favoriten. Mit dem Auge blendest du Kategorien im Feed ein oder aus.',
      actionLabel: 'Filter öffnen',
    },
    en: {
      title: 'Make the feed your own',
      description: 'Open Filters for active meetups, community activities and favorites. Use the eye icon to show or hide categories in your feed.',
      actionLabel: 'Open filters',
    },
  },
  {
    route: '/',
    targetId: 'spot-card-create',
    de: {
      title: 'Plane ein Treffen an einem Spot',
      description: 'Über „Planen“ auf einer Spot-Karte kannst du direkt an diesem Ort ein Treffen planen. Über das Lesezeichen speicherst du den Spot.',
    },
    en: {
      title: 'Plan a meetup at a spot',
      description: 'Use “Plan” on a spot card to plan a meetup there. Tap the heart to save the spot for later.',
    },
  },
  {
    route: '/',
    targetId: 'nav-create',
    action: 'create',
    de: {
      title: 'Starte deine eigene Aktivität',
      description: 'Über das Plus öffnest du das Formular für dein eigenes Treffen. Schau dir an, wie du Ort und Zeit festlegst, und schließe das Formular, um die Tour fortzusetzen.',
      actionLabel: 'Formular öffnen',
    },
    en: {
      title: 'Start your own activity',
      description: 'Use the plus button to open the form for your own meetup. See how to set a place and time, then close the form to continue the tour.',
      actionLabel: 'Open activity form',
    },
  },
  {
    route: '/explore',
    targetId: 'nav-explore',
    de: {
      title: 'Lass dich inspirieren',
      description: 'Unter „Erkunden“ kannst du durch Spots und Aktivitäten stöbern. Speichere, was dich interessiert, oder öffne die Details.',
    },
    en: {
      title: 'Find something to do',
      description: 'Browse spots and activities in Explore. Save what looks interesting or open it to see the details.',
    },
  },
  {
    route: '/map',
    targetId: 'nav-map',
    de: {
      title: 'Entdecke Orte auf der Karte',
      description: 'Auf der Karte siehst du, wo sich Spots und Aktivitäten befinden. Tippe auf eine Markierung, um mehr über den Ort zu erfahren.',
    },
    en: {
      title: 'Discover places on the map',
      description: 'See where spots and activities are located. Tap a pin to learn more about the place.',
    },
  },
  {
    route: '/chat',
    targetId: 'nav-chat',
    de: {
      title: 'Sprich dich im Chat ab',
      description: 'Hier findest du deine Unterhaltungen. Im Gruppenchat einer Aktivität könnt ihr euch zum Treffpunkt und zu den Details abstimmen.',
    },
    en: {
      title: 'Coordinate in chat',
      description: 'Find your conversations here. Use an activity’s group chat to agree on a meeting point and work out the details.',
    },
  },
  {
    route: '/profile',
    targetId: 'nav-profile',
    de: {
      title: 'Finde alles rund um dein Profil',
      description: 'Im Profil findest du deine Aktivitäten und Freunde. Über das Zahnrad kommst du zu deinen Einstellungen.',
    },
    en: {
      title: 'Manage your profile',
      description: 'Find your activities and friends in your profile. Use the gear icon to open settings.',
    },
  },
  {
    route: '/settings/help',
    targetId: 'tour-replay',
    de: {
      title: 'Hier findest du Hilfe',
      description: 'Unter „Einstellungen → Hilfe & Support“ kannst du die Tour jederzeit erneut starten, Fragen nachlesen oder dem Support schreiben.',
    },
    en: {
      title: 'Know where to get help',
      description: 'Open Settings → Help & Support to replay the tour, look up answers or contact support.',
    },
  },
];
