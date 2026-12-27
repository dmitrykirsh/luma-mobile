'use strict';
/* Страницы поверх вкладок (фильм, человек) и сама страница фильма: оценки с логотипами, вкладки, актёры, трейлеры, кадры. */
const PG = [];   // стек открытых страниц
const rateCls = (n) => (n >= 7 ? 'hi' : n >= 5.5 ? 'mid' : 'lo');
const dList = (a) => (Array.isArray(a) && a.length ? a.join(', ') : '');
const rateChip = (key, cls, val, title) => `<span class="rate ${cls}" title="${esc(title)}">${window.brandIcon ? window.brandIcon(key) : ''}<b>${val}</b></span>`;
const SEC_CAT = { 1: 0, 2: 3, 3: 1, 4: 4, 5: 3, 6: 2, 7: 2 };   // тип записи -> индекс категории каталога

const mobilePageSurface = () => PG.at(-1) || $('#app');
function pushPage() {
  const parent = mobilePageSurface();
  const el = document.createElement('section'); el.className = 'pg'; el.tabIndex = -1;
  if (parent.contains(document.activeElement)) el._opener = document.activeElement;
  parent.inert = true;
  $('#pages').appendChild(el); PG.push(el); document.body.classList.add('pgs');
  el.focus({ preventScroll: true });
  return el;
}
function popPage() {
  const el = PG.pop(); if (!el) return false;
  el.inert = true;
  const parent = mobilePageSurface();
  parent.inert = false;
  if (el._onClose) { try { el._onClose(); } catch {} }
  el.classList.add('out'); setTimeout(() => el.remove(), 260);
  if (!PG.length) { document.body.classList.remove('pgs'); if(typeof mobileLibraryRefreshIfNeeded==='function')mobileLibraryRefreshIfNeeded(); }
  if (parent.contains(el._opener)) el._opener.focus({ preventScroll: true });
  else if (PG.length) parent.focus({ preventScroll: true });
  return true;
}
const backBtn = () => `<button type="button" class="ib dback" data-back="1" aria-label="Назад">${ico('back')}</button>`;
document.addEventListener('click', (e) => { if (e.target.closest('[data-back]')) popPage(); });
const alivePg = (el) => PG.includes(el);

