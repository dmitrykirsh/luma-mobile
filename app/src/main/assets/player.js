'use strict';
/* Плеер Luma для телефона: видео играет нативный ExoPlayer под прозрачной страницей, а управление, меню и субтитры рисует этот интерфейс.
   Жесты: тап — панель, двойной тап — ±10 с или пауза, свайп вбок — перемотка, свайп вверх и вниз — громкость (справа) и яркость (слева). */
const NP = { on: false, d: null, seasons: [], season: null, episode: null, key: '', data: null, src: null, prev: null, st: { p: 0, d: 0, pl: false, b: false, w: false }, menu: '', secs: [], audioNames: [], token: 0, ui: false, uiT: 0, lastSave: 0, subApplied: '', scrub: null, skipSec: null };
let aoMobileRequestId=0, aoMobilePlaySequence=0;
const aoMobilePending=new Map();
window.lumaAnimeOnResolve=(id,raw)=>{const p=aoMobilePending.get(Number(id));if(!p)return;aoMobilePending.delete(Number(id));clearTimeout(p.timer);try{p.resolve(JSON.parse(raw));}catch{p.resolve({error:'NETWORK'});}};
function aoMobileResolve(payload){return new Promise(resolve=>{const id=++aoMobileRequestId,timer=setTimeout(()=>{aoMobilePending.delete(id);resolve({error:'NETWORK'});},30000);aoMobilePending.set(id,{resolve,timer});try{NATIVE.aoResolveAsync(JSON.stringify(payload),id);}catch{clearTimeout(timer);aoMobilePending.delete(id);resolve({error:'NETWORK'});}});}
const npFmt = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const npPrefs = () => (S.player = S.player || {});
const NP_SCREEN_MODES = [['fit', 'Вписать'], ['zoom', 'Заполнить с обрезкой'], ['fill', 'Растянуть']];
function npScreenMode() {
  const value = npPrefs().screen;
  return NP_SCREEN_MODES.some(([mode]) => mode === value) ? value : 'fit';
}
const sprites = new Map();
const NPI = {
  play: '<svg viewBox="0 0 24 24" class="f"><path d="M7 4.500v15l13-7.500z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" class="f"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
  prev: '<svg viewBox="0 0 24 24" class="f"><path d="M6 5h2.400v14H6zM20 5.500v13L9.500 12z"/></svg>',
  next: '<svg viewBox="0 0 24 24" class="f"><path d="M15.600 5H18v14h-2.400zM4 5.500v13L14.500 12z"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  screen: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 11V9h2m6 6h2v-2"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>',
  rew: '<svg viewBox="0 0 24 24"><path d="M3.500 12a8.500 8.500 0 1 0 2.700-6.200"/><path d="M3 3.800v4.700h4.700"/></svg>',
  fwd: '<svg viewBox="0 0 24 24"><path d="M20.500 12a8.500 8.500 0 1 1-2.700-6.200"/><path d="M21 3.800v4.700h-4.700"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600l1.400 1.400M17 17l1.400 1.400M5.600 18.400L7 17M17 7l1.400-1.400"/></svg>',
  vol: '<svg viewBox="0 0 24 24"><path d="M4 9.500v5h3.500l4.500 3.800V5.700L7.500 9.500z"/><path d="M15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11"/></svg>'
};

