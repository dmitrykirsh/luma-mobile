'use strict';
/* ТВ-каналы на телефоне: список, избранное, недавние, каталог мира, телепрограмма. Играет нативный плеер (см. player.js, режим «live»). */
const mobileFirstChannelId = 'pervy';
const mobileFirstChannelHls = { url:'https://zabava-htlive.cdn.ngenix.net/hls/CH_1TVSD/variant.m3u8' };
const mobileFirstChannelRutube = { kind:'rutube', id:'c58f502c7bb34a8fcdd976b221fca292' };
const mobileTvIsFirst = channel => channel.id === mobileFirstChannelId && channel.tvg === mobileFirstChannelId;
function mobileTvFirst(channel, rutubeFirst = false) {
  return { ...channel, id:mobileFirstChannelId, tvg:mobileFirstChannelId, name:'Первый канал',
    sources:rutubeFirst ? [mobileFirstChannelRutube, mobileFirstChannelHls] : [mobileFirstChannelHls, mobileFirstChannelRutube] };
}
TVD.scope = localStorage.getItem('luma.m.tvSource') === 'rutube' ? 'rutube' : 'all';
const mobileTvChannels = () => TVD.scope === 'rutube' ? (TVD.rutubeChannels || []) : TVD.channels;
const mobileTvChannel = id => mobileTvChannels().find(channel => channel.id === id)
  || tvChan(id) || TVD.rutubeChannels?.find(channel => channel.id === id);

async function mobileLoadRutube(force) {
  if (TVD.rutubeLoading) return TVD.rutubeLoading;
  if (!force && TVD.rutubeAt && Date.now() - TVD.rutubeAt < 5 * 60e3) return;
  TVD.rutubeLoading = (async () => {
    const base = new Map(), seen = new Set(), channels = [];
    for (const channel of TVD.channels) {
      if (channel.list) continue;
      const key = tvNrm(channel.name), matches = base.get(key) || [];
      if (key) base.set(key, [...matches, channel]);
    }
    for (let page = 1; page <= 10; page++) {
      const response = await fetch(tvPx(`https://rutube.ru/api/video/topic/1/?limit=100&page=${page}`, '', '', true), { signal:AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error('Rutube unavailable');
      const data = await response.json();
      for (const video of Array.isArray(data.results) ? data.results : []) {
        if (!/^[a-f0-9]{32}$/i.test(String(video.id || '')) || !video.is_livestream || !video.is_on_air
            || !freeRutubeVideo(video) || video.is_adult || seen.has(video.id)) continue;
        seen.add(video.id);
        const name = String(video.title || '').replace(/^прямой эфир\s*(?:телеканала?\s*)?[«"“]?/i, '').replace(/[»"”]\s*$/, '').trim() || video.author?.name || 'Прямой эфир';
        const source = { kind:'rutube', id:video.id };
        const channel = { id:'rt:' + video.id, name:name.slice(0,120), group:video.topics?.find(topic => topic.name && topic.name !== 'Все прямые эфиры')?.name || 'Прямые эфиры',
          logo:video.author?.avatar_url || video.thumbnail_url || '', tvg:'', sources:[source] };
        const matches = base.get(tvNrm(name)) || [], match = matches.length === 1 ? matches[0] : null;
        if (video.id === mobileFirstChannelRutube.id) channels.push(mobileTvFirst(channel, true));
        else if (match && !mobileTvIsFirst(match) && !channels.some(item => item.id === match.id)) {
          channels.push({ ...channel, id:match.id, tvg:match.tvg, sources:[source, ...match.sources] });
        } else channels.push(channel);
      }
      if (!data.has_next) break;
    }
    const first = TVD.channels.find(mobileTvIsFirst);
    if (first && !channels.some(mobileTvIsFirst)) channels.unshift(mobileTvFirst(first, true));
    if (!channels.length) throw new Error('No live channels');
    TVD.rutubeChannels = channels;
    TVD.rutubeAt = Date.now();
  })();
  try { await TVD.rutubeLoading; } finally { TVD.rutubeLoading = null; }
}

const tvChipsList = () => {
  const g = new Map();
  for (const c of mobileTvChannels()) g.set(c.group, (g.get(c.group) || 0) + 1);
  return ['Все', '★ Избранные', ...[...g.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0])];
};
const tvFiltered = () => TVD.cat==='★ Избранные'?tvFavs().map(mobileTvChannel).filter(Boolean):mobileTvChannels().filter(c=>TVD.cat==='Все'||c.group===TVD.cat);
const tvHm = (ms) => new Date(ms).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });

