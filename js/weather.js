// Météo (Open-Meteo : gratuit, sans compte, utilisable directement depuis l'appli) + pingouin présentateur.

import {esc} from './ui.js';
import {parseDay} from './model.js';

const CACHE_MIN = 20;
let cache = {key: '', at: 0, data: null};

export async function getWeather(city) {
  const key = city.lat.toFixed(2) + ',' + city.lon.toFixed(2);
  if (cache.key === key && Date.now() - cache.at < CACHE_MIN * 60000) return cache.data;
  const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + city.lat + '&longitude=' + city.lon +
    '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=4';
  const r = await fetch(u);
  if (!r.ok) throw new Error('météo indisponible');
  cache = {key, at: Date.now(), data: await r.json()};
  return cache.data;
}

// Recherche de ville (pour que chaque élève ait SA météo)
export async function searchCity(q) {
  const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&language=fr&name=' + encodeURIComponent(q));
  const d = await r.json();
  return (d.results || []).map(c => ({name: c.name, lat: c.latitude, lon: c.longitude, detail: [c.admin1, c.country].filter(Boolean).join(', ')}));
}

export function wmo(c) {
  if (c === 0) return ['☀️', '🌙', 'Ciel dégagé', 'sun'];
  if (c === 1) return ['🌤️', '🌙', 'Plutôt dégagé', 'sun'];
  if (c === 2) return ['⛅', '☁️', 'Éclaircies', 'cloud'];
  if (c === 3) return ['☁️', '☁️', 'Couvert', 'cloud'];
  if (c === 45 || c === 48) return ['🌫️', '🌫️', 'Brouillard', 'fog'];
  if (c >= 51 && c <= 57) return ['🌦️', '🌧️', 'Bruine', 'rain'];
  if (c >= 61 && c <= 67) return ['🌧️', '🌧️', c >= 65 ? 'Forte pluie' : c >= 63 ? 'Pluie' : 'Pluie légère', 'rain'];
  if (c >= 71 && c <= 77) return ['🌨️', '🌨️', 'Neige', 'snow'];
  if (c >= 80 && c <= 82) return ['🌦️', '🌧️', 'Averses', 'rain'];
  if (c === 85 || c === 86) return ['🌨️', '🌨️', 'Averses de neige', 'snow'];
  if (c >= 95) return ['⛈️', '⛈️', 'Orage', 'storm'];
  return ['🌡️', '🌡️', 'Météo', 'cloud'];
}

function says(cur, fam, rain, cityName) {
  const h = new Date().getHours();
  const hello = (h < 12 ? 'Bonjour ' : h < 18 ? 'Bon après-midi ' : 'Bonsoir ') + cityName + ' !';
  const t = cur.temperature_2m;
  let tip;
  if (fam === 'storm') tip = 'Orage en vue : révise bien au chaud ⚡';
  else if (fam === 'snow') tip = 'Enfin un temps de pingouin ! Attention aux glissades ❄️';
  else if (fam === 'rain' || rain >= 60) tip = 'Prends ton parapluie ☂️';
  else if (cur.wind_speed_10m >= 40) tip = 'Ça souffle fort, tiens bien tes fiches ! 🌬️';
  else if (t <= 2) tip = 'Il gèle ! Même moi je sors l’écharpe 🧣';
  else if (t <= 8) tip = 'Frisquet : couvre-toi bien avant d’aller en cours 🧥';
  else if (t >= 26) tip = 'Grosse chaleur : pense à boire en révisant 💧';
  else if (fam === 'sun') tip = cur.is_day ? 'Beau temps : une petite pause dehors entre deux chapitres ? 😎' : 'Nuit étoilée, parfaite pour une dernière fiche 🌙';
  else if (fam === 'fog') tip = 'Brouillard : prudence sur la route 🌫️';
  else tip = 'Temps calme, idéal pour avancer tes révisions 📚';
  return '<b>' + esc(hello) + '</b> ' + tip;
}