/* ---------- запуск и закрытие ---------- */
function npDom() {
  const el = $('#np'); if (el.dataset.ready) return; el.dataset.ready = 1;
  el.innerHTML = `<div class="np-load"><div class="spin"></div></div><div class="np-buf hidden"><div class="spin"></div></div>
    <div class="np-live-error hidden"><span role="status">Канал сейчас недоступен</span><button type="button" class="btn" id="npLiveRetry">Повторить</button></div>
    <div class="np-touch" id="npTouch"></div><div class="np-shade"></div>
    <div class="np-fb l"></div><div class="np-fb r"></div><div class="np-hint hidden"></div>
    <div class="np-top"><button type="button" class="np-ib" id="npBack" aria-label="Закрыть плеер">${NPI.back}</button><div class="np-title"><b></b><span></span></div><span class="np-live-badge lv hidden" id="npLiveBadge">В эфире</span><button type="button" class="watch-trigger vod hidden" id="npSource" aria-haspopup="dialog"></button><button type="button" class="np-ib np-screen" id="npScreen" aria-haspopup="dialog">${NPI.screen} Экран</button></div>
    <div class="np-mid"><button class="np-ib m" id="npPrev" aria-label="Предыдущее">${NPI.prev}</button><button class="np-ib big" id="npToggle" aria-label="Пауза">${NPI.pause}</button><button class="np-ib m" id="npNext" aria-label="Следующее">${NPI.next}</button></div>
    <div class="np-sub"></div>
    <div class="np-skip hidden"><button id="npSkip"><span></span></button></div>
    <div class="np-bot"><div class="np-seek" id="npSeek"><div class="np-thumb hidden"><div class="img"></div><span></span></div><div class="rail"><i class="pos"></i></div><b class="knob"></b></div>
      <div class="np-times"><span class="t0">0:00</span><span class="t1">0:00</span></div>
      <div class="np-chips"><button class="lv" data-m="list">Каналы</button><button class="lv" data-m="prog">Программа</button><button class="lv" data-m="src">Источники</button><button class="vod" data-m="eps">Серии</button><button data-m="quality">Качество</button><button data-m="audio">Звук</button><button data-m="processing">Динамика</button><button class="vod" data-m="subs">Субтитры</button><button class="vod" data-m="speed">Скорость</button><button class="lv" data-m="star">В избранное</button></div></div>
    <div class="np-menu-backdrop hidden" id="npMenuBackdrop" aria-hidden="true"></div>
    <section class="np-menu hidden" id="npMenu" role="dialog" aria-modal="true" aria-labelledby="npMenuTitle">
      <header class="np-menu-head"><h3 id="npMenuTitle"></h3><button type="button" id="npMenuClose" class="np-ib" aria-label="Закрыть меню">${NPI.close}</button></header>
      <div class="ml" id="npMenuBody"></div>
    </section>`;
  $('#npBack').onclick = () => window.npBack();
  $('#npSource').onclick = () => mobileWatchMenu(NP.d,NP.season,NP.episode,true);
  const screen = $('#npScreen');
  screen.onclick = () => openMenu('screen', screen);
  NATIVE.npSetScreenMode?.(npScreenMode());
  NATIVE.npCmd('cinemaNight', npPrefs().cinemaNight ? 1 : 0);
  NATIVE.npCmd('cinemaBoost', Number(npPrefs().cinemaBoost) || 1);
  $('#npLiveRetry').onclick = () => {
    if (NP.live?.failed) tvPlay(NP.live.ch, 0, false);
    else if (NP.reserve?.failed) {
      const {choice, catalog, startMs, playing, speed, started} = NP.reserve;
      aoMobileStartReserve(NP.d, NP.episode, choice, catalog, {startMs: started ? NP.st.p : startMs, playing, speed});
    }
  };
  $('#npToggle').onclick = () => { NATIVE.npCmd('toggle', 0); npUi(3500); };
  $('#npPrev').onclick = () => (NP.live ? tvZap(-1) : npNext(-1));
  $('#npNext').onclick = () => (NP.live ? tvZap(1) : npNext(1));
  $('#npSkip').onclick = () => npDoSkip();
  $$('.np-chips button').forEach(b => b.onclick = () => {
    if (NP.live && b.dataset.m === 'star') tvChip(b.dataset.m);
    else openMenu(b.dataset.m, b);
  });
  $('#npMenuClose').onclick = closeMenu;
  $('#npMenuBackdrop').onclick = closeMenu;
  $('#npMenu').onkeydown = event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    closeMenu();
  };
  bindTouch(); bindSeek();
  $('#npMenu').addEventListener('click', onMenuClick);
}
async function playItem(d, seasons, season, episode, opts = {}) {
  if (!NATIVE || !NATIVE.npStart) { toast('Плеер недоступен'); return; }
  let aoResult=null, aoVoice='';
  if(d._ao){
    const list=d._ao.translations?.[String(episode)]||[], preferred=opts.voice||d._aoSelectedVoice||S.extra?.watchPrefs?.[d.id]?.voice||'';
    if(preferred&&!list.includes(preferred)){toast('Озвучка «'+preferred+'» недоступна для этой серии. Выберите другую.');return;}
    aoVoice=list.includes(preferred)?preferred:(list.find(v=>v!=='jap')||list[0]||'');
    if(!aoVoice){toast('Для этой серии нет доступной озвучки');return;}
    const status=animeOnStatus();
    if(!status.connected){toast('Войдите в AnimeOn для просмотра');animeOnDialog();return;}
    const request=++aoMobilePlaySequence, playerToken=NP.token, origin=opts.origin;
    toast('Подключаем AnimeOn…');
    aoResult=await aoMobileResolve({animeId:d._ao.animeId,episode:Number(episode),translation:aoVoice});
    if(request!==aoMobilePlaySequence||NP.token!==playerToken||(origin&&!alivePg(origin)))return;
    if(!aoResult.url){toast(aoResult.error==='AUTH_REQUIRED'?'Войдите в AnimeOn заново':'Не удалось открыть серию AnimeOn');return;}
    d._aoSelectedVoice=aoVoice;
    const prefs=((S.extra ||= {}).watchPrefs ||= {}), old=prefs[d.id]||{};
    if(old.voice!==aoVoice){prefs[d.id]={...old,mode:old.mode||'auto',voice:aoVoice,ts:Math.max(Date.now(),Number(old.ts||0)+1)};save();}
  }
  const key = progKey(d.id, season, episode);
  const resume = opts.fromStart ? null : resumeInfo(d.id, season, episode);
  if (aoResult) addHistory(d,season,episode);
  const token = npOpenVod(d, seasons, season, episode, key, {audioIndex: aoResult ? Number(aoResult.audioIndex) || 0 : null});
  if(aoResult){NP.secs=(aoResult.skips||[]).filter(x=>['op','ed'].includes(x.type)&&Number.isFinite(x.start)&&Number.isFinite(x.end)&&x.start>=0&&x.end>x.start&&x.end-x.start<=300);NATIVE.npStart(JSON.stringify({url:aoResult.url,ua:NP_UA,referer:'https://animeon.cc/',startMs:resume?Math.floor(resume.t*1000):0,subs:[]}));return;}
  NP.pendingWatch = {resolving:true};
  let target;
  try { target = await mobileWatchResolve('luma',d,season,episode); }
  catch (error) { if (token === NP.token) npFail(error.message === 'NO_EPISODE' ? 'Для этой серии нет потока' : 'Не удалось получить поток'); return; }
  if (token !== NP.token) return;
  if (resume) toast('Продолжаем с ' + fmtTime(resume.t));
  mobileWatchStart(target,Math.floor((resume?.t || 0)*1000),null,true);
}

function npOpenVod(d, seasons, season, episode, key, {audioIndex = null, reserve = null} = {}) {
  const token = ++NP.token;
  if (NP.pendingWatch) clearTimeout(NP.pendingWatch.timer);
  Object.assign(NP, {
    on: true, completed: false, d, seasons, season, episode, key, reserve, tr: null, sourceVideo: false,
    provider:null, watch:null, pendingWatch:null,
    secs: [], prev: null, src: null, data: null, st: { p: 0, d: 0, pl: false, b: true, w: true },
    lastSave: 0, subApplied: '', scrub: null, skipSec: null, aoAudioIndex: audioIndex, audioNames: [], npSeason: null
  });
  npDom();
  tvClean();
  $('#npSource').classList.add('hidden');
  const el = $('#np');
  $('.np-chips',el).scrollLeft = 0;
  el.classList.remove('hidden');
  document.body.classList.add('np');
  document.documentElement.classList.add('np');
  npApplySubSize(); npSubLast = null; window.npCue('');
  try { NATIVE.playerMode(true); } catch {}
  $('#np .np-load').classList.remove('hidden');
  $('#np .np-buf').classList.add('hidden');
  $('#np .np-title b').textContent = d.name;
  $('#np .np-title span').textContent = reserve ? `Серия ${episode} · Резерв` :
    season ? `Сезон ${season} · Серия ${episode}` : [d.year, TYPES[d.type]].filter(Boolean).join(' · ');
  $('#npPrev').classList.toggle('hidden', !season);
  $('#npNext').classList.toggle('hidden', !season);
  $('.np-chips [data-m=eps]').classList.toggle('hidden', !season);
  paintSeek(0, 0);
  closeMenu();
  npUi(5000);
  return token;
}

