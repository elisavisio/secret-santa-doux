/**
 * Kind, empathetic reminders & RFC 5545 (.ics) calendar generator
 * for both organizers and participants.
 * Privacy-first: calendar titles never leak who the participant drew.
 */

const MONTHS_FR = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'
];

const DAYS_FR = [
  'dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'
];

export function parseLocalDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d, 10, 0, 0);
}

export function formatFrenchDate(isoDate) {
  const dt = parseLocalDate(isoDate);
  if (!dt) return 'date à confirmer';
  return `${DAYS_FR[dt.getDay()]} ${dt.getDate()} ${MONTHS_FR[dt.getMonth()]} ${dt.getFullYear()}`;
}

export function formatShortFrenchDate(dateObj) {
  if (!dateObj) return '';
  return `${dateObj.getDate()} ${MONTHS_FR[dateObj.getMonth()]}`;
}

export function addDays(dateObj, deltaDays) {
  const copy = new Date(dateObj.getTime());
  copy.setDate(copy.getDate() + deltaDays);
  return copy;
}

export function daysUntil(isoDate) {
  const target = parseLocalDate(isoDate);
  if (!target) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tgt = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  return Math.round((tgt - today) / 86400000);
}

/**
 * Dynamic, warm, zero-guilt message shown to a participant inside their secret page.
 */
export function getParticipantCompanionMessage(eventData) {
  const diff = daysUntil(eventData.d);
  const target = eventData.r;
  const budget = eventData.b ? ` (${eventData.b} max, sans pression)` : '';

  if (diff === null) {
    return {
      badge: 'Rappel doux',
      title: 'Prends ton temps, c’est le plaisir qui compte',
      body: `L’essentiel pour ${target}, ce n’est pas la taille du paquet${budget}, mais la petite pensée qui va avec. Note tes idées tranquillement dès qu’une inspiration passe !`
    };
  }

  if (diff > 14) {
    return {
      badge: `Dans ${diff} jours`,
      title: 'Tu as largement le temps — respire !',
      body: `Pas besoin de te presser aujourd’hui. Garde simplement ${target} dans un petit coin de ta tête${budget} : les meilleures idées arrivent souvent au détour d’une balade ou d’un café.`
    };
  }

  if (diff >= 8) {
    return {
      badge: `Dans ${diff} jours`,
      title: 'Le moment idéal pour laisser germer une idée',
      body: `Il reste encore ${diff} jours avant l’échange. Un petit quelque chose qui correspond à ${target}${budget} — gourmandise, livre de poche, objet cosy ou fait-maison — fera toujours son effet.`
    };
  }

  if (diff >= 3) {
    return {
      badge: `Plus que ${diff} jours`,
      title: 'Dernière semaine — zéro stress !',
      body: `Pas de panique si tu n’as pas encore trouvé : les attentions simples sont souvent les plus appréciées. Un petit mot manuscrit glissé avec le cadeau pour ${target} change tout.`
    };
  }

  if (diff === 2 || diff === 1) {
    const label = diff === 1 ? 'Demain !' : 'Dans 2 jours';
    return {
      badge: label,
      title: 'Petite touche finale avant la rencontre',
      body: `Il ne reste plus qu’à glisser ton cadeau pour ${target} dans un joli papier (ou un tote bag réutilisable !) avec un mot bienveillant. Merci de jouer le jeu !`
    };
  }

  if (diff === 0) {
    return {
      badge: 'C’est aujourd’hui !',
      title: 'Joyeux Secret Santa !',
      body: `Le grand moment est arrivé : profite bien de l’échange et du sourire de ${target} en découvrant ton attention. Merci pour ta bienveillance !`
    };
  }

  return {
    badge: 'Échange passé',
    title: 'Merci d’avoir partagé ce joli moment',
    body: `L’événement est passé ! Si tu souhaites faire place nette sur ton appareil, tu peux effacer ton carnet privé en un clic depuis la rubrique Confidentialité & RGPD.`
  };
}

/**
 * Organizer gentle reminder timeline with 3 warm tones.
 */