let tvLogoFallbackPromise=null;
function tvLogoFallbacks(){if(tvLogoFallbackPromise)return tvLogoFallbackPromise;tvLogoFallbackPromise=(async()=>{const [channels,logos]=await Promise.all(['channels','logos'].map(async file=>{const r=await fetch(tvPx('https://iptv-org.github.io/api/'+file+'.json','','',true),{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('HTTP');return r.json();}));const logoById=new Map();for(const l of logos)if(l?.in_use&&typeof l.url==='string'&&/^https:\/\//i.test(l.url)&&!logoById.has(l.channel))logoById.set(l.channel,l.url);const matches=new Map();for(const c of channels){const logo=logoById.get(c.id);if(!logo)continue;for(const name of [c.name,...(c.alt_names||[])]){const k=tvNrm(name);if(!k)continue;const options=matches.get(k)||[];if(!options.some(x=>x.id===c.id))options.push({id:c.id,url:logo,country:String(c.country||'').toUpperCase()});matches.set(k,options);}}return matches;})().catch(()=>{tvLogoFallbackPromise=null;return new Map();});return tvLogoFallbackPromise;}
async function tvApplyLogoFallback(img){if(!img?.isConnected||img.dataset.logoFallback)return;img.dataset.logoFallback='1';const c=tvChan(img.closest('[data-ch]')?.dataset.ch);if(!c){img.remove();return;}const map=await tvLogoFallbacks(),options=map.get(tvNrm(c.name))||[],country=String(c.cc||'ru').toUpperCase(),local=options.filter(x=>x.country===country),chosen=local.length===1?local[0]:options.length===1?options[0]:null,url=chosen?.url;if(!img.isConnected)return;if(!url||url===c.logo){img.remove();return;}img.src=url;}
function tvTryPendingLogos(root){setTimeout(()=>{if(!root?.isConnected)return;root.querySelectorAll('.chc .lg img').forEach(img=>{if(!img.complete||!img.naturalWidth)tvApplyLogoFallback(img);});},8000);}
function tvCard(c, showRegion = false) {
  const nn = tvNowNext(c);
  return `<button class="chc" data-ch="${esc(c.id)}"><div class="lg"><span>${esc(c.name.slice(0, 2))}</span>${c.logo ? `<img decoding="async" loading="lazy" src="${esc(/^https?:/.test(c.logo) ? c.logo : '')}" alt="" onload="this.parentElement.classList.add('has-logo')" onerror="this.parentElement.classList.remove('has-logo');if(this.dataset.logoFallback)this.remove();else tvApplyLogoFallback(this)">` : ''}</div>
    <div class="cn"><b>${esc(c.name)}</b>${showRegion?`<em class="mobile-world-region">${esc(tvRegion(c.cc))}</em>`:''}<small>${nn.now ? esc(nn.now) : esc(c.group)}</small></div>${nn.pct != null ? `<i class="tv-channel-progress" style="width:${nn.pct}%"></i>` : ''}</button>`;
}
function tvMobileMode(){try{return localStorage.getItem('luma.m.tvMode')==='cards'?'cards':'guide';}catch{return 'guide';}}
const tvFavoriteLabel = on => on ? 'Убрать из избранного' : 'Добавить в избранное';
function tvFavoriteButton(id, buttonClass) {
  const on = tvIsFav(id);
  return `<button type="button" class="${buttonClass}" data-tv-fav="${esc(id)}" aria-label="${tvFavoriteLabel(on)}" aria-pressed="${on}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.9 6.5.9-4.7 4.6 1.1 6.5-5.7-3.1-5.7 3.1 1.1-6.5-4.7-4.6 6.5-.9z"/></svg></button>`;
}
function tvWorldCard(c,showRegion=false){return `<div class="mobile-world-card">${tvCard(c,showRegion)}${tvFavoriteButton(c.id,'mobile-world-fav')}</div>`;}
function tvGuideProgramHtml(channel) {
  const now = Date.now();
  const programmes = tvSchedule(channel).filter(item => item[1] > now).slice(0, 3);
  if (!programmes.length) return '<p>Программа пока недоступна</p>';
  return programmes.map(item => {
    const live = item[0] <= now;
    const reminder = !live && mobileTvReminderOn(channel, item);
    return `<div class="${live ? 'on' : ''}"><time>${esc(tvHm(item[0]))}</time>
      <div class="mobile-tv-program-copy"><span>${esc(item[2])}</span>${live ? '<small>Сейчас</small>' : ''}</div>
      ${live ? '' : `<button type="button" data-tv-program="${esc(channel.id)}" data-tv-start="${item[0]}" aria-label="${reminder ? 'Напоминание включено' : 'Напомнить'}: ${esc(item[2])}" aria-pressed="${reminder}">${ico('bell')}</button>`}</div>`;
  }).join('');
}
function tvGuideCard(c){return `<article class="mobile-tv-guide" data-guide="${esc(c.id)}"><div class="mobile-tv-guide-head"><button class="mobile-tv-play chc" data-ch="${esc(c.id)}"><span class="lg"><span>${esc(c.name.slice(0,2))}</span>${c.logo?`<img loading="lazy" src="${esc(/^https?:/.test(c.logo)?c.logo:'')}" alt="" onload="this.parentElement.classList.add('has-logo')" onerror="this.parentElement.classList.remove('has-logo');if(this.dataset.logoFallback)this.remove();else tvApplyLogoFallback(this)">`:''}</span><span class="cn"><b>${esc(c.name)}</b><small>${esc(c.group||'Телеканал')}</small></span><span class="mobile-tv-arrow" aria-hidden="true">${ico('play')}</span></button>${tvFavoriteButton(c.id,'mobile-tv-fav')}</div><div class="mobile-tv-program">${tvGuideProgramHtml(c)}</div></article>`;}
function tvPaintNow() {
  if (tab !== 'tv') return;
  const view=$('#view'),anchor=view?.scrollTop>0?$$('#tvGrid .mobile-tv-guide').find(el=>el.getBoundingClientRect().bottom>view.getBoundingClientRect().top):null,oldTop=anchor?.getBoundingClientRect().top;
  $$('#tvGrid .mobile-tv-guide').forEach(el=>{const c=mobileTvChannel(el.dataset.guide),box=$('.mobile-tv-program',el);if(c&&box){const html=tvGuideProgramHtml(c);if(box.innerHTML!==html)box.innerHTML=html;}});
  if(anchor&&view&&Number.isFinite(oldTop))view.scrollTop+=anchor.getBoundingClientRect().top-oldTop;
  $$('.chc:not(.mobile-tv-play)').forEach((el) => {
    const c = mobileTvChannel(el.dataset.ch); if (!c) return;
    const nn = tvNowNext(c), s = $('small', el); if (s) s.textContent = nn.now || c.group || 'Телеканал';
    let pg = $('.tv-channel-progress', el); if (nn.pct != null) { if (!pg) { pg = document.createElement('i'); pg.className = 'tv-channel-progress'; el.appendChild(pg); } pg.style.width = nn.pct + '%'; } else pg?.remove();
  });
}

function tvWorldPaintNow(){document.querySelectorAll('.pg #wGrid .chc').forEach(el=>{const c=tvChan(el.dataset.ch);if(!c)return;const nn=tvNowNext(c),small=$('small',el);if(small)small.textContent=nn.now||c.group||'Телеканал';let bar=$('.tv-channel-progress',el);if(nn.pct!=null){if(!bar){bar=document.createElement('i');bar.className='tv-channel-progress';el.appendChild(bar);}bar.style.width=nn.pct+'%';}else bar?.remove();});}

/* ---------- вкладка «ТВ» ---------- */
async function renderTv(t) {
  const view = $('#view'); view.onscroll = null;
  const scope = TVD.scope;
  const head = `<header class="mobile-utility-head mobile-tv-head"><h1>ТВ</h1><div class="mobile-tv-actions">
    <button type="button" class="mobile-tv-world" id="tvWorld">${ico('globe')}<span>Каналы мира</span></button>
    <button type="button" class="ib" data-tv-reminders aria-label="Напоминания о передачах">${ico('bell')}</button>
    </div></header><div class="mobile-tv-source" role="group" aria-label="Источник каналов">
    ${[['all','Все каналы'],['rutube','Rutube']].map(([key,label]) => `<button type="button" class="chip${scope === key ? ' on' : ''}" data-tv-scope="${key}" aria-pressed="${scope === key}">${label}</button>`).join('')}</div>`;
  const wireHead = () => {
    $('#tvWorld', view).onclick = () => openTvWorld({});
    $('[data-tv-reminders]', view).onclick = openMobileTvReminders;
    $$('[data-tv-scope]', view).forEach(button => button.onclick = () => {
      if (button.dataset.tvScope === TVD.scope) return;
      TVD.scope = button.dataset.tvScope; TVD.cat = 'Все'; TVD.q = '';
      localStorage.setItem('luma.m.tvSource', TVD.scope);
      renderTab();
    });
  };
  view.innerHTML = head + '<div class="spin" role="status" aria-label="Загружаем каналы"></div>';
  wireHead();
  try {
    if (scope === 'rutube') {
      tvLoad().catch(() => {});
      await mobileLoadRutube();
    } else {
      await tvLoad();
      TVD.channels = TVD.channels.map(channel => mobileTvIsFirst(channel) ? mobileTvFirst(channel) : channel);
    }
  } catch {
    if (!alive(t)) return;
    if (!mobileTvChannels().length) {
      view.innerHTML = head + '<div class="empty"><h3>Каналы не загрузились</h3><button type="button" class="btn mobile-tv-retry" data-tv-load-retry>Повторить</button></div>';
      wireHead();
      $('[data-tv-load-retry]', view).onclick = () => renderTab();
      return;
    }
  }
  if (!alive(t)) return;
  const highlights=()=>{const recent=Object.entries(tvStats()).filter(([id,s])=>s.last&&mobileTvChannel(id)).sort((a,b)=>b[1].last-a[1].last).slice(0,14).map(([id])=>mobileTvChannel(id)),favs=tvFavs().map(mobileTvChannel).filter(Boolean);return (favs.length?`<section class="sec"><h2>Избранные</h2><div class="row chrow">${favs.map(tvCard).join('')}</div></section>`:'')+(recent.length?`<section class="sec"><h2>Недавно смотрели</h2><div class="row chrow">${recent.map(tvCard).join('')}</div></section>`:'');};
  const rows=TVD.cat==='Все'&&!TVD.q?highlights():'';
  let worldPending=[...tvFavs(),...Object.keys(tvStats())].some(id=>String(id).startsWith('x:')&&!tvChan(id));
  view.innerHTML = `${head}
    <label class="sbox mobile-tv-search">${ico('search')}<input type="search" id="tvq" aria-label="Найти канал" placeholder="Найти канал" autocomplete="off" value="${esc(TVD.q || '')}"></label>
    <div class="chips" id="tvc" role="group" aria-label="Категории каналов">${tvChipsList().map((g) => `<button type="button" class="chip ${g === TVD.cat ? 'on' : ''}" data-g="${esc(g)}" aria-pressed="${g === TVD.cat}">${esc(g)}</button>`).join('')}</div>
    <div class="mobile-tv-tabs" role="group" aria-label="Вид списка"><button type="button" data-tv-mode="guide">Программа</button><button type="button" data-tv-mode="cards">Список</button></div>
    <div id="tvHighlights">${rows}</div><p class="mobile-tv-status" id="tvWorldStatus" hidden></p><div id="tvGrid"></div>`;
  const paintList = () => {
    const q = (TVD.q || '').trim().toLowerCase();
    TVD.list = tvFiltered().filter((c) => !q || c.name.toLowerCase().includes(q)); TVD.shown = 0;
    const status=$('#tvWorldStatus'),missing=tvFavs().filter(id=>String(id).startsWith('x:')&&!tvChan(id)).length;if(status){status.hidden=!missing;status.textContent=missing?(worldPending?'Загружаем избранные каналы мира…':'Часть избранных каналов мира недоступна. Откройте «Каналы мира», чтобы повторить загрузку.') :'';}
    const g = $('#tvGrid'); if (!g) return;
    g._tvList = TVD.list;
    g.className=tvMobileMode()==='guide'?'mobile-tv-guide-list':'chgrid'; const highlights=$('#tvHighlights');if(highlights)highlights.hidden=!!q||TVD.cat!=='Все'||tvMobileMode()==='guide';$$('[data-tv-mode]',view).forEach(b=>{const on=b.dataset.tvMode===tvMobileMode();b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));});
    g.innerHTML = TVD.list.length ? '' : `<div class="empty"><h3>${TVD.cat === '★ Избранные' ? (missing?(worldPending?'Загружаем каналы':'Не удалось загрузить каналы'):'Пока пусто') : 'Каналов не нашлось'}</h3><p>${TVD.cat === '★ Избранные' ? (missing?'': 'Нажмите ☆ в плеере, чтобы добавить канал сюда.') : 'Попробуйте другое название.'}</p></div>`;
    tvMore();
  };
  wireHead();
  $('#tvc').onclick = (e) => { const b = e.target.closest('[data-g]'); if (b) { TVD.cat = b.dataset.g; renderTab(); } };
  $$('[data-tv-mode]',view).forEach(b=>b.onclick=()=>{try{localStorage.setItem('luma.m.tvMode',b.dataset.tvMode);}catch{}paintList();});
  const q = $('#tvq'); let qt = 0;
  q.oninput = () => { clearTimeout(qt); qt = setTimeout(() => { TVD.q = q.value; paintList(); }, 200); };
  view.onscroll = () => { if (tab === 'tv' && view.scrollTop + view.clientHeight > view.scrollHeight - 800) tvMore(); };
  paintList();tvTryPendingLogos(view);
  if(!worldPending)[...new Set(tvFavs().map(tvChan).filter(c=>c?.cc).map(c=>c.cc))].slice(0,3).forEach(cc=>tvWideEpgLoad(cc).catch(()=>{}));
  if(worldPending)tvWideLoad().then(()=>{worldPending=false;if(!alive(t)||tab!=='tv'||(typeof PG!=='undefined'&&PG.length))return;const h=$('#tvHighlights',view);if(h)h.innerHTML=highlights();if(TVD.cat==='★ Избранные')paintList();else{const status=$('#tvWorldStatus',view),missing=tvFavs().some(id=>String(id).startsWith('x:')&&!tvChan(id));if(status){status.hidden=!missing;status.textContent=missing?'Часть избранных каналов мира недоступна. Откройте «Каналы мира», чтобы повторить загрузку.':'';}}tvTryPendingLogos(view);[...new Set(tvFavs().map(tvChan).filter(c=>c?.cc).map(c=>c.cc))].slice(0,3).forEach(cc=>tvWideEpgLoad(cc).catch(()=>{}));}).catch(()=>{worldPending=false;if(alive(t)&&tab==='tv'&&!(typeof PG!=='undefined'&&PG.length))paintList();});
}
function tvMore() {
  const g = $('#tvGrid'); if (!g || TVD.shown >= TVD.list.length) return;
  const part = TVD.list.slice(TVD.shown, TVD.shown + 48); TVD.shown += part.length;
  g.insertAdjacentHTML('beforeend', part.map(tvMobileMode()==='guide'?tvGuideCard:tvCard).join(''));tvTryPendingLogos(g);
}
document.addEventListener('click', (e) => {
  const prog=e.target.closest('[data-tv-program]');if(prog){const c=mobileTvChannel(prog.dataset.tvProgram),p=c&&tvSchedule(c).find(x=>Number(x[0])===Number(prog.dataset.tvStart));if(c&&p)openMobileTvProgram(c,p);return;}
  const fav=e.target.closest('[data-tv-fav]');
  if(fav){
    const on=tvToggleFav(fav.dataset.tvFav);
    fav.setAttribute('aria-pressed',String(on));
    fav.setAttribute('aria-label',tvFavoriteLabel(on));
    if(fav.closest('.mobile-tv-guide')&&TVD.cat==='★ Избранные'&&tab==='tv'&&!(typeof PG!=='undefined'&&PG.length))renderTab();
    return;
  }
  const el = e.target.closest('.chc'); if (!el) return;
  const c = mobileTvChannel(el.dataset.ch); if (!c) return;
  const grid=el.closest('#wGrid, #tvGrid'), list=grid?._tvList;
  TVD.list = list?.some(item=>item.id===c.id) ? list : (mobileTvChannels().some(item=>item.id===c.id) ? mobileTvChannels() : [c]);
  tvPlay(c);
});

/* ---------- каналы мира: страны и поиск ---------- */
async function openTvWorld(r, existingPg = null) {
  const pg = existingPg || pushPage();
  const cc = r.cc || '';
  const title = cc ? tvRegion(cc) : 'Каналы мира';
  const head = `<header class="mobile-utility-bar mobile-world-bar"><button type="button" class="ib" data-back aria-label="Назад">${ico('back')}</button><h1>${esc(title)}</h1></header>`;
  pg.onscroll = null;
  pg.innerHTML = head + '<div class="spin" role="status" aria-label="Загружаем каналы"></div>';
  let all;
  try { all = await tvWideLoad(); } catch {
    if (alivePg(pg)) {
      pg.innerHTML = head + '<div class="empty"><h3>Каналы не загрузились</h3><button type="button" class="btn mobile-tv-retry" data-tv-world-retry>Повторить</button></div>';
      $('[data-tv-world-retry]', pg).onclick = () => openTvWorld(r, pg);
    }
    return;
  }
  if (!alivePg(pg)) return;
  const base = cc ? all.filter((c) => c.cc === cc) : all;
  const searchLabel = cc ? 'Найти канал' : 'Поиск по всем каналам';
  pg.innerHTML = `${head}<label class="sbox mobile-tv-search mobile-world-search">${ico('search')}<input type="search" id="wq" aria-label="${searchLabel}" placeholder="${searchLabel}" autocomplete="off"></label><div id="wbody"></div>`;
  const body = $('#wbody', pg);
  const countries = () => {
    pg.onscroll = null;
    const n = {}; all.forEach((c) => { n[c.cc] = (n[c.cc] || 0) + 1; });
    const rows = Object.entries(n).map(([k, v]) => [k, v, tvRegion(k)]).sort((a, b) => b[1] - a[1]);
    body.innerHTML = `<div class="list mobile-world-countries">${rows.map(([k, v, name]) => `<button type="button" class="li" data-cc="${esc(k)}" aria-label="${esc(name)}, каналов ${v}"><span>${esc(name)}</span><small aria-hidden="true">${v.toLocaleString('ru-RU')}</small><span class="mobile-world-next" aria-hidden="true">${ico('back')}</span></button>`).join('')}</div><p class="about">Каталог ведёт сообщество проекта iptv-org. Часть ссылок может не работать.</p>`;
    $$('[data-cc]', body).forEach((b) => (b.onclick = () => openTvWorld({ cc: b.dataset.cc })));
  };
  const show = (list) => {
    pg.onscroll = null;
    body.innerHTML = list.length ? '<div class="chgrid" id="wGrid"></div>' : '<div class="empty"><h3>Каналов не нашлось</h3></div>';
    const g = $('#wGrid', body); if (!g) return;
    let shown = 0; const more = () => { const part = list.slice(shown, shown + 60); shown += part.length; g.insertAdjacentHTML('beforeend', part.map(c=>tvWorldCard(c,!cc)).join('')); tvTryPendingLogos(g); };
    more(); pg.onscroll = () => { if (shown < list.length && pg.scrollTop + pg.clientHeight > pg.scrollHeight - 800) more(); };
    g._tvList = list;
  };
  const run = () => { const q = ($('#wq', pg).value || '').trim().toLowerCase(); if (!q) { if (cc) show(base); else countries(); return; } show(base.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 300)); };
  if (cc) {show(base);tvWideEpgLoad(cc).catch(()=>{});} else countries();
  let wt = 0; $('#wq', pg).oninput = () => { clearTimeout(wt); wt = setTimeout(run, 250); };
}

/* ---------- воспроизведение ---------- */
function tvClearLiveTimers() {
  for (const key of ['start','stall','resolve']) clearTimeout(TVD.timers[key]);
  for (const key of ['count','head']) clearInterval(TVD.timers[key]);
  TVD.timers.stall = null;
  TVD.resolveStream?.abort(); TVD.resolveStream = null;
}
const tvLiveActive = live => NP.on && NP.live === live && NP.token === live.token && !live.failed;

async function tvResolveLiveSource(source, signal) {
  if (source.kind !== 'rutube') return source;
  const res = await fetch(tvPx(`https://rutube.ru/api/play/options/${source.id}/?format=json`, '', '', true), { signal });
  if (!res.ok) throw new Error('Rutube unavailable');
  const data = await res.json();
  if (data.acl_access?.allowed === false) throw new Error('Rutube access denied');
  const streams = Array.isArray(data.live_streams?.hls) ? data.live_streams.hls : [];
  const candidates = [data.video_balancer?.m3u8, ...streams.filter(item => item?.is_video !== false).map(item => item?.url)];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === 'https:' && !url.username && !url.password
          && (url.hostname === 'bl.rutube.ru' || url.hostname.endsWith('.rtbcdn.ru'))) {
        return { url:url.href, ref:'https://rutube.ru/' };
      }
    } catch {}
  }
  throw new Error('Invalid stream');
}

