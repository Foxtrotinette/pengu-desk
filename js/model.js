// Modèle de données de Pengu Desk (universel : lycée, BTS, prépa, DCG, université…)

export const STATE_VERSION = 1;

export const uid = (p = 'x') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad2 = n => String(n).padStart(2, '0');
export const isoDay = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
export const parseDay = s => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const parseDT = s => { const [d, t = '00:00'] = s.split('T'); const [y, m, dd] = d.split('-').map(Number); const [h, mi] = t.split(':').map(Number); return new Date(y, m - 1, dd, h, mi); };
export const isoDT = d => isoDay(d) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
export const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
export const daysUntil = s => Math.round((parseDay(s) - today()) / 86400000);
export const mondayOf = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

export const STATUS = {
  todo:     {label: 'À faire',  w: 0},
  doing:    {label: 'En cours', w: 1 / 3},
  revised:  {label: 'Révisé',   w: 2 / 3},
  mastered: {label: 'Maîtrisé', w: 1}
};
export const STATUS_ORDER = Object.keys(STATUS);

// Niveaux proposés au premier lancement, avec des matières suggérées (modifiables ensuite)
export const LEVELS = {
  lycee:  {label: 'Lycée', subjects: ['Français', 'Mathématiques', 'Histoire-Géographie', 'Anglais', 'Espagnol', 'Physique-Chimie', 'SVT', 'SES', 'Philosophie', 'EMC']},
  bts:    {label: 'BTS / BUT', subjects: []},
  prepa:  {label: 'Classe prépa', subjects: ['Mathématiques', 'Physique', 'Chimie', 'Informatique', 'Français-Philo', 'Anglais']},
  dcg:    {label: 'DCG / DSCG', subjects: ['UE 1 - Fondamentaux du droit', 'UE 2 - Droit des sociétés', 'UE 3 - Droit social', 'UE 4 - Droit fiscal',
            'UE 5 - Économie contemporaine', 'UE 6 - Finance d’entreprise', 'UE 7 - Management', 'UE 8 - Systèmes d’information de gestion',
            'UE 9 - Introduction à la comptabilité', 'UE 10 - Comptabilité approfondie', 'UE 11 - Contrôle de gestion', 'UE 12 - Anglais appliqué aux affaires', 'UE 13 - Relations professionnelles']},
  licence:{label: 'Université (Licence, Master)', subjects: []},
  autre:  {label: 'Autre', subjects: []}
};

export function emptyState() {
  return {
    version: STATE_VERSION,
    onboarded: false,
    profile: {name: '', level: 'autre', school: '', city: {name: 'Caen', lat: 49.18, lon: -0.37}},
    subjects: [],        // {id, name, chapters:[{id,name,status}]}
    resources: [],       // {id, subjectId, chapterId|null, kind:'file'|'link', name, fileId?, url?, size?, type?, added}
    homework: [],        // {id, subject, description, due, done, source:'manual'|connectorId, extId?}
    exams: [],           // {id, subject, title, date}
    events: [],          // emploi du temps : {id, title, start, end, location, teacher, canceled, status, source}
    connectors: [],      // {id, type, name, config:{}, lastSync, lastError}
    settings: {theme: 'auto', eco: false, proxyUrl: '', notifiedDays: {}}
  };
}

// Mise à niveau des anciennes données (quand le format évolue)
export function migrate(s) {
  const base = emptyState();
  if (!s || typeof s !== 'object') return base;
  const out = Object.assign(emptyState(), s);
  out.profile = Object.assign(base.profile, s.profile || {});
  if (!out.profile.city || typeof out.profile.city.lat !== 'number') out.profile.city = emptyState().profile.city;
  out.settings = Object.assign(base.settings, s.settings || {});
  for (const k of ['subjects', 'resources', 'homework', 'exams', 'events', 'connectors']) if (!Array.isArray(out[k])) out[k] = [];
  out.version = STATE_VERSION;
  return out;
}

export function progressOf(chapters) {
  if (!chapters.length) return null;
  return Math.round(100 * chapters.reduce((s, c) => s + STATUS[c.status || 'todo'].w, 0) / chapters.length);
}

// "UE 1 - Fondamentaux du droit" -> {tag:"UE 1", title:"Fondamentaux du droit"}
export function splitName(name) {
  const m = name.match(/^((?:UE|Chapitre|Chap\.?|Ch\.?|Partie|Thème|Module)\s*\d+[a-z]?)\s*[-–—:.]?\s*(.*)$/i);
  return m ? {tag: m[1], title: m[2] || m[1]} : {tag: '', title: name};
}

// Couleur stable d'une matière : une des 10 teintes du thème actif
export function subjectColorIndex(name) {
  let h = 0; for (const c of String(name).toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 10 + 1;
}
