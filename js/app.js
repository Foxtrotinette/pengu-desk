// Pengu Desk — application universelle (lycée, BTS, prépa, DCG, université…)
// Données stockées sur l'appareil ; connexions aux écoles via des connecteurs interchangeables.

import * as store from './store.js';
import {emptyState, migrate, uid, isoDay, parseDay, parseDT, daysUntil, mondayOf, STATUS, STATUS_ORDER, LEVELS, progressOf, splitName, subjectColorIndex} from './model.js';
import {CONNECTORS, applySync} from './connectors/index.js';
import {$, esc, attr, plural, size, toast, form, confirmBox} from './ui.js';
import {getWeather, searchCity, weatherWidget} from './weather.js';

let S = emptyState();          // état de l'appli
let WX = null, WX_ERR = false; // météo
let SHOW_DONE = false;
const save = () => store.saveStateSoon(S);
const color = name => 'var(--s' + subjectColorIndex(name) + ')';

/* ================= Démarrage ================= */
async function boot() {
  try { S = migrate(await store.loadState()); } catch (e) { S = emptyState(); }
  applyTheme();
  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
  render();
  if (S.onboarded) { loadWeather(); syncAuto(); notifyToday(); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

/* ================= Navigation ================= */
const route = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
export function go(path) { location.hash = '#/' + path; }
window.go = go;

function render() {
  if (!S.onboarded) return renderOnboarding();
  const [page, arg] = route();
  document.querySelectorAll('[data-tab]').forEach(a => a.classList.toggle('on', a.dataset.tab === (page || 'accueil')));
  const v = $('#view');
  if (page === 'matieres') v.innerHTML = viewSubjects();
  else if (page === 'matiere') v.innerHTML = viewSubject(arg);
  else if (page === 'edt') v.innerHTML = viewTimetable(arg);
  else if (page === 'reglages') v.innerHTML = viewSettings();
  else v.innerHTML = viewHome();
  renderSide();
}

/* ================= Accueil ================= */
function viewHome() {
  const soon = S.exams.filter(e => daysUntil(e.date) >= 0 && daysUntil(e.date) <= 14);
  const tomorrow = S.homework.filter(h => daysUntil(h.due) === 1 && !h.done);
  const hello = S.profile.name ? 'Salut ' + esc(S.profile.name) + ' 👋' : 'Pengu Desk';
  const next = nextLesson();
  return '<div class="head"><div><h1>' + hello + '</h1><div class="sub">' + esc(LEVELS[S.profile.level]?.label || '') + (S.profile.school ? ' · ' + esc(S.profile.school) : '') + '</div></div></div>' +
    '<div class="wx-inline">' + weatherWidget(WX, S.profile.city, WX_ERR) + '</div>' +
    (next ? '<div class="alert info">🕘 <div>Prochain cours : <b>' + esc(next.title) + '</b> ' + whenLabel(next) + (next.location ? ' · ' + esc(next.location) : '') + '</div></div>' : '') +
    (soon.length ? '<div class="alert">⏰ <div><b>' + plural(soon.length, 'évaluation') + ' dans les 2 prochaines semaines</b></div></div>' : '') +
    (tomorrow.length ? '<div class="alert">📝 <div><b>' + plural(tomorrow.length, 'devoir') + ' à faire pour demain</b></div></div>' : '') +
    homeworkSection() +
    '<div class="section-head"><div class="section-title">Mes matières</div><button class="btn" onclick="go(\'matieres\')">Tout voir</button></div>' + subjectsGrid(true) +
    examsSection();
}

function nextLesson() {
  const now = new Date();
  return S.events.filter(e => !e.canceled && parseDT(e.start) > now).sort((a, b) => a.start.localeCompare(b.start))[0];
}
function whenLabel(e) {
  const d = parseDT(e.start), n = daysUntil(isoDay(d));
  const hm = d.getHours() + 'h' + String(d.getMinutes()).padStart(2, '0');
  return n === 0 ? 'aujourd’hui à ' + hm : n === 1 ? 'demain à ' + hm : d.toLocaleDateString('fr-FR', {weekday: 'long'}) + ' à ' + hm;
}

/* ---------- Devoirs ---------- */
function dueLabel(s) {
  const n = daysUntil(s);
  if (n === 0) return 'Pour aujourd’hui';
  if (n === 1) return 'Pour demain';
  return 'Pour ' + parseDay(s).toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long'});
}
function homeworkSection() {
  const items = S.homework.filter(h => daysUntil(h.due) >= 0).sort((a, b) => a.due.localeCompare(b.due));
  const todo = items.filter(h => !h.done), done = items.filter(h => h.done);
  const list = SHOW_DONE ? items : todo;
  let html = '<div class="section-head"><div class="section-title">Devoirs à faire</div><button class="btn primary" onclick="app.addHomework()">＋ Ajouter</button></div>';
  if (!list.length) html += '<div class="empty">' + (items.length ? 'Tout est fait, bravo ! 🎉' : 'Aucun devoir. Ajoute-en un, ou branche ton école dans Réglages → Connexions.') + '</div>';
  const groups = {};
  list.forEach(h => (groups[h.due] = groups[h.due] || []).push(h));
  html += Object.keys(groups).sort().map(day => '<div class="day-title' + (daysUntil(day) <= 1 ? ' hot' : '') + '">' + dueLabel(day) + '</div><div class="list">' +
    groups[day].map(h => {
      const src = h.source === 'manual' ? '✏️ ajouté par toi' : '🔗 ' + esc((S.connectors.find(c => c.id === h.source) || {}).name || 'connecteur');
      return '<div class="row hw' + (h.done ? ' done' : '') + '"><input type="checkbox" ' + (h.done ? 'checked ' : '') + 'onclick="app.toggleHw(' + attr(h.id) + ')" aria-label="Fait">' +
        '<div class="main"><div class="row-top"><span class="chip" style="--c:' + color(h.subject) + '">' + esc(h.subject) + '</span><span class="muted small">' + src + '</span>' +
        (h.source === 'manual' ? '<span class="tools"><button class="icon-btn" title="Modifier" onclick="app.editHomework(' + attr(h.id) + ')">✎</button><button class="icon-btn" title="Supprimer" onclick="app.deleteHomework(' + attr(h.id) + ')">🗑</button></span>' : '') +
        '</div><div class="desc">' + esc(h.description) + '</div></div></div>';
    }).join('') + '</div>').join('');
  if (done.length) html += '<button class="btn ghost" onclick="app.toggleShowDone()">' + (SHOW_DONE ? 'Masquer les devoirs faits' : 'Afficher les faits (' + done.length + ')') + '</button>';
  return html;
}
const subjectNames = () => [...new Set(S.subjects.map(s => s.name).concat(S.homework.map(h => h.subject), S.events.map(e => e.title)))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'fr'));

async function homeworkForm(h) {
  return form({title: h ? 'Modifier le devoir' : 'Ajouter un devoir', fields: [
    {key: 'subject', label: 'Matière', type: 'datalist', list: S.subjects.map(s => s.name), value: h?.subject || '', required: true, placeholder: 'Ex. Mathématiques'},
    {key: 'due', label: 'Pour le', type: 'date', value: h?.due || isoDay(new Date(Date.now() + 86400000)), required: true},
    {key: 'description', label: 'Consigne', type: 'textarea', value: h?.description || '', required: true, placeholder: 'Ex. Exercices 3 et 4 page 52'}
  ], ok: h ? 'Enregistrer' : 'Ajouter'});
}

/* ---------- Évaluations (DS, partiels…) ---------- */
function examsSection() {
  const list = S.exams.filter(e => daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  return '<div class="section-head"><div class="section-title">Évaluations à venir</div><button class="btn" onclick="app.addExam()">＋ Ajouter</button></div>' +
    (list.length ? '<div class="grid exams">' + list.map(e => {
      const n = daysUntil(e.date);
      return '<div class="card exam' + (n <= 3 ? ' urgent' : n <= 14 ? ' soon' : '') + '"><div class="when">' + (n === 0 ? 'Aujourd’hui' : n === 1 ? 'Demain' : 'Dans ' + n + ' jours') + '</div>' +
        '<div class="title">' + esc(e.title || 'Évaluation') + ' — ' + esc(e.subject) + '</div><div class="muted small">' + parseDay(e.date).toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long'}) + '</div>' +
        '<div class="tools"><button class="icon-btn" onclick="app.editExam(' + attr(e.id) + ')">✎</button><button class="icon-btn" onclick="app.deleteExam(' + attr(e.id) + ')">🗑</button></div></div>';
    }).join('') + '</div>' : '<div class="empty">Ajoute tes DS, partiels ou examens : tu seras prévenu 2 semaines avant.</div>');
}
const examForm = e => form({title: e ? 'Modifier l’évaluation' : 'Ajouter une évaluation', fields: [
  {key: 'subject', label: 'Matière', type: 'datalist', list: S.subjects.map(s => s.name), value: e?.subject || '', required: true},
  {key: 'date', label: 'Date', type: 'date', value: e?.date || '', required: true},
  {key: 'title', label: 'Nom (facultatif)', value: e?.title || '', placeholder: 'DS 1, Partiel, Bac blanc…'}
], ok: e ? 'Enregistrer' : 'Ajouter'});

/* ================= Matières ================= */
function subjectsGrid(compact) {
  if (!S.subjects.length) return '<div class="empty">Aucune matière. <button class="btn primary" onclick="app.addSubject()">＋ Ajouter une matière</button></div>';
  return '<div class="grid">' + S.subjects.map(s => {
    const p = progressOf(s.chapters), {tag, title} = splitName(s.name);
    const nRes = S.resources.filter(r => r.subjectId === s.id).length;
    return '<div class="card subject" style="--c:' + color(s.name) + '" onclick="go(\'matiere/' + s.id + '\')">' +
      (tag ? '<span class="tag">' + esc(tag) + '</span>' : '') + '<div class="title">' + esc(title) + '</div>' +
      '<div class="muted small">' + plural(s.chapters.length, 'chapitre') + ' · ' + plural(nRes, 'ressource') + (p !== null ? ' · ' + p + ' %' : '') + '</div>' +
      (p !== null ? '<div class="progress"><span style="width:' + p + '%"></span></div>' : '') + '</div>';
  }).join('') + (compact ? '' : '<div class="card add" onclick="app.addSubject()">＋ Ajouter une matière</div>') + '</div>';
}
function viewSubjects() {
  return '<div class="head"><div><h1>Matières</h1><div class="sub">' + plural(S.subjects.length, 'matière') + '</div></div></div>' + subjectsGrid(false);
}
function viewSubject(id) {
  const s = S.subjects.find(x => x.id === id);
  if (!s) { go('matieres'); return ''; }
  const p = progressOf(s.chapters);
  const res = S.resources.filter(r => r.subjectId === s.id);
  return '<div class="crumbs"><a onclick="go(\'matieres\')">Matières</a> ›</div>' +
    '<div class="head"><div><h1>' + esc(s.name) + '</h1><div class="sub">' + plural(s.chapters.length, 'chapitre') + (p !== null ? ' · ' + p + ' % maîtrisé' : '') + '</div></div>' +
    '<div class="actions"><button class="btn" onclick="app.renameSubject(' + attr(s.id) + ')">✎ Renommer</button><button class="btn" onclick="app.deleteSubject(' + attr(s.id) + ')">🗑</button></div></div>' +
    (p !== null ? '<div class="progress big"><span style="width:' + p + '%"></span></div>' : '') +
    '<div class="section-head"><div class="section-title">Chapitres</div><button class="btn" onclick="app.addChapter(' + attr(s.id) + ')">＋ Chapitre</button></div>' +
    // Chaque chapitre est un bloc qui contient SES ressources (repliable)
    (s.chapters.length ? s.chapters.map(c => {
      const mine = res.filter(r => r.chapterId === c.id);
      return '<details class="chapter"' + (CLOSED_CH.has(c.id) ? '' : ' open') + ' ontoggle="app.chapterToggled(' + attr(c.id) + ', this.open)">' +
        '<summary><span class="caret">▸</span><div class="main"><b>' + esc(c.name) + '</b><div class="muted small">' + plural(mine.length, 'ressource') + '</div></div>' +
        '<button class="pill st-' + (c.status || 'todo') + '" onclick="event.preventDefault();app.cycleStatus(' + attr(s.id) + ',' + attr(c.id) + ')" title="Changer le statut">' + STATUS[c.status || 'todo'].label + '</button>' +
        '<span class="tools"><button class="icon-btn" title="Renommer" onclick="event.preventDefault();app.renameChapter(' + attr(s.id) + ',' + attr(c.id) + ')">✎</button>' +
        '<button class="icon-btn" title="Supprimer" onclick="event.preventDefault();app.deleteChapter(' + attr(s.id) + ',' + attr(c.id) + ')">🗑</button></span></summary>' +
        '<div class="chapter-body">' + resourceList(s, mine, 'Aucune ressource dans ce chapitre.') +
        '<div class="actions"><button class="btn primary" onclick="app.addFiles(' + attr(s.id) + ',' + attr(c.id) + ')">＋ Fichiers</button>' +
        '<button class="btn" onclick="app.addLink(' + attr(s.id) + ',' + attr(c.id) + ')">🔗 Lien</button></div></div></details>';
    }).join('') : '<div class="empty">Ajoute les chapitres de ton programme : tu pourras ranger tes cours et fiches dans chacun.</div>') +
    // Ressources qui ne concernent pas un chapitre précis (plan de cours, programme, annales…)
    '<div class="section-head"><div class="section-title">Ressources générales de la matière</div><div class="actions">' +
      '<button class="btn" onclick="app.addFiles(' + attr(s.id) + ',\'\')">＋ Fichiers</button><button class="btn" onclick="app.addLink(' + attr(s.id) + ',\'\')">🔗 Lien</button></div></div>' +
    resourceList(s, res.filter(r => !r.chapterId || !s.chapters.some(c => c.id === r.chapterId)), 'Programme, plan de cours, annales… tout ce qui concerne la matière entière.');
}
const CLOSED_CH = new Set();   // chapitres repliés (le temps de la session)
function resourceList(s, list, emptyText) {
  if (!list.length) return '<div class="empty small">' + emptyText + '</div>';
  return '<div class="list">' + list.map(r =>
    '<div class="row clickable" onclick="app.openResource(' + attr(r.id) + ')"><div class="ico">' + (r.kind === 'link' ? '🔗' : fileIcon(r.name)) + '</div>' +
    '<div class="main"><div class="name">' + esc(r.name) + '</div><div class="muted small">' + (r.kind === 'link' ? esc(r.url.replace(/^https?:\/\//, '').slice(0, 50)) : size(r.size || 0)) + '</div></div>' +
    '<span class="tools">' + (s.chapters.length ? '<button class="icon-btn" title="Déplacer vers un autre chapitre" onclick="event.stopPropagation();app.moveResource(' + attr(r.id) + ')">↪</button>' : '') +
    '<button class="icon-btn" title="Supprimer" onclick="event.stopPropagation();app.deleteResource(' + attr(r.id) + ')">🗑</button></span></div>').join('') + '</div>';
}
const fileIcon = n => /\.pdf$/i.test(n) ? '📕' : /\.(docx?|odt)$/i.test(n) ? '📘' : /\.(pptx?|odp)$/i.test(n) ? '📙' : /\.(xlsx?|ods|csv)$/i.test(n) ? '📗' : /\.(png|jpe?g|gif|webp|heic)$/i.test(n) ? '🖼️' : /\.(mp4|mov|m4v)$/i.test(n) ? '🎬' : '📄';

/* ================= Emploi du temps ================= */
function viewTimetable(arg) {
  const mon = arg ? mondayOf(parseDay(arg)) : mondayOf(new Date().getDay() % 6 === 0 ? new Date(Date.now() + 2 * 86400000) : new Date());
  const end = new Date(mon.getTime() + 7 * 86400000);
  const evs = S.events.filter(e => { const d = parseDT(e.start); return d >= mon && d < end; }).sort((a, b) => a.start.localeCompare(b.start));
  const days = [...Array(evs.some(e => parseDT(e.start).getDay() === 6) ? 6 : 5)].map((_, i) => new Date(mon.getTime() + i * 86400000));
  const prev = isoDay(new Date(mon.getTime() - 7 * 86400000)), next = isoDay(end), todayIso = isoDay(new Date());
  let html = '<div class="head"><div><h1>Emploi du temps</h1><div class="sub">Semaine du ' + mon.toLocaleDateString('fr-FR', {day: 'numeric', month: 'long'}) + '</div></div>' +
    '<div class="actions"><button class="btn" onclick="go(\'edt/' + prev + '\')">‹</button><button class="btn" onclick="go(\'edt\')">Aujourd’hui</button><button class="btn" onclick="go(\'edt/' + next + '\')">›</button></div></div>';
  if (!S.events.length) return html + '<div class="empty">Ton emploi du temps apparaîtra ici quand tu auras branché ton école : <b>Réglages → Connexions</b> (lien iCal de l’ENT/ADE, fichier .ics…).<br><br><button class="btn primary" onclick="go(\'reglages\')">Brancher mon emploi du temps</button></div>';
  html += '<div class="week">' + days.map(d => {
    const iso = isoDay(d), ls = evs.filter(e => e.start.slice(0, 10) === iso);
    return '<div class="wday' + (iso === todayIso ? ' today' : '') + '"><div class="wday-h">' + d.toLocaleDateString('fr-FR', {weekday: 'short'}).replace('.', '') + ' <b>' + d.getDate() + '</b></div>' +
      (ls.length ? ls.map(e => {
        const s = parseDT(e.start), en = parseDT(e.end), hm = x => x.getHours() + 'h' + String(x.getMinutes()).padStart(2, '0');
        return '<div class="lesson' + (e.canceled ? ' canceled' : '') + '" style="--c:' + color(e.title) + '"><div class="s">' + esc(e.title) + '</div><div class="muted small">' + hm(s) + ' – ' + hm(en) +
          (e.location ? ' · ' + esc(e.location) : '') + '</div>' + (e.teacher ? '<div class="muted small">' + esc(e.teacher) + '</div>' : '') + (e.canceled ? '<span class="badge">' + esc(e.status || 'Annulé') + '</span>' : '') + '</div>';
      }).join('') : '<div class="muted small pad">Pas de cours</div>') + '</div>';
  }).join('') + '</div>';
  return html;
}

/* ================= Réglages ================= */
function viewSettings() {
  const th = S.settings.theme;
  const themes = [['auto', 'Automatique'], ['clair', 'Clair'], ['anthracite', 'Anthracite'], ['nuit', 'Bleu nuit'], ['banquise', 'Banquise 🐧']];
  return '<div class="head"><div><h1>Réglages</h1></div></div>' +
    '<div class="section-title">Profil</div><div class="list"><div class="row"><div class="main"><b>' + esc(S.profile.name || 'Élève') + '</b><div class="muted small">' +
      esc(LEVELS[S.profile.level]?.label || '') + (S.profile.school ? ' · ' + esc(S.profile.school) : '') + ' · Météo : ' + esc(S.profile.city.name) + '</div></div><button class="btn" onclick="app.editProfile()">Modifier</button></div></div>' +

    '<div class="section-head"><div class="section-title">Connexions à mon école</div><button class="btn primary" onclick="app.addConnector()">＋ Brancher</button></div>' +
    (S.connectors.length ? '<div class="list">' + S.connectors.map(c => {
      const def = CONNECTORS[c.type] || {};
      return '<div class="row"><div class="ico">' + (def.icon || '🔌') + '</div><div class="main"><b>' + esc(c.name) + '</b><div class="muted small">' + esc(def.name || c.type) + ' · ' +
        (c.lastError ? '<span class="danger">⚠ ' + esc(c.lastError) + '</span>' : c.lastSync ? 'à jour ' + ago(c.lastSync) + (c.counts ? ' (' + plural(c.counts.events, 'cours', 'cours') + ', ' + plural(c.counts.homework, 'devoir') + ')' : '') : 'jamais synchronisé') + '</div></div>' +
        '<button class="btn" onclick="app.syncConnector(' + attr(c.id) + ')">⟳</button><span class="tools"><button class="icon-btn" onclick="app.deleteConnector(' + attr(c.id) + ')">🗑</button></span></div>';
    }).join('') + '</div>' : '<div class="empty">Branche ton emploi du temps et tes devoirs : ADE / ENT (lien iCal), Moodle, fichier .ics… Pronote arrive bientôt.</div>') +

    '<div class="section-title">Apparence</div><div class="themes">' + themes.map(([id, n]) => '<button class="theme-opt' + (th === id ? ' on' : '') + '" onclick="app.setTheme(\'' + id + '\')"><span class="sw sw-' + id + '"></span>' + n + '</button>').join('') + '</div>' +
    '<label class="row toggle"><div class="main"><b>⚡ Mode économie</b><div class="muted small">Coupe toutes les animations (batterie)</div></div><input type="checkbox" ' + (S.settings.eco ? 'checked ' : '') + 'onchange="app.setEco(this.checked)"></label>' +

    '<div class="section-title">Notifications</div><div class="list"><div class="row"><div class="main"><b>Rappels</b><div class="muted small">Devoirs du lendemain et évaluations à 2 semaines, à l’ouverture de l’appli. ' +
      (/iPhone|iPad/.test(navigator.userAgent) ? 'Sur iPhone, il faut d’abord installer l’appli sur l’écran d’accueil.' : '') + '</div></div><button class="btn" onclick="app.enableNotifications()">' +
      (('Notification' in window) && Notification.permission === 'granted' ? 'Activées ✓' : 'Activer') + '</button></div></div>' +

    '<div class="section-title">Sauvegarde</div><div class="list">' +
      '<div class="row"><div class="main"><b>Exporter mes données</b><div class="muted small">Pour les transférer sur un autre appareil (téléphone ↔ ordinateur) ou les garder en sécurité.</div></div><button class="btn" onclick="app.exportData()">Exporter</button></div>' +
      '<div class="row"><div class="main"><b>Restaurer une sauvegarde</b><div class="muted small">Remplace les données de cet appareil.</div></div><button class="btn" onclick="app.importData()">Importer</button></div>' +
      '<div class="row"><div class="main"><b>Espace utilisé</b><div class="muted small" id="storage-info">…</div></div></div></div>' +
    '<div class="muted small center pad">Pengu Desk · tes données restent sur cet appareil.</div>';
}
function ago(iso) {
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  return m < 1 ? 'à l’instant' : m < 60 ? 'il y a ' + m + ' min' : m < 1440 ? 'il y a ' + Math.round(m / 60) + ' h' : 'le ' + new Date(iso).toLocaleDateString('fr-FR');
}

/* ================= Premier lancement ================= */
function renderOnboarding() {
  $('#view').innerHTML = '<div class="onboard"><div class="hero"><img src="icons/icon-192.png" alt="" width="96" height="96"><h1>Bienvenue sur Pengu Desk</h1>' +
    '<p>Ton bureau d’étudiant : cours, devoirs, évaluations et emploi du temps au même endroit. Tout reste sur ton appareil.</p></div>' +
    '<form class="card pad" id="ob"><div class="field"><label>Ton prénom</label><input id="ob-name" required autocomplete="given-name"></div>' +
    '<div class="field"><label>Tu es en…</label><select id="ob-level">' + Object.entries(LEVELS).map(([k, l]) => '<option value="' + k + '">' + l.label + '</option>').join('') + '</select></div>' +
    '<div class="field"><label>Établissement (facultatif)</label><input id="ob-school" placeholder="Ex. Université de Caen, Lycée…"></div>' +
    '<div class="field"><label>Ville pour la météo</label><input id="ob-city" value="Caen"></div>' +
    '<label class="check"><input type="checkbox" id="ob-subjects" checked> Ajouter les matières habituelles de mon niveau</label>' +
    '<button class="btn primary big">C’est parti 🐧</button></form></div>';
  $('#ob').onsubmit = async e => {
    e.preventDefault();
    S.profile.name = $('#ob-name').value.trim();
    S.profile.level = $('#ob-level').value;
    S.profile.school = $('#ob-school').value.trim();
    try { const c = (await searchCity($('#ob-city').value.trim() || 'Caen'))[0]; if (c) S.profile.city = c; } catch (err) {}
    if ($('#ob-subjects').checked) for (const n of LEVELS[S.profile.level].subjects) S.subjects.push({id: uid('s'), name: n, chapters: []});
    S.onboarded = true; save(); store.askPersistence();
    go(''); render(); loadWeather();
  };
}

/* ================= Colonne météo ================= */
async function loadWeather() {
  try { WX = await getWeather(S.profile.city); WX_ERR = false; } catch (e) { WX_ERR = true; }
  render();
}
function renderSide() {
  const s = $('#side');
  if (s) s.innerHTML = S.onboarded && (WX || WX_ERR) ? '<div class="side-title">Météo · ' + esc(S.profile.city.name) + '</div>' + weatherWidget(WX, S.profile.city, WX_ERR).replace('class="wx"', 'class="wx side"') : '';
  if (location.hash.includes('reglages')) store.storageInfo().then(i => { const el = $('#storage-info'); if (el) el.textContent = (i.used != null ? size(i.used) : '?') + (i.persisted ? ' · protégé contre l’effacement automatique' : ''); });
}

/* ================= Connecteurs ================= */
// Lecture d'un lien : directe si le site l'autorise, sinon via le serveur relais (étape 2 du projet)
async function fetchText(url) {
  try { const r = await fetch(url); if (r.ok) return await r.text(); } catch (e) {}
  if (S.settings.proxyUrl) {
    const r = await fetch(S.settings.proxyUrl.replace(/\/$/, '') + '/fetch?url=' + encodeURIComponent(url));
    if (r.ok) return await r.text();
    throw new Error('Le serveur relais n’a pas pu lire ce lien (' + r.status + ')');
  }
  throw new Error('Ce site n’autorise pas la lecture directe. Utilise l’import de fichier .ics en attendant le serveur relais.');
}
async function runSync(c, file) {
  const def = CONNECTORS[c.type];
  try {
    const result = await def.sync(c.config, {fetchText, file});
    applySync(S, c.id, result); save();
    toast('« ' + c.name + ' » à jour ✓'); return true;
  } catch (e) { c.lastError = e.message; save(); toast('⚠ ' + e.message); return false; }
  finally { render(); }
}
async function syncAuto() {
  // relit les connecteurs par lien une fois par heure au plus
  for (const c of S.connectors) if (c.config.url && (!c.lastSync || Date.now() - new Date(c.lastSync) > 3600000)) await runSync(c);
}

/* ================= Notifications (à l'ouverture) ================= */
function notifyToday() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const key = isoDay(new Date());
  if (S.settings.notifiedDays[key]) return;
  const hw = S.homework.filter(h => daysUntil(h.due) === 1 && !h.done);
  const ex = S.exams.filter(e => [14, 7, 3, 1].includes(daysUntil(e.date)));
  if (hw.length) notify('📝 ' + plural(hw.length, 'devoir') + ' pour demain', [...new Set(hw.map(h => h.subject))].join(', '));
  ex.forEach(e => notify('⏰ ' + (e.title || 'Évaluation') + ' de ' + e.subject + ' dans ' + plural(daysUntil(e.date), 'jour'), 'Pense à réviser !'));
  S.settings.notifiedDays = {[key]: true}; save();
}
// Sur iPhone (appli installée), les notifications doivent passer par le service worker
async function notify(title, body) {
  const opts = {body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png'};
  try { const reg = await navigator.serviceWorker?.ready; if (reg) return reg.showNotification(title, opts); } catch (e) {}
  try { new Notification(title, opts); } catch (e) {}
}

/* ================= Thème & animations ================= */
function applyTheme() {
  const c = S.settings.theme;
  const t = c === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'anthracite' : 'clair') : c;
  document.documentElement.dataset.theme = t;
  document.documentElement.classList.toggle('eco', !!S.settings.eco);
  const meta = $('meta[name=theme-color]'); if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--header-solid').trim() || '#2f5bd3';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (S.settings.theme === 'auto') applyTheme(); });
function updatePaused() { document.documentElement.classList.toggle('paused', document.hidden || !document.hasFocus()); }
['blur', 'focus'].forEach(ev => window.addEventListener(ev, updatePaused));
document.addEventListener('visibilitychange', updatePaused);
// Décor Banquise à 15 images/s (économe)
let fx = null;
setInterval(() => {
  const h = document.documentElement;
  if (h.dataset.theme !== 'banquise' || h.classList.contains('eco') || h.classList.contains('paused') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  fx = fx || {a: $('.fx .snow.s1'), b: $('.fx .snow.s2'), au: $('.fx .aurora')};
  const t = performance.now() / 1000, ph = (Math.sin(t * Math.PI * 2 / 36) + 1) / 2;
  fx.a.style.transform = 'translate(' + (-(t * 30 / 22) % 30).toFixed(1) + 'px,' + ((t * 240 / 22) % 240).toFixed(1) + 'px)';
  fx.b.style.transform = 'translate(' + ((t * 40 / 34) % 40).toFixed(1) + 'px,' + ((t * 380 / 34) % 380).toFixed(1) + 'px)';
  fx.au.style.transform = 'translateX(' + (-6 + 12 * ph).toFixed(2) + '%) scaleY(' + (.9 + .2 * ph).toFixed(3) + ')';
}, 1000 / 15);

/* ================= Actions (appelées depuis l'interface) ================= */
const findSubject = id => S.subjects.find(s => s.id === id);
window.app = {
  async addHomework() { const r = await homeworkForm(); if (!r) return; S.homework.push({id: uid('h'), source: 'manual', done: false, ...r}); save(); render(); toast('Devoir ajouté ✓'); },
  async editHomework(id) { const h = S.homework.find(x => x.id === id); const r = await homeworkForm(h); if (!r) return; Object.assign(h, r); save(); render(); },
  async deleteHomework(id) { if (!await confirmBox('Supprimer ce devoir ?', '')) return; S.homework = S.homework.filter(h => h.id !== id); save(); render(); },
  toggleHw(id) { const h = S.homework.find(x => x.id === id); h.done = !h.done; save(); render(); },
  toggleShowDone() { SHOW_DONE = !SHOW_DONE; render(); },

  async addExam() { const r = await examForm(); if (!r) return; S.exams.push({id: uid('e'), ...r}); save(); render(); toast('Évaluation ajoutée : rappel 2 semaines avant ✓'); },
  async editExam(id) { const e = S.exams.find(x => x.id === id); const r = await examForm(e); if (!r) return; Object.assign(e, r); save(); render(); },
  async deleteExam(id) { if (!await confirmBox('Supprimer cette évaluation ?', '')) return; S.exams = S.exams.filter(e => e.id !== id); save(); render(); },

  async addSubject() {
    const r = await form({title: 'Nouvelle matière', fields: [{key: 'name', label: 'Nom', required: true, placeholder: 'Ex. Mathématiques, UE 5 - Économie…'}], ok: 'Créer'});
    if (!r) return; const s = {id: uid('s'), name: r.name, chapters: []}; S.subjects.push(s); save(); go('matiere/' + s.id);
  },
  async renameSubject(id) { const s = findSubject(id); const r = await form({title: 'Renommer la matière', fields: [{key: 'name', label: 'Nom', value: s.name, required: true}], ok: 'Renommer'}); if (!r) return; s.name = r.name; save(); render(); },
  async deleteSubject(id) {
    const s = findSubject(id);
    if (!await confirmBox('Supprimer « ' + s.name + ' » ?', 'Ses chapitres et fichiers seront supprimés de cet appareil.')) return;
    for (const r of S.resources.filter(r => r.subjectId === id && r.fileId)) await store.deleteFile(r.fileId);
    S.resources = S.resources.filter(r => r.subjectId !== id); S.subjects = S.subjects.filter(x => x.id !== id); save(); go('matieres');
  },
  async addChapter(sid) {
    const s = findSubject(sid);
    const r = await form({title: 'Nouveau chapitre', fields: [{key: 'name', label: 'Nom', required: true, value: 'Chapitre ' + (s.chapters.length + 1) + ' - '}], ok: 'Ajouter'});
    if (!r) return; s.chapters.push({id: uid('c'), name: r.name.replace(/\s*-\s*$/, ''), status: 'todo'}); save(); render();
  },
  async renameChapter(sid, cid) { const c = findSubject(sid).chapters.find(x => x.id === cid); const r = await form({title: 'Renommer le chapitre', fields: [{key: 'name', label: 'Nom', value: c.name, required: true}], ok: 'Renommer'}); if (!r) return; c.name = r.name; save(); render(); },
  async deleteChapter(sid, cid) { if (!await confirmBox('Supprimer ce chapitre ?', 'Ses ressources restent dans la matière.')) return; const s = findSubject(sid); s.chapters = s.chapters.filter(c => c.id !== cid); S.resources.forEach(r => { if (r.chapterId === cid) r.chapterId = null; }); save(); render(); },
  cycleStatus(sid, cid) { const c = findSubject(sid).chapters.find(x => x.id === cid); c.status = STATUS_ORDER[(STATUS_ORDER.indexOf(c.status || 'todo') + 1) % 4]; save(); render(); },

  // cid = chapitre où ranger les ressources ('' = ressources générales de la matière)
  async addFiles(sid, cid) {
    const s = findSubject(sid), ch = s.chapters.find(c => c.id === cid);
    const r = await form({title: 'Ajouter des fichiers', text: 'Dans <b>' + esc(ch ? ch.name : 'Ressources générales') + '</b>. Ils sont enregistrés sur cet appareil et consultables hors connexion.',
      fields: [{key: 'files', label: 'Fichiers', type: 'file', multiple: true, required: true}], ok: 'Ajouter'});
    if (!r || !r.files.length) return;
    toast('Enregistrement…', true);
    for (const f of r.files) { const fileId = await store.putFile(f); S.resources.push({id: uid('r'), subjectId: sid, chapterId: ch ? ch.id : null, kind: 'file', name: f.name, fileId, size: f.size, type: f.type, added: new Date().toISOString()}); }
    if (ch) CLOSED_CH.delete(ch.id);
    save(); render(); toast(plural(r.files.length, 'fichier') + ' ajouté' + (r.files.length > 1 ? 's' : '') + ' dans ' + (ch ? ch.name : 'Ressources générales') + ' ✓');
  },
  async addLink(sid, cid) {
    const s = findSubject(sid), ch = s.chapters.find(c => c.id === cid);
    const r = await form({title: 'Ajouter un lien', text: 'Dans <b>' + esc(ch ? ch.name : 'Ressources générales') + '</b>.',
      fields: [{key: 'url', label: 'Adresse', type: 'url', required: true, placeholder: 'https://…'}, {key: 'name', label: 'Nom', required: true, placeholder: 'Ex. Vidéo de révision'}], ok: 'Ajouter'});
    if (!r) return; S.resources.push({id: uid('r'), subjectId: sid, chapterId: ch ? ch.id : null, kind: 'link', name: r.name, url: r.url, added: new Date().toISOString()});
    if (ch) CLOSED_CH.delete(ch.id);
    save(); render();
  },
  async moveResource(id) {
    const res = S.resources.find(x => x.id === id), s = findSubject(res.subjectId);
    const r = await form({title: 'Déplacer « ' + res.name + ' »', fields: [{key: 'chapter', label: 'Vers', type: 'select', value: res.chapterId || '',
      options: s.chapters.map(c => [c.id, c.name]).concat([['', 'Ressources générales de la matière']])}], ok: 'Déplacer'});
    if (!r) return; res.chapterId = r.chapter || null; if (r.chapter) CLOSED_CH.delete(r.chapter); save(); render(); toast('Déplacé ✓');
  },
  chapterToggled(cid, open) { if (open) CLOSED_CH.delete(cid); else CLOSED_CH.add(cid); },
  async openResource(id) {
    const r = S.resources.find(x => x.id === id);
    if (r.kind === 'link') return window.open(r.url, '_blank', 'noopener');
    const f = await store.getFile(r.fileId);
    if (!f) return toast('Fichier introuvable sur cet appareil');
    const url = URL.createObjectURL(f.blob);
    const w = window.open(url, '_blank');
    if (!w) { const a = document.createElement('a'); a.href = url; a.download = f.name; a.click(); }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
  async deleteResource(id) { const r = S.resources.find(x => x.id === id); if (!await confirmBox('Supprimer « ' + r.name + ' » ?', '')) return; if (r.fileId) await store.deleteFile(r.fileId); S.resources = S.resources.filter(x => x.id !== id); save(); render(); },

  async addConnector() {
    const types = Object.entries(CONNECTORS);
    const pick = await form({title: 'Brancher mon école', text: types.map(([, d]) => '<b>' + d.icon + ' ' + esc(d.name) + '</b> — ' + esc(d.description)).join('<br><br>'),
      fields: [{key: 'type', label: 'Type de connexion', type: 'select', value: 'ical-url', options: types.filter(([, d]) => !d.comingSoon).map(([k, d]) => [k, d.icon + ' ' + d.name])}], ok: 'Continuer'});
    if (!pick) return;
    const def = CONNECTORS[pick.type];
    const r = await form({title: def.icon + ' ' + def.name, text: esc(def.description), fields: [{key: 'name', label: 'Nom affiché', value: def.name, required: true}].concat(def.fields), ok: 'Brancher'});
    if (!r) return;
    const c = {id: uid('k'), type: pick.type, name: r.name, config: {}, lastSync: null};
    for (const f of def.fields) if (f.type !== 'file') c.config[f.key] = r[f.key];
    S.connectors.push(c); save();
    await runSync(c, r.file);
  },
  async syncConnector(id) {
    const c = S.connectors.find(x => x.id === id);
    if (c.type === 'ical-file') {
      const r = await form({title: 'Mettre à jour « ' + c.name + ' »', fields: [{key: 'file', label: 'Nouveau fichier .ics', type: 'file', accept: '.ics,text/calendar', required: true}], ok: 'Importer'});
      if (!r) return; return runSync(c, r.file);
    }
    toast('Synchronisation…', true); runSync(c);
  },
  async deleteConnector(id) {
    const c = S.connectors.find(x => x.id === id);
    if (!await confirmBox('Débrancher « ' + c.name + ' » ?', 'Les cours et devoirs venant de cette connexion seront retirés.', 'Débrancher')) return;
    S.connectors = S.connectors.filter(x => x.id !== id); S.events = S.events.filter(e => e.source !== id); S.homework = S.homework.filter(h => h.source !== id); save(); render();
  },

  async editProfile() {
    const r = await form({title: 'Mon profil', fields: [
      {key: 'name', label: 'Prénom', value: S.profile.name},
      {key: 'level', label: 'Niveau', type: 'select', value: S.profile.level, options: Object.entries(LEVELS).map(([k, l]) => [k, l.label])},
      {key: 'school', label: 'Établissement', value: S.profile.school},
      {key: 'city', label: 'Ville pour la météo', value: S.profile.city.name}], ok: 'Enregistrer'});
    if (!r) return;
    Object.assign(S.profile, {name: r.name, level: r.level, school: r.school});
    if (r.city && r.city !== S.profile.city.name) { try { const c = (await searchCity(r.city))[0]; if (c) S.profile.city = c; else toast('Ville introuvable'); } catch (e) {} }
    save(); render(); loadWeather();
  },
  setTheme(t) { S.settings.theme = t; save(); applyTheme(); render(); },
  setEco(on) { S.settings.eco = on; save(); applyTheme(); },
  async enableNotifications() {
    if (!('Notification' in window)) return toast('Notifications non disponibles ici' + (/iPhone|iPad/.test(navigator.userAgent) ? ' : installe d’abord l’appli sur l’écran d’accueil' : ''));
    const p = await Notification.requestPermission(); render();
    toast(p === 'granted' ? 'Rappels activés ✓' : 'Notifications refusées');
  },
  async exportData() {
    const r = await form({title: 'Exporter mes données', text: 'Un fichier de sauvegarde est créé. Ouvre-le sur ton autre appareil avec « Importer ».',
      fields: [{key: 'files', label: 'Inclure les fichiers de cours ?', type: 'select', value: 'yes', options: [['yes', 'Oui (fichier plus gros)'], ['no', 'Non, seulement devoirs, matières, progression…']]}], ok: 'Exporter'});
    if (!r) return;
    await store.flush();
    const blob = await store.exportBackup(S, r.files === 'yes');
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'pengu-desk-sauvegarde-' + isoDay(new Date()) + '.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  },
  async importData() {
    const r = await form({title: 'Restaurer une sauvegarde', text: '⚠ Les données actuelles de cet appareil seront remplacées.', fields: [{key: 'file', label: 'Fichier de sauvegarde', type: 'file', accept: '.json,application/json', required: true}], ok: 'Restaurer', danger: true});
    if (!r || !r.file) return;
    try { S = migrate(await store.importBackup(await r.file.text())); applyTheme(); render(); toast('Sauvegarde restaurée ✓'); } catch (e) { toast('⚠ ' + e.message); }
  }
};

boot();
