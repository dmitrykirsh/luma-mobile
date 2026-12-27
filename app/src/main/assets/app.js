'use strict';
/* Luma для телефона: главная, каталог, поиск, «Моё», страница фильма. Плеер — в player.js. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const NATIVE = typeof Native !== 'undefined' ? Native : null;
// Доступ к сохранённому входу разрешён только основной странице Luma, не вложенным плеерам.
let aoSecretCache='', aoSecretSeq=0; const aoSecretPending=new Map();
function aoSecretCall(action,value=''){return new Promise(resolve=>{if(!window.LumaAnimeOnSecret)return resolve(null);const id=++aoSecretSeq,timer=setTimeout(()=>{aoSecretPending.delete(id);resolve(null);},5000);aoSecretPending.set(id,v=>{clearTimeout(timer);resolve(v);});window.LumaAnimeOnSecret.postMessage(JSON.stringify({id,action,value}));});}
if(window.LumaAnimeOnSecret)window.LumaAnimeOnSecret.onmessage=e=>{try{const m=JSON.parse(e.data),cb=aoSecretPending.get(m.id);if(cb){aoSecretPending.delete(m.id);cb(m.value);}}catch{}};
async function aoRefreshSecret(force=false){const value=await aoSecretCall('get');if(typeof value==='string'){let c=0,n=0;try{c=JSON.parse(aoSecretCache).updatedAt||0;}catch{}try{n=JSON.parse(value).updatedAt||0;}catch{}if(force||n>=c)aoSecretCache=value;}return aoSecretCache;}
function aoAdoptSecret(value){let next,cur;try{next=JSON.parse(value);cur=JSON.parse(aoSecretCache||'{}');}catch{return;}if(!Number.isSafeInteger(next.updatedAt)||next.updatedAt<=Number(cur.updatedAt||0))return;aoSecretCache=value;aoSecretCall('adopt',value).then(ok=>aoRefreshSecret(ok!==true));}
setTimeout(()=>aoRefreshSecret().then(()=>{if(typeof syServe==='function')syServe();}),0);

const ICONS = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  grid: '<rect x="3" y="3" width="7.500" height="7.500" rx="2"/><rect x="13.500" y="3" width="7.500" height="7.500" rx="2"/><rect x="3" y="13.500" width="7.500" height="7.500" rx="2"/><rect x="13.500" y="13.500" width="7.500" height="7.500" rx="2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.500-3.500"/>',
  film: '<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M8 4v16m8-16v16M4 9h4m-4 6h4m8-6h4m-4 6h4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.500-6 8-6s7 2 8 6"/>',
  heart: '<path d="M12 20s-7-4.400-9-9.200C1.800 7.400 4 4 7.300 4c1.900 0 3.400 1 4.700 2.800C13.300 5 14.800 4 16.700 4 20 4 22.200 7.400 21 10.800 19 15.600 12 20 12 20z"/>',
  play: '<path d="M7 4.500v15l13-7.500z"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 6-2 7-2 9h16c0-2-2-3-2-9M10 20h4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3M14 9l2 2"/>',
  sync: '<path d="M4 12a8 8 0 0 1 13.700-5.600L20 8.500M20 4v4.500h-4.500M20 12a8 8 0 0 1-13.700 5.600L4 15.500M4 20v-4.500h4.500"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.500-5.800M20 4v5h-5"/>',
  restart: '<path d="M4 12a8 8 0 1 1 2.500 5.800M4 20v-5h5"/>',
  tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3"/>',
  magnet: '<path d="M6 3v8a6 6 0 0 0 12 0V3"/><path d="M9.5 3v8a2.5 2.5 0 0 0 5 0V3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'
};
const ico = (n, cls = '') => `<svg viewBox="0 0 24 24" class="${cls}">${ICONS[n]}</svg>`;
const TYPES = { 1: 'Фильм', 2: 'Мультфильм', 3: 'Сериал', 4: 'ТВ-шоу', 5: 'Мультсериал', 6: 'Аниме-фильм', 7: 'Аниме-сериал' };
const CATS = [['films', 'Фильмы'], ['series', 'Сериалы'], ['anime_series,anime_films', 'Аниме'], ['cartoons,cartoon_series', 'Мультфильмы'], ['tvshows', 'ТВ-шоу']];
const SORTS = [['popular', 'Популярное'], ['new', 'Новинки'], ['kp', 'Кинопоиск'], ['imdb', 'IMDb']];

/* ---------- хранилище ---------- */
const LS = 'luma.m';
let S = { favs: [], history: [], progress: {}, seen: {}, done: {}, gone: {}, secrets: {}, extra: {} };
try { S = { ...S, ...JSON.parse(localStorage.getItem(LS) || '{}') }; } catch {}
let saveT = 0;
function save(immediate = false) {
  const write = () => { try { localStorage.setItem(LS, JSON.stringify(S)); return true; } catch { return false; } };
  clearTimeout(saveT);
  const stored = immediate && write();
  saveT = setTimeout(() => {
    if (!stored) write();
    try { if (S.group && NATIVE?.syncUpdate) NATIVE.syncUpdate(exportJson()); } catch {}
    try { if (typeof mobileSyncReminders === 'function') mobileSyncReminders(); } catch {}
  }, 250);
  return stored;
}

