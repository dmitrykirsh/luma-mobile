'use strict';
// Ключ тайтла и номера серии при смене плеера не меняются. Видео каждого сервиса
// сохраняет собственную позицию, даже если его выбрали через другую карточку TMDB.
const MOBILE_WATCH_NAMES = { luma:'Luma', vk:'VK Видео', rutube:'Rutube' };
const mobileWatchPending = new WeakMap();
function mobileWatchLookup(d) {
  const request = mobileWatchPending.get(d);
  if (request) return request;
  const pending = mobileExactLumaSource(d).then(source => {
    if (!source) return;
    d.iframe_uri = source.iframe_uri;
    d._lumaEpisodes = source.episodes;
  }).catch(() => {}).finally(() => mobileWatchPending.delete(d));
  mobileWatchPending.set(d,pending);
  return pending;
}
function mobileWatchSameEpisode(h,season,episode) {
  return !!h && String(h.season ?? '') === String(season ?? '') &&
    String(h.episode ?? '') === String(episode ?? '');
}
function mobileWatchEpisode(episodes,previous) {
  // Спецвыпуск 0 можно выбрать и продолжить, но новая история начинается с обычной серии.
  return episodes.find(e => String(e) === String(previous)) ?? episodes.find(e => Number(e) > 0) ?? episodes[0];
}
function mobileWatchProvider(h) {
  return h?.source === 'vk' || h?.source === 'rutube' ? h.source : 'luma';
}
function mobileWatchPosition(id,season,episode,h) {
  const provider = mobileWatchProvider(h);
  if (provider === 'luma') return resumeInfo(id,season,episode);
  const videoId = provider === 'vk' ? h.vkId : h.rutubeId;
  return videoId ? resumeInfo(mobileSourceProgressKey(provider,videoId,id,season,episode)) : null;
}
function mobileWatchLastVideo(provider,d,season,episode) {
  const history = S.history.find(h => String(h.id) === String(d.id) && h.source === provider && mobileWatchSameEpisode(h,season,episode));
  const recent = provider === 'vk' ? history?.vkId : history?.rutubeId;
  if (recent) return recent;
  const tail = '~' + progKey(d.id,season,episode);
  const [key] = [...Object.entries(S.extra?.syncForeign?.sourceHistory || {}),...Object.entries(S.progress || {})]
    .filter(([k,h]) => k.startsWith(provider+'~') && k.endsWith(tail) && h?.ts > (S.gone?.['h:'+d.id] || 0))
    .sort((a,b) => b[1].ts - a[1].ts)[0] || [];
  return key?.split('~')[1];
}
function mobileWatchLogo(provider) {
  if (provider === 'luma') return `<i class="watch-brand">${LOGO}</i>`;
  return `<img src="platforms/${provider === 'vk' ? 'vk-video' : 'rutube-icon'}.svg" alt="">`;
}
function mobileWatchTrigger(provider) {
  return `${provider ? mobileWatchLogo(provider) : ''}<span>${MOBILE_WATCH_NAMES[provider] || 'Источник'}</span><svg class="watch-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
}
const mobileWatchTooShort = (ms,seconds) => seconds > 0 && ms >= seconds * 1000;

// Общая нижняя панель для карточки и плеера. Исходный поток остаётся на паузе
// вплоть до получения адреса нового. При отмене запросы больше не могут запустить видео.
function mobileWatchMenu(d,season,episode,inPlayer = false) {
  if (NP.pendingWatch || NP.on !== inPlayer || (inPlayer && !NP.watch) || sheetEl || !NATIVE?.npStart) return;
  ++mobileSourceRequest;
  const token = NP.token, page = PG.at(-1);
  const seasons = inPlayer ? [] : seasonsOf(d).filter(s => s.episodes.length);
  let h, current, saved;
  const point = () => inPlayer ? Math.max(0,Math.floor(NP.st.p || 0)) : Math.floor((saved?.t || 0)*1000);
  const carry = inPlayer && NP.st.w;
  if (inPlayer) {
    NP.resetGesture?.();
    npUi(0);
    if (carry) NATIVE.npCmd('pause',0);
  }
  const sheet = openSheet(`<div class="watch-head"><button type="button" class="ib" data-watch-back aria-label="Назад">${ico('back')}</button><h3>Источник</h3><button type="button" class="ib" data-watch-close aria-label="Закрыть">${NPI.close}</button></div>
    <p class="sub" data-watch-title></p>
    <div class="watch-body"></div>`);
  sheet.classList.add('watch-sheet');
  const box = $('.sh-box',sheet), body = $('.watch-body',box), back = $('[data-watch-back]',box);
  const alive = () => sheetEl === sheet && NP.token === token && NP.on === inPlayer && (inPlayer || PG.at(-1) === page);
  let generation = 0, backAction = null, switching = false;
  sheet._onClose = () => {
    generation++;
    if (inPlayer && NP.on && NP.token === token && !switching) {
      if (carry && !document.hidden) NATIVE.npCmd('play',0);
      npUi(3500);
    }
  };
  sheet._watchBack = () => { if (backAction) backAction(); else closeSheet(); return true; };
  back.onclick = sheet._watchBack;
  $('[data-watch-close]',box).onclick = closeSheet;
  sheet.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); sheet._watchBack(); } };
  function render(title,html,goBack = null) {
    generation++;
    $('h3',box).textContent = title;
    const showEpisode = season && (inPlayer || goBack);
    $('[data-watch-title]',box).textContent = [d.name,showEpisode ? `Сезон ${season} · Серия ${episode}` : '',point() ? fmtTime(point()/1000) : ''].filter(Boolean).join(' · ');
    box.setAttribute('aria-label',title);
    back.hidden = !goBack;
    backAction = goBack;
    body.innerHTML = html;
    box.scrollTop = 0;
  }
  function options() {
    h = S.history.find(x => String(x.id) === String(d.id) && mobileWatchSameEpisode(x,season,episode));
    current = inPlayer ? NP.provider : mobileWatchProvider(h);
    saved = mobileWatchPosition(d.id,season,episode,h);
    const pending = mobileWatchPending.get(d);
    const luma = mobileLumaPlayable(d,season,episode);
    const rows = ['luma','vk','rutube'].map(provider => {
      const active = provider === current && (provider !== 'luma' || luma);
      const videoId = provider !== 'luma' && mobileWatchLastVideo(provider,d,season,episode);
      const position = provider === 'luma' ? resumeInfo(d.id,season,episode) :
        videoId && resumeInfo(mobileSourceProgressKey(provider,videoId,d.id,season,episode));
      const unavailable = provider === 'luma' && !luma;
      const hint = unavailable ? (pending ? 'Проверяем доступность…' : 'Недоступно · проверить ещё раз') :
        active && inPlayer ? (provider === 'luma' ? 'Сейчас играет' : 'Сейчас играет · выбрать другое видео') :
        position ? 'Остановились на '+fmtTime(position.t) :
        provider === 'luma' ? 'Основной плеер' : 'Выбрать видео';
      return `<button class="watch-option" data-watch-provider="${provider}" aria-pressed="${active}" ${unavailable && pending ? 'disabled' : ''}>
        ${mobileWatchLogo(provider)}<span>${MOBILE_WATCH_NAMES[provider]}<small>${esc(hint)}</small></span>${active ? NPI.check : ''}</button>`;
    }).join('');
    const selected = seasons.find(s => String(s.season) === String(season));
    const option = (value,choice,label) => `<option value="${esc(value)}" ${String(value) === String(choice) ? 'selected' : ''}>${label} ${esc(value)}</option>`;
    const pickers = selected ? `<div class="mobile-source-pickers">
      <label><span class="mobile-sr-only">Сезон</span><select data-source-season>${seasons.map(s => option(s.season,season,'Сезон')).join('')}</select></label>
      <label><span class="mobile-sr-only">Серия</span><select data-source-episode>${selected.episodes.map(e => option(e,episode,'Серия')).join('')}</select></label>
    </div>` : '';
    render('Источник',pickers + rows);
    if (selected) {
      $('[data-source-season]',body).onchange = e => {
        season = e.target.value;
        const history = S.history.find(x => String(x.id) === String(d.id) && String(x.season) === season);
        episode = mobileWatchEpisode(seasons.find(s => String(s.season) === season).episodes,history?.episode);
        options();
      };
      $('[data-source-episode]',body).onchange = e => { episode = e.target.value; options(); };
    }
    const currentPage = generation;
    pending?.then(() => { if (alive() && generation === currentPage) options(); });
    $$('[data-watch-provider]',body).forEach(button => button.onclick = () => {
      const provider = button.dataset.watchProvider;
      if (provider !== 'luma') return search(provider);
      if (!luma) { mobileWatchLookup(d); options(); return; }
      if (inPlayer && current === provider) { closeSheet(); return; }
      prepare('luma',null,options);
    });
  }
  function search(provider,voice = '') {
    const brand = MOBILE_WATCH_NAMES[provider];
    const lastId = mobileWatchLastVideo(provider,d,season,episode);
    const last = lastId && resumeInfo(mobileSourceProgressKey(provider,lastId,d.id,season,episode));
    const showLast = lastId && (!inPlayer || provider !== current);
    render(brand,`${showLast ? `<button class="btn watch-saved" data-watch-saved>Открыть последнее видео${last ? ' · '+fmtTime(last.t) : ''}</button>` : ''}
      <form class="mobile-show-search"><label class="ao-mobile-search"><input type="search" aria-label="Озвучка или студия" placeholder="Озвучка или студия" value="${esc(voice)}"></label><button class="mobile-source-find">Найти</button></form>
      <div class="watch-results" aria-live="polite"></div>`,options);
    const field = $('input',body), list = $('.watch-results',body);
    const retry = () => search(provider,field.value);
    const open = video => {
      if (inPlayer && provider === current && NP.watch?.video?.id === video.id) { closeSheet(); return; }
      prepare(provider,video,retry);
    };
    if (showLast) $('[data-watch-saved]',body).onclick = () => open({id:lastId,duration:last?.d});
    async function run() {
      const seq = ++generation;
      list.innerHTML = '<div class="spin"></div>';
      try {
        const result = await (provider === 'vk' ? vkSearch : rtSearch)(d,season,episode,field.value.trim());
        if (!alive() || seq !== generation) return;
        list.innerHTML = result.map((x,i) => `<button class="mobile-source-result" data-source-result="${i}">
          <span class="mobile-source-image">${x.image ? `<img alt="" loading="lazy" src="${esc(x.image)}" onerror="this.remove()">` : ''}${x.duration ? `<i>${fmtTime(x.duration)}</i>` : ''}</span>
          <span class="mobile-source-copy"><b>${esc(x.title)}</b><small>${esc([x.channel,x.extra?'Другой формат':'',x.ambiguous?'Уточните название':''].filter(Boolean).join(' · '))}</small></span>
        </button>`).join('') || '<p class="sub">Подходящих видео нет. Попробуйте другую озвучку.</p>';
        $$('[data-source-result]',list).forEach(button => button.onclick = () => open(result[Number(button.dataset.sourceResult)]));
      } catch {
        if (!alive() || seq !== generation) return;
        list.innerHTML = '<p class="sub">Источник недоступен.</p><button class="btn">Повторить</button>';
        $('button',list).onclick = run;
      }
    }
    $('form',body).onsubmit = e => { e.preventDefault(); field.blur(); run(); };
    run();
  }
  async function prepare(provider,video,goBack) {
    const name = MOBILE_WATCH_NAMES[provider];
    render(name,'<div class="spin"></div>',goBack);
    const seq = generation;
    let target;
    try {
      target = await mobileWatchResolve(provider,d,season,episode,video);
    } catch {
      if (!alive() || seq !== generation) return;
      render(name,'<p class="sub">Не удалось открыть видео.</p><button class="btn">Повторить</button>',goBack);
      $('button',body).onclick = () => prepare(provider,video,goBack);
      return;
    }
    if (!alive() || seq !== generation) return;
    const at = point();
    const previous = resumeInfo(target.key);
    const start = startMs => {
      if (!alive()) return;
      let rollback = null;
      if (inPlayer) {
        const position = point();
        rollback = {target:NP.watch, startMs:position, playing:carry, speed:1};
        try { rollback.speed = JSON.parse(NATIVE.npTracks()).speed || 1; } catch {}
        if (!NP.completed && NP.st.d > 120000) storeProgress(NP.key,position/1000,NP.st.d/1000);
      }
      switching = true;
      closeSheet();
      mobileWatchStart(target,startMs,rollback);
    };
    const tooShort = mobileWatchTooShort(at,target.duration);
    if (!tooShort && (inPlayer || !at || target.key === (h && mobileWatchHistoryKey(h)))) {
      start(inPlayer ? at : (previous?.t || 0)*1000);
      return;
    }
    const label = tooShort ? 'Видео короче сохранённой позиции. Открыть с начала?' :
      'В разных версиях серии время сцен может отличаться.';
    const ownMs = previous?.t * 1000;
    render(name,`<p class="sub">${label}</p>
      ${tooShort ? '' : `<button class="btn primary" data-watch-start="resume">Продолжить с ${fmtTime(at/1000)}</button>`}
      ${ownMs && ownMs !== at && !mobileWatchTooShort(ownMs,target.duration) ? `<button class="btn" data-watch-start="saved">Позиция в ${name} · ${fmtTime(previous.t)}</button>` : ''}
      <button class="btn" data-watch-start="start">С начала</button>`,goBack);
    $$('[data-watch-start]',body).forEach(button => button.onclick = () => {
      const choice = button.dataset.watchStart;
      start(choice === 'start' ? 0 : choice === 'saved' ? ownMs : at);
    });
  }
  options();
}

function mobileWatchHistoryKey(h) {
  const provider = mobileWatchProvider(h);
  return provider === 'luma' ? progKey(h.id,h.season,h.episode) :
    mobileSourceProgressKey(provider,provider === 'vk' ? h.vkId : h.rutubeId,h.id,h.season,h.episode);
}
async function mobileWatchResolve(provider,d,season,episode,video = null) {
  if (provider !== 'luma') {
    const vk = provider === 'vk';
    const url = await (vk ? mobileVkPlayable : mobileRutubePlayable)(video.id);
    return {
      provider,d,season,episode,video,duration:Number(video.duration) || 0,
      key:mobileSourceProgressKey(provider,video.id,d.id,season,episode),
      payload:{url,ua:vk ? VK_UA : NP_UA,referer:vk ? 'https://vkvideo.ru/' : 'https://rutube.ru/',subs:[]}
    };
  }
  const data = await npEmbed(d), src = npSource(data,season,episode);
  if (!src?.hls) throw Error('NO_EPISODE');
  const subs = (src.cc || []).map(c => ({url:c.url,name:c.name,lang:/eng|англ/i.test(c.name) ? 'en' : /рус|rus/i.test(c.name) ? 'ru' : ''}));
  const urls = [];
  try {
    if (src.dash && NATIVE.npVp9?.()) urls.push(src.dash);
    if (src.dasha && NATIVE.npAv1?.()) urls.push(src.dasha);
  } catch {}
  urls.push(src.hls);
  return {
    provider,d,season,episode,data,src,duration:Number(src.duration) || 0,
    key:progKey(d.id,season,episode),
    payload:{url:urls[0],urls,liftGuard:true,ua:NP_UA,referer:'https://liftw.ws/',subs}
  };
}

// При смене плеера предыдущий адрес и позиция нужны только до готовности нового потока.
function mobileWatchStart(target,startMs,rollback = null,alreadyOpen = false,restore = null) {
  const {provider,d,season,episode,src,key,payload} = target;
  const external = provider !== 'luma';
  if (!alreadyOpen) npOpenVod(d,external ? [] : seasonsOf(d),season,episode,key);
  NP.provider = provider;
  NP.watch = target;
  NP.sourceVideo = external;
  if (external) {
    $('#np .np-title span').textContent = [season ? `Сезон ${season} · Серия ${episode}` : '',MOBILE_WATCH_NAMES[provider]].filter(Boolean).join(' · ');
    $('#npPrev').classList.add('hidden');
    $('#npNext').classList.add('hidden');
    $('.np-chips [data-m=eps]').classList.add('hidden');
  } else {
    NP.data = target.data;
    NP.src = src;
    NP.prev = src.prev || null;
    NP.secs = (src.sections || []).filter(x => x.skip);
    NP.audioNames = src.audio?.names || [];
    if (NP.prev) {
      const p = NP.prev;
      for (let i=0; i<4; i++) {
        const url = p.src.replace('${spriteNum}',p.first+i);
        if (!sprites.has(url)) { new Image().src = url; sprites.set(url,1); }
      }
    }
  }
  const playback = restore || rollback;
  const pending = NP.pendingWatch = {startMs,rollback,allowEmbed:alreadyOpen,restoring:!!restore,ready:false};
  if (!alreadyOpen) pending.timer = setTimeout(() => {
    if (NP.pendingWatch === pending) mobileWatchAbort('Новый источник не ответил');
  },25000);
  try {
    NATIVE.npStart(JSON.stringify({...payload,startMs,playing:playback?.playing ?? true,speed:playback?.speed ?? 1}));
  } catch { mobileWatchAbort('Не удалось запустить плеер'); }
}

function mobileWatchAbort(message,blocked = false) {
  const pending = NP.pendingWatch;
  if (!pending) return;
  clearTimeout(pending.timer);
  const old = pending.rollback;
  if (old) {
    toast(message + ' · возвращаем предыдущий источник');
    mobileWatchStart(old.target,old.startMs,null,false,old);
  } else if (blocked || !pending.allowEmbed) {
    toast(message);
    npClose(true);
  } else npFail(message);
}

function mobileWatchCommit(state) {
  const {startMs,timer,restoring} = NP.pendingWatch;
  if (mobileWatchTooShort(startMs,state.d/1000)) {
    mobileWatchAbort('Видео короче сохранённой позиции',true);
    return false;
  }
  if (NP.pendingWatch.rollback && startMs >= 10000 && state.p < 1500) {
    mobileWatchAbort('Не удалось перейти к текущей позиции');
    return false;
  }
  if (startMs > 0 && state.d <= 0) return true;
  clearTimeout(timer);
  NP.pendingWatch = null;
  const {d,season,episode,provider,video,key} = NP.watch;
  if (!restoring) {
    const watch = provider === 'vk' ? {source:provider,vkId:video.id} :
      provider === 'rutube' ? {source:provider,rutubeId:video.id,rutubeDuration:video.duration || Math.floor(state.d/1000)} :
      {source:'luma'};
    addHistory(d,season,episode,watch);
    if (video) {
      const foreign = ((S.extra ||= {}).syncForeign ||= {});
      const map = (foreign.sourceHistory ||= {});
      map[key] = {...brief(d),...watch,season,episode,ts:Math.max(Date.now(),Number(map[key]?.ts || 0)+1)};
      save();
    }
  }
  if (!d._ao && !/^(?:ao|vk|rutube):/.test(String(d.id))) {
    const button = $('#npSource');
    button.innerHTML = mobileWatchTrigger(provider);
    button.setAttribute('aria-label','Сменить источник. '+MOBILE_WATCH_NAMES[provider]);
    button.classList.remove('hidden');
  }
  return true;
}