export function penguinSvg(cls) {
  return '<svg viewBox="-8 -26 130 178" class="' + cls + '" role="img" aria-label="Pingouin présentateur météo">' +
  '<g class="acc acc-umbrella"><path d="M22 0 L17 104" stroke="#4a4a4a" stroke-width="2.6" stroke-linecap="round"/><path d="M17 104 q-1 7 -7 6" fill="none" stroke="#4a4a4a" stroke-width="2.6" stroke-linecap="round"/>' +
    '<path d="M-6 4 Q22 -38 62 0 Q52 -7 43 1 Q34 -8 26 1 Q17 -8 8 2 Q2 -4 -6 4Z" fill="var(--s5)"/><circle cx="22" cy="-20" r="2" fill="#4a4a4a"/></g>' +
  '<ellipse cx="60" cy="146" rx="40" ry="5" fill="#000" opacity=".16"/>' +
  '<ellipse cx="47" cy="142" rx="11" ry="5" fill="#ffab40"/><ellipse cx="73" cy="142" rx="11" ry="5" fill="#ffab40"/>' +
  '<ellipse cx="60" cy="98" rx="38" ry="44" fill="#16202e"/><ellipse cx="60" cy="106" rx="26" ry="34" fill="#f7fbff"/>' +
  '<ellipse cx="25" cy="100" rx="9" ry="24" transform="rotate(14 25 100)" fill="#101824"/>' +
  '<g class="point"><ellipse cx="98" cy="70" rx="8" ry="24" transform="rotate(-58 98 70)" fill="#101824"/></g>' +
  '<circle cx="60" cy="48" r="29" fill="#16202e"/>' +
  '<circle cx="50" cy="52" r="12.5" fill="#f7fbff"/><circle cx="70" cy="52" r="12.5" fill="#f7fbff"/><ellipse cx="60" cy="61" rx="15" ry="10" fill="#f7fbff"/>' +
  '<circle cx="51" cy="50" r="4.2" fill="#16202e"/><circle cx="69" cy="50" r="4.2" fill="#16202e"/><circle cx="52.4" cy="48.6" r="1.4" fill="#fff"/><circle cx="70.4" cy="48.6" r="1.4" fill="#fff"/>' +
  '<circle cx="44" cy="60" r="3.6" fill="#ff9fb5" opacity=".55"/><circle cx="76" cy="60" r="3.6" fill="#ff9fb5" opacity=".55"/>' +
  '<path d="M53 59 Q60 55 67 59 Q60 68 53 59Z" fill="#ffab40"/>' +
  '<g class="o o-clair"><g class="o-glasses" fill="none" stroke="#3d2f22" stroke-width="2"><circle cx="50" cy="50" r="8"/><circle cx="70" cy="50" r="8"/><path d="M58 50 Q60 48 62 50"/></g>' +
    '<path d="M60 78 L47 71 L47 85 Z M60 78 L73 71 L73 85 Z" fill="#b04a3f"/><circle cx="60" cy="78" r="3.4" fill="#8e3a31"/></g>' +
  '<g class="o o-anthracite"><path d="M32 40 Q34 12 60 12 Q86 12 88 40 Z" fill="#5b5e66"/><rect x="30" y="36" width="60" height="9" rx="4.5" fill="#787b84"/><circle cx="60" cy="10" r="6" fill="#9a9da5"/>' +
    '<path d="M34 76 Q60 88 86 76 L86 84 Q60 96 34 84 Z" fill="#8a8d96"/><path d="M70 84 L74 108 L66 108 L64 88 Z" fill="#7a7d86"/></g>' +
  '<g class="o o-nuit"><path d="M32 38 Q40 16 62 18 Q88 20 100 6 Q96 30 88 38 Z" fill="#3a5fb5"/><path d="M30 38 Q60 30 90 38 L90 44 Q60 36 30 44 Z" fill="#e8eeff"/>' +
    '<circle cx="101" cy="6" r="5.5" fill="#e8eeff"/><path d="M86 92 a8 8 0 1 0 6 12 a6 6 0 1 1 -6 -12z" fill="#ffd86b"/></g>' +
  '<g class="o o-banquise"><path d="M30 44 Q30 14 60 14 Q90 14 90 44 Z" fill="#7a4e2d"/><path d="M28 42 Q60 30 92 42 L92 48 Q60 38 28 48 Z" fill="#f1e4d0"/>' +
    '<path d="M28 44 Q24 62 32 70 Q38 60 36 46 Z M92 44 Q96 62 88 70 Q82 60 84 46 Z" fill="#f1e4d0"/>' +
    '<rect x="40" y="22" width="40" height="10" rx="5" fill="#2a3b4f"/><circle cx="50" cy="27" r="4" fill="#7fe3ff"/><circle cx="70" cy="27" r="4" fill="#7fe3ff"/>' +
    '<path d="M34 77 Q60 90 86 77 L86 86 Q60 98 34 86 Z" fill="#ff9a2e"/><path d="M40 84 L36 110 L44 110 L47 88 Z" fill="#ff8a1a"/></g>' +
  '<g class="acc acc-sunglasses"><path d="M38 46 h44" stroke="#111" stroke-width="2.5"/><rect x="40" y="44" width="17" height="11" rx="5" fill="#111"/><rect x="63" y="44" width="17" height="11" rx="5" fill="#111"/></g>' +
  '<g class="acc acc-snow" fill="#fff" stroke="#9fd4ec" stroke-width=".8"><circle cx="14" cy="30" r="3"/><circle cx="104" cy="40" r="2.5"/><circle cx="20" cy="70" r="2"/><circle cx="108" cy="96" r="3"/></g>' +
  '<g class="acc acc-breath" fill="#cfe6f5" opacity=".75"><circle cx="76" cy="66" r="3"/><circle cx="83" cy="63" r="4"/><circle cx="92" cy="61" r="5"/></g>' +
  '</svg>';
}