/* ---------- API (несколько зеркал, пробуем по очереди) ---------- */
const cache = new Map();
const HOSTS = ['api.liftw.ws', 'api.embandr.ws', 'api.niteface.ws', 'api.faphz.com', 'api.lateremb.ws'];
let hostI = 0;
async function api(p, ttl = 120000) {
  const c = cache.get(p);
  if (c && Date.now() - c.t < ttl) return c.v;
  let err;
  for (let round = 0; round < 2; round++) {
    for (let k = 0; k < HOSTS.length; k++) {
      const i = (hostI + k) % HOSTS.length;
      try {
        const r = await fetch('https://' + HOSTS[i] + p);
        if (!r.ok) { if (r.status < 500 && r.status !== 429) throw Object.assign(new Error('HTTP ' + r.status), { final: true }); throw new Error('HTTP ' + r.status); }
        const v = await r.json(); cache.set(p, { t: Date.now(), v }); hostI = i; return v;
      } catch (e) { err = e; if (e.final) throw e; }
    }
    await wait(500);
  }
  throw err;
}
async function catalog({ cat = 'films', page = 1, limit = 20, sort = 'popular', last = false, genre = '' } = {}) {
  const q = new URLSearchParams({ category: cat, page, limit });
  if (last || sort === 'new') q.set('last', 'true'); else q.set('sort', sort);
  if (genre) q.set('genre', genre);
  const r = await api('/list/categories?' + q);
  const items = Array.isArray(r) ? r : r?.items;
  if (!Array.isArray(items)) throw new Error('Luma catalogue unavailable');
  return items;
}
async function catalogBatchInfo(ids){let last;for(let k=0;k<HOSTS.length;k++){const i=(hostI+k)%HOSTS.length;try{const response=await fetch('https://'+HOSTS[i]+'/info/batch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids})});if(!response.ok)throw Error('HTTP '+response.status);hostI=i;return await response.json();}catch(e){last=e;}}throw last||Error('Нет связи');}
const info = id => { const tm = tmdbCardIdentity(id); return tm ? mobileTmdbInfo(tm) : api('/info/' + id,600000); };
const search = async (q) => (await api('/search?q=' + encodeURIComponent(q), 60000)).items || [];
function seasonsOf(d) {
  const e = d.episodes; if (!e || typeof e !== 'object') return [];
  return Object.keys(e).sort((a, b) => a - b).map((k) => ({ season: k, episodes: [...new Map([...e[k]].map((episode) => [String(episode), episode])).values()].sort((a, b) => a - b) }));
}

/* ---------- данные пользователя ---------- */
const brief = (it) => ({ id: it.id, type: it.type, name: it.name, origin_name: it.origin_name, poster: it.poster, year: it.year, kp_rating: it.kp_rating ?? it.kp, imdb_rating: it.imdb_rating ?? it.imdb, tmdb_rating:it.tmdb_rating, quality: it.quality });
const goneMark = (k, id) => { S.gone = S.gone || {};const key=k+':'+id,items=k==='h'?S.history:k==='f'?S.favs:[],field=k==='h'?'ts':'at',times=(items||[]).filter(x=>String(x.id)===String(id)).map(x=>Number(x[field])||0);if(k==='h')for(const [progressKey,progress] of Object.entries(S.progress||{})){const base=progressKey.replace(/^(?:vk|rutube|external)~[^~]+~/,'');if(base===String(id)||base.startsWith(String(id)+':'))times.push(Number(progress?.ts)||0);}const latest=Math.max(0,...times);S.gone[key]=Math.max(Date.now(),latest+1,Number(S.gone[key]||0)+1); };
const isFav = (id) => S.favs.some((f) => String(f.id) === String(id));
function toggleFav(it) {
  if (isFav(it.id)) { const at=Math.max(0,...S.favs.filter(f=>String(f.id)===String(it.id)).map(f=>Number(f.at)||0));S.favs = S.favs.filter((f) => String(f.id) !== String(it.id)); S.gone ||= {};S.gone['f:'+it.id]=Math.max(Date.now(),at+1,Number(S.gone['f:'+it.id]||0)+1); toast('Убрано из избранного'); }
  else { S.favs.unshift({ ...brief(it), at: Math.max(Date.now(),Number(S.gone?.['f:'+it.id]||0)+1) }); toast('Добавлено в избранное'); }
  save(); if(tab==='mine'&&typeof PG!=='undefined'&&PG.length)mobileLibraryDirty=true; return isFav(it.id);
}
function addHistory(it, season, episode, watch = {}) {
  const previous = Math.max(0, ...S.history.filter((h) => String(h.id) === String(it.id)).map((h) => Number(h.ts) || 0));
  S.history = S.history.filter((h) => String(h.id) !== String(it.id));
  S.history.unshift({ ...brief(it), season, episode, ...watch, ts: Math.max(Date.now(), previous + 1, Number(S.gone?.['h:'+it.id]||0)+1) });
  S.history = S.history.slice(0, 60);
  if (season) { const k = it.id + ':' + season; (S.seen[k] = S.seen[k] || []); if (!S.seen[k].includes(String(episode))) S.seen[k].push(String(episode)); }
  save();
}
const progKey = (id, season, episode) => (season ? `${id}:${season}:${episode}` : String(id));
const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
function resumeInfo(id, season, episode) { const p = S.progress[progKey(id, season, episode)]; return p && p.t >= 10 && p.d && p.t < p.d - 45 ? p : null; }
const progressPct = (id, season, episode) => { const p = resumeInfo(id, season, episode); return p ? Math.min(100, Math.round((p.t / p.d) * 100)) : 0; };
const isDone = (id, season, episode) => (S.done[id + ':' + season] || []).includes(String(episode));
function markDone(key) {
  const m = /^(.+):([^:]+):([^:]+)$/.exec(String(key).replace(/^(?:vk|rutube|external)~[^~]+~/,'')); if (!m) return;
  const k = m[1] + ':' + m[2], a = (S.done[k] = S.done[k] || []);
  if (!a.includes(m[3])) a.push(m[3]);
}
function storeProgress(key, t, d) {
  if (!key || !isFinite(t) || !isFinite(d) || d < 120) return;
  if (t > d - 45) { delete S.progress[key]; markDone(key); }
  else if (t >= 5) S.progress[key] = { t: Math.floor(t), d: Math.floor(d), ts: Math.max(Date.now(), Number(S.progress[key]?.ts || 0) + 1) };
  else return;
  const keys = Object.keys(S.progress);
  if (keys.length > 400) keys.sort((x, y) => (S.progress[x].ts || 0) - (S.progress[y].ts || 0)).slice(0, keys.length - 400).forEach((k) => delete S.progress[k]);
  save();
}

/* ---------- мелочи интерфейса ---------- */
let toastT = 0;
function toast(msg) { const t = $('#toast'); t.classList.remove('q'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400); }
// тихий тост фоновой синхронизации: маленький, в углу и никогда во время просмотра
function toastSync(msg) {
  if ((typeof NP !== 'undefined' && NP.on) || (typeof TVD !== 'undefined' && TVD.cur)) return;
  const t = $('#toast'); t.textContent = msg; t.classList.add('q'); t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => { t.classList.remove('on'); setTimeout(() => t.classList.remove('q'), 350); }, 2400);
}
const ratingOf = (it) => { const r = Number(it.kp_rating ?? it.kp) || Number(it.imdb_rating ?? it.imdb) || Number(it.tmdb_rating) || 0; return r > 0 ? r.toFixed(1) : ''; };
const poster = (it, cls = '') => it.poster ? `<img class="${cls}" loading="lazy" decoding="async" src="${esc(it.poster)}" alt="" onerror="this.remove()">` : '';
function card(it, options = {}) {
  const r = ratingOf(it);
  const name = it.name || 'Без названия', type = options.typeLabel || TYPES[it.type] || '';
  const target = options.aoSlug ? `class="card ao-card" data-ao-slug="${esc(options.aoSlug)}"` : `class="card" data-id="${esc(it.id)}"`;
  return `<button ${target} aria-label="${esc([name,it.year,type,r && 'оценка '+r].filter(Boolean).join(', '))}"><span class="pos" aria-hidden="true"><i>${ico('film')}</i>${poster(it)}${it.quality ? `<span class="tile-quality">${esc(it.quality)}</span>` : ''}</span><b>${esc(name)}</b><span class="m"${type.length > 7 ? ' data-wide-type' : ''} aria-hidden="true">${it.year ? `<span>${esc(it.year)}</span>` : ''}${type ? `<span class="tile-type">${esc(type)}</span>` : ''}${r ? `<span class="tile-rating">${r}</span>` : ''}</span></button>`;
}
function contCard(h) {
  const sourceId=h.source==='vk'?h.vkId:h.source==='rutube'?h.rutubeId:h.source==='external'?h.reserveId:'', sourceProgress=sourceId?resumeInfo(mobileSourceProgressKey(h.source,sourceId,h.id,h.season,h.episode)):null;
  const pct = (h.source==='vk'||h.source==='rutube'||h.source==='external') ? (sourceProgress ? Math.min(100,Math.round(sourceProgress.t/sourceProgress.d*100)) : 0) : h.season ? progressPct(h.id, h.season, h.episode) : progressPct(h.id);
  const left = h.season ? `Сезон ${h.season} · Серия ${h.episode}` : [h.year, TYPES[h.type]].filter(Boolean).join(' · ');
  return `<button class="cw" data-id="${h.id}" data-play="1">${poster(h)}<span class="pl">${ico('play')}</span><div class="t"><b>${esc(h.name)}</b><span>${esc(left)}</span></div><div class="pb"><i style="width:${pct}%"></i></div></button>`;
}
function secHtml(title, inner, more = '') { return `<section class="sec"><h2>${esc(title)}${more}</h2>${inner}</section>`; }
const rowOf = (items) => `<div class="row">${items.map(card).join('')}</div>`;
const skeleton = () => '<div class="sk"></div><div class="sk"></div><div class="sk"></div>';

/* ---------- вкладки ---------- */
const TABS = [['home', 'Главная', 'home'], ['cat', 'Каталог', 'grid'], ['tv', 'ТВ', 'tv'], ['mine', 'Библиотека', 'heart']];
let tab = 'home', searchFrom = 'home', scrollPos = {}, token = 0;
let stopHomeScrollRestore = () => {};
function restoreMobileHomeScroll(view, top) {
  if (view.scrollTop >= top) return;
  const observer = new MutationObserver(() => {
    view.scrollTop = top;
    if (view.scrollTop >= top) stop();
  });
  const stop = () => {
    observer.disconnect();
    clearTimeout(timeout);
    view.removeEventListener('pointerdown', stop);
    view.removeEventListener('wheel', stop);
    stopHomeScrollRestore = () => {};
  };
  const timeout = setTimeout(stop, 5000);
  stopHomeScrollRestore = stop;
  view.addEventListener('pointerdown', stop, { passive:true, once:true });
  view.addEventListener('wheel', stop, { passive:true, once:true });
  observer.observe(view, { childList:true, subtree:true, attributes:true, attributeFilter:['hidden'] });
}
function buildTabs() {
  const app = $('#app'), toolbar = $('#mobile-toolbar');
  app.dataset.section = tab;
  const settings = `<button type="button" class="mobile-toolbar-icon" data-toolbar-settings aria-label="Настройки">${ico('gear')}</button>`;
  toolbar.innerHTML = tab === 'search'
    ? `<button type="button" class="mobile-toolbar-icon" data-toolbar-back aria-label="Вернуться в раздел">${ico('back')}</button><h1>Поиск</h1>${settings}`
    : `<span class="mobile-toolbar-brand" aria-label="Luma">${LOGO}</span><button type="button" class="mobile-toolbar-search" data-toolbar-search>${ico('search')}<span>Поиск</span></button>${settings}`;
  toolbar.querySelector('[data-toolbar-search]')?.addEventListener('click', () => switchTab('search', true));
  toolbar.querySelector('[data-toolbar-back]')?.addEventListener('click', () => switchTab(searchFrom));
  toolbar.querySelector('[data-toolbar-settings]').onclick = () => openMobileSettings();
  $('#tabs').innerHTML = TABS.map(([k, l, i]) => `<button type="button" data-t="${k}" ${k === tab ? 'class="on" aria-current="page"' : ''}>${ico(i)}<span>${l}</span></button>`).join('');
  $$('#tabs button').forEach((b) => (b.onclick = () => { if (b.dataset.t === tab) { stopHomeScrollRestore(); $('#view').scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return; } switchTab(b.dataset.t); }));
}
function switchTab(k, top) {
  if (k === 'search' && tab !== 'search') searchFrom = tab;
  if (tab === 'search' && k !== tab) { clearTimeout(searchT); window.lumaGoogleFilms.cancel(); }
  const scroll = $('#view');
  stopHomeScrollRestore();
  scrollPos[tab] = scroll.scrollTop; tab = k; buildTabs();
  renderTab();
  const target = top ? 0 : (scrollPos[k] || 0);
  scroll.scrollTop = target;
  if (k === 'home' && target) restoreMobileHomeScroll(scroll, target);
}
function renderTab() { const t = ++token; ({ home: renderHome, cat: renderCat, tv: renderTv, search: renderSearch, mine: renderMine })[tab](t); }
const alive = (t) => t === token;

// Прокручиваем только горизонтальный ряд, оставляя карточку на прежней высоте.
function revealMobileChoice(button) {
  const rail = button?.parentElement;
  if (!rail || rail.scrollWidth <= rail.clientWidth) return;
  const item = button.getBoundingClientRect(), box = rail.getBoundingClientRect();
  if (item.left < box.left || item.right > box.right) {
    rail.scrollLeft += (item.left + item.right - box.left - box.right) / 2;
  }
}

/* ---------- главная ---------- */
const sec = (id, title, action = '') => `<section class="sec" id="${id}" hidden>${action ? `<div class="mobile-home-section-head"><h2>${esc(title)}</h2>${action}</div>` : `<h2>${esc(title)}</h2>`}<div class="row"></div></section>`;
function fillRow(id, items, opts = {}) {
  const box = $('#' + id); if (!box) return;
  if (!items || !items.length) { box.hidden = true; return; }
  box.hidden = false;
  $('.row', box).innerHTML = items.map((x) => (opts.cont ? contCard(x) : card(x))).join('');
}
const freshOf = (d, back) => { const y = new Date().getFullYear(); let r = d.filter((x) => +x.year >= y - back); if (r.length < 6) r = d.filter((x) => +x.year >= y - back - 3); return (r.length >= 6 ? r : d).slice(0, 20); };
function mobileReleasedPoster(it) {
  const date = String(it.release_date || it.first_air_date || it.date || '').slice(0,10);
  return !!it.poster && !/^(?:anons|announced)$/i.test(it.status || '') && (Number(it.year) || 0) <= new Date().getFullYear() && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date <= mobileToday());
}
function mobileHeroBackdrop(path) {
  return /^\/[a-z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(path || '') ? path : '';
}
function mobileHeroArtError(image) {
  const card = image.closest('.hb'), rail = card?.parentElement;
  card?.classList.add('mobile-home-text-feature');
  image.remove();
  if (rail && !rail.querySelector('img')) rail.classList.add('mobile-home-text-hero');
}
function heroHtml(items) {
  const featured = items.map(h => ({ ...h, backdrop:mobileHeroBackdrop(h.bd) }));
  return `<div class="hero${featured.some(h => h.backdrop) ? '' : ' mobile-home-text-hero'}" id="hero">${featured.map((h, i) => {
    const it = h.it;
    const art = h.backdrop ? `<picture><source media="(orientation:landscape)" srcset="${esc(TMI(h.backdrop, 'w1280'))}"><img src="${esc(TMI(h.backdrop, 'w780'))}" alt="" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async" onerror="mobileHeroArtError(this)"></picture>` : '';
    const meta = [it.year, ...(h.genres || []).slice(0, 2), ratingOf(it) && '★ ' + ratingOf(it)].filter(Boolean).join(' · ');
    return `<article class="hb${art ? '' : ' mobile-home-text-feature'}" data-id="${esc(it.id)}">${art}<div class="t"><h3>${esc(it.name)}</h3>${meta ? `<p class="mobile-home-feature-meta">${esc(meta)}</p>` : ''}<div class="mobile-home-feature-actions"><button type="button" class="go" data-home-play data-id="${esc(it.id)}" data-play="1">${ico('play')} Смотреть</button><button type="button" class="mobile-home-info" aria-label="Подробнее о «${esc(it.name)}»">${ico('info')}</button></div></div></article>`;
  }).join('')}</div>${items.length > 1 ? `<div class="dots" id="hdots" aria-hidden="true">${items.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}`;
}
function mobilePersonalHomeEnabled() {
  try { return localStorage.getItem('luma.m.personalHome') === '1'; }
  catch { return false; }
}
function mobileHomeItemsUnopened() {
  const keys = item => [item.id, item.routeId, item.aoSlug && `ao:${item.aoSlug}`].filter(Boolean).map(String);
  const opened = new Set(S.history.flatMap(keys));
  return S.favs.filter(item => !keys(item).some(key => opened.has(key))).slice(0,14);
}
function refreshMobileHomePersonal() {
  if (tab !== 'home' || !mobilePersonalHomeEnabled()) return;
  const unopened = mobileHomeItemsUnopened();
  const upcoming = mobileUpcomingEpisodes().slice(0,14);
  fillRow('rPersonal', unopened);
  const section = $('#rUpcomingEpisodes');
  if (!section) return;
  section.hidden = !upcoming.length;
  $('.row', section).innerHTML = upcoming.map(episode => `<div class="mobile-home-upcoming-card">${card(episode.item)}<span>${esc(episode.label)}</span></div>`).join('');
}
async function renderHome(t) {
  const view = $('#view'); view.onscroll = null;
  const hist = S.history.slice(0, 20);
  const head = '<h1 class="mobile-sr-only">Главная</h1>';
  const history = hist.length ? sec('rCont', 'Продолжить просмотр', `<button type="button" class="mobile-home-activity" aria-label="Недавняя активность">${ico('clock')}<span>История</span></button>`) : '';
  const personal = mobilePersonalHomeEnabled() ? sec('rPersonal', 'Ещё не смотрели') + sec('rUpcomingEpisodes', 'Скоро: новые серии') : '';
  view.innerHTML = `<div class="mobile-home">${head}<div id="heroBox" aria-busy="true"><div class="sk hs"></div></div>${history}${personal}${mobilePlatformStrip()}${sec('tm0', 'В тренде на этой неделе')}${sec('rNew', 'Новинки кино')}${sec('tm1', 'Сериалы в тренде')}${sec('rSer', 'Новые сериалы')}${sec('tm2', 'Сейчас в кино')}${sec('rTop', 'Лучшее по Кинопоиску')}${sec('tm3', 'Лучшие фильмы всех времён')}${sec('rCar', 'Мультфильмы')}${sec('rAni', 'Аниме')}${sec('tm4', 'Скоро выйдут')}</div>`;
  if (hist.length) fillRow('rCont', hist, { cont: true });
  $('.mobile-home-activity', view)?.addEventListener('click', openMobileActivity);
  refreshMobileHomePersonal();
  const load = (id, o, back) => catalog({ limit: back ? 60 : 24, ...o }).then((d) => { d = d.filter(mobileReleasedPoster); if (back) d = freshOf(d, back); if (alive(t)) fillRow(id, d); return d; }).catch(() => { if (alive(t)) fillRow(id, []); return []; });
  const newFilms = load('rNew',{cat:'films',last:true},1);
  load('rSer',{cat:'series',last:true},2);
  load('rTop',{cat:'films',sort:'kp'});
  load('rCar',{cat:'cartoons,cartoon_series'});
  aoMobileCatalog({sort:'votes'}).then(result => { if (alive(t)) fillRow('rAni',(result.items || []).filter(mobileReleasedPoster)); }).catch(() => {});
  // баннер: тренды TMDB; при сбое — новинки каталога
  (async () => {
    let items = null;
    try {
      const j = await tmdb('/trending/movie/week', {});
      const got = (j.results || []).filter(x => mobileHeroBackdrop(x.backdrop_path) && mobileTmdbShowcase(x,'movie')).slice(0,6).map(x => mobileTmdbRow(x,'movie')).filter(x => x.it);
      if (got.length) items = got;
    } catch {}
    if (!items) { const d = await newFilms; items = d.slice(0,6).map(it => ({it,tag:'Новинка'})); }
    if (!alive(t)) return;
    const box = $('#heroBox'); if (!box) return;
    box.setAttribute('aria-busy', 'false');
    if (!items.length) { box.innerHTML = '<div class="empty"><h3>Не удалось загрузить рекомендации</h3><p>Проверьте подключение и попробуйте ещё раз.</p><button class="btn" data-home-retry>Повторить</button></div>'; box.querySelector('[data-home-retry]').onclick = () => { if (tab === 'home') renderTab(); }; return; }
    box.innerHTML = heroHtml(items);
    const hero = $('#hero'), dots = $$('#hdots i');
    if (dots.length) hero.onscroll = () => {
      const scroll = hero.scrollLeft, first = hero.firstElementChild.offsetLeft;
      let selected = 0;
      for (let i=1;i<hero.children.length;i++) {
        if (Math.abs(hero.children[i].offsetLeft-first-scroll)<Math.abs(hero.children[selected].offsetLeft-first-scroll)) selected=i;
      }
      dots.forEach((dot,i)=>dot.classList.toggle('on',i===selected));
    };
  })();
  const rows = [['tm0', '/trending/movie/week', {}, 'movie'], ['tm1', '/trending/tv/week', {}, 'tv'], ['tm2', '/movie/now_playing', { region: 'RU' }, 'movie'], ['tm3', '/movie/top_rated', {}, 'movie'], ['tm4', '/movie/upcoming', { region: 'RU' }, 'movie']];
  homeHoliday(t);
  Promise.allSettled(rows.map(async ([id,p,q,k]) => { const r = await tmRow(p,q,k); if (alive(t)) fillRow(id,r.map(x => x.it)); }));
}

/* ---------- каталог ---------- */
const GENRES = ['Боевик','Комедия','Драма','Триллер','Фантастика','Ужасы','Детектив','Фэнтези','Мелодрама','Приключения','Криминал','Семейный','Биография','Военный','История','Документальный','Музыка','Мюзикл','Спорт','Вестерн','Детский','Мультфильм'];
let catState = {cat:0,source:'animeon',sort:0,genre:'',page:1,busy:false,end:false};
const mobileCatalogFilters = new Map(), mobileCatalogPages = new Map();
const mobileTmdbCatalog = () => catState.cat === 3 || (catState.cat === 2 && catState.source === 'tmdb');
const mobileCatalogSorts = () => mobileTmdbCatalog() ? [['popular','Популярное'],['rating','По рейтингу'],['new','Новинки']] : SORTS;
const mobileCatalogFilterKey = (cat,source) => cat === 2 ? cat + ':' + source : String(cat);
function mobileSetCatalog(cat,source = catState.source) {
  mobileCatalogFilters.set(mobileCatalogFilterKey(catState.cat,catState.source),{sort:catState.sort,genre:catState.genre});
  Object.assign(catState,{cat,source,...(mobileCatalogFilters.get(mobileCatalogFilterKey(cat,source)) || {sort:0,genre:''})});
}
function mobileCatSort(){const s=openSheet(`<h3>Сортировка</h3><div class="ao-genre-list">${mobileCatalogSorts().map((x,i)=>`<button class="chip ${catState.sort===i?'on':''}" data-cat-sort="${i}">${esc(x[1])}</button>`).join('')}</div>`);s.addEventListener('click',e=>{const b=e.target.closest('[data-cat-sort]');if(!b)return;catState.sort=Number(b.dataset.catSort);closeSheet();renderTab();});}
function mobileCatGenres(){const selected=new Set(String(catState.genre||'').split(',').filter(Boolean));const labels=mobileTmdbCatalog()?Object.values(TM_GENRES).filter(x=>x!=='мультфильм').map(x=>x[0].toUpperCase()+x.slice(1)):GENRES;const genres=[...new Set([...selected,...labels])];const s=openSheet(`<h3>Жанры</h3><p class="sub">Можно выбрать несколько жанров.</p><div class="ao-genre-list">${genres.map((g,i)=>`<button class="chip ${selected.has(g)?'on':''}" data-cat-genre="${i}" aria-pressed="${selected.has(g)}">${esc(g)}</button>`).join('')}</div><div class="dbtns"><button class="btn" data-cat-reset>Сбросить</button><button class="btn primary" data-cat-apply>Показать</button></div>`);s.addEventListener('click',e=>{const b=e.target.closest('[data-cat-genre]');if(b){const g=genres[Number(b.dataset.catGenre)];if(selected.has(g))selected.delete(g);else selected.add(g);b.classList.toggle('on',selected.has(g));b.setAttribute('aria-pressed',String(selected.has(g)));return;}if(e.target.closest('[data-cat-reset]')){selected.clear();s.querySelectorAll('[data-cat-genre]').forEach(x=>{x.classList.remove('on');x.setAttribute('aria-pressed','false');});return;}if(e.target.closest('[data-cat-apply]')){catState.genre=[...selected].join(',');closeSheet();renderTab();}});}
async function mobileCatalogCollections(t,kind){
  const jobs = [['На этой неделе','/trending/' + kind + '/week'],['Высокий рейтинг','/' + kind + '/top_rated']];
  const host = $('#catCollections');
  const rows = jobs.map(([,path]) => tmCachedRow(path));
  const paint = () => {
    const shelves = rows.map((row,i) => {
      const cards = (row || []).map(x => x.it).filter(x => x.type === (kind === 'movie' ? 1 : 3)).slice(0,12);
      return cards.length ? `<section class="sec mobile-cat-collection"><h2>${jobs[i][0]}</h2><div class="row">${cards.map(card).join('')}</div></section>` : '';
    }).join('');
    host.innerHTML = shelves ? shelves + `<h2 class="ph3 mobile-catalog-all">${kind === 'movie' ? 'Все фильмы' : 'Все сериалы'}</h2>` : '';
  };
  paint();
  if (rows.every(Boolean)) return;
  await Promise.all(jobs.map(async ([,path],i) => {
    if (!rows[i]) rows[i] = await tmRow(path,{},kind).catch(() => null);
  }));
  if (alive(t)) paint();
}
async function renderCat(t) {
  const view = $('#view');
  const animeon = catState.cat === 2 && catState.source === 'animeon';
  const chosen=String(catState.genre||'').split(',').filter(Boolean),genreLabel=chosen.length?chosen.slice(0,2).join(' · ')+(chosen.length>2?' +'+(chosen.length-2):''):'Все жанры';
  const sources = catState.cat === 2 ? `<div class="chips mobile-catalog-provider" role="group" aria-label="Источник каталога">${[['animeon','AnimeOn'],['tmdb','TMDB']].map(([id,label]) => `<button class="chip${catState.source === id ? ' on' : ''}" data-catalog-provider="${id}" aria-pressed="${catState.source === id}">${label}</button>`).join('')}</div>` : '';
  view.innerHTML = `<header class="mobile-utility-head"><h1>Каталог</h1><button class="mobile-catalog-lists" id="openLists">${ico('list')} Подборки</button></header><div class="chips mobile-catalog-categories" id="cc">${CATS.map(([, l], i) => `<button class="chip ${i === catState.cat ? 'on' : ''}" data-c="${i}" aria-pressed="${i === catState.cat}">${l}</button>`).join('')}</div>${sources}` + (animeon ? '<div id="mobileAnimeCatalog"></div>' : `<div class="mobile-catalog-filters"><button data-cat-sort-open><small>Сортировка</small><b>${esc(mobileCatalogSorts()[catState.sort][1])}</b><i>⌄</i></button><button data-cat-genres-open><small>Жанры</small><b>${esc(genreLabel)}</b><i>⌄</i></button></div>${catState.cat === 4 ? '<div class="chips mobile-catalog-provider"><button class="chip" id="openMobileShows">Шоу Rutube и VK Видео ›</button></div>' : ''}<div id="catCollections"></div><div class="grid" id="cg"></div><div id="cm"></div>`);
  $('#openLists').onclick = openLists;
  $('#cc').onclick = e => { const b = e.target.closest('[data-c]'); if (b && Number(b.dataset.c) !== catState.cat) { mobileSetCatalog(Number(b.dataset.c)); view.scrollTop = 0; renderTab(); } };
  $$('[data-catalog-provider]',view).forEach(b => b.onclick = () => { if (b.dataset.catalogProvider !== catState.source) { mobileSetCatalog(2,b.dataset.catalogProvider); view.scrollTop = 0; renderTab(); } });
  if (animeon) { view.onscroll = null; return openAoMobileCatalog($('#mobileAnimeCatalog',view)); }
  const cacheKey = JSON.stringify([mobileCatalogFilterKey(catState.cat,catState.source),catState.sort,catState.genre]);
  const pages = mobileCatalogPages.get(cacheKey) || {items:new Map(),page:1,end:false};
  mobileCatalogPages.delete(cacheKey); mobileCatalogPages.set(cacheKey,pages);
  if (mobileCatalogPages.size > 6) mobileCatalogPages.delete(mobileCatalogPages.keys().next().value);
  Object.assign(catState,{pages,busy:false,blocked:false});
  $('#cg').innerHTML = [...pages.items.values()].map(card).join('');
  if(!chosen.length&&catState.sort===0&&(catState.cat===0||catState.cat===1))mobileCatalogCollections(t,catState.cat===0?'movie':'tv').catch(()=>{});
  if (catState.cat === 4) $('#openMobileShows').onclick = () => openMobileShows();
  $('[data-cat-sort-open]',view).onclick=mobileCatSort;
  $('[data-cat-genres-open]',view).onclick=mobileCatGenres;
  view.onscroll = () => { if (tab === 'cat' && view.scrollTop + view.clientHeight > view.scrollHeight - 700) loadMore(t); };
  if (!pages.items.size) {
    if (pages.end) $('#cm').innerHTML = '<div class="empty"><h3>Ничего не найдено</h3><p>Попробуйте другие жанры.</p></div>';
    else await loadMore(t);
  }
}
async function loadMore(t) {
  if (catState.busy || catState.pages.end || catState.blocked || !alive(t)) return;
  const pages = catState.pages;
  catState.busy = true;let added=0;
  try {
    const wanted=String(catState.genre||'').split(',').filter(Boolean),localOnly=['биография','история','спорт'].includes(String(wanted[0]||'').toLocaleLowerCase('ru-RU'));let attempts=0;
    $('#cm').innerHTML='<div class="mobile-cat-loading"><div class="spin"></div></div>';
    while(!pages.end&&added<12&&attempts++<3){
      const sort = mobileCatalogSorts()[catState.sort][0], tm = mobileTmdbCatalog();
      const result = tm ? await mobileTmdbBrowse({anime:catState.cat === 2,sort,genre:catState.genre,page:pages.page}) : null;
      let items=result ? result.items : await catalog({cat:CATS[catState.cat][0],sort,page:pages.page,limit:24,genre:wanted.length&&!localOnly?wanted[0]:''});
      if(!alive(t))return;
      if(result) pages.end = !result.more; else if(!items.length){pages.end=true;break;}
      if(!tm&&(wanted.length>1||localOnly)){const batch=await catalogBatchInfo(items.map(x=>String(x.id)));if(!alive(t))return;const byId=new Map((batch.items||[]).map(x=>[String(x.id),x]));if(items.some(x=>!Array.isArray(byId.get(String(x.id))?.info?.genre)))throw Error('Жанры недоступны');const norm=x=>String(x).trim().toLocaleLowerCase('ru-RU'),required=wanted.map(norm);items=items.filter(x=>{const genres=byId.get(String(x.id)).info.genre.map(norm);return required.every(g=>genres.includes(g));});}
      if (sort === 'kp' || sort === 'imdb') items = items.filter(x => Number(x[sort + '_rating'] ?? x[sort]) > 0 && Number(x.views || 0) >= (sort === 'imdb' ? 30 : 5));
      if (sort === 'imdb') items = items.map(x => ({...x,kp_rating:0}));
      pages.page++;items=items.filter(it=>{const id=String(it.id);if(!it.id||!mobileReleasedPoster(it)||pages.items.has(id))return false;pages.items.set(id,it);return true;});if(items.length){$('#cg').insertAdjacentHTML('beforeend',items.map(card).join(''));added+=items.length;}
    }
    $('#cm').innerHTML='';const hasCards=!!$('#cg .card');if(!hasCards&&pages.end)$('#cm').innerHTML='<div class="empty"><h3>Ничего не найдено</h3><p>Попробуйте другие жанры.</p></div>';else if(!pages.end&&added===0){catState.blocked=true;$('#cm').innerHTML='<div class="empty"><h3>В просмотренных страницах совпадений нет</h3><button class="btn" data-cat-retry>Искать дальше</button></div>';}
  } catch { if (alive(t)) {catState.blocked=true;$('#cm').innerHTML = '<div class="empty"><h3>Не удалось загрузить каталог</h3><button class="btn" data-cat-retry>Повторить</button></div>'; } }
  finally{if(alive(t)){catState.busy=false;$('#cm [data-cat-retry]')?.addEventListener('click',()=>{catState.blocked=false;loadMore(t);});const view=$('#view');if(added>0&&!pages.end&&!catState.blocked&&view&&view.scrollTop+view.clientHeight>view.scrollHeight-700)requestAnimationFrame(()=>{if(alive(t))loadMore(t);});}}
}

/* ---------- поиск ---------- */
let lastQ = '', searchT = 0, mobileGoogleCache = null;
function renderSearch(t) {
  const view = $('#view');
  view.innerHTML = `<form class="mobile-search-form" role="search"><label class="sbox">${ico('search')}<input id="q" aria-label="Поиск фильмов, сериалов, аниме и людей" placeholder="Название, имя или вопрос" autocomplete="off" enterkeyhint="search" maxlength="500" value="${esc(lastQ)}"></label>
    <button type="button" class="mobile-search-ai" id="searchGoogle" aria-label="Рекомендации Google" aria-pressed="false" title="Рекомендации Google"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true"><path d="M9 2.5 10.8 8l5.7 1.8-5.7 1.8L9 17l-1.8-5.4L1.5 9.8 7.2 8 9 2.5Zm9.5 9.5 1 3.3 3 1-3 1-1 3.2-1-3.2-3-1 3-1 1-3.3Z"/></svg></button></form>
    <p class="mobile-search-feedback" id="searchFeedback" role="status" hidden></p><div id="sr"></div>`;
  view.onscroll = null;
  const q = $('#q'), host = $('#sr'), feedback = $('#searchFeedback'), ai = $('#searchGoogle');
  const google = window.lumaGoogleFilms;
  let seq = 0, retrySection = null;
  const current = (request, query) => alive(t) && request === seq && q.value.trim() === query;
  const message = text => { feedback.hidden = !text; feedback.textContent = text; };

  function resetGoogle() {
    google.cancel();
    ai.setAttribute('aria-pressed', 'false');
    ai.removeAttribute('aria-busy');
    message('');
  }

  function run() {
    resetGoogle();
    const query = q.value.trim(), request = ++seq;
    lastQ = query;
    if (query.length < 2) {
      host.innerHTML = '<div class="mobile-search-empty"><b>Что будем смотреть?</b><p>Введите название, имя или попросите Google подобрать фильм.</p></div>';
      return;
    }
    const mediaSearch = async () => {
      const result = await tmdb('/search/multi', { query, include_adult: 'false' });
      return (result.results || []).filter(item => ['movie', 'tv'].includes(item.media_type) && !item.adult)
        .map(item => tmdbCard(item, item.media_type)).filter(Boolean);
    };
    const grid = items => `<div class="grid">${items.map(card).join('')}</div>`;
    const sections = [
      { id: 'titles', label: 'Фильмы и сериалы', load: mediaSearch, render: grid },
      { id: 'anime', label: 'Аниме', load: () => aoMobileSearch(query), render: grid },
      { id: 'people', label: 'Люди', load: () => peopleSearch(query), render: items => `<div class="people" id="pplRow">${items.map(person =>
        `<button class="person" data-tm="${esc(person.id)}"><div class="pha">${person.photo ? `<img loading="lazy" src="${esc(person.photo)}" alt="" onerror="this.remove()">` : ''}<span>${esc([...(person.name || '?')][0])}</span></div><b>${esc(person.name)}</b><small>${esc(person.dept)}</small></button>`).join('')}</div>` }
    ];
    host.innerHTML = sections.map(part => `<section class="mobile-search-section" data-search-section="${part.id}"></section>`).join('');
    const pending = new Set();
    const loaded = new Map();
    const key = value => String(value || '').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    const needle = key(query);
    const startsAsTitle = (value, title) => title && (value === title || value.startsWith(title + ' '));
    function visibleRows(part, items) {
      if (part.id !== 'titles' || !loaded.has('anime')) return items;
      return items.filter(item => ![6,7].includes(item.type) || !loaded.get('anime').some(anime =>
        item.year && Number(anime.year) === Number(item.year) && anime.type === item.type &&
        [item.name,item.origin_name].map(key).filter(Boolean).some(name =>
          [anime.name,anime.origin_name].map(key).filter(Boolean).includes(name))));
    }
    function paintPart(part, el, items) {
      const old = el.getBoundingClientRect();
      const rows = visibleRows(part,items);
      el.hidden = !rows.length;
      el.innerHTML = rows.length ? `<h2 class="ph3">${part.label}</h2>${part.render(rows)}` : '';
      if (old.bottom <= view.getBoundingClientRect().top) view.scrollTop += el.getBoundingClientRect().height - old.height;
    }
    function loadPart(part) {
      if (pending.has(part.id) || !current(request, query)) return;
      const el = host.querySelector(`[data-search-section="${part.id}"]`);
      if (!el) return;
      pending.add(part.id);
      const heading = `<h2 class="ph3">${part.label}</h2>`;
      el.hidden = false;
      el.innerHTML = heading + '<div class="mobile-search-state">Загружаем…</div>';
      Promise.resolve().then(part.load).then(items => {
        if (!current(request, query)) return;
        loaded.set(part.id,items);
        paintPart(part,el,items);
        if (part.id === 'anime') {
          const exactAnime = items.some(item => [key(item.name),key(item.origin_name)].some(name =>
            name === needle || (needle.includes(' ') && startsAsTitle(name,needle))));
          if (exactAnime && view.scrollTop < 32) host.prepend(el);
          if (loaded.has('titles')) paintPart(sections[0],host.querySelector('[data-search-section="titles"]'),loaded.get('titles'));
        }
        if (loaded.size === sections.length && !host.querySelector('section:not([hidden])')) {
          host.innerHTML = '<div class="mobile-search-empty"><b>Ничего не нашли</b><p>Попробуйте другое название или имя.</p></div>';
        }
      }).catch(() => {
        if (!current(request, query)) return;
        el.innerHTML = heading + `<div class="mobile-search-state">Источник временно недоступен <button class="mobile-search-retry" data-search-retry="${part.id}">Повторить</button></div>`;
      }).finally(() => pending.delete(part.id));
    }
    retrySection = id => {
      const part = sections.find(item => item.id === id);
      if (part) loadPart(part);
    };
    sections.forEach(loadPart);
  }

  function googleRow(film, item, index) {
    const image = item?.poster ? `<img src="${esc(item.poster)}" alt="" loading="lazy">` : '';
    const body = `<span class="mobile-google-poster" aria-hidden="true">${ico('film')}${image}</span><span class="mobile-google-copy"><span class="mobile-google-title"><strong>${esc(film.title)}</strong><small>${esc(film.year)}</small></span><span>${esc(film.description)}</span>${item === null ? '<small>Нет точного совпадения</small>' : ''}</span>`;
    const attributes = `class="mobile-google-result" data-google-row="${index}"`;
    return item ? `<button type="button" ${attributes} data-google-index="${index}">${body}</button>` : `<article ${attributes}>${body}</article>`;
  }

  function paintGoogle(cache, request) {
    host.innerHTML = `<section class="mobile-google-results"><h2>Рекомендации Google</h2><div class="mobile-google-list">${cache.films.map((film, index) => googleRow(film, cache.matches[index], index)).join('')}</div></section>`;
    const unmatched = cache.films.map((film, index) => ({film, index})).filter(({index}) => cache.matches[index] === undefined);
    if (!unmatched.length) return;
    const active = () => current(request, cache.query) && ai.getAttribute('aria-pressed') === 'true';
    const sources = {
      tmdb, tmdbCard, search,
      anime: async title => (await aoMobileSearch(title)).map(item => ({ ...item, slug: item.id.slice(3), title: item.name, titleOrig: item.origin_name })),
      animeCard: item => item
    };
    message('Подбираем карточки…');
    void google.match(unmatched.map(entry => entry.film), sources, active, (item, i) => {
      const {film, index} = unmatched[i];
      cache.matches[index] = item;
      const target = host.querySelector(`[data-google-row="${index}"]`);
      if (target) target.outerHTML = googleRow(film, item, index);
    }).finally(() => { if (active()) message(''); });
  }

  ai.onclick = async () => {
    if (ai.hasAttribute('aria-busy')) return;
    const query = q.value.trim();
    if (query.length < 2) { message('Введите запрос о фильмах.'); q.focus(); return; }
    clearTimeout(searchT);
    const request = ++seq;
    lastQ = query;
    q.blur();
    ai.setAttribute('aria-pressed', 'true');
    ai.setAttribute('aria-busy', 'true');
    host.innerHTML = '';
    message('Ждём ответ Google…');
    const hint = /(?:похож|подборк|список|посовет|порекоменду|фильмы|сериалы|аниме похож)/iu.test(query) ? ' Названия и годы выхода списком.' : ' Название и год выхода.';
    const response = await google.request(query.length + hint.length <= 500 ? query + hint : query);
    if (!current(request, query)) return;
    ai.removeAttribute('aria-busy');
    const films = Array.isArray(response?.films) ? response.films.filter(film => typeof film?.title === 'string' &&
      Number.isInteger(film.year) && film.year >= 1888 && film.year <= 2100 && typeof film.description === 'string' && film.description.trim()).slice(0, 12) : [];
    if (!films.length && Array.isArray(response?.candidates) && response.candidates.length) {
      message('Подбираем карточки…');
      const sources = {tmdb, tmdbCard, search,
        anime: async title => (await aoMobileSearch(title)).map(item => ({...item, slug:item.id.slice(3), title:item.name, titleOrig:item.origin_name})), animeCard:item=>item};
      const matches = await google.matchCandidates(response.candidates.slice(0,8), query, sources);
      if (!current(request, query)) return;
      if (matches.length) {
        const label = response.source === 'results' ? 'По результатам поиска Google' : 'По ответу Google';
        mobileGoogleCache = {query, films:matches.map(item => ({title:item.name,year:item.year||'',description:label})), matches};
        message(''); paintGoogle(mobileGoogleCache, request); return;
      }
    }
    if (!films.length) { message(google.messages[response?.error] || google.messages.NO_FILMS); return; }
    message('');
    mobileGoogleCache = { query, films, matches: [] };
    paintGoogle(mobileGoogleCache, request);
  };

  host.onclick = event => {
    const button = event.target.closest('[data-google-index]');
    if (button) {
      const item = mobileGoogleCache?.matches[Number(button.dataset.googleIndex)];
      if (String(item?.id).startsWith('ao:')) openAoMobileDetails(item.id.slice(3));
      else if (item) openDetails(item.id);
      return;
    }
    const retry = event.target.closest('[data-search-retry]');
    if (retry) { retrySection?.(retry.dataset.searchRetry); return; }
    const person = event.target.closest('#pplRow .person');
    if (person) openPerson({ tmdb: person.dataset.tm });
  };
  host.addEventListener('error', event => {
    if (event.target.matches?.('.mobile-google-poster img')) event.target.remove();
  }, true);
  q.oninput = () => {
    ++seq;
    lastQ = q.value.trim();
    mobileGoogleCache = null;
    resetGoogle();
    clearTimeout(searchT);
    searchT = setTimeout(run, 380);
  };
  view.querySelector('form').onsubmit = event => {
    event.preventDefault();
    clearTimeout(searchT);
    mobileGoogleCache = null;
    q.blur();
    run();
  };
  if (lastQ && mobileGoogleCache?.query === lastQ) {
    ai.setAttribute('aria-pressed', 'true');
    paintGoogle(mobileGoogleCache, ++seq);
  } else {
    run();
    if (!lastQ) setTimeout(() => { if (alive(t) && tab === 'search' && !q.value) q.focus(); }, 150);
  }
}

/* ---------- библиотека ---------- */
function mobileLibraryHistoryInfo(h){const sourceId=h.source==='vk'?h.vkId:h.source==='rutube'?h.rutubeId:h.source==='external'?h.reserveId:'',p=(h.source==='vk'||h.source==='rutube'||h.source==='external')?(sourceId?resumeInfo(mobileSourceProgressKey(h.source,sourceId,h.id,h.season,h.episode)):null):resumeInfo(h.id,h.season,h.episode),source=h.source==='vk'?'VK Видео':h.source==='rutube'?'Rutube':h.source==='external'?'AnimeOn · Резерв':String(h.id).startsWith('ao:')?'AnimeOn':'',parts=[h.season&&h.episode?h.season+' сезон · '+h.episode+' серия':'',source].filter(Boolean),pct=p?Math.max(0,Math.min(100,Math.round(p.t/p.d*100))):0;return parts.length||pct?`<div class="mobile-library-history">${parts.length?`<small>${esc(parts.join(' · '))}</small>`:''}${pct?`<div class="mobile-library-progress" aria-label="Просмотрено ${pct}%"><i style="width:${pct}%"></i></div>`:''}</div>`:'';}
let mineTab = 'favs', mobileLibraryDirty = false;
function mobileLibraryRefreshIfNeeded(){if(!mobileLibraryDirty||tab!=='mine')return;mobileLibraryDirty=false;const view=$('#view'),top=view?.scrollTop||0;renderTab();if(view)view.scrollTop=top;}
function renderMine(t) {
  const view = $('#view'); view.onscroll = null;
  const list = mineTab === 'favs' ? S.favs : S.history;
  const empty = `<div class="mobile-library-empty"><span aria-hidden="true">${ico(mineTab==='favs'?'heart':'clock')}</span><h2>${mineTab==='favs'?'Избранное пусто':'История пуста'}</h2><p>${mineTab==='favs'?'Сохраняйте фильмы и сериалы, чтобы вернуться к ним позже.':'Luma запомнит, где вы остановились.'}</p><button type="button" class="btn" id="libraryBrowse">Открыть каталог</button></div>`;
  const body = list.length ? `<div class="grid mobile-library-grid">${list.map(it=>`<div class="mobile-library-card">${card(it)}${mineTab==='hist'?mobileLibraryHistoryInfo(it):''}<button type="button" class="mobile-library-menu" data-library-options="${esc(it.id)}" aria-label="Действия: ${esc(it.name)}">⋯</button></div>`).join('')}</div>` : empty;
  view.innerHTML = `<header class="mobile-utility-head mobile-mine-head"><h1>Библиотека</h1><div class="mobile-library-actions"><button type="button" class="ib" id="libraryActivity" aria-label="Недавняя активность">${ico('clock')}</button><button type="button" class="ib mobile-notice-open" id="libraryNotices" aria-label="Уведомления">${ico('bell')}<span class="mobile-notice-count" hidden></span></button></div></header><div class="chips mobile-mine-tabs" id="mt" aria-label="Библиотека"><button class="chip ${mineTab === 'favs' ? 'on' : ''}" data-m="favs" aria-pressed="${mineTab==='favs'}">Избранное</button><button class="chip ${mineTab === 'hist' ? 'on' : ''}" data-m="hist" aria-pressed="${mineTab==='hist'}">История</button></div><div id="mb">${body}</div>`;
  $('#libraryNotices').onclick = openMobileNotifications;
  $('#libraryActivity').onclick = openMobileActivity;
  $('#libraryBrowse')?.addEventListener('click', () => switchTab('cat', true));
  updateMobileNoticeBadge();
  $('#mt').onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) { mineTab = b.dataset.m; renderTab(); } };
  $('#mb').addEventListener('click',e=>{const b=e.target.closest('[data-library-options]');if(!b)return;const kind=mineTab,id=b.dataset.libraryOptions,it=(kind==='favs'?S.favs:S.history).find(x=>String(x.id)===id);if(!it)return;const label=kind==='favs'?'Убрать из избранного':'Убрать из истории',sheet=openSheet(`<h3>${esc(it.name)}</h3><p class="sub">${kind==='favs'?'Удалить этот тайтл из избранного?':'Удалить эту запись из истории? Прогресс просмотра сохранится.'}</p><div class="dbtns"><button class="btn" data-library-cancel>Отмена</button><button class="btn primary" data-library-remove aria-label="${label}">Убрать</button></div>`);$('[data-library-cancel]',sheet).onclick=closeSheet;$('[data-library-remove]',sheet).onclick=()=>{if(kind==='favs')toggleFav(it);else{goneMark('h',it.id);S.history=S.history.filter(x=>String(x.id)!==id);save();toast('Убрано из истории');}closeSheet();if(tab==='mine'&&mineTab===kind)renderTab();};});
}