async function tvPlay(ch, srcIdx = 0, fresh = true, tries = 0) {
  if (!ch || !NATIVE || !NATIVE.npStart) return;
  if (fresh && mobileTvIsFirst(ch)) ch = mobileTvFirst(ch, TVD.scope === 'rutube');
  if(ch.cc)tvWideEpgLoad(ch.cc).catch(()=>{});const linked=S.extra?.syncForeign?.tvEpgLinks?.[ch.id];if(linked?.cc)tvWideEpgLoad(linked.cc).catch(()=>{});
  const token = ++NP.token, replace = NP.on;
  const live = { ch, token, srcIdx:ch.sources.length ? srcIdx % ch.sources.length : 0, tries, streaming:false, started:false, failed:false };
  tvClearLiveTimers();
  Object.assign(NP, { on: true, completed: false, d: { id: -1, name: ch.name }, seasons: [], season: null, episode: null, key: '', tr: null, sourceVideo:false, secs: [], menu: '', st: { p: 0, d: 0, pl: false, b: true, w: true }, lastSave: 0, subApplied: '1', audioNames: [], scrub: null, skipSec: null, live });
  if (replace) { try { NATIVE.npStop(); } catch {} }
  if (fresh) { tvX().tvLast = ch.id; const st = tvStats(); const s = (st[ch.id] = st[ch.id] || { n: 0, t: 0, last: 0, name: '' }); s.last = Math.max(Date.now(), Number(s.last || 0) + 1); s.n++; s.name = ch.name; save(); }
  npDom();
  if (!replace) $('.np-chips').scrollLeft = 0;
  const el = $('#np'); el.classList.remove('hidden'); el.classList.add('live'); document.body.classList.add('np'); document.documentElement.classList.add('np');
  npApplySubSize(); npSubLast = null; window.npCue('');
  try { NATIVE.playerMode(true); } catch {}
  $('#np .np-load').classList.remove('hidden');
  $('#np .np-buf').classList.add('hidden');
  $('#np .np-live-error').classList.add('hidden');
  tvPaintHead();
  $('#npPrev').classList.toggle('hidden',!!ch.ephemeral); $('#npNext').classList.toggle('hidden',!!ch.ephemeral);['prog','list','star'].forEach(m=>$('.np-chips [data-m='+m+']')?.classList.toggle('hidden',!!ch.ephemeral));
  closeMenu(); npUi(5000);
  const source = ch.sources[live.srcIdx];
  if (!source) { tvFailLive(live); return; }
  const controller = new AbortController();
  TVD.resolveStream = controller;
  const timeout = TVD.timers.resolve = setTimeout(() => controller.abort(), 12000);
  try {
    const stream = await tvResolveLiveSource(source, controller.signal);
    if (!tvLiveActive(live)) return;
    live.streaming = true;
    const hasFallback = live.tries < ch.sources.length - 1;
    TVD.timers.start = setTimeout(() => tvFailLive(live), hasFallback ? 8000 : 20000);
    NATIVE.npStart(JSON.stringify({ url:stream.url, ua:stream.ua || NP_UA, referer:stream.ref || '', live:true, subs:[] }));
  } catch {
    tvFailLive(live);
    return;
  } finally {
    clearTimeout(timeout);
    if (TVD.resolveStream === controller) TVD.resolveStream = null;
  }
  if (!tvLiveActive(live)) return;
  TVD.timers.count = setInterval(() => { if (tvLiveActive(live) && NP.st.pl) { const s = tvStats()[live.ch.id]; if (s) { s.t += 15; s.last = Math.max(Date.now(), Number(s.last || 0) + 1); save(); } } }, 15000);
  TVD.timers.head = setInterval(tvPaintHead, 20000);
}
function tvPaintHead() {
  if (!NP.on || !NP.live) return;
  const live = NP.live, c = live.ch, nn = tvNowNext(c);
  $('#np .np-title b').textContent = c.name;
  $('#np .np-title span').textContent = nn.now || c.group || '';
  $('#npLiveBadge')?.classList.toggle('hidden', !live.started || live.failed);
  const source = $('[data-m=src]');
  if (source) {
    source.classList.toggle('hidden', !!c.ephemeral || c.sources.length < 2);
    const label = tvSourceLabel(c.sources[live.srcIdx]);
    const html = label ? `Источники <em>${esc(label)}</em>` : 'Источники';
    if (source.innerHTML !== html) source.innerHTML = html;
  }
  const favorite = $('[data-m=star]');
  if (favorite) {
    const saved = tvIsFav(c.id);
    favorite.textContent = saved ? 'В избранном' : 'В избранное';
    favorite.setAttribute('aria-pressed', String(saved));
  }
}
function tvZap(dir) {
  const list = TVD.list.length ? TVD.list : mobileTvChannels();
  let i = list.findIndex((c) => c.id === NP.live.ch.id); if (i < 0) i = 0;
  tvPlay(list[(i + dir + list.length) % list.length]);
}
function tvLiveState(s) {
  const live = NP.live;
  if (!live?.streaming || live.failed) return false;
  $('#np .np-load').classList.toggle('hidden', live.started);
  $('#np .np-buf').classList.toggle('hidden', !live.started || !s.b || !s.w);
  if (live.started && s.b && s.w) {
    TVD.timers.stall ||= setTimeout(() => tvFailLive(live), 20000);
  } else {
    clearTimeout(TVD.timers.stall); TVD.timers.stall = null;
  }
  return true;
}
function tvFailLive(live) {
  if (!tvLiveActive(live)) return;
  live.failed = true;
  const next = (live.srcIdx + 1) % live.ch.sources.length;
  if (live.tries < live.ch.sources.length - 1) {
    toast('Пробуем другой источник…');
    tvPlay(live.ch, next, false, live.tries + 1);
    return;
  }
  tvClearLiveTimers();
  try { NATIVE.npStop(); } catch {}
  $('#np .np-load').classList.add('hidden');
  $('#np .np-buf').classList.add('hidden');
  $('#np .np-live-error').classList.remove('hidden');
  tvPaintHead();
  npUi();
}
function tvEvent(ev) {
  const live = NP.live;
  if (!live?.streaming || live.failed) return;
  if (ev === 'ready') {
    live.started = true;
    clearTimeout(TVD.timers.start);
    tvLiveState({ b:false, w:NP.st.w });
    tvPaintHead();
    npPaintChips();
  } else if (ev === 'error' || ev === 'ended') tvFailLive(live);
  else if (ev === 'tracks') {
    npPaintChips();
    if (NP.menu === 'quality') renderMenu();
  }
}
function tvClean() { tvClearLiveTimers(); $('#np')?.classList.remove('live'); $('#np .np-live-error')?.classList.add('hidden'); NP.live = null; }
function tvChip(m) {
  if (m === 'star') { const on = tvToggleFav(NP.live.ch.id); toast(on ? 'Канал в избранном' : 'Убрано из избранного'); tvPaintHead(); return; }
  openMenu(m);
}
const tvSourceLabel = source => source ? (source.kind === 'rutube' ? 'Rutube' : 'Прямой поток') : '';
function tvSelectSource(index) {
  const live = NP.live;
  if (!live || !Number.isInteger(index) || !live.ch.sources[index] || (index === live.srcIdx && !live.failed)) return;
  tvPlay(live.ch, index, false);
}
/** Содержимое меню прямого эфира. */
function tvMenu(kind) {
  const ch = NP.live.ch;
  if (kind === 'src') {
    const html = ch.sources.map((source, index) => {
      const active = index === NP.live.srcIdx;
      let domain = '';
      if (source.kind !== 'rutube') { try { domain = new URL(source.url).hostname; } catch {} }
      const label = tvSourceLabel(source);
      return `<button type="button" class="mr tv-source-option${active ? ' on' : ''}" data-tvsource="${index}" aria-current="${active}" ${active && !NP.live.failed ? 'disabled' : ''}>
        <i aria-hidden="true">${active ? NPI.check : ''}</i><span><b>${esc(label)}</b>${domain ? `<small>${esc(domain)}</small>` : ''}</span>
        ${active ? '<small>Текущий</small>' : ''}</button>`;
    }).join('');
    return { title:'Источники', html };
  }
  if (kind === 'prog') {
    const list = tvSchedule(ch), now = Date.now();
    let day = '', rows = '';
    for (const [s0, e0, title] of list) {
      if (e0 < now - 2 * 3600e3) continue;
      const d = new Date(s0).toLocaleDateString('ru', { weekday: 'long', day: 'numeric', month: 'long' });
      if (d !== day) { day = d; rows += `<h4>${esc(d)}</h4>`; }
      const isNow = s0 <= now && now < e0;
      rows += `<div class="tp ${isNow ? 'now' : e0 < now ? 'past' : ''}"><span>${tvHm(s0)}–${tvHm(e0)}</span><div><b>${esc(title)}</b>${isNow ? '<small>Сейчас</small>' : ''}</div></div>`;
    }
    return { title: 'Телепрограмма', html: `<p class="np-menu-channel">${esc(ch.name)}</p>` + (rows || '<div class="me">Программа пока недоступна</div>') };
  }
  const list = TVD.list.length ? TVD.list : mobileTvChannels(), i = Math.max(0, list.findIndex((c) => c.id === ch.id)), from = Math.max(0, i - 60), part = list.slice(from, from + 200);
  return { title:'Каналы', html: part.map(c => `<button type="button" class="mr tv-channel-option ${c.id === ch.id ? 'on' : ''}" data-tvplay="${esc(c.id)}" aria-current="${c.id === ch.id}"><i aria-hidden="true">${c.id === ch.id ? NPI.check : ''}</i><span><b>${esc(c.name)}</b><small>${esc(tvNowNext(c).now || c.group || '')}</small></span></button>`).join('') };
}
window.lumaOpenTv = async id => {
  try {
    if (String(id).startsWith('rt:')) {
      tvLoad().catch(() => {});
      if (!mobileTvChannel(id)) await mobileLoadRutube();
    } else await tvLoad();
    const c = mobileTvChannel(id);
    if (c) {
      const channels = mobileTvChannels();
      TVD.list = channels.some(item => item.id === c.id) ? channels : [c];
      tvPlay(c);
    }
  } catch {}
};