function aoMobileStartReserve(item, episode, choice, catalog, restore = {}) {
  if (!choice || !NATIVE?.aoResolveReserve) { toast('Резервный плеер недоступен'); return; }
  if (NP.on && !NP.reserve) npClose(true);
  if (NP.reserve) {
    if (NP.reserve.started && !NP.completed) storeProgress(NP.key, NP.st.p / 1000, NP.st.d / 1000);
    NATIVE.aoCancelReserve(NP.token);
    NATIVE.npStop();
  }
  aoMobilePlaySequence++;
  const season = '1';
  const key = mobileSourceProgressKey('external', choice.id, item.id, season, episode);
  const previous = S.history.find(h => String(h.id) === String(item.id) && String(h.season) === season && Number(h.episode) === Number(episode));
  const synced = aoMobileWasReserve(previous) && !previous.reserveId && previous.voice === choice.voice ? resumeInfo(item.id, season, episode) : null;
  const startMs = restore.startMs ?? Math.floor((resumeInfo(key)?.t || synced?.t || 0) * 1000);
  const reserve = { choice, catalog, startMs, playing: restore.playing ?? true, speed: restore.speed ?? 1, resolving: true };
  const seasons = [{ season, episodes: Array.from(catalog.keys(), Number).sort((a, b) => a - b) }];
  const token = npOpenVod(item, seasons, season, episode, key, {reserve});
  try { NATIVE.aoResolveReserve(choice.url, token); }
  catch { npReserveFail(); }
}

window.lumaAnimeReserveStream = (token, input) => {
  const reserve = NP.reserve;
  if (!NP.on || NP.token !== token || !reserve?.resolving) return;
  reserve.resolving = false;
  let stream;
  try { stream = JSON.parse(input); } catch {}
  if (!stream?.url) { npReserveFail(); return; }
  reserve.quality = stream.quality;
  NATIVE.npStart(JSON.stringify({
    url: stream.url, ua: NP_UA, referer: 'https://kodikplayer.com/', startMs: reserve.startMs,
    playing: reserve.playing, speed: reserve.speed, animeReserve: true, subs: []
  }));
};

function npReserveFail() {
  if (!NP.reserve) return;
  NP.reserve.resolving = false;
  NP.reserve.failed = true;
  NATIVE.npStop();
  $('#np .np-load').classList.add('hidden');
  $('#np .np-buf').classList.add('hidden');
  const failure = $('#np .np-live-error');
  $('[role=status]', failure).textContent = 'Резервный поток не загрузился';
  failure.classList.remove('hidden');
  npUi(0);
}

function npFail(msg) {
  if (NP.reserve) { npReserveFail(); return; }
  const d = NP.d;
  if (NP.live || NP.sourceVideo || !d || !d.iframe_uri) { toast(msg); npClose(true); return; }
  toast(msg + ' — открываем плеер сайта'); npClose(true); openEmbed(d, NP.season, NP.episode);
}
/** Запасной вариант: родной плеер сайта в рамке на весь экран (ландшафт), если поток не удалось получить. */
function openEmbed(d, season, episode) {
  const pg = pushPage(); pg.classList.add('embed');
  let url = d.iframe_uri || '';
  try { const u = new URL(url); if (season) { u.searchParams.set('season', season); u.searchParams.set('episode', episode); } url = u.toString(); } catch {}
  pg.innerHTML = `${backBtn()}<iframe allow="autoplay; fullscreen; encrypted-media" allowfullscreen src="${esc(url)}"></iframe>`;
  pg._onClose = () => { try { NATIVE.playerMode(false); } catch {} };
  try { NATIVE.playerMode(true); } catch {}
}
function npClose(silent, finished = false) {
  if (!NP.on) return;
  if (typeof sheetEl !== 'undefined' && sheetEl?._watchBack) { sheetEl._onClose = null; closeSheet(); }
  try { if (!finished && !NP.completed && !NP.pendingWatch && (!NP.reserve || NP.reserve.started) && NP.st.d > 120000) storeProgress(NP.key, NP.st.p / 1000, NP.st.d / 1000); } catch {}
  if (NP.pendingWatch) clearTimeout(NP.pendingWatch.timer);
  NP.watch = NP.pendingWatch = NP.provider = null;
  $('#npSource').classList.add('hidden');
  if (NP.reserve) NATIVE.aoCancelReserve(NP.token);
  if (NP.reserve?.failed) $('#np .np-live-error [role=status]').textContent = 'Канал сейчас недоступен';
  NP.reserve = null;
  NP.resetGesture?.(); NP.on = false; NP.token++; aoMobilePlaySequence++; clearTimeout(NP.uiT); tvClean();
  try { if (window.syncAfterPlay) syncAfterPlay(); } catch {}
  try { NATIVE.npStop(); NATIVE.playerMode(false); } catch {}
  document.body.classList.remove('np'); document.documentElement.classList.remove('np');
  $('#np').classList.add('hidden'); closeMenu();
  if (typeof refreshAfterPlay === 'function') refreshAfterPlay();
  else if (typeof PG !== 'undefined') PG.at(-1)?._refreshAo?.();
}
window.npBack = () => {
  if (!NP.on) return false;
  if (NP.menu) { closeMenu(); return true; }
  if (NP.pendingWatch?.rollback) { mobileWatchAbort('Смена источника отменена'); return true; }
  npClose(); return true;
};
window.npPauseIfPlaying = () => {
  if (NP.reserve?.resolving) NP.reserve.playing = false;
  if (NP.on && NP.st.w) NATIVE.npCmd('pause', 0);
};