/* ---------- долгое нажатие на «Продолжить просмотр»: убрать из списка ---------- */
(() => {
  let tm = 0, held = false, heldCard = null, sx = 0, sy = 0;
  const cancel = () => clearTimeout(tm);
  document.addEventListener('pointerdown', (e) => {
    const c = e.target.closest('.cw'); if (!c) return;
    held = false; heldCard = null; sx = e.clientX; sy = e.clientY;
    tm = setTimeout(() => {
      held = true; heldCard = c; c.classList.add('held');
      const id=c.dataset.id,h=S.history.find(x=>String(x.id)===id); if (!h) return;
      const sh = openSheet(`<h3>${esc(h.name)}</h3><p class="sub">Убрать из списка «Продолжить просмотр»?</p><div class="dbtns"><button class="btn primary" id="hdel">Убрать</button><button class="btn" id="hno">Отмена</button></div>`);
      $('#hno', sh).onclick = closeSheet;
      $('#hdel', sh).onclick = () => { goneMark('h', id); S.history = S.history.filter(x=>String(x.id)!==String(id)); save(); closeSheet(); toast('Убрано из списка'); if (tab === 'home') renderTab(); };
    }, 550);
  });
  document.addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10) cancel(); });
  document.addEventListener('pointerup', cancel); document.addEventListener('pointercancel', cancel);
  document.addEventListener('click', e => { if(!held)return;const same=e.target.closest('.cw')===heldCard;held=false;heldCard=null;if(same){e.stopPropagation();e.preventDefault();} }, true);
})();

