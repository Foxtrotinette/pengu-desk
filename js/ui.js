// Petites briques d'interface partagées

export const $ = (s, root = document) => root.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
export const attr = v => esc(JSON.stringify(v));   // valeur sûre dans un onclick="…"
export const plural = (n, w, pl) => n + ' ' + (n > 1 ? (pl || w + 's') : w);
export const size = n => n < 1024 ? n + ' o' : n < 1048576 ? Math.round(n / 1024) + ' Ko' : (n / 1048576).toFixed(1).replace('.', ',') + ' Mo';

let toastTimer;
export function toast(msg, stay) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  if (!stay) toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

/* Fenêtre de saisie générique.
   fields: [{key,label,type:'text'|'url'|'date'|'textarea'|'select'|'file'|'datalist',value,placeholder,required,options,accept,list}]
   Renvoie un objet {key: valeur} (File pour type file) ou null si annulé. */
export function form({title, text = '', fields = [], ok = 'Valider', danger = false}) {
  return new Promise(resolve => {
    const bg = $('#modal'), f = $('#modal-form');
    f.innerHTML = '<h2>' + esc(title) + '</h2>' + (text ? '<p>' + text + '</p>' : '') +
      fields.map((fl, i) => {
        const id = 'fld' + i, req = fl.required ? ' required' : '';
        let input;
        if (fl.type === 'textarea') input = '<textarea id="' + id + '" rows="' + (fl.rows || 4) + '" placeholder="' + esc(fl.placeholder || '') + '"' + req + '>' + esc(fl.value || '') + '</textarea>';
        else if (fl.type === 'select') input = '<select id="' + id + '">' + fl.options.map(([v, l]) => '<option value="' + esc(v) + '"' + (v === fl.value ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>';
        else if (fl.type === 'file') input = '<input id="' + id + '" type="file" accept="' + esc(fl.accept || '') + '"' + req + (fl.multiple ? ' multiple' : '') + '>';
        else input = '<input id="' + id + '" type="' + (fl.type === 'datalist' ? 'text' : fl.type || 'text') + '" value="' + esc(fl.value || '') + '" placeholder="' + esc(fl.placeholder || '') + '"' +
          (fl.list ? ' list="' + id + '-l"' : '') + req + ' autocomplete="off">' +
          (fl.list ? '<datalist id="' + id + '-l">' + fl.list.map(o => '<option value="' + esc(o) + '">').join('') + '</datalist>' : '');
        return '<div class="field"><label for="' + id + '">' + esc(fl.label) + '</label>' + input + (fl.help ? '<div class="help">' + fl.help + '</div>' : '') + '</div>';
      }).join('') +
      '<div class="actions end"><button type="button" class="btn" data-cancel>Annuler</button><button class="btn ' + (danger ? 'danger' : 'primary') + '">' + esc(ok) + '</button></div>';
    const close = v => { bg.classList.remove('open'); bg.onclick = null; f.onsubmit = null; resolve(v); };
    f.onsubmit = e => {
      e.preventDefault();
      const out = {};
      fields.forEach((fl, i) => {
        const el = $('#fld' + i);
        out[fl.key] = fl.type === 'file' ? (fl.multiple ? [...el.files] : el.files[0] || null) : el.value.trim();
      });
      close(out);
    };
    $('[data-cancel]', f).onclick = () => close(null);
    bg.onclick = e => { if (e.target === bg) close(null); };
    f.onkeydown = e => { if (e.key === 'Escape') close(null); };
    bg.classList.add('open');
    const first = f.querySelector('input,textarea,select'); if (first && window.matchMedia('(pointer:fine)').matches) first.focus();
  });
}
export const confirmBox = (title, text, ok = 'Supprimer') => form({title, text, ok, danger: true}).then(r => !!r);