/* ---------- состояние от плеера ---------- */
window.npState = (s) => {
  if (!NP.on) return;
  if (NP.live && !tvLiveState(s)) return;
  if (NP.reserve?.resolving || NP.reserve?.failed || NP.pendingWatch?.resolving) return;
  if (NP.pendingWatch?.ready && !s.b && !mobileWatchCommit(s)) return;
  NP.st = s;
  const p = s.p / 1000, d = s.d / 1000;
  if (NP.completed && s.pl && d > 0 && p < d - 45) NP.completed = false;
  if (d && !NP.scrub) paintSeek(p, d);
  if (!NP.live) {
    $('#np .np-load').classList.toggle('hidden', !(s.b && s.p < 1500));
    $('#np .np-buf').classList.toggle('hidden', !(s.b && s.p >= 1500));
  }
  const pb = $('#npToggle'); pb.setAttribute('aria-label', s.w ? 'Пауза' : 'Воспроизвести'); const html = s.w ? NPI.pause : NPI.play; if (pb.dataset.i !== (s.w ? 'p' : 'q')) { pb.innerHTML = html; pb.dataset.i = s.w ? 'p' : 'q'; }
  npSkipCheck(p);
  if (!NP.pendingWatch && !NP.completed && (!NP.reserve || NP.reserve.started) && Date.now() - NP.lastSave > 5000 && d > 120 && s.p > 3000) { NP.lastSave = Date.now(); storeProgress(NP.key, p, d); }
};
window.npEvent = (ev, msg) => {
  if (!NP.on) return;
  if (NP.live) { tvEvent(ev, msg); return; }
  if (NP.reserve?.resolving || NP.reserve?.failed || NP.pendingWatch?.resolving) return;
  if (NP.pendingWatch) {
    if (ev === 'ready') NP.pendingWatch.ready = true;
    if (ev === 'ended' || ev === 'error' || ev === 'promoVerificationError') {
      const blocked = ev === 'promoVerificationError';
      mobileWatchAbort(blocked ? 'Не удалось проверить этот поток.' : 'Не удалось открыть видео',blocked);
      return;
    }
  }
  if (ev === 'firstFrame' && NP.reserve && !NP.reserve.started) {
    NP.reserve.started = true;
    const { choice } = NP.reserve;
    addHistory(NP.d, NP.season, NP.episode, {source:'external', voice:choice.voice, aoSlug:String(NP.d.id).slice(3), reserveId:choice.id});
    npUi(3500);
  }
  if (ev === 'ready') { $('#np .np-load').classList.add('hidden'); npApplyAoAudio(); npApplyPrefs(); }
  else if (ev === 'ended') { NP.completed = true; storeProgress(NP.key, 1e9, 1e9); if (!npNext(1, true)) npClose(false, true); }
  else if (ev === 'promo' || ev === 'promoRetry') { if (Date.now() - (NP.promoAt || 0) > 30000) { NP.promoAt = Date.now(); toast('Источник временно отдаёт рекламу. Ищем чистый поток…'); } }
  else if (ev === 'promoVerificationError') { toast('Не удалось проверить этот поток.'); npClose(); }
  else if (ev === 'fallback') toast('Видео 1080p не запустилось, включаем обычный поток');
  else if (ev === 'error') npFail('Ошибка воспроизведения' + (msg ? ' (' + msg + ')' : ''));
  else if (ev === 'tracks') { npApplyAoAudio(); if (NP.menu) renderMenu(); npPaintChips(); }
};
function paintSeek(p, d) {
  const r = d > 0 ? Math.min(1, p / d) * 100 : 0;
  $('#np .pos').style.width = r + '%'; $('#np .knob').style.left = r + '%';
  $('#np .t0').textContent = npFmt(p); $('#np .t1').textContent = npFmt(d);
}
function npSkipCheck(p) {
  const btn = $('#np .np-skip'); if (!btn) return;
  const sec = NP.secs.find((x) => p >= x.start && p < x.end - 1);
  if (!sec) { btn.classList.add('hidden'); NP.skipSec = null; return; }
  NP.skipSec = sec;
  const next = sec.type === 'titer';
  if (next && !npHasNext()) { btn.classList.add('hidden'); NP.skipSec = null; return; }
  $('span', btn).textContent = next ? 'Следующая серия' : 'Пропустить заставку';
  btn.classList.remove('hidden');
}
function npDoSkip() {
  const s = NP.skipSec; if (!s) return;
  if (s.type === 'titer') { if (!npNext(1)) return; } else NATIVE.npCmd('seekTo', s.end * 1000);
  $('#np .np-skip').classList.add('hidden'); NP.skipSec = null;
}

/* ---------- серии ---------- */
const npList = () => { const out = [], seen = new Set(); for (const s of NP.seasons) for (const e of s.episodes) { const key = JSON.stringify([String(s.season), String(e)]); if (seen.has(key)) continue; seen.add(key); out.push([s.season, e]); } return out; };
function npHasNext() { if (!NP.season) return false; const l = npList(); const i = l.findIndex(([s, e]) => String(s) === String(NP.season) && String(e) === String(NP.episode)); return i >= 0 && i < l.length - 1; }
function npNext(dir, finished = false) {
  if (!NP.season) return false;
  const l = npList(); const i = l.findIndex(([s, e]) => String(s) === String(NP.season) && String(e) === String(NP.episode));
  if (i < 0) return false;
  const n = l[i + dir]; if (!n) return false;
  try { if (!finished && !NP.pendingWatch && !NP.reserve && !NP.completed && NP.st.d > 120000) storeProgress(NP.key, NP.st.p / 1000, NP.st.d / 1000); } catch {}
  npPlayEpisode(n[0],n[1]); return true;
}
function npPlayEpisode(season, episode) {
  const item = NP.d;
  if (NP.reserve) {
    const {catalog, choice} = NP.reserve;
    const match = catalog.get(String(episode))?.find(option => option.voice === choice.voice);
    if (match) aoMobileStartReserve(item, episode, match, catalog);
    else { NP.aoPendingEpisode = {season, episode}; openMenu('reservechoose'); }
    return;
  }
  const list = item?._ao?.translations?.[String(episode)] || [];
  const preferred = item?._aoSelectedVoice || S.extra?.watchPrefs?.[item?.id]?.voice;
  if (item?._ao && preferred && !list.includes(preferred)) {
    NP.aoPendingEpisode = {season, episode};
    openMenu('aochoose');
    return;
  }
  playItem(item, NP.seasons, season, episode);
}

