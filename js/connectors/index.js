// Système de connecteurs : chaque école/plateforme est un "connecteur" interchangeable.
// L'élève choisit ceux qui correspondent à son établissement ; on en ajoute de nouveaux sans
// toucher au reste de l'appli (il suffit d'ajouter une entrée ici).
//
// Un connecteur déclare :
//   id, name, description, provides: ['timetable'|'homework'], needsServer, fields (réglages à saisir)
//   sync(config, ctx) -> {events?: [...], homework?: [...]}
//   ctx = {fetchText(url), file?}  (fetchText passe par le serveur relais si nécessaire)

import {parseIcs, looksLikeDeadline, guessTeacher} from '../ics.js';

function icsToResult(text, mode) {
  const items = parseIcs(text);
  const events = [], homework = [];
  for (const it of items) {
    const deadline = mode === 'homework' || (mode === 'auto' && looksLikeDeadline(it));
    if (deadline) {
      homework.push({extId: it.uid, subject: it.categories || guessSubject(it.title), description: cleanDeadlineTitle(it.title) + (it.description ? '\n' + it.description : ''), due: it.end.slice(0, 10) || it.start.slice(0, 10)});
    } else if (!it.allDay) {
      events.push({extId: it.uid, title: it.title, start: it.start, end: it.end, location: it.location,
        teacher: guessTeacher(it.description), canceled: it.status === 'CANCELLED' || /annul/i.test(it.title), status: it.status === 'CANCELLED' ? 'Annulé' : ''});
    }
  }
  return {events, homework};
}
const guessSubject = t => (t.match(/^\s*\[?([^\]:–-]{2,40})[\]:–-]/) || [])[1]?.trim() || 'Cours';
const cleanDeadlineTitle = t => t.replace(/\s*(est à rendre|doit être remis|à rendre|is due)\s*/i, ' ').trim();

export const CONNECTORS = {
  'ical-url': {
    name: 'Emploi du temps par lien (iCal)',
    icon: '🗓️',
    description: 'ADE (la plupart des universités, dont Unicaen), Hyperplanning, Google Agenda, Outlook… Copie le lien « export iCal / .ics » de ton emploi du temps.',
    provides: ['timetable', 'homework'],
    needsServer: 'maybe',   // certains sites autorisent la lecture directe, sinon il faut le serveur relais
    fields: [
      {key: 'url', label: 'Lien iCal (.ics)', type: 'url', placeholder: 'https://…/export.ics', required: true},
      {key: 'mode', label: 'Contenu', type: 'select', options: [['auto', 'Détecter (cours + dates de rendu)'], ['timetable', 'Emploi du temps uniquement'], ['homework', 'Devoirs / échéances uniquement']]}
    ],
    async sync(config, ctx) { return icsToResult(await ctx.fetchText(config.url), config.mode || 'auto'); }
  },
  'ical-file': {
    name: 'Fichier calendrier (.ics)',
    icon: '📄',
    description: 'Importe un fichier .ics téléchargé depuis ton ENT, Moodle ou ton emploi du temps. Fonctionne sans connexion ni serveur.',
    provides: ['timetable', 'homework'],
    needsServer: false,
    fields: [
      {key: 'file', label: 'Fichier .ics', type: 'file', accept: '.ics,text/calendar', required: true},
      {key: 'mode', label: 'Contenu', type: 'select', options: [['auto', 'Détecter (cours + dates de rendu)'], ['timetable', 'Emploi du temps uniquement'], ['homework', 'Devoirs / échéances uniquement']]}
    ],
    async sync(config, ctx) {
      if (!ctx.file) throw new Error('Choisis un fichier .ics pour mettre à jour.');
      return icsToResult(await ctx.file.text(), config.mode || 'auto');
    }
  },
  'moodle': {
    name: 'Moodle (eCampus…)',
    icon: '🎓',
    description: 'Dates de rendu de tes devoirs Moodle (eCampus à l’Université de Caen, et la plupart des facs). Dans Moodle : Calendrier → Exporter le calendrier → copier l’URL, puis colle-la ici.',
    provides: ['homework'],
    needsServer: 'maybe',
    fields: [{key: 'url', label: 'URL d’export du calendrier Moodle', type: 'url', placeholder: 'https://…/calendar/export_execute.php?…', required: true}],
    async sync(config, ctx) { return icsToResult(await ctx.fetchText(config.url), 'homework'); }
  },
  'pronote': {
    name: 'Pronote',
    icon: '🏫',
    description: 'Devoirs et emploi du temps Pronote (collèges, lycées, BTS, prépas, DCG). Nécessite le serveur relais Pengu Desk : bientôt disponible.',
    provides: ['timetable', 'homework'],
    needsServer: true,
    comingSoon: true,
    fields: [],
    async sync() { throw new Error('Le connecteur Pronote arrive avec le serveur relais.'); }
  }
};

// Applique le résultat d'une synchro à l'état : remplace les données de CE connecteur, garde le reste
// (et conserve les cases « fait » déjà cochées).
export function applySync(state, connectorId, result) {
  const now = new Date().toISOString();
  if (result.events) {
    state.events = state.events.filter(e => e.source !== connectorId)
      .concat(result.events.map(e => Object.assign({id: connectorId + ':' + e.extId + ':' + e.start, source: connectorId}, e)));
  }
  if (result.homework) {
    const doneBefore = new Set(state.homework.filter(h => h.source === connectorId && h.done).map(h => h.extId));
    state.homework = state.homework.filter(h => h.source !== connectorId)
      .concat(result.homework.map(h => Object.assign({id: connectorId + ':' + h.extId, source: connectorId, done: doneBefore.has(h.extId)}, h)));
  }
  const c = state.connectors.find(c => c.id === connectorId);
  if (c) { c.lastSync = now; c.lastError = null; c.counts = {events: (result.events || []).length, homework: (result.homework || []).length}; }
  return state;
}