export function weatherWidget(wx, city, error) {
  if (!wx) return error ? '<div class="wx"><div class="wx-pengu">' + penguinSvg('w-cloud') + '</div><div class="wx-bubble"><div class="wx-say"><b>Oups !</b> Pas de connexion, je ne vois pas le ciel ☁️</div></div></div>' : '';
  const cur = wx.current, d = wx.daily;
  const [eDay, eNight, label, fam] = wmo(cur.weather_code);
  const cls = ['w-' + (fam === 'sun' && !cur.is_day ? 'clearnight' : fam)];
  if (cur.temperature_2m <= 4) cls.push('w-cold');
  const rain = d.precipitation_probability_max[0];
  const days = [1, 2, 3].map(i => {
    const [e, , l] = wmo(d.weather_code[i]);
    const name = i === 1 ? 'Demain' : parseDay(d.time[i]).toLocaleDateString('fr-FR', {weekday: 'short'}).replace('.', '');
    return '<div class="wx-day" title="' + l + '"><div class="n">' + name + '</div><div class="e">' + e + '</div><div><b>' + Math.round(d.temperature_2m_max[i]) + '°</b> <span class="muted">' +
      Math.round(d.temperature_2m_min[i]) + '°</span></div>' + (d.precipitation_probability_max[i] >= 20 ? '<div class="r">💧 ' + d.precipitation_probability_max[i] + ' %</div>' : '') + '</div>';
  }).join('');
  return '<div class="wx"><div class="wx-pengu" title="Ton pingouin météo — sa tenue change avec le thème">' + penguinSvg(cls.join(' ')) + '</div>' +
    '<div class="wx-bubble"><div class="wx-top"><div class="wx-now"><div class="wx-ico">' + (cur.is_day ? eDay : eNight) + '</div><div>' +
    '<div class="wx-temp">' + Math.round(cur.temperature_2m) + '°C</div><div class="wx-desc"><b>' + label + '</b> à ' + esc(city.name) + ' · ressenti ' + Math.round(cur.apparent_temperature) + '°' +
    ' · ' + Math.round(d.temperature_2m_min[0]) + '° / ' + Math.round(d.temperature_2m_max[0]) + '°' + (rain >= 20 ? ' · 💧 ' + rain + ' %' : '') + '</div></div></div>' +
    '<div class="wx-days">' + days + '</div></div><div class="wx-say">' + says(cur, fam, rain, city.name) + '</div></div></div>';
}
