/* TMDB для Luma: тренды, кадры, логотипы, рекомендации, рейтинги. Копия из Luma TV (app.js); позже уйдёт в общий модуль. */
'use strict';
const TM_GENRES = { 28: 'боевик', 12: 'приключения', 16: 'мультфильм', 35: 'комедия', 80: 'криминал', 99: 'документальный', 18: 'драма', 10751: 'семейный', 14: 'фэнтези', 36: 'история', 27: 'ужасы', 10402: 'музыка', 9648: 'детектив', 10749: 'мелодрама', 878: 'фантастика', 10770: 'телефильм', 53: 'триллер', 10752: 'военный', 37: 'вестерн', 10759: 'боевик и приключения', 10762: 'детский', 10765: 'фантастика и фэнтези', 10766: 'мыльная опера', 10768: 'война и политика' };
// Общий тестовый ключ TMDB лежит в секрете Worker на Cloudflare, а не в приложении. Он работает, пока пользователь не ввёл свой ключ.
const TM_SHARED = 'https://luma-tmdb-shared.dimakirsch.workers.dev';
const tmHas = () => true;
let tmMatches = {}; try { tmMatches = JSON.parse(localStorage.getItem('luma.m.m') || '{}'); } catch {}
let tmSaveT = 0, tmBusy = 0; const tmWait = [];
const tmSlot = () => new Promise((res) => { const go = () => { tmBusy++; res(); }; tmBusy < 4 ? go() : tmWait.push(go); });
const tmFree = () => { tmBusy--; const n = tmWait.shift(); if (n) n(); };
function tmPersist() { clearTimeout(tmSaveT); tmSaveT = setTimeout(() => { try { if (Object.keys(tmMatches).length > 2500) tmMatches = {}; localStorage.setItem('luma.m.m', JSON.stringify(tmMatches)); } catch {} }, 1500); }
// сопоставление записи TMDB с каталогом; удачные и честные «нет в каталоге» запоминаются
async function tmMatchCached(t, kind) {
  const ck = kind + ':' + t.id;
  if (tmMatches[ck] !== undefined) return tmMatches[ck] || null;
  await tmSlot();
  try { const m = await matchRec(t, kind); tmMatches[ck] = m ? brief(m) : 0; tmPersist(); return m ? tmMatches[ck] : null; }
  catch { return null; } finally { tmFree(); }
}
// ряды TMDB запоминаются на 6 часов: главная открывается сразу, а TMDB и поиск по каталогу не дёргаются заново
const tmRowCacheKey = 'luma.m.rows3';
let tmRows = {}; try { tmRows = JSON.parse(localStorage.getItem(tmRowCacheKey) || '{}'); } catch {}
function tmCachedRow(path, params) {
  const hit = tmRows[path + JSON.stringify(params || {})];
  return hit && Date.now() - hit.at < 6 * 3600e3 ? hit.items : null;
}
async function tmRow(path, params, kind) {
  const hit = tmCachedRow(path, params);
  if (hit) return hit;
  const items = await tmRowFetch(path, params, kind);
  if (items.length) { tmRows[path + JSON.stringify(params || {})] = { at: Date.now(), items }; try { localStorage.setItem(tmRowCacheKey, JSON.stringify(tmRows)); } catch {} }
  return items;
}
async function tmRowFetch(path, params, kind) {
  const j = await tmdb(path, params || {});
  if (path !== '/discover/' + kind) return (j.results || []).filter(x => mobileTmdbShowcase(x,kind,path.endsWith('/upcoming'))).slice(0,20).map(x => mobileTmdbRow(x,kind)).filter(x => x.it);
  const res = (j.results || []).slice(0, 20);
  const out = await Promise.all(res.map(async (t) => { const it = await tmMatchCached(t, kind); return it ? { it: { ...it, alt: t.poster_path || '' }, bd: t.backdrop_path || '', overview: t.overview || '', genres: (t.genre_ids || []).map((g) => TM_GENRES[g]).filter(Boolean), kind } : null; }));
  return out.filter(Boolean);
}
const mobileToday = () => new Date().toISOString().slice(0,10);
function mobileTmdbShowcase(item,kind,upcoming = false) {
  const date = String(item.release_date || item.first_air_date || '');
  return !!item.poster_path && !item.adult && /^\d{4}-\d{2}-\d{2}$/.test(date) && (upcoming ? date > mobileToday() : date <= mobileToday()) && (kind !== 'tv' || !(item.genre_ids || []).some(g => [10763,10764,10767].includes(g)));
}
function mobileTmdbRow(item,kind) {
  return {it:tmdbCard(item,kind),alt:item.poster_path || '',bd:item.backdrop_path || '',genres:(item.genre_ids || []).map(g => TM_GENRES[g]).filter(Boolean),kind};
}
async function mobileTmdbBrowse({anime,sort,genre,page}) {
  const wanted = String(genre || '').toLowerCase().split(',').filter(Boolean);
  const aliases = Object.entries(TM_GENRES).filter(([,value]) => wanted.includes(value)).map(([id]) => id);
  const dateLimit = mobileToday();
  const responses = await Promise.all(['movie','tv'].map(async kind => {
    const date = kind === 'movie' ? 'primary_release_date' : 'first_air_date';
    const params = {page,with_genres:[16,...aliases].join(','),include_adult:'false',[date + '.lte']:dateLimit,sort_by:sort === 'new' ? date + '.desc' : sort === 'rating' ? 'vote_average.desc' : 'popularity.desc'};
    if (anime) params.with_original_language = 'ja';
    if (sort === 'rating') params['vote_count.gte'] = '50';
    const result = await tmdb('/discover/' + kind,params);
    if (!Array.isArray(result.results)) throw new Error('TMDB catalog unavailable');
    const items = result.results.filter(x => mobileTmdbShowcase(x,kind) && anime === (x.original_language === 'ja')).map(x => ({item:tmdbCard(x,kind),popularity:Number(x.popularity) || 0})).filter(x => x.item);
    return {items,more:page < Number(result.total_pages || 1)};
  }));
  const order = (a,b) => sort === 'new' ? b.item.date.localeCompare(a.item.date) : sort === 'rating' ? b.item.tmdb_rating-a.item.tmdb_rating : b.popularity-a.popularity;
  return {items:responses.flatMap(x => x.items).sort(order).map(x => x.item),more:responses.some(x => x.more)};
}