function mobileDetailHeader(item,{type,original,meta,rates,genres}) {
  const titleKey = value => String(value || '').toLocaleLowerCase('ru').normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,'');
  const facts = meta.filter(Boolean);
  const alternate = titleKey(original) !== titleKey(item.name) ? original : '';
  return `<header class="dh mobile-detail-header"><div class="mobile-detail-cover" aria-hidden="true"></div>
    <div class="meta">${type ? `<div class="ty">${esc(type)}</div>` : ''}
      <h1 id="dTitle">${esc(item.name)}</h1>${alternate ? `<div class="orig">${esc(alternate)}</div>` : ''}
      ${facts.length ? `<div class="mobile-detail-meta">${facts.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : ''}</div>
    <div class="rates" id="dRates" role="group" aria-label="Оценки">${rates}</div>
    ${genres ? `<div class="genres" aria-label="Жанры">${genres}</div>` : ''}</header>`;
}
function mobileDetailDock(pg,name) {
  const cover = $('.mobile-detail-cover',pg);
  if (!cover) return;
  const bar = document.createElement('div');
  bar.className = 'mobile-title-dock';
  bar.setAttribute('aria-hidden','true');
  bar.textContent = name;
  bar.hidden = true;
  pg.appendChild(bar);
  const observer = new IntersectionObserver(([entry]) => {
    bar.hidden = entry.isIntersecting;
  },{root:pg,rootMargin:'-56px 0px 0px'});
  observer.observe(cover);
  const onClose = pg._onClose;
  pg._onClose = () => { observer.disconnect(); onClose?.(); };
}
function mobileDetailTmdbCover(path) {
  return typeof path === 'string' && /^\/[\w.-]+\.(?:jpe?g|png|webp)$/i.test(path) ? TMI(path,'w1280') : '';
}
function mobileTmdbFrames(paths) {
  return [...new Set(paths || [])].flatMap(path => {
    const full = mobileDetailTmdbCover(path);
    return full ? [{preview:TMI(path,'w780'),full}] : [];
  });
}
function mobileRenderFrames(panel, frames) {
  panel.innerHTML = `<div class="shots">${frames.map(({preview}, i) => `<button type="button" class="shot" data-i="${i}" aria-label="Открыть кадр ${i + 1}"><img loading="lazy" decoding="async" src="${esc(preview)}" alt=""></button>`).join('')}</div><div style="height:60px"></div>`;
  const grid = $('.shots', panel);
  $$('.shot', grid).forEach(button => {
    button.onclick = () => {
      const visible = $$('.shot', grid);
      openLightbox(visible.map(item => frames[Number(item.dataset.i)].full), visible.indexOf(button));
    };
    $('img', button).onerror = () => {
      button.remove();
      if (!grid.childElementCount) panel.innerHTML = '<div class="empty"><h3>Кадры пока недоступны</h3></div>';
    };
  });
}
function mobileDetailCoverUrl(url) {
  if (typeof url !== 'string' || !/^(?:https:)?\/\//i.test(url)) return '';
  try { return new URL(url.startsWith('//') ? 'https:' + url : url).href; } catch { return ''; }
}
function mobileEpisodeArtwork(host, stills, fallback) {
  host.dataset.episodeArtwork = '1';
  const urls = [...new Set(stills.map(mobileDetailCoverUrl).filter(Boolean))].slice(0, 3);
  const posterUrl = mobileDetailCoverUrl(fallback);
  if (posterUrl && !urls.includes(posterUrl)) urls.push(posterUrl);
  if (!urls.length) return;
  const img = document.createElement('img');
  img.loading = 'lazy'; img.decoding = 'async'; img.alt = '';
  img.onerror = () => {
    if (img.isConnected && ++index < urls.length) show();
    else img.remove();
  };
  let index = 0;
  const show = () => {
    img.classList.toggle('episode-poster-fallback',urls[index] === posterUrl);
    img.src = urls[index];
  };
  host.prepend(img);
  show();
}
function mobileDetailSetCover(pg,candidates,preloaded) {
  const frame = $('.mobile-detail-cover',pg);
  const urls = [...new Set(candidates.map(mobileDetailCoverUrl).filter(Boolean))];
  const key = urls.join('|');
  if (!frame || frame.dataset.coverKey === key) return;
  frame.dataset.coverKey = key;
  if (urls.length) frame.dataset.coverPending = '';
  const current = () => alivePg(pg) && frame.dataset.coverKey === key;
  const show = image => {
    image.alt = '';
    frame.replaceChildren(image);
    delete frame.dataset.coverPending;
  };
  const next = index => {
    if (!current()) return;
    const src = urls[index];
    if (!src) { delete frame.dataset.coverPending; return; }
    if (frame.firstElementChild?.src === src) { delete frame.dataset.coverPending; return; }
    if (preloaded?.src === src && preloaded.naturalWidth > preloaded.naturalHeight) { show(preloaded); return; }
    const image = new Image();
    image.decoding = 'async';
    const timer = setTimeout(() => loaded(false),3500);
    function loaded(ok) {
      clearTimeout(timer);
      image.onload = image.onerror = null;
      if (!current()) return;
      if (ok && image.naturalWidth > image.naturalHeight) show(image);
      else next(index+1);
    }
    image.onload = () => loaded(true);
    image.onerror = () => loaded(false);
    image.src = src;
  };
  next(0);
}
function mobileLumaCoverUrls(d,T) {
  const landscape = T?.record || d._tmdb ? [T?.backdrop,d._tmdb?.backdrop_path,...(T?.shots || []).slice(0,2)].map(mobileDetailTmdbCover) : [];
  return [...landscape,d.backdrop_url,d.backdrop,d.background,d.info?.backdrop_url,d.info?.backdrop,d.info?.background].map(mobileDetailCoverUrl).filter(Boolean);
}
function mobileDetailSetLogo(pg,img,language,retainTitle = false) {
  const heading = $('#dTitle',pg);
  if (!heading) return;
  const logo = img.cloneNode();
  if (retainTitle) {
    logo.alt = '';
    logo.classList.add('mobile-anime-title-logo');
    const existing = $('.mobile-anime-title-logo',heading.parentElement);
    if (existing) existing.replaceWith(logo);
    else heading.before(logo);
    return;
  }
  if (language !== 'ru' && /[а-яё]/i.test(heading.textContent) && heading.nextElementSibling?.classList.contains('orig')) return;
  heading.replaceChildren(logo);
  heading.classList.add('has-logo');
}
function mobileDetailActionLabel(title,hint = '') {
  return `${ico('play')}<span class="mobile-detail-action-label"><span>${esc(title)}</span>${hint ? `<small>${esc(hint)}</small>` : ''}</span>`;
}
const mobileDetailReserveButton = () => `<button type="button" data-ao-reserve>${ico('play')} Резервный плеер</button>`;
function mobileDetailProviderBar(anime = false, reserve = false) {
  const data = anime ? 'data-ao-source' : 'data-mobile-source';
  return `<div class="mobile-source-bar mobile-detail-providers${anime?' ao-source-bar':''}" role="group" aria-label="Другие источники">${reserve?mobileDetailReserveButton():''}<button ${data}="rutube"><img src="platforms/rutube-icon.svg" alt="">Rutube</button><button ${data}="vk"><img src="platforms/vk-video.svg" alt="">VK Видео</button></div>`;
}

async function mobilePlayDetail(d,seasons,season,episode,history,fromStart = false) {
  if (!mobileWatchSameEpisode(history,season,episode)) history = null;
  const provider = history?.source, id = provider === 'vk' ? history.vkId : provider === 'rutube' ? history.rutubeId : '';
  if (id) return playMobileSource(provider,d,season,episode,{id,title:d.name},{fromStart});
  if (provider === 'vk' || provider === 'rutube') return openMobileSource(provider,d,season,episode,seasons);
  const pending = mobileWatchPending.get(d);
  if (pending) {
    const page = PG.at(-1), request = ++mobileSourceRequest, token = NP.token;
    toast('Проверяем источник Luma…');
    await pending;
    if (request !== mobileSourceRequest || token !== NP.token || !alivePg(page) || sheetEl) return;
  }
  if (!mobileLumaPlayable(d,season,episode)) return mobileWatchMenu(d,season,episode);
  return playItem(d,seasons,season,episode,{fromStart});
}

/* ---------- страница фильма ---------- */
const preImg = (u) => new Promise((res) => { if (!u) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = u; });
/** Обложка, логотип и оценки загружаются заранее, пока открывается страница. */
async function detailsPrefetch(d) {
  const T = await tmFind(d).catch(() => null);
  if (!T) return null;
  const [cover, logo, lb, om] = await Promise.all([preImg(mobileLumaCoverUrls(d,T).find(Boolean)), preImg(T.logo ? TMI(T.logo, 'w500') : ''),
    T.kind === 'movie' ? lbRating(T.tmdb).catch(() => null) : null, omdbRatings(T.imdb).catch(() => null)]);
  let rates = '';
  if (T.vote) rates += rateChip('tmdb', rateCls(T.vote), T.vote.toFixed(1), 'TMDB');
  if (lb) rates += rateChip('lb', rateCls(lb.value * 2), lb.value.toFixed(1), 'Letterboxd');
  if (om && om.rt) rates += rateChip('rt', om.rt >= 60 ? 'hi' : 'lo', om.rt + '%', 'Rotten Tomatoes');
  if (om && om.mc) rates += rateChip('mc', om.mc >= 61 ? 'hi' : om.mc >= 40 ? 'mid' : 'lo', om.mc, 'Metacritic');
  if (logo) { logo.className = 'logo-img'; logo.alt = d.name; }
  return { T, cover, logo, rates };
}
async function openDetails(id, opts = {}, existingPg = null) {
  if (String(id).startsWith('ao:')) return openAoMobileDetails(String(id).slice(3),opts,existingPg);
  const pg = existingPg || pushPage();
  pg.classList.add('mobile-title-page');
  pg.innerHTML = backBtn() + '<div class="spin" style="margin-top:40vh"></div>';
  let d;
  try { d = await info(id); if (!d || typeof d !== 'object' || Array.isArray(d) || d.id == null) { cache.delete('/info/' + id); throw new Error('BAD_DETAILS'); } } catch { if (alivePg(pg)) { pg.innerHTML = backBtn() + '<div class="empty" style="padding-top:35vh"><h3>Не удалось открыть страницу</h3><p>Проверьте подключение и попробуйте ещё раз.</p><button class="btn" data-details-retry>Повторить</button></div>'; pg.querySelector('[data-details-retry]').onclick = () => openDetails(id, opts, pg); } return; }
  if (!alivePg(pg)) return;
  const lookup = d._tmdb ? mobileWatchLookup(d) : null;
  const pre = await Promise.race([detailsPrefetch(d).catch(() => null), wait(4500)]);
  if (!alivePg(pg)) return;
  const inf = d.info || {}, seasons = seasonsOf(d), serial = seasons.length > 0;
  const anime = [6,7].includes(Number(d.type));
  if (!inf.description && pre?.T?.overview) inf.description = pre.T.overview;
  const people = d.people || {};
  const X = { d, inf, seasons, serial, anime, animeGenres:[], cur: null, tab: '', T: null, trailers: null, frames: [], recsP: null, pg };
  const openReserve = () => openAoMobileDetails(X.animeReserveSlug,{chooseReserve:true});
  if (anime) X.getAnime = () => (X.animeDetails ||= aoMobileExactDetails(d).then(raw => {
    X.animeGenres = aoMobileGenreTags(raw);
    if (alivePg(pg) && X.animeGenres.length && !$('.mobile-detail-header .genres',pg)) {
      $('.mobile-detail-header',pg)?.insertAdjacentHTML('beforeend',`<div class="genres" aria-label="Жанры">${aoMobileGenreChips(X.animeGenres)}</div>`);
      aoMobileBindGenreChips(pg);
    }
    if (raw && alivePg(pg) && !X.frames.length) mobileSetDetailFrames(X, aoMobileFrames(raw));
    if (raw && aoMobileReserveCatalog(raw.translations).size) {
      X.animeReserveSlug = raw.anime_url;
      if (alivePg(pg) && !$('[data-ao-reserve]',pg)) {
        $('.mobile-detail-providers',pg)?.insertAdjacentHTML('afterbegin',mobileDetailReserveButton());
        $('[data-ao-reserve]',pg)?.addEventListener('click',openReserve);
      }
    }
    return raw;
  }).catch(error => { X.animeDetails = null; throw error; }));
  const lastEp = () => { const h = S.history.find((x) => String(x.id) === String(d.id)); return h && h.season ? h : null; };
  X.cur = seasons.find(s => String(s.season) === String(lastEp()?.season))?.season || seasons[0]?.season;
  pg._x = X;
  if (pre && pre.T) { X.T = pre.T; X.frames = mobileTmdbFrames(pre.T.shots); X.logoImg = pre.logo; X.rates = pre.rates; X.pre = true; }
  const tabs = [['about', d.type === 4 ? 'О шоу' : d.kind === 'tv' || serial ? 'О сериале' : 'О фильме']];
  if (serial) tabs.push(['eps', 'Серии']);
  const franchiseLabel = mobileContinuityLabel(d._tmdb, d.type);
  if (franchiseLabel) tabs.push(['filmSeries',franchiseLabel]);
  tabs.push(['trailers', 'Трейлеры']);
  if ((people.actors || []).length || (people.directors || []).length) tabs.push(['cast', 'Актёры']);
  if (X.frames.length) tabs.push(['shots', 'Кадры']);
  tabs.push(['more', 'Похожее']);
  X.tabs = tabs;
  const kp = Number(d.kp_rating) || 0, im = Number(d.imdb_rating) || 0;
  X.paintHead = () => {
    const recent = serial ? lastEp() : S.history.find(x=>String(x.id)===String(d.id));
    const sn = serial ? (seasons.find(s => String(s.season) === String(recent?.season)) || seasons[0]).season : null;
    const episodes = serial ? seasons.find(s => s.season === sn).episodes : [];
    const ep = mobileWatchEpisode(episodes,recent?.episode);
    const h = mobileWatchSameEpisode(recent,sn,ep) ? recent : null;
    const provider = mobileWatchProvider(h);
    const rsm = mobileWatchPosition(d.id,sn,ep,h);
    const available = provider !== 'luma' || mobileLumaPlayable(d,sn,ep);
    const label = available && (rsm || (serial && h)) ? 'Продолжить' : 'Смотреть';
    const hint = available ? [serial && h && ep != null ? `${sn}×${ep}` : '',rsm ? fmtTime(rsm.t) : ''].filter(Boolean).join(' · ') : '';
    const cover = $('.mobile-detail-cover',pg);
    pg.querySelector('.dh')?.remove(); pg.querySelector('.da')?.remove(); pg.querySelector('.mobile-source-bar')?.remove();
    const rates = (kp ? rateChip('kp',rateCls(kp),kp.toFixed(1),'Кинопоиск') : '') + (im ? rateChip('imdb',rateCls(im),im.toFixed(1),'IMDb') : '') + (X.rates || '');
    const genres = anime ? aoMobileGenreChips(X.animeGenres) : (inf.genre || []).map(g => `<button class="gchip" data-genre="${esc(g)}">${esc(g)}</button>`).join('');
    const title = mobileDetailHeader(d,{type:[TYPES[d.type],inf.age ? inf.age + '+' : ''].filter(Boolean).join(' · '),original:d.origin_name || inf.name_eng,meta:[d.year,inf.time,serial ? `${seasons.length} сез.` : '',...(inf.country || []).slice(0,2),d.quality],rates,genres});
    pg.insertAdjacentHTML('afterbegin',title + `<div class="da watch-actions">
      <button class="btn primary" id="dplay">${mobileDetailActionLabel(label,hint)}</button>
      <button id="dSource" type="button" class="watch-trigger" aria-haspopup="dialog" aria-label="Сменить источник. ${available ? MOBILE_WATCH_NAMES[provider] : 'Выбрать источник'}">${mobileWatchTrigger(available ? provider : null)}</button>
      ${rsm ? `<button class="ib" id="dstart" aria-label="С начала">${ico('restart')}</button>` : ''}
      <button class="ib ${isFav(d.id) ? 'on' : ''}" id="dfav" aria-label="${isFav(d.id) ? 'Убрать из избранного' : 'Добавить в избранное'}" aria-pressed="${isFav(d.id)}">${ico('heart')}</button>
    </div>${anime ? `<div class="mobile-source-bar mobile-detail-providers">${X.animeReserveSlug ? mobileDetailReserveButton() : ''}</div>` : ''}`);
    if (cover) $('.mobile-detail-cover',pg).replaceWith(cover);
    mobileDetailSetCover(pg,mobileLumaCoverUrls(d,X.T),pre?.cover);
    $('#dplay',pg).onclick = () => mobilePlayDetail(d,seasons,sn,ep,h);
    $('#dstart',pg)?.addEventListener('click',() => mobilePlayDetail(d,seasons,sn,ep,h,true));
    $('#dfav', pg).onclick = () => { const button = $('#dfav', pg), on = toggleFav(d); button.classList.toggle('on', on); button.setAttribute('aria-pressed', String(on)); button.setAttribute('aria-label', on ? 'Убрать из избранного' : 'Добавить в избранное'); };
    $('#dSource',pg).onclick = () => mobileWatchMenu(d,sn,ep);
    $('[data-ao-reserve]',pg)?.addEventListener('click',openReserve);
    $$('[data-genre]',pg).forEach(b => b.onclick = () => { const cat = SEC_CAT[d.type] ?? 0; mobileSetCatalog(cat,cat === 2 && d._tmdb ? 'tmdb' : catState.source); catState.genre = b.dataset.genre; catState.sort = 0; while (PG.length) popPage(); switchTab('cat',true); });
    if (anime) aoMobileBindGenreChips(pg);
    if (X.logoImg) mobileDetailSetLogo(pg,X.logoImg,d._tmdb?.images?.logos?.find(l => l.file_path === X.T?.logo)?.iso_639_1,anime && Boolean(X.T?.record));
  };
  pg.innerHTML = backBtn() + '<div class="dtabs" id="dTabs"></div><div id="dPanel" class="dpanel"></div>';
  X.paintHead();
  mobileDetailDock(pg,d.name);
  $('#dTabs', pg).innerHTML = tabs.map(([k, l]) => `<button class="chip" data-dtab="${k}" aria-pressed="false">${l}</button>`).join('');
  $('#dTabs', pg).onclick = (e) => { const b = e.target.closest('[data-dtab]'); if (b) selectTab(X, b.dataset.dtab); };
  selectTab(X, serial && lastEp() ? 'eps' : 'about');
  detailsEnhance(X);
  X.getAnime?.().catch(() => {});
  if (lookup) lookup.then(() => {
    if (!alivePg(pg)) return;
    const y = pg.scrollTop;
    X.paintHead();
    pg.scrollTop = y;
  });
  X.refresh = () => { const y = pg.scrollTop; X.paintHead(); const tab = X.tab; X.tab = ''; selectTab(X, tab); pg.scrollTop = y; };
  if (opts.autoplay) $('#dplay', pg).click();
}
function selectTab(X, k) {
  if (X.tab === k) return;
  X.tab = k;
  $$('#dTabs .chip', X.pg).forEach(b => { const on = b.dataset.dtab === k; b.classList.toggle('on',on); b.setAttribute('aria-pressed',String(on)); });
  revealMobileChoice($('#dTabs .chip.on',X.pg));
  const p = $('#dPanel', X.pg); if (!p) return;
  (PANELS[k] || PANELS.about)(p, X);
}
function mobileSetDetailFrames(X, frames) {
  if (!frames.length || X.frames.length) return;
  const next = $('[data-dtab=more]', X.pg);
  if (!next) return;
  X.frames = frames;
  next.insertAdjacentHTML('beforebegin', '<button type="button" class="chip" data-dtab="shots" aria-pressed="false">Кадры</button>');
  X.tabs.splice(X.tabs.length - 1, 0, ['shots', 'Кадры']);
}
const dFact = (k, v) => (v ? `<b>${esc(k)}</b><span>${esc(v)}</span>` : '');
function mobileContinuityLabel(record, type) {
  if ([6,7].includes(Number(type))) return AO_MOBILE_FRANCHISE_LABEL;
  if (record?.seasons?.some(s => s.season_number > 0 && s.episode_count > 0)) return 'Сезоны и части';
  return record?.belongs_to_collection?.id || record?.external_ids?.wikidata_id ? 'Другие части' : '';
}
// Данные постера могут ещё загружаться. Поиск Rutube запускаем сразу, а для
// YouTube ждём то же сопоставление TMDB, которое уже запрошено карточкой.
function detailTrailers(state) {
  if (state.trailers) return state.trailers;
  const {d,inf} = state;
  state.trailers = findTrailers({
    name:d.name, origin:d.origin_name || inf.name_eng, year:d.year, anime:!!d._ao || [6,7].includes(Number(d.type)),
    match() {
      const card = tmdbCardIdentity(d.id);
      if (card) return {tmdb:card.id,kind:card.kind};
      return state.T?.tmdb ? state.T : tmFind(d);
    }
  }).then(items => {
    // Временный сбой TMDB не должен прятать YouTube до закрытия карточки.
    if (!items.some(item => item.src === 'YouTube')) state.trailers = null;
    return items;
  });
  return state.trailers;
}

const PANELS = {
  about(p, X) {
    const { inf } = X;
    const facts = [dFact('Премьера', inf.premier_rus || inf.premier), dFact('Режиссёр', dList(inf.director)), dFact('Сценарий', dList(inf.screenwriter)), dFact('Продюсеры', dList(inf.producer).slice(0, 120)), dFact('Оператор', dList(inf.operator)), dFact('Композитор', dList(inf.composer)), dFact('Бюджет', inf.budget), dFact('Рейтинг MPAA', inf.rate_mpaa)].join('');
    p.innerHTML = `<div class="desc cl" id="ddesc">${esc(inf.description || 'Описание пока не добавили.')}</div>${(inf.description || '').length > 220 ? '<button class="more" id="dmore">Читать полностью</button>' : ''}
      ${facts ? `<div class="facts">${facts}</div>` : ''}
      ${(inf.trivia || []).length ? `<h3 class="ph3">Интересные факты</h3>${inf.trivia.slice(0, 6).map((x) => `<div class="triv">${esc(x)}</div>`).join('')}` : ''}<div style="height:60px"></div>`;
    $('#dmore', p)?.addEventListener('click', () => { $('#ddesc', p).classList.remove('cl'); $('#dmore', p).remove(); });
  },
  eps(p, X) {
    const { d, seasons } = X, sObj = seasons.find((s) => s.season == X.cur) || seasons[0], h = S.history.find((x) => String(x.id) === String(d.id)),expanded=String(X.expandedSeason||'')===String(sObj.season),visible=expanded?sObj.episodes:sObj.episodes.slice(0,12),generation=X.episodeRender=(X.episodeRender||0)+1;
    p.innerHTML = `<div class="chips">${seasons.map((s) => `<button class="chip ${s.season == sObj.season ? 'on' : ''}" data-s="${s.season}">Сезон ${s.season}</button>`).join('')}</div>
      <div class="eps mobile-episode-grid">${visible.map((e) => { const dn = isDone(d.id, sObj.season, e), pct = dn ? 0 : mobileEpisodeProgressPct(d.id, sObj.season, e); return `<button class="ep mobile-episode ${dn ? 'done' : ''} ${h && h.season == sObj.season && h.episode == e ? 'cur' : ''}" data-e="${esc(e)}"><span class="mobile-episode-art"><span class="mobile-episode-play" aria-hidden="true">${ico('play')}</span>${pct ? `<i style="width:${pct}%"></i>` : ''}</span><span class="mobile-episode-copy"><b>Серия ${esc(e)}</b><small>${dn?'Просмотрено':h && h.season == sObj.season && h.episode == e?'Продолжить':'Смотреть'}</small></span></button>`; }).join('')}</div>${sObj.episodes.length>12?`<button class="ao-episodes-more" data-e-expand aria-expanded="${expanded}">${expanded?'Свернуть серии':'Все серии · '+sObj.episodes.length} <span>${expanded?'↑':'↓'}</span></button>`:''}`;
    $('[data-e-expand]',p)?.addEventListener('click',()=>{X.expandedSeason=expanded?'':String(sObj.season);X.tab='';selectTab(X,'eps');if(expanded)p.scrollIntoView({block:'start'});});
    revealMobileChoice($('.chips [data-s].on',p));
    $$('.chips [data-s]', p).forEach((b) => (b.onclick = () => { X.cur = b.dataset.s; X.expandedSeason=''; X.tab = ''; selectTab(X, 'eps'); }));
    $$('.ep',p).forEach(b => b.onclick = () => {
      const h = S.history.find(x => String(x.id) === String(d.id) && String(x.season) === String(sObj.season) && String(x.episode) === b.dataset.e);
      mobilePlayDetail(d,seasons,sObj.season,b.dataset.e,h);
    });
    const season=String(sObj.season);
    const current=()=>alivePg(X.pg)&&X.tab==='eps'&&X.episodeRender===generation&&String(X.cur)===season;
    (async()=>{
      let rows=[];
      try {
        const match=X.T||await tmFind(d);
        if (!current()) return;
        if (match?.kind === 'tv' && Number(match.tmdb) > 0) {
          const data=await tmdb('/tv/'+encodeURIComponent(match.tmdb)+'/season/'+encodeURIComponent(season));
          if (String(data.season_number) === season && Array.isArray(data.episodes)) rows=data.episodes;
        }
      } catch {}
      if (!current()) return;
      const episodes=new Map(rows.map(ep=>[String(ep.episode_number),ep]));
      $$('.mobile-episode',p).forEach(button=>{
        const ep=episodes.get(button.dataset.e),path=ep?.still_path;
        const stills=typeof path==='string' && /^\/[\w.-]+\.(?:jpe?g|png|webp)$/i.test(path) ? [TMI(path,'w300'),TMI(path,'original')] : [];
        mobileEpisodeArtwork($('.mobile-episode-art',button),stills,d.poster);
        if (ep?.name&&!/^серия\s*\d+$/i.test(ep.name)) $('.mobile-episode-copy small',button).textContent=ep.name;
      });
    })();
  },
  async trailers(p, X) {
    p.innerHTML = '<div class="spin"></div>';
    const render = X.trailerRender = Symbol();
    const list = await detailTrailers(X);
    if (!alivePg(X.pg) || X.pg._x !== X || X.tab !== 'trailers' || X.trailerRender !== render) return;
    X.trList = list;
    p.innerHTML = list.length ? `<div class="trailers">${list.map((x, i) => `<button class="tr" data-i="${i}"><div class="th"><img loading="lazy" src="${esc(x.thumb)}" alt=""><i>${ico('play')}</i></div><b>${esc(x.title)}</b><small>${esc(x.src)}</small></button>`).join('')}</div>` : '<div class="empty"><h3>Трейлеров пока нет</h3></div>';
    $$('.tr', p).forEach((b) => (b.onclick = () => openTrailer(list[+b.dataset.i])));
  },
  cast(p, X) {
    const people = X.d.people || {};
    const row = (title,arr,layout) => arr?.length ? `<h3 class="ph3">${title}</h3><div class="people ${layout}">${arr.map(x => {
      const role = x.role || (Array.isArray(x.characters) ? x.characters.join(', ') : '');
      return `<button class="person" ${x.tmdb ? 'data-tmdb-person' : 'data-pid'}="${esc(x.id)}"><div class="pha">${x.avatar_url ? `<img loading="lazy" src="${esc(x.avatar_url)}" alt="" onerror="this.remove()">` : ''}</div><b>${esc(x.name)}</b>${role ? `<small>${esc(role)}</small>` : ''}</button>`;
    }).join('')}</div>` : '';
    p.innerHTML = row('Режиссёры',people.directors,'mobile-directors') + row('Актёры',people.actors,'mobile-cast-grid');
    $$('.person',p).forEach(b => b.onclick = () => openPerson(b.dataset.tmdbPerson ? {tmdb:b.dataset.tmdbPerson} : {lift:b.dataset.pid}));
  },
  async filmSeries(p,X) {
    const {d,pg} = X;
    if (X.anime) {
      p.innerHTML = '<div data-anime-continuity><div class="spin"></div></div>';
      const host = $('[data-anime-continuity]',p);
      const active = () => alivePg(pg) && X.tab === 'filmSeries' && host.isConnected;
      try {
        const raw = await X.getAnime();
        if (!active()) return;
        host.innerHTML = aoMobileFranchiseHTML(raw?.franchise) || '<div class="empty"><h3>Связанных частей в AnimeOn пока нет</h3></div>';
        host.onclick = e => { const card = e.target.closest('[data-ao-slug]'); if (card) openAoMobileDetails(card.dataset.aoSlug); };
      } catch {
        if (!active()) return;
        host.innerHTML = '<div class="empty"><h3>Не удалось загрузить порядок франшизы</h3><button class="btn" data-anime-continuity-retry>Повторить</button></div>';
        $('[data-anime-continuity-retry]',host).onclick = () => PANELS.filmSeries(p,X);
      }
      return;
    }
    const detail = X.T?.record || (d._tmdb && {...d._tmdb,media_type:d.kind});
    if (!detail) return;
    const seasons = (detail.seasons || []).filter(s => s.season_number > 0 && s.episode_count > 0).sort((a,b) => a.season_number-b.season_number);
    p.innerHTML = (seasons.length ? `<h3 class="ph3">Сезоны</h3><div class="chips">${seasons.map(s => `<button class="chip" data-series-season="${esc(s.season_number)}" ${X.seasons.some(x => Number(x.season) === s.season_number) ? '' : 'disabled'}>Сезон ${esc(s.season_number)} · ${esc(s.episode_count)} сер.</button>`).join('')}</div>` : '') + '<div data-film-continuity><div class="spin"></div></div>';
    $$('[data-series-season]',p).forEach(b => b.onclick = () => { X.cur = b.dataset.seriesSeason; selectTab(X,'eps'); });
    const host = $('[data-film-continuity]',p);
    try {
      const result = await (X.continuity ||= window.lumaContinuity.load(detail,tmdb,tmdbCard));
      if (!alivePg(pg) || X.tab !== 'filmSeries' || !host.isConnected) return;
      const current = 'tmdb:' + detail.media_type + ':' + detail.id;
      const row = (title,items,numbered = false,groupLabel = '') => items?.length ? `<h3 class="ph3 mobile-continuity-heading">${esc(title)}${groupLabel ? `<span class="mobile-continuity-label">${esc(groupLabel)}</span>` : ''}</h3><div class="row mobile-film-order">${items.map((entry,i) => {
        const item = entry.item || entry;
        const labels = {prequel:'Приквел',sequel:'Продолжение',original:'Оригинал',universe:'Та же вселенная',franchise:'Та же франшиза'};
        const label = [numbered ? String(i+1) : '',item.id === current ? 'Вы здесь' : labels[entry.relation]].filter(Boolean).join(' · ');
        return `<div>${label ? `<small>${esc(label)}</small>` : ''}${card(item)}</div>`;
      }).join('')}</div>` : '';
      host.innerHTML = row(result.core?.name || 'Порядок просмотра',result.core?.items,true,result.core?.label) + (result.groups || []).map(group => row(group.name,group.items,true,group.label)).join('') + row('Связанные работы',result.related) || (seasons.length ? '' : '<div class="empty"><h3>Подтверждённых частей пока нет</h3></div>');
    } catch { X.continuity = null; if (alivePg(pg) && X.tab === 'filmSeries' && host.isConnected) { host.innerHTML = '<div class="empty"><h3>Не удалось загрузить части</h3><button class="btn" data-film-series-retry>Повторить</button></div>'; $('[data-film-series-retry]',host).onclick = () => PANELS.filmSeries(p,X); } }
  },
  shots(p, X) { mobileRenderFrames(p, X.frames); },
  async more(p, X) {
    const { d, inf } = X;
    p.innerHTML = '<div id="partsWrap"></div><div id="simWrap"><div class="spin"></div></div>';
    const parts = (d.parts || []).filter((id) => id !== d.id);
    if (parts.length) Promise.all(parts.map((id) => info(id).catch(() => null))).then((arr) => { const w = $('#partsWrap', p), list = arr.filter(Boolean); if (!w || !alivePg(X.pg) || !list.length) return; w.innerHTML = `<h3 class="ph3">Другие части</h3><div class="row">${list.map(card).join('')}</div>`; });
    const recs = await (X.recsP || Promise.resolve(null));
    if (!alivePg(X.pg) || X.tab !== 'more') return;
    const w = $('#simWrap', p); if (!w) return;
    if (recs?.length) { w.innerHTML = `<h3 class="ph3">Рекомендуют зрители</h3><div class="row">${recs.map(card).join('')}</div>`; return; }
    if (d._tmdb) { w.innerHTML = '<div class="empty"><h3>Похожих работ в TMDB пока нет</h3></div>'; return; }
    // рекомендаций TMDB мало: подбираем по жанрам, рейтингу и году
    const cats = { 1: 'films', 2: 'cartoons', 3: 'series', 4: 'tvshows', 5: 'cartoon_series', 6: 'anime_films', 7: 'anime_series' }[d.type] || 'films';
    const gens = (inf.genre || []).slice(0, 3).map((g) => g[0].toUpperCase() + g.slice(1));
    let pool = [];
    try {
      const lists = await Promise.all((gens.length ? gens : ['']).map((g) => catalog({ cat: cats, limit: 60, sort: 'kp', genre: g }).catch(() => [])));
      const byId = new Map();
      for (const l of lists) for (const x of l) { const o = byId.get(x.id); if (o) o.hits++; else byId.set(x.id, { x, hits: 1 }); }
      const kp0 = Number(d.kp_rating) || Number(d.imdb_rating) || 7, y0 = Number(d.year) || 2000;
      pool = [...byId.values()].map(({ x, hits }) => { const kp = Number(x.kp_rating) || Number(x.imdb_rating) || 0; return { x, score: hits * 3 - Math.abs(kp - kp0) * 1.5 - Math.abs((x.year || y0) - y0) / 8 - (kp ? 0 : 3) }; }).sort((a, b) => b.score - a.score).map((o) => o.x);
    } catch {}
    const sim = pool.filter((x) => x.id !== d.id && !parts.includes(x.id)).slice(0, 18);
    if (!alivePg(X.pg) || X.tab !== 'more') return;
    w.innerHTML = sim.length ? `<h3 class="ph3">Вам может понравиться</h3><div class="row">${sim.map(card).join('')}</div>` : '';
  }
};

/* дополнительные данные: кадр, логотип, оценки, рекомендации */
async function detailsEnhance(X) {
  const { d, pg } = X;
  let T; try { T = await tmFind(d); } catch { T = null; }
  if (!alivePg(pg)) return;
  if (!T) { X.recsP = Promise.resolve(null); return; }
  const had = X.pre;
  X.T = T;
  if (!X.inf.description && T.overview) { X.inf.description = T.overview; if (X.tab === 'about') { X.tab = ''; selectTab(X, 'about'); } }
  if (!had) mobileDetailSetCover(pg,mobileLumaCoverUrls(d,T));
  if (!had && T.logo) { const img = new Image(); img.className = 'logo-img'; img.alt = d.name; img.onload = () => { X.logoImg = img; if (alivePg(pg)) mobileDetailSetLogo(pg,img,d._tmdb?.images?.logos?.find(l => l.file_path === T.logo)?.iso_639_1,X.anime && Boolean(T.record)); }; img.src = TMI(T.logo, 'w500'); }
  mobileSetDetailFrames(X, mobileTmdbFrames(T.shots));
  X.recsP = Promise.resolve((T.recs || []).filter(x => x.poster_path).map(x => tmdbCard(x,T.kind)).filter(x => x && x.tmdbId !== T.tmdb));
  const franchise = mobileContinuityLabel(T.record,d.type);
  if (franchise && !$('[data-dtab=filmSeries]',pg)) $('[data-dtab=more]',pg)?.insertAdjacentHTML('beforebegin',`<button class="chip" data-dtab="filmSeries" aria-pressed="false">${franchise}</button>`);
  const add = (html) => { X.rates = (X.rates || '') + html; if (alivePg(pg)) $('#dRates', pg)?.insertAdjacentHTML('beforeend', html); };
  if (!had && T.vote) add(rateChip('tmdb', rateCls(T.vote), T.vote.toFixed(1), 'TMDB'));
  if (!had && T.kind === 'movie') lbRating(T.tmdb).then((o) => { if (o) add(rateChip('lb', rateCls(o.value * 2), o.value.toFixed(1), 'Letterboxd')); }).catch(() => {});
  if (!had) omdbRatings(T.imdb).then((o) => { if (!o) return; if (o.rt) add(rateChip('rt', o.rt >= 60 ? 'hi' : 'lo', o.rt + '%', 'Rotten Tomatoes')); if (o.mc) add(rateChip('mc', o.mc >= 61 ? 'hi' : o.mc >= 40 ? 'mid' : 'lo', o.mc, 'Metacritic')); }).catch(() => {});
  if (X.tab === 'more') { X.tab = ''; selectTab(X, 'more'); }
}

/* ---------- трейлеры и кадры ---------- */
let mobileYoutubePage = null, mobileYoutubeSequence = 0;
const mobileYoutubeOrigin = 'https://www.youtube-nocookie.com';
const mobileYoutubeActive = state => mobileYoutubePage === state && alivePg(state.pg);

function mobileYoutubeStatus(state, message, failed = false) {
  if (!mobileYoutubeActive(state)) return;
  state.status.classList.toggle('hidden', !message);
  state.status.classList.toggle('is-loading', !!message && !failed && state.phase !== 'tap');
  state.text.textContent = message;
  state.retry.classList.toggle('hidden', !failed);
}

function mobileYoutubeMessage(state, data) {
  state.frame?.contentWindow?.postMessage(JSON.stringify({ ...data, id:'mobileYoutubeFrame', channel:'widget' }), mobileYoutubeOrigin);
}

function mobileYoutubeFailed(state, message, transient = true) {
  if (!mobileYoutubeActive(state) || state.phase === 'failed') return;
  clearTimeout(state.timer); clearInterval(state.sample);
  if (transient && state.phase !== 'tap' && state.profiles?.next()) {
    mobileStartYoutube(state, true);
    return;
  }
  state.phase = 'failed';
  NATIVE?.clearYoutubeEmbed?.();
  mobileYoutubeStatus(state, message, true);
}

function mobileStartYoutube(state, advance = false) {
  if (!mobileYoutubeActive(state)) return;
  if (!advance) state.profiles = window.lumaYoutubeProfiles?.();
  const { id, profiles } = state;
  const request = ++mobileYoutubeSequence;
  clearTimeout(state.timer); clearInterval(state.sample);
  state.frame?.remove();
  Object.assign(state, { frame:null, phase:'prepare', subscribed:false, playerState:null, currentTime:0,
    request, profile:profiles?.current ?? 0 });
  state.connectText = profiles?.attempt > 1
    ? `Проверяем другое подключение · ${profiles.attempt} из ${profiles.count}` : '';
  mobileYoutubeStatus(state, state.connectText || 'Подключаем YouTube…');
  state.timer = setTimeout(() => {
    if (request === state.request && state.phase === 'prepare')
      mobileYoutubeFailed(state, 'Не удалось подключить YouTube.');
  }, profiles?.timeout(8000) ?? 8000);
  try {
    if (profiles) NATIVE.prepareYoutubeProfile(id, request, state.profile);
    else if (NATIVE?.prepareYoutubeTrailer) NATIVE.prepareYoutubeTrailer(id, request);
    else if (NATIVE?.prepareYoutubeEmbed) NATIVE.prepareYoutubeEmbed(id);
    else window.lumaMobileYoutubeReady(id, false, request);
  } catch { window.lumaMobileYoutubeReady(id, false, request); }
}

function openMobileYoutube(id) {
  if (!/^[A-Za-z0-9_-]{11}$/.test(String(id || ''))) return;
  const pg = pushPage();
  pg.innerHTML = `${backBtn()}<div class="mobile-youtube"><h1>YouTube</h1>
    <div class="mobile-youtube-player"></div>
    <div class="mobile-youtube-message"><span class="spin" aria-hidden="true"></span><span data-youtube-status role="status"></span><button type="button" class="mobile-search-retry hidden" data-youtube-retry>Повторить</button></div>
    ${NATIVE?.openYoutube ? '<button type="button" class="btn" data-youtube-external>Открыть в YouTube ↗</button>' : ''}</div>`;
  const state = { pg, id, frame:null, status:pg.querySelector('.mobile-youtube-message'),
    text:pg.querySelector('[data-youtube-status]'), retry:pg.querySelector('[data-youtube-retry]') };
  mobileYoutubePage = state;
  const external = pg.querySelector('[data-youtube-external]');
  if (external) external.onclick = () => { popPage(); NATIVE.openYoutube(id); };
  state.retry.onclick = () => mobileStartYoutube(state);
  pg._onClose = () => {
    clearTimeout(state.timer); clearInterval(state.sample);
    state.frame?.remove();
    if (mobileYoutubePage === state) {
      mobileYoutubePage = null;
      NATIVE?.clearYoutubeEmbed?.();
    }
  };
  mobileStartYoutube(state);
}

window.lumaYoutubeNetworkError = request => {
  const state = mobileYoutubePage;
  if (!state || request !== state.request || !mobileYoutubeActive(state) || !['loading','slow'].includes(state.phase)) return;
  mobileYoutubeFailed(state, 'Не удалось загрузить плеер YouTube. Проверьте подключение и повторите попытку.');
};

window.lumaMobileYoutubeReady = (id, ok, request) => {
  const state = mobileYoutubePage;
  if (!state || state.id !== id || ((state.profiles || request) && request !== state.request) || state.phase !== 'prepare' || !mobileYoutubeActive(state)) return;
  clearTimeout(state.timer);
  if (!ok) return mobileYoutubeFailed(state, 'Не удалось подключить YouTube.');
  const frame = state.frame = document.createElement('iframe');
  frame.id = 'mobileYoutubeFrame';
  frame.title = 'YouTube';
  frame.allow = 'autoplay; encrypted-media; picture-in-picture';
  frame.allowFullscreen = true;
  frame.onload = () => {
    if (mobileYoutubeActive(state) && state.frame === frame && state.phase !== 'failed')
      mobileYoutubeMessage(state, { event:'listening' });
  };
  frame.src = `${mobileYoutubeOrigin}/embed/${id}?autoplay=1&playsinline=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(location.origin)}&luma_request=${state.request}`;
  state.phase = 'loading';
  state.pg.querySelector('.mobile-youtube-player').replaceChildren(frame);
  mobileYoutubeStatus(state, state.connectText || 'Запускаем видео…');
  state.sample = setInterval(() => mobileYoutubeMessage(state, { event:'listening' }), 500);
  state.timer = setTimeout(() => {
    if (!mobileYoutubeActive(state) || state.phase !== 'loading' || frame !== state.frame) return;
    if (document.hidden) return mobileYoutubeFailed(state, 'Запуск видео приостановлен.', false);
    if (state.playerState === 2) {
      state.phase = 'tap';
      clearInterval(state.sample);
      mobileYoutubeStatus(state, 'Нажмите воспроизведение в плеере.');
      return;
    }
    if (state.profiles) return mobileYoutubeFailed(state, 'YouTube не начал воспроизведение. Повторите попытку.');
    clearInterval(state.sample);
    state.phase = 'slow';
    mobileYoutubeStatus(state, 'YouTube загружает видео дольше обычного. Можно подождать или повторить попытку.', true);
  }, state.profiles?.timeout(12000) ?? 35000);
};

window.addEventListener('message', event => {
  const state = mobileYoutubePage;
  if (!state?.frame || !mobileYoutubeActive(state) || state.phase === 'failed'
      || event.source !== state.frame.contentWindow || event.origin !== mobileYoutubeOrigin) return;
  let data = event.data;
  if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return; } }
  if (['onReady','initialDelivery','infoDelivery'].includes(data?.event)) {
    clearInterval(state.sample);
    if (!state.subscribed) {
      state.subscribed = true;
      for (const name of ['onStateChange','onError','onAutoplayBlocked']) {
        mobileYoutubeMessage(state, { event:'command', func:'addEventListener', args:[name] });
      }
    }
  }
  if (data?.event === 'onError') {
    mobileYoutubeFailed(state, 'YouTube не смог воспроизвести видео.', Number(data.info) === 5);
    return;
  }
  if (data?.event === 'onAutoplayBlocked' && state.phase === 'loading') {
    state.phase = 'tap';
    clearTimeout(state.timer); clearInterval(state.sample);
    mobileYoutubeStatus(state, 'Нажмите воспроизведение в плеере.');
  }
  if (data?.event === 'onStateChange' && Number.isInteger(data.info)) state.playerState = data.info;
  if (data?.event === 'infoDelivery' || data?.event === 'initialDelivery') {
    if (Number.isInteger(data.info?.playerState)) state.playerState = data.info.playerState;
    if (Number.isFinite(data.info?.currentTime)) state.currentTime = data.info.currentTime;
  }
  if (state.phase !== 'ready' && state.playerState === 1 && state.currentTime > 0.2
      && (!state.profiles || state.profiles.playing(state.currentTime))) {
    clearTimeout(state.timer); clearInterval(state.sample);
    state.phase = 'ready';
    mobileYoutubeStatus(state, '');
  }
});

window.lumaYoutubePause = () => {
  const state = mobileYoutubePage;
  if (!state || !mobileYoutubeActive(state)) return;
  if (state.phase === 'prepare' || state.phase === 'loading') {
    mobileYoutubeFailed(state, 'Запуск видео приостановлен.', false);
  } else mobileYoutubeMessage(state, {event:'command',func:'pauseVideo',args:[]});
};
function openTrailer(t) {
  if (t.src === 'YouTube') { openMobileYoutube(t.id); return; }
  if (t.src === 'Rutube') { playTrailer(t); return; }
  if (NATIVE && NATIVE.openUrl) NATIVE.openUrl(t.url);
}
function openLightbox(list, i) {
  if (!Array.isArray(list) || !list.length) return;
  const pg = pushPage(); pg.classList.add('lbx'); let k = Math.max(0, Math.min(list.length - 1, Number(i) || 0));
  pg.innerHTML = `${backBtn()}<img alt=""><div class="lbx-error" hidden><span>Не удалось загрузить кадр</span><button class="btn" data-lbx-retry>Повторить</button></div><div class="lbx-nav"><button data-lbx-prev aria-label="Предыдущий кадр">‹</button><div class="n" aria-live="polite"></div><button data-lbx-next aria-label="Следующий кадр">›</button></div>`;
  const img = $('img', pg), error = $('.lbx-error', pg), prev = $('[data-lbx-prev]', pg), next = $('[data-lbx-next]', pg);
  const show = (d) => { k = (k + d + list.length) % list.length; error.hidden = true; img.hidden = false; img.alt = `Кадр ${k + 1} из ${list.length}`; img.src = list[k]; $('.n', pg).textContent = (k + 1) + ' / ' + list.length; };
  img.onload = () => { error.hidden = true; }; img.onerror = () => { img.hidden = true; error.hidden = false; };
  prev.hidden = next.hidden = list.length < 2; prev.onclick = () => show(-1); next.onclick = () => show(1); $('[data-lbx-retry]', pg).onclick = () => show(0);
  let start = null;
  pg.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) start = { id:e.pointerId, x:e.clientX, y:e.clientY }; });
  pg.addEventListener('pointerup', (e) => { if (!start || start.id !== e.pointerId) return; const dx = e.clientX - start.x, dy = e.clientY - start.y; start = null; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2) show(dx < 0 ? 1 : -1); });
  pg.addEventListener('pointercancel', () => { start = null; });
  pg.addEventListener('keydown', (e) => { if (list.length > 1 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); show(e.key === 'ArrowLeft' ? -1 : 1); } });
  show(0);
}