export function buildOrganizerReminders({ title, date, budget, note }, tone = 'warm') {
  const eventTitle = title || 'notre Secret Santa';
  const dateLabel = formatFrenchDate(date);
  const budgetLine = budget ? `Budget indicatif : ${budget} (plafond doux, zéro obligation de l’atteindre !).` : 'Pas de budget imposé, seule la petite attention compte.';
  const targetDate = parseLocalDate(date);
  const today = new Date();
  const remaining = daysUntil(date);

  const milestones = [
    {
      id: 'launch',
      offset: null,
      whenLabel: 'Lancement',
      dateHint: 'Aujourd’hui',
      recommended: remaining === null || remaining > 16,
      title: 'Mot d’accueil & règles bienveillantes',
      texts: {
        warm: `Coucou tout le monde !\n\nNotre ${eventTitle} est officiellement lancé pour le ${dateLabel}. Chacun va recevoir son enveloppe secrète personnelle en message privé (zéro compte à créer, tout reste privé).\n\n${budgetLine}${note ? `\nPetit mot : ${note}` : ''}\n\nL’idée, c’est vraiment de se faire plaisir sans pression ni prise de tête. Belle inspiration à chacun !`,
        playful: `Ho ho ho (mais version tranquille) !\n\nC’est parti pour ${eventTitle} le ${dateLabel} ! Vos enveloppes secrètes arrivent en privé — promis, même moi je ne sais pas qui a tiré qui.\n\n${budgetLine} Fait-maison, gourmandise ou petite trouvaille : tout ce qui fait sourire est bienvenu !`,
        short: `Hello ! ${eventTitle} est lancé pour le ${dateLabel}. Je vous envoie vos liens secrets en privé. ${budgetLine} Zéro pression, juste le plaisir d’offrir !`
      }
    },
    {
      id: 'j14',
      offset: -14,
      whenLabel: 'À J-14',
      dateHint: targetDate ? formatShortFrenchDate(addDays(targetDate, -14)) : '2 semaines avant',
      recommended: remaining !== null && remaining <= 16 && remaining > 9,
      title: 'Mi-parcours : l’inspiration en douceur',
      texts: {
        warm: `Petit coucou tout doux à deux semaines de ${eventTitle} (${dateLabel}) !\n\nRien ne presse encore, c’est juste un petit rappel sympa si vous avez envie de commencer à flâner. Pensez à rouvrir votre lien secret si vous voulez relire l’indice cadeau de votre personne.\n\nRappel bienveillant : ${budgetLine} Les petites attentions sincères valent tout l’or du monde.`,
        playful: `Pssst… plus que 2 semaines avant ${eventTitle} (${dateLabel}) !\n\nPas d’alerte rouge, juste un petit clin d’œil pour vos neurones créatifs. Si vous avez égaré votre lien secret, faites-moi signe en privé, je vous le renvoie avec le sourire !`,
        short: `Coucou ! Petit rappel doux : ${eventTitle} a lieu dans 2 semaines (${dateLabel}). Si besoin de votre lien secret, dites-le-moi en privé !`
      }
    },
    {
      id: 'j7',
      offset: -7,
      whenLabel: 'À J-7',
      dateHint: targetDate ? formatShortFrenchDate(addDays(targetDate, -7)) : '1 semaine avant',
      recommended: remaining !== null && remaining <= 9 && remaining > 3,
      title: 'Une semaine avant : pas de panique !',
      texts: {
        warm: `Plus qu’une petite semaine avant ${eventTitle} (${dateLabel}) !\n\nSi vous êtes déjà prêt, bravo ! Et si vous cherchez encore, aucune panique : une bonne gourmandise, un joli carnet, une plante, un livre ou une attention maison accompagnée d’un mot gentil font toujours énormément plaisir.\n\nOn a hâte de partager ce moment ensemble !`,
        playful: `J-7 avant ${eventTitle} (${dateLabel}) !\n\nTeam « cadeau emballé depuis novembre » ou team « inspiration de dernière minute », on vous aime pareil ! Rappel utile : ${budgetLine} Et un petit mot glissé dedans fait toujours mouche.`,
        short: `Plus qu’une semaine avant ${eventTitle} (${dateLabel}) ! Pas de stress si vous cherchez encore, les petites attentions simples font toujours plaisir.`
      }
    },
    {
      id: 'j2',
      offset: -2,
      whenLabel: 'À J-2',
      dateHint: targetDate ? formatShortFrenchDate(addDays(targetDate, -2)) : '2 jours avant',
      recommended: remaining !== null && remaining <= 3 && remaining > 0,
      title: 'Dernière ligne droite : emballage & mot doux',
      texts: {
        warm: `On approche tout doucement de ${eventTitle} (${dateLabel}) !\n\nPensez à noter le prénom de votre destinataire sur le paquet (ou sur une petite étiquette) pour qu’on s’y retrouve le jour J, tout en gardant votre identité secrète jusqu’à l’ouverture.\n\nTrès belle fin de semaine à tous !`,
        playful: `Dans 2 dodos, c’est ${eventTitle} (${dateLabel}) !\n\nMission secrète finale : glisser votre trouvaille dans du papier, un foulard ou un joli sac avec le prénom du destinataire dessus. Suspense garanti !`,
        short: `J-2 avant ${eventTitle} (${dateLabel}) ! Pensez à inscrire le prénom du destinataire sur votre paquet (sans signer votre nom). À très vite !`
      }
    },
    {
      id: 'day0',
      offset: 0,
      whenLabel: 'Jour J',
      dateHint: targetDate ? formatShortFrenchDate(targetDate) : 'Le jour J',
      recommended: remaining !== null && remaining <= 0,
      title: 'Le grand jour de l’échange !',
      texts: {
        warm: `C’est le grand jour pour ${eventTitle} !\n\nMerci à chacun d’avoir joué le jeu avec autant de gentillesse. N’oubliez pas votre petit paquet, et surtout votre bonne humeur — on va passer un super moment ensemble !`,
        playful: `Jour J ! ${eventTitle}, c’est aujourd’hui !\n\nPréparez vos meilleurs sourires de poker face jusqu’à la révélation. Merci à toute l’équipe de rendre ce moment si chouette !`,
        short: `C’est aujourd’hui ${eventTitle} ! N’oubliez pas votre paquet — hâte de partager ce moment avec vous !`
      }
    }
  ];

  return milestones.map((m) => {
    let scheduledDate = null;
    if (m.offset !== null && targetDate) {
      const candidate = addDays(targetDate, m.offset);
      if (candidate >= new Date(today.getFullYear(), today.getMonth(), today.getDate()) || m.offset === 0) {
        scheduledDate = candidate;
      } else {
        scheduledDate = candidate;
      }
    }
    return {
      ...m,
      scheduledDate,
      text: m.texts[tone] || m.texts.warm
    };
  });
}

