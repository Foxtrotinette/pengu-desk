// Lecture des calendriers iCal (.ics) : format standard utilisé par ADE (universités), Moodle,
// Hyperplanning, Google Agenda, Outlook… C'est ce qui rend Pengu Desk compatible avec presque
// toutes les écoles sans connecteur spécifique.

const pad2 = n => String(n).padStart(2, '0');
const localIso = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());

// Dépliage des lignes (une ligne longue peut continuer sur la suivante, commençant par un espace)
export function unfold(text) {
  return String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '');
}

export function unescapeText(v) {
  return String(v).replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').trim();
}

// "20261124T081500Z" (UTC), "20261124T081500" (heure locale / TZID), "20261124" (journée)
export function parseIcsDate(value, params = {}) {
  const v = String(value).trim();
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, , z] = m;
  if (h === undefined || params.VALUE === 'DATE') return {date: `${y}-${mo}-${d}`, allDay: true};
  if (z) return {date: localIso(new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi))), allDay: false};
  // Heure "flottante" ou avec TZID : on la considère dans le fuseau de l'appareil (cas général : même pays)
  return {date: `${y}-${mo}-${d}T${h}:${mi}`, allDay: false};
}

function parseLine(line) {
  const idx = line.indexOf(':');
  if (idx < 0) return null;
  const left = line.slice(0, idx), value = line.slice(idx + 1);
  const [name, ...rawParams] = left.split(';');
  const params = {};
  for (const p of rawParams) { const [k, val = ''] = p.split('='); params[k.toUpperCase()] = val.replace(/^"|"$/g, ''); }
  return {name: name.toUpperCase(), params, value};
}

// Renvoie [{uid, kind:'event'|'todo', title, start, end, allDay, location, description, status}]
export function parseIcs(text) {
  const lines = unfold(text).split('\n');
  const items = [];
  let cur = null;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line) continue;
    if (/^BEGIN:(VEVENT|VTODO)$/i.test(line)) { cur = {kind: /VTODO/i.test(line) ? 'todo' : 'event'}; continue; }
    if (/^END:(VEVENT|VTODO)$/i.test(line)) { if (cur && (cur.start || cur.due)) items.push(finish(cur)); cur = null; continue; }
    if (!cur) continue;
    const p = parseLine(line);
    if (!p) continue;
    switch (p.name) {
      case 'UID': cur.uid = p.value.trim(); break;
      case 'SUMMARY': cur.title = unescapeText(p.value); break;
      case 'LOCATION': cur.location = unescapeText(p.value); break;
      case 'DESCRIPTION': cur.description = unescapeText(p.value); break;
      case 'STATUS': cur.status = p.value.trim().toUpperCase(); break;
      case 'CATEGORIES': cur.categories = unescapeText(p.value); break;
      case 'DTSTART': cur.start = parseIcsDate(p.value, p.params); break;
      case 'DTEND': cur.end = parseIcsDate(p.value, p.params); break;
      case 'DUE': cur.due = parseIcsDate(p.value, p.params); break;
    }
  }
  return items;
}

function finish(c) {
  const start = c.start || c.due;
  return {
    uid: c.uid || (start.date + '|' + (c.title || '')),
    kind: c.kind,
    title: c.title || '(sans titre)',
    start: start.date,
    end: (c.end || c.due || start).date,
    allDay: start.allDay,
    location: c.location || '',
    description: c.description || '',
    status: c.status || '',
    categories: c.categories || ''
  };
}

// Moodle exporte les dates de rendu comme des événements : on les reconnaît pour les classer en "devoirs"
export function looksLikeDeadline(item) {
  if (item.kind === 'todo') return true;
  const t = (item.title + ' ' + item.categories + ' ' + item.description).toLowerCase();
  return /(à rendre|a rendre|date limite|échéance|echeance|\bdue\b|devoir|assignment|remise|ouverture du devoir|ferme)/.test(t) &&
    (!item.end || item.end === item.start || item.allDay);
}

// ADE met souvent l'enseignant et le groupe dans la description : on en tire l'enseignant si possible
export function guessTeacher(description) {
  const lines = String(description).split('\n').map(s => s.trim()).filter(Boolean)
    .filter(s => !/^\(|export|modifi|^\d/i.test(s));
  const t = lines.find(s => /^[A-ZÀ-Ý][A-ZÀ-Ý' -]+(\s+[A-ZÀ-Ý][a-zà-ÿ.]+)?$/.test(s) && s.length < 40);
  return t || '';
}