/* ---------- запомненные озвучка и субтитры ---------- */
function npAudioName(a) {
  const m = String(a.name || '').match(/(\d+)\s*$/); const idx = m ? Number(m[1]) : (/^\d+$/.test(String(a.name || '')) || a.name ? -1 : a.i);
  const nm = NP.audioNames[idx >= 0 ? idx : a.i];
  const lang = { ru: 'Русский', uk: 'Украинский', en: 'English' }[String(a.lang || '').slice(0, 2)] || '';
  return nm ? `${nm}` + (lang ? ` · ${lang}` : '') : (a.name || lang || 'Дорожка ' + (a.i + 1));
}
function npApplyPrefs() {
  let tr; try { tr = JSON.parse(NATIVE.npTracks()); } catch { return; }
  const pf = npPrefs();
  if (pf.audio && !NP.d?._ao) { const a = (tr.audio || []).find((x) => npAudioName(x) === pf.audio && !x.sel); if (a) NATIVE.npSelect('audio', a.g, a.t); }
  if (pf.sub && NP.subApplied !== NP.key) { const t = (tr.text || []).find((x) => x.name === pf.sub); if (t) NATIVE.npSelect('text', t.g, t.t); }
  NP.subApplied = NP.key; npPaintChips();
}
function npApplyAoAudio(){if(NP.aoAudioIndex==null)return;let tr;try{tr=JSON.parse(NATIVE.npTracks());}catch{return;}const audio=(tr.audio||[]).slice().sort((a,b)=>a.i-b.i),track=audio[NP.aoAudioIndex];if(!track)return;NP.aoAudioIndex=null;if(!track.sel)NATIVE.npSelect('audio',track.g,track.t);}
/* значения на кнопках: что сейчас выбрано */
function npPaintChips() {
  let tr = {}; try { tr = JSON.parse(NATIVE.npTracks()); } catch { return; }
  const set = (m, label, val) => { const b = $(`.np-chips [data-m=${m}]`); if (b) b.innerHTML = esc(label) + (val ? ` <em>${esc(val)}</em>` : ''); };
  const aud = (tr.audio || []).find((x) => x.sel), txt = (tr.text || []).find((x) => x.sel);
  set('audio', NP.reserve ? 'Озвучка' : 'Звук', NP.reserve?.choice.voice || (aud ? npAudioName(aud) : ''));
  set('subs', 'Субтитры', tr.textOff || !txt ? 'выкл' : String(txt.name || '').replace(/\s*-\s*\d+$/, ''));
  const height = NP.st.vh || NP.reserve?.quality;
  set('quality', 'Качество', tr.autoVideo && !NP.reserve ? 'авто' + (height ? ' · ' + height + 'p' : '') : (height ? height + 'p' : ''));
  set('speed', 'Скорость', Math.abs((tr.speed || 1) - 1) < 0.01 ? '' : (tr.speed || 1) + '×');
}

/* ---------- субтитры: рисуем сами ---------- */
const NP_SUB_SIZES = [['s', 'Мелкие'], ['m', 'Обычные'], ['l', 'Крупные']];
let npSubLast = null;
function npApplySubSize() { $('#np').dataset.sub = npPrefs().subSize || 'm'; }
window.npCue = (t) => {
  if (t === npSubLast) return; npSubLast = t;
  const el = $('#np .np-sub'); if (!el) return;
  const h = esc(t || '').replace(/\r?\n/g, '<br>');
  el.innerHTML = h ? `<span>${h}</span>` : ''; el.classList.toggle('on', !!h);
};

/* ---------- панель: показать и спрятать ---------- */
function npUi(ms = 3500) {
  const el = $('#np'); el.classList.add('ui'); NP.ui = true; clearTimeout(NP.uiT);
  if (ms && !NP.live?.failed) NP.uiT = setTimeout(() => { if (!NP.menu && !NP.scrub) { el.classList.remove('ui'); NP.ui = false; } }, ms);
  npPaintChips();
}
function npUiHide() { clearTimeout(NP.uiT); $('#np').classList.remove('ui'); NP.ui = false; }