/* ==========================================================================
   RFC 5545 (.ics) Calendar Export
   ========================================================================== */

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatIcsDate(dateObj) {
  return `${dateObj.getFullYear()}${pad2(dateObj.getMonth() + 1)}${pad2(dateObj.getDate())}`;
}

function formatIcsUtcStamp(dateObj) {
  return (
    `${dateObj.getUTCFullYear()}${pad2(dateObj.getUTCMonth() + 1)}${pad2(dateObj.getUTCDate())}` +
    `T${pad2(dateObj.getUTCHours())}${pad2(dateObj.getUTCMinutes())}${pad2(dateObj.getUTCSeconds())}Z`
  );
}

function escapeIcsText(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function buildIcsDocument(events) {
  const stamp = formatIcsUtcStamp(new Date());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Secret Santa Doux//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH'
  ];

  events.forEach((ev, idx) => {
    const startStr = formatIcsDate(ev.date);
    const endStr = formatIcsDate(addDays(ev.date, 1));
    lines.push(
      'BEGIN:VEVENT',
      `UID:secret-santa-${idx}-${startStr}-${Math.random().toString(36).slice(2, 8)}@local`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${startStr}`,
      `DTEND;VALUE=DATE:${endStr}`,
      `SUMMARY:${escapeIcsText(ev.summary)}`,
      `DESCRIPTION:${escapeIcsText(ev.description)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(ev.summary)}`,
      'TRIGGER:PT9H',
      'END:VALARM',
      'END:VEVENT'
    );
  });

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export function downloadIcsFile(filename, icsContent) {
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Privacy-safe .ics for a participant (never puts the drawn person's name in calendar titles).
 */
export function exportParticipantRemindersIcs(eventData) {
  const targetDate = parseLocalDate(eventData.d) || addDays(new Date(), 14);
  const today = new Date();
  const todayFloor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const title = eventData.e || 'Secret Santa';
  const budgetNote = eventData.b ? `Budget indicatif : ${eventData.b} (sans pression !). ` : '';

  const candidates = [
    {
      date: addDays(targetDate, -14),
      summary: `Rappel doux — ${title} dans 2 semaines`,
      description: `Tu as encore largement le temps ! ${budgetNote}Rouvre ton lien secret si tu veux revoir l’indice cadeau. (Nom masqué ici pour garder le secret !)`
    },
    {
      date: addDays(targetDate, -7),
      summary: `Petit coucou — ${title} dans 1 semaine`,
      description: `Plus qu’une semaine, zéro panique ! ${budgetNote}Une petite attention sincère, gourmande ou fait-maison fait toujours très plaisir.`
    },
    {
      date: addDays(targetDate, -2),
      summary: `Touche finale — ${title} dans 2 jours`,
      description: `Pense à emballer ton attention et à glisser un petit mot bienveillant (avec le prénom du destinataire sur le paquet, sans signer).`
    },
    {
      date: targetDate,
      summary: `Jour J : ${title}`,
      description: `C’est le jour de l’échange ${title} ! Profite bien de ce joli moment.`
    }
  ];

  // Keep upcoming reminders + always keep Day 0
  const events = candidates.filter((ev, idx) => idx === candidates.length - 1 || ev.date >= todayFloor);
  const ics = buildIcsDocument(events);
  downloadIcsFile('rappels-bienveillants-secret-santa.ics', ics);
}

/**
 * Organizer .ics with gentle milestones to nudge the group.
 */
export function exportOrganizerRemindersIcs(eventMeta) {
  const targetDate = parseLocalDate(eventMeta.date) || addDays(new Date(), 14);
  const today = new Date();
  const todayFloor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const title = eventMeta.title || 'Secret Santa';

  const candidates = [
    {
      date: addDays(targetDate, -14),
      summary: `Organisateur : envoyer le rappel doux J-14 (${title})`,
      description: `Petite relance bienveillante de mi-parcours à copier depuis ton app Secret Santa.`
    },
    {
      date: addDays(targetDate, -7),
      summary: `Organisateur : envoyer le rappel J-7 (${title})`,
      description: `Un petit message rassurant à une semaine de l’échange pour rappeler que les petites attentions suffisent.`
    },
    {
      date: addDays(targetDate, -2),
      summary: `Organisateur : petit mot J-2 (${title})`,
      description: `Dernière ligne droite pour l’emballage et les étiquettes prénoms !`
    },
    {
      date: targetDate,
      summary: `Jour J : ${title}`,
      description: `Bon échange Secret Santa à tout le groupe !`
    }
  ];

  const events = candidates.filter((ev, idx) => idx === candidates.length - 1 || ev.date >= todayFloor);
  const ics = buildIcsDocument(events);
  downloadIcsFile('agenda-organisateur-secret-santa.ics', ics);
}

/**
 * Builds a privacy-safe Google Calendar creation URL for Day J.
 */
export function buildGoogleCalendarUrl(eventData) {
  const targetDate = parseLocalDate(eventData.d) || addDays(new Date(), 14);
  const start = formatIcsDate(targetDate);
  const end = formatIcsDate(addDays(targetDate, 1));
  const title = eventData.e || 'Secret Santa';
  const details =
    `Jour J pour ${title} ! ` +
    (eventData.b ? `Budget indicatif : ${eventData.b}. ` : '') +
    `Le nom de ton destinataire reste secret dans ton enveloppe personnelle.`;

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Jour J : ${title}`,
    dates: `${start}/${end}`,
    details
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