function mobileTvReminderKey(c,p){return 'tv:'+encodeURIComponent(String(c.id||''))+':'+String(Number(p[0]));}
function mobileTvReminderOn(c,p){return !!mobileReminderStore()[mobileTvReminderKey(c,p)]?.on;}
function mobileTvReminderToggle(c,p){if(!c?.id||!Array.isArray(p)||!Number.isFinite(Number(p[0]))||Number(p[0])<=Date.now())return false;const key=mobileTvReminderKey(c,p),all=mobileReminderStore(),old=all[key],on=!old?.on;all[key]={id:key,kind:'tv',title:String(p[2]||'Передача').slice(0,240),channelId:String(c.id),channelName:String(c.name||'Телеканал').slice(0,160),channelScope:String(c.id).startsWith('x:')?'world':'all',startsAt:Number(p[0]),endsAt:Number(p[1])||0,on,ts:Math.max(Date.now(),Number(old?.ts||0)+1)};if(on){const fired=mobileReminderFired();delete fired[key+':'+Number(p[0])];try{localStorage.setItem(MOBILE_TV_FIRED,JSON.stringify(fired));}catch{}}save();if(on){mobileSyncReminders();mobileAskReminderPermission();setTimeout(mobileReminderTick,100);}return on;}
function openMobileTvProgram(c,p){const active=mobileTvReminderOn(c,p),hint=mobileReminderHint(),copy=hint.startsWith('Напомним за 15 минут.')?hint:'Напоминание за 15 минут. '+hint,sheet=openSheet(`<span class="mobile-tv-program-overline">${esc(c.name)}</span><h3>${esc(p[2])}</h3><p class="sub">${esc(new Date(p[0]).toLocaleString('ru-RU',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}))} · ${esc(copy)}</p><div class="dbtns"><button class="btn" data-tv-program-close>Закрыть</button><button class="btn primary" data-tv-program-remind aria-label="${active?'Отменить напоминание':'Напомнить за 15 минут'}">${active?'Отменить':'Напомнить'}</button></div>`);$('[data-tv-program-close]',sheet).onclick=closeSheet;$('[data-tv-program-remind]',sheet).onclick=()=>{if(Number(p[0])<=Date.now()){closeSheet();toast('Передача уже началась');return;}const on=mobileTvReminderToggle(c,p);closeSheet();const card=[...document.querySelectorAll('[data-guide]')].find(el=>el.dataset.guide===c.id);if(card){const box=$('.mobile-tv-program',card);if(box)box.innerHTML=tvGuideProgramHtml(c);}toast(on?'Напоминание включено':'Напоминание отменено');};}
function openMobileTvReminders(){const sheet=openSheet('<h3>Напоминания о передачах</h3><p class="sub" data-tv-reminder-hint></p><button class="btn" data-tv-reminder-settings hidden>Настроить уведомления</button><button class="btn" data-tv-reminder-exact hidden>Разрешить точное время</button><div data-tv-reminder-list></div><button class="btn" data-tv-reminder-close>Закрыть</button>');const hint=$('[data-tv-reminder-hint]',sheet),settings=$('[data-tv-reminder-settings]',sheet);hint.textContent=mobileReminderHint();settings.hidden=mobileReminderNativeEnabled();settings.onclick=()=>NATIVE?.remindersOpenSettings?.();const exact=$('[data-tv-reminder-exact]',sheet);exact.hidden=!mobileReminderNativeEnabled()||mobileReminderExactEnabled();exact.onclick=()=>NATIVE?.remindersOpenExactSettings?.();const draw=()=>{const now=Date.now(),entries=Object.values(mobileReminderStore()).filter(x=>x?.kind==='tv'&&x.on&&Number(x.startsAt)>now).sort((a,b)=>a.startsAt-b.startsAt),host=$('[data-tv-reminder-list]',sheet);host.innerHTML=entries.length?entries.map((x,i)=>`<button class="mobile-reminder-item" data-tv-reminder-remove="${i}"><span><b>${esc(x.title)}</b><small>${esc(new Date(Number(x.startsAt)).toLocaleString('ru-RU',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}))} · ${esc(x.channelName)}</small></span><i>×</i></button>`).join(''):'<p class="sub">Напоминаний пока нет.</p>';$$('[data-tv-reminder-remove]',host).forEach(b=>b.onclick=()=>{const x=entries[Number(b.dataset.tvReminderRemove)],all=mobileReminderStore(),old=x&&all[x.id];if(!old)return;all[x.id]={...old,on:false,ts:Math.max(Date.now(),Number(old.ts||0)+1)};save();draw();tvPaintNow();});};$('[data-tv-reminder-close]',sheet).onclick=closeSheet;draw();}