/* ---------- жесты ---------- */
function bindTouch() {
  const t = $('#npTouch');
  let g = null, lastTap = 0, lastTapRegion = -1, tapT = 0;
  NP.resetGesture = () => { g = null; clearTimeout(tapT); lastTap = 0; lastTapRegion = -1; NP.resetSeek?.(); if (NP.scrub) { NP.scrub = null; hideThumb(); const duration = NP.st.d / 1000; if (duration > 0) paintSeek(NP.st.p / 1000, duration); } };
  document.addEventListener('pointerdown', (e) => { if (NP.on && e.isPrimary === false) NP.resetGesture(); }, true);
  const hint = (kind, v) => {
    const h = $('#np .np-hint'); h.classList.remove('hidden');
    h.innerHTML = `${kind === 'b' ? NPI.sun : NPI.vol}<div><i style="width:${Math.round(v * 100)}%"></i></div>`;
    clearTimeout(hint.t); hint.t = setTimeout(() => h.classList.add('hidden'), 900);
  };
  const feedback = (side, text) => { const f = $('#np .np-fb.' + side); f.innerHTML = (side === 'l' ? NPI.rew : NPI.fwd) + `<span>${text}</span>`; f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); };
  t.addEventListener('pointerdown', (e) => {
    if (g || e.isPrimary === false) { NP.resetGesture(); return; }
    if (NP.menu) { closeMenu(); return; }
    try { t.setPointerCapture(e.pointerId); } catch {}
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, t0: Date.now(), mode: '', p0: NP.st.p / 1000, b0: -1, v0: -1, left: e.clientX < innerWidth / 2 };
  });
  t.addEventListener('pointermove', (e) => {
    if (!g || (e.pointerId != null && e.pointerId !== g.id)) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.mode) {
      if (Math.abs(dx) < 14 && Math.abs(dy) < 14) return;
      clearTimeout(tapT); lastTap = 0; lastTapRegion = -1;
      g.mode = Math.abs(dx) > Math.abs(dy) ? (NP.live ? 'ignore' : 'seek') : (g.left ? 'bright' : 'vol');
      if (g.mode === 'bright') g.b0 = NATIVE.getBrightness(); if (g.mode === 'vol') g.v0 = NATIVE.getVolume();
      if (g.mode === 'seek') { NP.scrub = { t: g.p0 }; npUi(0); }
    }
    if (g.mode === 'seek') {
      const dur = NP.st.d / 1000; if (!dur) return;
      NP.scrub.t = Math.max(0, Math.min(dur - 2, g.p0 + (dx / innerWidth) * Math.min(dur, 240)));
      paintSeek(NP.scrub.t, dur); showThumb(NP.scrub.t, NP.scrub.t / dur);
    } else if (g.mode === 'bright') { const v = Math.max(0.02, Math.min(1, g.b0 - dy / (innerHeight * 0.8))); NATIVE.brightness(v); hint('b', v); }
    else if (g.mode === 'vol') { const v = Math.max(0, Math.min(1, g.v0 - dy / (innerHeight * 0.8))); NATIVE.volume(v); hint('v', v); }
  });
  const end = (e) => {
    if (!g || (e.pointerId != null && e.pointerId !== g.id)) return; const cur = g; g = null;
    if (cur.mode === 'seek' && NP.scrub) { const tt = NP.scrub.t; NP.scrub = null; hideThumb(); NATIVE.npCmd('seekTo', Math.floor(tt * 1000)); npUi(2500); return; }
    if (cur.mode) return;
    if (Date.now() - cur.t0 > 350) return;
    const now = Date.now(), x = e.clientX / innerWidth, region = x < 0.33 ? 0 : x > 0.67 ? 2 : 1;
    if (now - lastTap < 320 && region === lastTapRegion) {
      clearTimeout(tapT); lastTap = 0;
      if (x < 0.33) { if (!NP.live) { NATIVE.npCmd('seekBy', -10000); feedback('l', '−10 с'); } }
      else if (x > 0.67) { if (!NP.live) { NATIVE.npCmd('seekBy', 10000); feedback('r', '+10 с'); } }
      else { NATIVE.npCmd('toggle', 0); npUi(3500); }
      return;
    }
    if (now - lastTap < 320) clearTimeout(tapT);
    lastTap = now; lastTapRegion = region;
    tapT = setTimeout(() => { if (NP.ui) npUiHide(); else npUi(3500); }, 320);
  };
  t.addEventListener('pointerup', end);
  t.addEventListener('pointercancel', () => NP.resetGesture());
}
/* полоса перемотки */
function bindSeek() {
  const sk = $('#npSeek');
  let on = false, pointer = null;
  const ratio = (e) => { const r = $('.rail', sk).getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
  const cancel = () => { if (!on) return; on = false; pointer = null; NP.scrub = null; hideThumb(); const duration = NP.st.d / 1000; if (duration > 0) paintSeek(NP.st.p / 1000, duration); npUi(2500); };
  NP.resetSeek = cancel;
  sk.addEventListener('pointerdown', (e) => { if (on || e.isPrimary === false) { if (e.isPrimary === false && NP.resetGesture) NP.resetGesture(); else cancel(); return; } const dur = NP.st.d / 1000; if (!dur) return; on = true; pointer = e.pointerId; sk.setPointerCapture(e.pointerId); NP.scrub = { t: ratio(e) * dur }; npUi(0); paintSeek(NP.scrub.t, dur); showThumb(NP.scrub.t, ratio(e)); });
  sk.addEventListener('pointermove', (e) => { if (!on || (e.pointerId != null && e.pointerId !== pointer)) return; const dur = NP.st.d / 1000, r = ratio(e); NP.scrub.t = r * dur; paintSeek(NP.scrub.t, dur); showThumb(NP.scrub.t, r); });
  const end = (e) => { if (!on || (e?.pointerId != null && e.pointerId !== pointer)) return; on = false; pointer = null; const tt = NP.scrub && NP.scrub.t; NP.scrub = null; hideThumb(); if (tt != null) NATIVE.npCmd('seekTo', Math.floor(tt * 1000)); npUi(2500); };
  sk.addEventListener('pointerup', end); sk.addEventListener('pointercancel', cancel);
}
function showThumb(t, r) {
  const box = $('#np .np-thumb'), P = NP.prev;
  box.classList.remove('hidden');
  const w = $('#np .rail').clientWidth, half = P ? 88 : 36;
  box.style.left = Math.max(half, Math.min(w - half, r * w)) + 'px';
  $('span', box).textContent = npFmt(t);
  const img = $('.img', box);
  if (!P) { img.style.display = 'none'; return; }
  img.style.display = '';
  const idx = Math.max(0, Math.floor(t / P.interval)), sprite = Math.floor(idx / P.size), k = idx % P.size;
  const url = P.src.replace('${spriteNum}', P.first + sprite);
  if (img.dataset.u !== url) { img.dataset.u = url; img.style.backgroundImage = `url("${url}")`; }
  img.style.backgroundSize = `${P.row * P.w}px ${(P.size / P.row) * P.h}px`;
  img.style.backgroundPosition = `${-(k % P.row) * P.w}px ${-Math.floor(k / P.row) * P.h}px`;
  img.style.width = P.w + 'px'; img.style.height = P.h + 'px';
}
const hideThumb = () => $('#np .np-thumb')?.classList.add('hidden');

/* ---------- меню ---------- */
const NP_SPEEDS = [0.75, 1, 1.1, 1.25, 1.5, 1.75, 2];
function openMenu(kind, trigger = document.activeElement) {
  if (NP.menu === kind) { closeMenu(); return; }
  if (!NP.menu) NP.menuTrigger = trigger;
  NP.menu = kind;
  clearTimeout(NP.uiT);
  NP.resetGesture?.();
  $('#npMenu').classList.remove('hidden');
  $('#npMenuBackdrop').classList.remove('hidden');
  npSetMenuInert(true);
  renderMenu();
  const body = $('#npMenuBody');
  body.scrollTop = 0;
  $('.mr.on, .tp.now, .meps .cur', body)?.scrollIntoView({ block:'nearest' });
  $('#npMenuClose').focus({ preventScroll:true });
}
function npSetMenuInert(inert) {
  for (const child of $('#np')?.children || []) {
    if (child.id !== 'npMenu' && child.id !== 'npMenuBackdrop') child.inert = inert;
  }
}
function closeMenu() {
  NP.menu = '';
  const trigger = NP.menuTrigger;
  NP.menuTrigger = null;
  if (trigger) npSetMenuInert(false);
  $('#npMenu')?.classList.add('hidden');
  $('#npMenuBackdrop')?.classList.add('hidden');
  if (NP.on) {
    npUi(3000);
    if (trigger?.isConnected) trigger.focus({ preventScroll:true });
  }
}
function renderMenu() {
  const body = $('#npMenuBody'), heading = $('#npMenuTitle');
  if (!body || !NP.menu) return;
  if (NP.live && ['prog','list','src'].includes(NP.menu)) {
    const menu = tvMenu(NP.menu);
    heading.textContent = menu.title;
    body.innerHTML = menu.html;
    return;
  }
  let tr = {}; try { tr = JSON.parse(NATIVE.npTracks()); } catch {}
  const row = (label, sel, attrs, sub) => `<button class="mr ${sel ? 'on' : ''}" ${attrs}><i>${sel ? NPI.check : ''}</i><span>${esc(label)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
  let html = '', title = '';
  if (NP.reserve && (NP.menu === 'audio' || NP.menu === 'reservechoose')) {
    const changingEpisode = NP.menu === 'reservechoose';
    const ep = changingEpisode ? NP.aoPendingEpisode.episode : NP.episode;
    const choices = NP.reserve.catalog.get(String(ep)) || [];
    title = changingEpisode ? 'Озвучка · серия ' + ep : 'Озвучка';
    html = choices.map((choice, i) => row(choice.voice, !changingEpisode && choice.voice === NP.reserve.choice.voice,
      `data-ao-reserve-track="${i}"`)).join('') || '<div class="me">Озвучек нет</div>';
  } else if(NP.menu==='aochoose'){
    const pending=NP.aoPendingEpisode,list=NP.d?._ao?.translations?.[String(pending?.episode)]||[];title='Озвучка · серия '+(pending?.episode||'');html='<div class="me">Предыдущая озвучка недоступна. Выберите другую.</div>'+(list.length?list.map((v,i)=>row(v,false,`data-ao-next-voice="${i}"`)).join(''):'<div class="me">Для этой серии нет доступных озвучек</div>');
  } else if (NP.menu === 'audio') {
    if(NP.d?._ao){title='Озвучка';const list=NP.d._ao.translations?.[String(NP.episode)]||[];html=list.length?list.map((v,i)=>row(v,v===NP.d._aoSelectedVoice,`data-ao-audio="${i}"`)).join(''):'<div class="me">Озвучек нет</div>';}
    else {title = 'Звук';const list = (tr.audio || []).slice().sort((a, b) => a.i - b.i);html = list.length ? list.map((a) => row(npAudioName(a), a.sel, `data-nsel="audio" data-g="${a.g}" data-t="${a.t}" data-pref="${esc(npAudioName(a))}"`, a.ch > 2 ? '5.1' : '')).join('') : '<div class="me">Дорожек нет</div>';}
  } else if (NP.menu === 'subs') {
    title = 'Субтитры';
    const list = tr.text || [];
    html = row('Выключены', tr.textOff || !list.some((x) => x.sel), 'data-nsel="text" data-g="-1" data-t="0" data-pref=""') + list.map((s) => row(s.name || 'Субтитры ' + (s.i + 1), s.sel && !tr.textOff, `data-nsel="text" data-g="${s.g}" data-t="${s.t}" data-pref="${esc(s.name || '')}"`)).join('');
    if (!list.length) html += '<div class="me">Для этого видео субтитров нет</div>';
    html += '<h4>Размер</h4>' + NP_SUB_SIZES.map(([k, l]) => row(l, (npPrefs().subSize || 'm') === k, `data-nsize="${k}"`)).join('');
  } else if (NP.menu === 'quality') {
    title = 'Качество' + (NP.st.vh ? ' · сейчас ' + NP.st.vh + 'p' : '');
    const seenH = new Set(), list = (tr.video || []).slice().sort((a, b) => b.h - a.h || Number(b.sel) - Number(a.sel)).filter((v) => { if (seenH.has(v.h)) return false; seenH.add(v.h); v.sel = (tr.video || []).some((x) => x.h === v.h && x.sel); return true; });
    html = row('Авто', tr.autoVideo, 'data-nsel="video" data-g="-1" data-t="0"') + list.map((v) => row(v.h + 'p', v.sel && !tr.autoVideo, `data-nsel="video" data-g="${v.g}" data-t="${v.t}"`, v.br ? (v.br / 1e6).toFixed(1) + ' Мбит/с' : '')).join('');
  } else if (NP.menu === 'speed') {
    title = 'Скорость';
    html = NP_SPEEDS.map((x) => row(x === 1 ? 'Обычная' : x + '×', Math.abs((tr.speed || 1) - x) < 0.01, `data-nspeed="${x}"`)).join('');
  } else if (NP.menu === 'processing') {
    title = 'Динамика звука';
    const night = !!npPrefs().cinemaNight;
    html = `<button type="button" class="mr np-night" data-nnight="${night ? 0 : 1}"
      role="switch" aria-checked="${night}" aria-labelledby="npNightTitle" aria-describedby="npNightHint">
      <span id="npNightTitle">Выравнивание громкости</span><i aria-hidden="true" class="mobile-setting-switch"></i>
      <small id="npNightHint">Уменьшает разницу между тихими и громкими звуками.</small>
    </button><h4>Усиление</h4>` + [100,125,150,175,200].map(v=>row(v+'%', (Number(npPrefs().cinemaBoost)||1)*100===v, `data-nboost="${v}"`)).join('');
  } else if (NP.menu === 'screen') {
    title = 'Экран';
    const active = npScreenMode();
    html = NP_SCREEN_MODES.map(([mode, label]) => row(label, mode === active, `data-nscreen="${mode}" aria-pressed="${mode === active}"`)).join('');
  } else if (NP.menu === 'eps') {
    title = 'Серии';
    const cur = NP.npSeason || NP.season, sObj = NP.seasons.find((s) => String(s.season) === String(cur)) || NP.seasons[0];
    html = `<div class="mch">${NP.seasons.map((s) => `<button class="${s.season == sObj.season ? 'on' : ''}" data-nseason="${s.season}" aria-pressed="${s.season == sObj.season}">Сезон ${s.season}</button>`).join('')}</div><div class="meps">${sObj.episodes.map((e) => `<button class="${String(e) === String(NP.episode) && String(sObj.season) === String(NP.season) ? 'cur' : ''} ${isDone(NP.d.id, sObj.season, e) ? 'done' : ''}" data-nep="${e}" data-nsn="${sObj.season}">${e}</button>`).join('')}</div>`;
  }
  heading.textContent = title;
  body.innerHTML = html;
  if (NP.menu === 'eps') revealMobileChoice($('.mch .on',body));
}
function onMenuClick(e) {
  const el = e.target.closest('button'); if (!el) return;
  if (el.dataset.nnight !== undefined || el.dataset.nboost !== undefined) {
    const night = el.dataset.nnight !== undefined;
    const key = night ? 'cinemaNight' : 'cinemaBoost';
    const value = night ? el.dataset.nnight === '1' : Number(el.dataset.nboost) / 100;
    npPrefs()[key] = value;
    NATIVE.npCmd(key, Number(value));
    save(true);
    renderMenu();
    $(night ? '[data-nnight]' : `[data-nboost="${el.dataset.nboost}"]`)?.focus({preventScroll:true});
    return;
  }
  const screenMode = el.dataset.nscreen;
  if (screenMode && NP.menu === 'screen') {
    if (!NP_SCREEN_MODES.some(([mode]) => mode === screenMode)) return;
    if (npPrefs().screen !== screenMode) {
      NATIVE.npSetScreenMode?.(screenMode);
      npPrefs().screen = screenMode;
      save(true);
    }
    closeMenu();
    return;
  }
  if (el.dataset.aoReserveTrack !== undefined && NP.reserve) {
    const {catalog, choice} = NP.reserve;
    const changingEpisode = NP.menu === 'reservechoose';
    const episode = changingEpisode ? NP.aoPendingEpisode.episode : NP.episode;
    const selected = catalog.get(String(episode))?.[Number(el.dataset.aoReserveTrack)];
    closeMenu();
    if (!selected || (!changingEpisode && selected === choice)) return;
    let speed = 1;
    try { speed = JSON.parse(NATIVE.npTracks()).speed || 1; } catch {}
    aoMobileStartReserve(NP.d, episode, selected, catalog,
      changingEpisode ? {speed} : {startMs:NP.st.p, playing:NP.st.w, speed});
    return;
  }
  if(el.dataset.aoNextVoice!==undefined && NP.aoPendingEpisode){const pending=NP.aoPendingEpisode,voice=(NP.d?._ao?.translations?.[String(pending.episode)]||[])[Number(el.dataset.aoNextVoice)];if(voice){NP.aoPendingEpisode=null;closeMenu();playItem(NP.d,NP.seasons,pending.season,pending.episode,{voice});}return;}
  if(el.dataset.aoAudio!==undefined && NP.d?._ao){const voice=(NP.d._ao.translations?.[String(NP.episode)]||[])[Number(el.dataset.aoAudio)];if(voice&&voice!==NP.d._aoSelectedVoice){try{if(!NP.completed&&NP.st.d>120000)storeProgress(NP.key,NP.st.p/1000,NP.st.d/1000);}catch{}closeMenu();playItem(NP.d,NP.seasons,NP.season,NP.episode,{voice});}else closeMenu();return;}
  if (el.dataset.tvplay) { const c = mobileTvChannel(el.dataset.tvplay); closeMenu(); if (c) tvPlay(c); return; }
  if (el.dataset.tvsource !== undefined) {
    if (!el.disabled) { closeMenu(); tvSelectSource(Number(el.dataset.tvsource)); }
    return;
  }
  if (el.dataset.nsize) { npPrefs().subSize = el.dataset.nsize; save(); npApplySubSize(); renderMenu(); $(`[data-nsize="${el.dataset.nsize}"]`)?.focus({preventScroll:true}); return; }
  if (el.dataset.nsel) {
    NATIVE.npSelect(el.dataset.nsel, +el.dataset.g, +el.dataset.t);
    if (el.dataset.nsel === 'audio') npPrefs().audio = el.dataset.pref;
    if (el.dataset.nsel === 'text') npPrefs().sub = el.dataset.pref;
    save(); setTimeout(() => { closeMenu(); npPaintChips(); }, 150); return;
  }
  if (el.dataset.nspeed) { NATIVE.npCmd('speed', +el.dataset.nspeed); setTimeout(() => { closeMenu(); npPaintChips(); }, 150); return; }
  if (el.dataset.nseason) { NP.npSeason = el.dataset.nseason; renderMenu(); $('.mch .on')?.focus({preventScroll:true}); return; }
  if (el.dataset.nep) { const sn = el.dataset.nsn, ep = el.dataset.nep; NP.npSeason = null; closeMenu(); try { if (!NP.reserve && !NP.completed && NP.st.d > 120000) storeProgress(NP.key, NP.st.p / 1000, NP.st.d / 1000); } catch {} npPlayEpisode(sn,ep); }
}

/* ---------- трейлер с Rutube: тот же нативный плеер, без серий ---------- */
async function playTrailer(t) {
  if (!NATIVE || !NATIVE.npStart) { toast('Плеер недоступен'); return; }
  const token = ++NP.token;
  Object.assign(NP, { on: true, completed: false, d: { id: -1, name: t.title }, seasons: [], season: null, episode: null, key: '', tr: null, sourceVideo:false, secs: [], menu: '', st: { p: 0, d: 0, pl: false, b: true, w: true }, lastSave: 0, subApplied: '1', audioNames: [], scrub: null, skipSec: null });
  npDom(); tvClean(); $('#np').classList.remove('live');
  $('#np').classList.remove('hidden'); document.body.classList.add('np'); document.documentElement.classList.add('np');
  npApplySubSize(); npSubLast = null; window.npCue('');
  try { NATIVE.playerMode(true); } catch {}
  $('#np .np-load').classList.remove('hidden');
  $('#np .np-title b').textContent = t.title; $('#np .np-title span').textContent = 'Трейлер';
  $('#npPrev').classList.add('hidden'); $('#npNext').classList.add('hidden'); $('.np-chips [data-m=eps]').classList.add('hidden');
  $('.np-chips').scrollLeft = 0;
  closeMenu(); npUi(5000);
  try {
    const r = await fetch(tvPx(`https://rutube.ru/api/play/options/${t.id}/?no_404=true&referer=${encodeURIComponent('https://rutube.ru')}`, NP_UA, 'https://rutube.ru/', true));
    const o = await r.json(); const m3u8 = o.video_balancer && (o.video_balancer.m3u8 || o.video_balancer.default);
    if (token !== NP.token) return;
    if (!m3u8) throw new Error('NO_STREAM');
    NATIVE.npStart(JSON.stringify({ url: m3u8, ua: NP_UA, referer: 'https://rutube.ru/', startMs: 0, subs: [] }));
  } catch { if (token !== NP.token) return; npClose(true); toast('Трейлер не открылся'); }
}