/* ---------- нажатия ---------- */
document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-home-play], .card, .hb, .cw'); if (!c || !c.dataset.id) return;
  if (c.dataset.id.startsWith('ao:')) { openAoMobileDetails(c.dataset.id.slice(3),{autoplay:!!c.dataset.play}); return; }
  if (/^(?:vk|rutube):/.test(c.dataset.id)){const h=S.history.find(x=>String(x.id)===c.dataset.id),provider=h?.source,videoId=provider==='vk'?h.vkId:provider==='rutube'?h.rutubeId:'';if(provider&&videoId)playMobileSource(provider,h,null,null,{id:videoId,title:h.name});return;}
  const id = c.dataset.id;
  openDetails(tmdbCardIdentity(id) ? id : Number(id),{autoplay:!!c.dataset.play});
});

/* ---------- кнопка «Назад» ---------- */
window.lumaBack = () => {
  if (window.lumaDevicePanel?.back()) return true;
  if (typeof sheetEl !== 'undefined' && sheetEl?._watchBack) return sheetEl._watchBack();
  if (window.npBack && window.npBack()) return true;
  if (window.sheetBack && window.sheetBack()) return true;
  if (PG.length) { popPage(); return true; }
  if (tab === 'search') { switchTab(searchFrom); return true; }
  if (tab !== 'home') { switchTab('home'); return true; }
  return false;
};
window.lumaOpen = (id, play) => { try { openDetails(tmdbCardIdentity(id) ? id : Number(id),{autoplay:!!play}); } catch {} };   // luma://open?id=123&play=1
window.lumaPause = () => { try { if (window.npPauseIfPlaying) window.npPauseIfPlaying(); } catch {} };

addEventListener('DOMContentLoaded', () => {
  S = normalizeMobileTitleState(S);
  buildTabs(); renderTab();
  try { const l = NATIVE && NATIVE.takeLink(); if (l) { const [id, p] = l.split(','); setTimeout(() => window.lumaOpen(id, p === '1'), 300); } } catch {}
});