const TV_TYPES = [3, 4, 5, 7], MOVIE_TYPES = [1, 2, 6];
const TMI = (p, size) => 'https://image.tmdb.org/t/p/' + size + p;
function tmdbCardIdentity(value) {
  const match = /^tmdb:(?:(movie|tv):)?([1-9]\d*)$/.exec(String(value));
  return match && Number.isSafeInteger(+match[2]) ? {kind:match[1] || 'movie',id:+match[2]} : null;
}
function tmdbCard(item,kind = item?.media_type) {
  if (!item || !tmdbCardIdentity('tmdb:' + kind + ':' + item.id) || item.adult) return null;
  const name = item.title || item.name || item.original_title || item.original_name;
  if (!name) return null;
  const date = String(item.release_date || item.first_air_date || '');
  const genres = item.genre_ids || item.genres?.map(g => g.id) || [];
  const anime = genres.includes(16) && item.original_language === 'ja';
  const type = genres.includes(16) ? (anime ? (kind === 'tv' ? 7 : 6) : (kind === 'tv' ? 5 : 2)) : kind === 'movie' ? 1 : genres.some(g => [10763,10764,10767].includes(g)) ? 4 : 3;
  return {id:'tmdb:' + kind + ':' + item.id,tmdbId:Number(item.id),kind,type,name,origin_name:item.original_title || item.original_name || '',poster:item.poster_path ? TMI(item.poster_path,'w342') : '',year:Number(date.slice(0,4)) || 0,date,tmdb_rating:Number(item.vote_average) || 0,overview:item.overview || ''};
}
async function mobileTmdbInfo({kind,id}) {
  const x = await tmdb('/' + kind + '/' + id,{append_to_response:'images,recommendations,external_ids,credits' + (kind === 'tv' ? ',aggregate_credits' : ''),include_image_language:'ru,en,ja,null'});
  if (Number(x.id) !== id) throw new Error('TMDB identity mismatch');
  const card = tmdbCard(x,kind);
  if (!card) throw new Error('TMDB title unavailable');
  const credit = p => ({id:p.id,tmdb:true,name:p.name || p.original_name,avatar_url:p.profile_path ? TMI(p.profile_path,'w185') : '',role:p.character || (p.roles || []).map(r => r.character).filter(Boolean).slice(0,2).join(', ')});
  const actors = (x.aggregate_credits?.cast || x.credits?.cast || []).filter(p => p.id).map(credit);
  const directors = [...new Map((x.aggregate_credits?.crew || x.credits?.crew || []).filter(p => p.id && (p.job === 'Director' || p.jobs?.some(j => j.job === 'Director'))).map(p => [p.id,credit(p)])).values()];
  const runtime = x.runtime || x.episode_run_time?.[0];
  const country = (x.production_countries || []).map(c => {
    const code = String(c?.iso_3166_1 || '').toUpperCase();
    const region = /^[A-Z]{2}$/.test(code) && typeof tvRegion === 'function' ? tvRegion(code) : '';
    return region && region !== code ? region : c?.name || region;
  }).filter(Boolean);
  const seasons = (x.seasons || []).filter(s => s.season_number > 0 && s.episode_count > 0);
  let overview = x.overview;
  if (!overview) {
    const english = await Promise.race([tmdb('/' + kind + '/' + id,{language:'en-US'}).catch(() => null),wait(4000).then(() => null)]);
    if (Number(english?.id) === id) overview = english.overview;
  }
  return {...card,_tmdb:x,episodes:Object.fromEntries(seasons.map(s => [s.season_number,Array.from({length:s.episode_count},(_,i) => i+1)])),people:{actors,directors},info:{description:overview || '',genre:(x.genres || []).map(g => g.name),country,time:runtime ? runtime + ' мин.' : '',premier:card.date,director:directors.map(p => p.name)}};
}
async function mobileExactLumaSource(d) {
  const titleKey = value => String(value || '').toLowerCase().replace(/ё/g,'е').normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const names = [d.name,d.origin_name].filter((s,i,a) => titleKey(s) && a.findIndex(x => titleKey(x) === titleKey(s)) === i);
  if (!names.length || !d.year) return null;
  const results = await Promise.all(names.map(name => Promise.race([search(name),wait(6000).then(() => null)]).catch(() => null)));
  if (results.some(list => !Array.isArray(list))) return null;
  const ids = new Set();
  for (const row of results.flat()) {
    if (!/^\d+$/.test(String(row.id)) || Number(row.type) !== d.type || Number(row.year) !== d.year) continue;
    const aliases = [row.name,row.origin_name].map(titleKey);
    if (names.every(n => aliases.includes(titleKey(n)))) ids.add(Number(row.id));
  }
  if (ids.size !== 1) return null;
  const [id] = ids;
  const source = await Promise.race([info(id),wait(5000).then(() => null)]).catch(() => null);
  if (!source?.iframe_uri || Number(source.id) !== id) return null;
  const imdb = d._tmdb.external_ids?.imdb_id || d._tmdb.imdb_id;
  const sourceImdb = source.external_ids?.imdb || source.external_ids?.imdb_id;
  const sourceTmdb = source.external_ids?.tmdb || source.external_ids?.tmdb_id;
  if ((imdb && sourceImdb && String(imdb) !== String(sourceImdb)) || (sourceTmdb && Number(sourceTmdb) !== d.tmdbId)) return null;
  if (d.kind === 'tv' && !seasonsOf(source).some(s => s.episodes.length)) return null;
  return source;
}
function mobileLumaPlayable(d,season,episode) {
  return !d._tmdb || !!d.iframe_uri && (d.kind === 'movie' || (d._lumaEpisodes?.[season] || []).some(e => String(e) === String(episode)));
}
const tmCache = new Map();
async function tmdb(path, params = {}) {
  const key = S.secrets && S.secrets.tmdb, shared = !key;   // своего ключа нет: идём через общий посредник
  const u = new URL((shared ? TM_SHARED : 'https://api.themoviedb.org') + (shared ? '/3' : '/3') + path);
  u.searchParams.set('language', 'ru-RU');
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const headers = { Accept: 'application/json' };
  if (key) { if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key; else u.searchParams.set('api_key', key); }
  const ck = u.toString(); if (tmCache.has(ck)) return tmCache.get(ck);
  const r = await fetch(u, { headers, signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? (shared ? 'SHARED' : 'BAD_KEY') : 'HTTP ' + r.status);
  const v = await r.json(); tmCache.set(ck, v); return v;
}
const nrm = (x) => String(x || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim();
const nameOk = (a, b) => { a = nrm(a); b = nrm(b); return !!a && !!b && (a === b || (a.length >= 5 && b.length >= 5 && (a.includes(b) || b.includes(a)))); };
const tmFindCache = new Map();
function tmFind(d) {
  const ck = d.id; if (tmFindCache.has(ck)) return tmFindCache.get(ck);
  const p = tmFindRaw(d); tmFindCache.set(ck, p); p.catch(() => tmFindCache.delete(ck)); return p;
}
async function tmFindRaw(d) {
  if (d._tmdb) return mobileTmdbArt(d._tmdb,d.kind,d.info?.description || '',true);
  const kind = TV_TYPES.includes(Number(d.type)) ? 'tv' : 'movie';
  let found = null;
  for (const q of [...new Set([d.origin_name, d.name].filter(Boolean))]) {
    const p = { query: q };
    if (d.year) p[kind === 'tv' ? 'first_air_date_year' : 'year'] = d.year;
    let j = await tmdb('/search/' + kind, p);
    if (!(j.results || []).length && d.year) { delete p.year; delete p.first_air_date_year; j = await tmdb('/search/' + kind, p); }
    found = (j.results || []).find((r) => nameOk(r.title || r.name, d.name) || nameOk(r.original_title || r.original_name, d.origin_name)) || null;
    if (found) break;
  }
  if (!found) return null;
  const x = await tmdb('/' + kind + '/' + found.id, { append_to_response: 'images,recommendations,external_ids', include_image_language: 'ru,en,null' });
  const sourceYear=Number(String(x.first_air_date||x.release_date||'').slice(0,4))||0;
  const exact=[d.name,d.origin_name].map(nrm).filter(Boolean).some(n=>[x.name,x.original_name,x.title,x.original_title].map(nrm).includes(n));
  let overview=exact&&Number(x.id)===Number(found.id)&&sourceYear&&d.year&&Math.abs(sourceYear-Number(d.year))<=1?String(x.overview||'').trim():'';
  if (!overview && exact && Number(x.id)===Number(found.id) && sourceYear && d.year && Math.abs(sourceYear-Number(d.year))<=1) {
    try { const fallback=await tmdb('/'+kind+'/'+found.id,{language:'en-US'}); if(Number(fallback.id)===Number(found.id)) overview=String(fallback.overview||'').trim(); } catch {}
  }
  return mobileTmdbArt(x,kind,overview,exact && sourceYear === Number(d.year));
}
function mobileTmdbArt(x,kind,overview,verified = false) {
  const bds = (x.images?.backdrops || []).slice().sort((a,b) => b.vote_average-a.vote_average).slice(0,14).map(b => b.file_path);
  const logos = x.images?.logos || [];
  const logo = (logos.find(l => l.iso_639_1 === 'ru') || logos.find(l => l.iso_639_1 === 'en') || logos[0])?.file_path || '';
  return {kind,tmdb:x.id,vote:Number(x.vote_average) || 0,imdb:x.imdb_id || x.external_ids?.imdb_id || '',backdrop:x.backdrop_path || bds[0] || '',shots:bds,logo,overview,recs:(x.recommendations?.results || []).slice(0,16),record:verified ? {...x,media_type:kind} : null};
}
async function matchRec(t, kind) {
  const types = kind === 'tv' ? TV_TYPES : MOVIE_TYPES;
  const title = t.title || t.name, orig = t.original_title || t.original_name;
  const year = Number(String(t.release_date || t.first_air_date || '').slice(0, 4)) || 0;
  for (const q of [...new Set([title, orig].filter(Boolean))]) {
    const items = await search(q);
    const hit = items.find((it) => types.includes(it.type) && (!year || !it.year || Math.abs(it.year - year) <= 1) && (nameOk(it.name, title) || nameOk(it.name, orig) || nameOk(it.origin_name, orig) || nameOk(it.origin_name, title)));
    if (hit) return hit;
  }
  return null;
}
// Rotten Tomatoes и Metacritic через OMDb (ключ приезжает с резервной копией); ответы запоминаются на 3 дня
let omdbC = {}; try { omdbC = JSON.parse(localStorage.getItem('luma.m.omdb') || '{}'); } catch {}
async function omdbRatings(imdb) {
  const key = S.secrets && S.secrets.omdb; if (!key || !imdb) return null;
  const c = omdbC[imdb]; if (c && Date.now() - c.at < 3 * 86400e3) return c;
  const r = await fetch('https://www.omdbapi.com/?i=' + encodeURIComponent(imdb) + '&apikey=' + encodeURIComponent(key));
  const j = await r.json(); if (j.Response === 'False') return null;
  const get = (n) => (j.Ratings || []).find((x) => x.Source === n)?.Value || '';
  const rt = parseInt(get('Rotten Tomatoes')) || 0, mc = parseInt(get('Metacritic')) || 0;
  omdbC[imdb] = { at: Date.now(), rt, mc };
  try { localStorage.setItem('luma.m.omdb', JSON.stringify(omdbC)); } catch {}
  return omdbC[imdb];
}
