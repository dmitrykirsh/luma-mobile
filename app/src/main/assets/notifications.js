'use strict';

function mobileNoticeState() {
  const extra = S.extra ||= {};
  const data = extra.syncForeign ||= {};
  if (!Array.isArray(data.lumaNotifications)) data.lumaNotifications = [];
  else if (data.lumaNotifications.some(item=>!item?.id||item.sportReminder)) data.lumaNotifications=data.lumaNotifications.filter(item=>item?.id&&!item.sportReminder);
  if (!data.animeNotificationSnapshot || typeof data.animeNotificationSnapshot !== 'object' || Array.isArray(data.animeNotificationSnapshot)) data.animeNotificationSnapshot = {};
  if (!Array.isArray(data.trackedPremieres)) data.trackedPremieres = [];
  return data;
}
function mergeMobileNotices(data) {
  const state = mobileNoticeState(), merged = new Map();
  for (const item of [...state.lumaNotifications, ...(Array.isArray(data.lumaNotifications) ? data.lumaNotifications : [])]) {
    if (typeof item?.id !== 'string' || !item.id || item.sportReminder) continue;
    const previous = merged.get(item.id);
    const latest = previous && Number(previous.at || 0) >= Number(item.at || 0) ? previous : item;
    merged.set(item.id,{...latest,read:Boolean(previous?.read || item.read)});
  }
  state.lumaNotifications = [...merged.values()].sort((a,b) => Number(b.at || 0)-Number(a.at || 0)).slice(0,200);
  const snapshots = data.animeNotificationSnapshot;
  if (snapshots && typeof snapshots === 'object' && !Array.isArray(snapshots)) {
    for (const [key,value] of Object.entries(snapshots)) {
      if (['__proto__','constructor','prototype'].includes(key)) continue;
      const previous = state.animeNotificationSnapshot[key];
      if (!Object.hasOwn(state.animeNotificationSnapshot,key) || Number(value?.checkedAt || 0)>Number(previous?.checkedAt || 0)) state.animeNotificationSnapshot[key]=value;
      else if (Array.isArray(previous) && Array.isArray(value)) state.animeNotificationSnapshot[key]=[...new Map([...previous,...value].map(ep=>[String(ep),ep])).values()];
    }
  }
  updateMobileNoticeBadge();
  if (mobileNoticesPage && alivePg(mobileNoticesPage)) paintMobileNotices(mobileNoticesPage);
}
function updateMobileNoticeBadge() {
  const badge = $('.mobile-notice-count');
  if (!badge) return;
  const unread = mobileNoticeState().lumaNotifications.filter(item => item?.id && !item.sportReminder && !item.read).length;
  badge.hidden = !unread;
  badge.textContent = unread > 99 ? '99+' : String(unread);
}
function addMobileNotice(item) {
  const items = mobileNoticeState().lumaNotifications;
  if (items.some(previous=>previous?.id===item.id)) return;
  items.unshift({...item,at:Date.now(),read:false});
  if (items.length > 200) items.length = 200;
}
function markMobileNoticesRead(id) {
  const items = mobileNoticeState().lumaNotifications.filter(item=>item?.id && !item.read && (!id || item.id===id));
  if (!items.length) return;
  for (const item of items) item.read=true;
  if (!save(true)) {
    for (const item of items) item.read=false;
    toast('Не удалось сохранить отметки о прочтении');
    return;
  }
  updateMobileNoticeBadge();
}

// Используем прежние ключи хранилища, чтобы не потерять установленные напоминания.
const MOBILE_TV_FIRED = 'luma.sport.reminders.fired.v1';
let mobileNoticeReminderSchedule = '';
const mobileReminderStore = () => (mobileNoticeState().sportReminders ||= {});
function mobileReminderNativeEnabled() { try { return !!NATIVE?.remindersEnabled?.(); } catch { return false; } }
function mobileReminderExactEnabled() { try { return !!NATIVE?.remindersExactEnabled?.(); } catch { return false; } }
function mobileReminderHint() {
  if (!mobileReminderNativeEnabled()) return 'Разрешите уведомления для работы в фоне.';
  return mobileReminderExactEnabled() ? 'Напомним за 15 минут.' : 'Чтобы уменьшить задержку, разрешите точное время в настройках телефона.';
}
function mobileAskReminderPermission() { if (!mobileReminderNativeEnabled()) NATIVE?.remindersRequestPermission?.(); }
function mobileReminderFired() {
  try { const value=JSON.parse(localStorage.getItem(MOBILE_TV_FIRED)||'{}'); return value && typeof value==='object' && !Array.isArray(value) ? value : {}; }
  catch { return {}; }
}
function mobileSyncReminders(force = false) {
  if (!NATIVE?.remindersSync) return;
  const shown = mobileReminderFired();
  const entries = Object.values(mobileReminderStore()).filter(item=>item?.kind==='tv' && item.on && Number(item.startsAt)>Date.now()-3600000);
  const raw = JSON.stringify(entries.map(item=>({id:String(item.id||''),title:String(item.title||''),startsAt:Number(item.startsAt),endsAt:Number(item.endsAt)||0,kind:'tv',subtitle:String(item.channelName||''),shown:!!shown[`${item.id}:${item.startsAt}`]})));
  if (force || raw!==mobileNoticeReminderSchedule) { NATIVE.remindersSync(raw); mobileNoticeReminderSchedule=raw; }
}
window.lumaReminderPermissionChanged=()=>{
  mobileSyncReminders(true);
  const sheet=$('.sheet:not(.out)'); if (!sheet) return;
  const hint=$('[data-tv-reminder-hint]',sheet),settings=$('[data-tv-reminder-settings]',sheet),exact=$('[data-tv-reminder-exact]',sheet);
  if (hint) hint.textContent=mobileReminderHint();
  if (settings) settings.hidden=mobileReminderNativeEnabled();
  if (exact) exact.hidden=!mobileReminderNativeEnabled()||mobileReminderExactEnabled();
};
function mobileReminderTick() {
  if (document.hidden) return;
  const now=Date.now(),fired=mobileReminderFired(),toasts=[];
  let changed=false;
  for (const item of Object.values(mobileReminderStore())) {
    if (item?.kind!=='tv' || !item.on) continue;
    const start=Number(item.startsAt),end=Number(item.endsAt),marker=`${item.id}:${start}`;
    const expiry=end>start?Math.min(start+3600000,end):start+3600000;
    if (!Number.isFinite(start) || now<start-900000 || now>=expiry || fired[marker]) continue;
    const time=new Date(start).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
    const text=`${now<start?'Начало в ':'Начало было в '}${time} · ${item.channelName || ''}`;
    addMobileNotice({id:`reminder:${marker}`,title:item.title,text,tvReminder:{channelId:item.channelId,scope:item.channelScope}});
    if (!mobileReminderNativeEnabled() || NATIVE?.remindersMarkShown?.(item.id,start)!==false) toasts.push(`${item.title} · ${text}`);
    fired[marker]=now;changed=true;
  }
  if (!changed || !save(true)) return;
  try { localStorage.setItem(MOBILE_TV_FIRED,JSON.stringify(Object.fromEntries(Object.entries(fired).filter(([,at])=>Number(at)>now-90*86400000).sort((a,b)=>b[1]-a[1]).slice(0,500)))); } catch {}
  mobileSyncReminders(true);
  updateMobileNoticeBadge();
  if (mobileNoticesPage && alivePg(mobileNoticesPage)) paintMobileNotices(mobileNoticesPage);
  for (const message of toasts) toast(message);
}
setTimeout(()=>mobileSyncReminders(true),3000);
setTimeout(mobileReminderTick,5000);
setInterval(mobileReminderTick,30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)mobileReminderTick();});

let mobileNoticesPage=null,mobileCheckingNotices=false;
const mobileNoticeDate = value => new Date(value).toLocaleDateString('ru-RU',{day:'numeric',month:'short'});
const mobileNoticeRows = (items, attr) => items.map(item=>`<button type="button" class="mobile-notice-row" ${attr}="${esc(item.id)}"><span class="mobile-notice-art" aria-hidden="true">${item.poster?`<img src="${esc(item.poster)}" alt="" loading="lazy">`:ico(item.icon||'bell')}</span><span class="mobile-notice-copy"><b>${esc(item.title||'Уведомление')}</b>${item.text?`<span>${esc(item.text)}</span>`:''}${item.at?`<small>${esc(mobileNoticeDate(item.at))}</small>`:''}</span>${item.read===false?'<i class="mobile-notice-dot" aria-label="Новое"></i>':''}</button>`).join('');
function mobileUpcomingEpisodes(now = new Date()) {
  const snapshot = mobileNoticeState().animeNotificationSnapshot, upcoming = new Map();
  const dayStart = new Date(now); dayStart.setHours(0,0,0,0);
  for (const item of [...S.favs, ...S.history]) {
    const slug = item.aoSlug || (String(item.id).startsWith('ao:') ? String(item.id).slice(3) : '');
    const id = slug ? `ao:${slug}` : item.routeId || item.id;
    if (!id || upcoming.has(String(id))) continue;
    const schedule = snapshot[`schedule:luma:${id}`];
    const date = schedule?.date;
    const animeTime = slug ? Date.parse(snapshot[`air:${slug}`] || '') : NaN;
    const series = schedule?.kind ? schedule.kind === 'tv' : [3,4,5].includes(Number(item.type));
    const tvTime = !slug && series && /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? new Date(`${date}T00:00:00`).getTime() : NaN;
    if (!(Number.isFinite(animeTime) && animeTime > now) && !(Number.isFinite(tvTime) && tvTime >= dayStart)) continue;
    const at = slug ? animeTime : tvTime;
    const label = slug ? mobileNoticeDate(at) + ' · AnimeOn' : mobileNoticeDate(at) + ' · TMDB';
    upcoming.set(String(id), { item:{...item,id}, at, label });
  }
  return [...upcoming.values()].sort((a,b) => a.at-b.at);
}
function paintMobileNotices(page) {
  const state=mobileNoticeState(), items=state.lumaNotifications.filter(item=>item?.id&&!item.sportReminder);
  const reminderExists=Object.values(mobileReminderStore()).some(item=>item?.kind==='tv'&&item.on&&Number(item.startsAt)>Date.now());
  const upcoming=state.trackedPremieres.filter(item=>/^\d{4}-\d{2}-\d{2}$/.test(item?.date||'') && new Date(item.date+'T23:59:59')>=new Date());
  const episodes=mobileUpcomingEpisodes();
  const actions=`<div class="mobile-notice-actions"><button type="button" class="btn" data-mobile-track>Отслеживать фильм</button>${reminderExists?'<button type="button" class="btn" data-mobile-reminders>ТВ-напоминания</button>':''}</div>`;
  const episodesHtml=episodes.length?`<h2>Ближайшие серии</h2>${mobileNoticeRows(episodes.map(({item,label})=>({id:item.id,title:item.name,poster:item.poster,text:label})),'data-mobile-episode')}`:'';
  const premieres=upcoming.length?`<h2>Скоро выйдут</h2>${mobileNoticeRows(upcoming.map(item=>({...item,text:mobileNoticeDate(item.date+'T12:00:00')+' · TMDB',poster:item.poster?TMI(item.poster,'w185'):'',icon:'list'})),'data-mobile-premiere')}`:'';
  const unread=items.some(item=>!item.read);
  const refresh=`<button type="button" class="ib mobile-notice-refresh" data-mobile-check aria-label="Обновить уведомления" ${mobileCheckingNotices?'disabled aria-busy="true"':''}>${ico('refresh')}</button>`;
  const feed=items.length?`<div class="mobile-notice-feed-head"><h2>Лента</h2>${unread?'<button type="button" class="mobile-notice-read" data-mobile-read>Прочитать все</button>':''}</div>${mobileNoticeRows(items,'data-mobile-notice')}`:'';
  const empty=items.length||episodes.length||upcoming.length?'':'<div class="mobile-library-empty"><span aria-hidden="true">'+ico('bell')+'</span><h2>Нет уведомлений</h2><p>Здесь появятся новости о сериях и премьерах.</p></div>';
  page.innerHTML=`<header class="mobile-utility-bar"><button type="button" class="ib" data-back aria-label="Назад">${ico('back')}</button><h1>Уведомления</h1>${refresh}</header><div class="mobile-utility-content">${actions}${episodesHtml}${premieres}${feed}${empty}</div>`;
}
function openMobileNotifications() {
  const page=pushPage(); page.classList.add('mobile-utility-page'); mobileNoticesPage=page;
  page._onClose=()=>{if(mobileNoticesPage===page)mobileNoticesPage=null;};
  paintMobileNotices(page);
  page.onclick=e=>{
    if (e.target.closest('[data-mobile-read]')) {markMobileNoticesRead();paintMobileNotices(page);return;}
    if (e.target.closest('[data-mobile-check]')) {void checkMobileNotices(true);return;}
    if (e.target.closest('[data-mobile-track]')) {openMobilePremiereSearch();return;}
    if (e.target.closest('[data-mobile-reminders]')) {openMobileTvReminders();return;}
    const episode=e.target.closest('[data-mobile-episode]');
    if (episode) {openDetails(episode.dataset.mobileEpisode);return;}
    const premiere=e.target.closest('[data-mobile-premiere]');
    if (premiere) {const movie=mobileNoticeState().trackedPremieres.find(item=>String(item.id)===premiere.dataset.mobilePremiere);if(movie)showMobilePremiere(movie);return;}
    const row=e.target.closest('[data-mobile-notice]'),item=row&&mobileNoticeState().lumaNotifications.find(x=>x.id===row.dataset.mobileNotice);
    if (!item) return;
    markMobileNoticesRead(item.id);paintMobileNotices(page);
    if (item.tvReminder) window.lumaOpenTv(item.tvReminder.channelId);
    else if (item.slug) openDetails('ao:'+item.slug);
    else if (item.routeId) openDetails(item.routeId);
    else if (item.premiereId) {const movie=mobileNoticeState().trackedPremieres.find(x=>Number(x.id)===Number(item.premiereId));if(movie)showMobilePremiere(movie);}
  };
}

function openMobileActivity() {
  const page=pushPage(); page.classList.add('mobile-utility-page');
  const records=[...S.history.map(it=>({item:it,at:it.ts,text:'Открыт для просмотра'})),...S.favs.map(it=>({item:it,at:it.at,text:'Добавлено в избранное'}))].filter(row=>Number(row.at)>0&&row.item?.id!=null).sort((a,b)=>b.at-a.at);
  const rows=records.map((row,index)=>({id:index,title:row.item.name,poster:row.item.poster,at:row.at,text:row.text,icon:'clock'}));
  page.innerHTML=`<header class="mobile-utility-bar"><button type="button" class="ib" data-back aria-label="Назад">${ico('back')}</button><h1>Недавняя активность</h1></header><div class="mobile-utility-content">${rows.length?mobileNoticeRows(rows,'data-mobile-activity'):'<div class="empty"><h3>Нет недавних действий</h3><p>Здесь появятся фильмы и сериалы, которые вы открывали или сохраняли.</p></div>'}</div>`;
  page.onclick=e=>{const hit=e.target.closest('[data-mobile-activity]'),row=hit&&records[Number(hit.dataset.mobileActivity)];if(row)openDetails(row.item.aoSlug?'ao:'+row.item.aoSlug:row.item.routeId||row.item.id);};
}

function showMobilePremiere(movie) {
  const sheet=openSheet(`<h3>${esc(movie.title)}</h3><p class="sub">${esc(mobileNoticeDate(movie.date+'T12:00:00'))} · премьера по TMDB</p>${movie.overview?`<p>${esc(movie.overview)}</p>`:''}<div class="dbtns"><button type="button" class="btn" data-premiere-close>Закрыть</button></div>`);
  $('[data-premiere-close]',sheet).onclick=closeSheet;
}
function openMobilePremiereSearch() {
  const page=pushPage();page.classList.add('mobile-utility-page');
  page.innerHTML=`<header class="mobile-utility-bar"><button type="button" class="ib" data-back aria-label="Назад">${ico('back')}</button><h1>Отслеживать премьеру</h1></header><div class="mobile-utility-content"><form class="mobile-premiere-form"><input aria-label="Название фильма" placeholder="Название фильма" required minlength="2" enterkeyhint="search"><button type="submit" class="btn">Найти</button></form><div data-mobile-premiere-results></div></div>`;
  const form=$('form',page),input=$('input',form),out=$('[data-mobile-premiere-results]',page);
  let seq=0,movies=[];
  form.onsubmit=async e=>{
    e.preventDefault();const request=++seq,query=input.value.trim();if(query.length<2)return;
    out.textContent='Ищем…';
    try {
      const result=await tmdb('/search/movie',{query});if(!alivePg(page)||seq!==request)return;
      movies=(result.results||[]).filter(x=>x.title&&Number(x.id)>0&&/^\d{4}-\d{2}-\d{2}$/.test(x.release_date||'')&&new Date(x.release_date+'T23:59:59')>=new Date()).slice(0,20).map(x=>({id:Number(x.id),title:x.title,overview:x.overview,date:x.release_date,poster:x.poster_path}));
      out.innerHTML=movies.length?mobileNoticeRows(movies.map(x=>({...x,text:mobileNoticeDate(x.date+'T12:00:00')+' · TMDB',poster:x.poster?TMI(x.poster,'w185'):'',icon:'list'})),'data-mobile-track-id'):'<p class="sub">Будущих премьер по этому названию не найдено.</p>';
    } catch {if(alivePg(page)&&seq===request)out.textContent='Не удалось загрузить фильмы.';}
  };
  out.onclick=e=>{
    const button=e.target.closest('[data-mobile-track-id]'),movie=button&&movies.find(x=>String(x.id)===button.dataset.mobileTrackId);
    if(!movie)return;
    const state=mobileNoticeState();
    if (!state.trackedPremieres.some(item=>Number(item.id)===movie.id)) {
      if(state.trackedPremieres.length>=100){toast('Можно отслеживать до 100 премьер');return;}
      state.trackedPremieres.unshift(movie);
      state.animeNotificationSnapshot[`premiere:tmdb:${movie.id}`]={date:movie.date,checkedAt:Date.now()};
      save(true);
    }
    popPage();if(mobileNoticesPage)paintMobileNotices(mobileNoticesPage);toast('Премьера сохранена');
  };
}
async function checkMobileNotices(manual=false) {
  if(mobileCheckingNotices)return;
  mobileCheckingNotices=true;if(mobileNoticesPage)paintMobileNotices(mobileNoticesPage);
  const state=mobileNoticeState(),snapshot=state.animeNotificationSnapshot;
  const titles=new Map();
  for(const item of [...S.favs,...S.history]){
    const slug=item.aoSlug||(String(item.id).startsWith('ao:')?String(item.id).slice(3):'');
    if(slug)titles.set(`ao:${slug}`,{item,slug});
    else if([3,4,5].includes(Number(item.type))&&Number.isSafeInteger(Number(item.id)))titles.set(`luma:${item.id}`,{item});
  }
  const entries=[...titles,...state.trackedPremieres.map(movie=>[`premiere:tmdb:${movie.id}`,{movie}])];
  let cursor=0,failures=0;
  const worker=async()=>{while(cursor<entries.length){
    const [key,{item,slug,movie}]=entries[cursor++];
    try {
      if(movie){
        const found=await tmdb(`/movie/${movie.id}`),date=String(found.release_date||movie.date),old=snapshot[key]?.date||movie.date;
        if(/^\d{4}-\d{2}-\d{2}$/.test(date)&&new Date(date+'T00:00:00')<=new Date()&&date<=old)addMobileNotice({id:`${key}:${date}`,title:movie.title,text:'Наступила дата премьеры по TMDB.',premiereId:movie.id,poster:movie.poster?TMI(movie.poster,'w185'):''});
        movie.date=date;snapshot[key]={date,checkedAt:Date.now()};continue;
      }
      const data=slug?await aoMobileDetails(slug):await info(Number(item.id));
      if (slug) {
        const airKey=`air:${slug}`, old=snapshot[airKey], next=data.material_data?.next_episode_at||data.next_episode_at||'';
        const previous=Date.parse(old||''), incoming=Date.parse(next), now=Date.now();
        const postponed=incoming>now&&incoming>previous;
        if (Number.isFinite(previous)&&previous<=now&&!postponed) addMobileNotice({id:`${airKey}:${old}`,slug,title:data.title||item.name,text:'Наступила дата эфира следующей серии. Озвучка может появиться позже.',poster:item.poster});
        snapshot[airKey]=incoming>now?next:previous>now?old:'';
      }
      const episodes=slug?(Array.isArray(data.self_hosted?.episodes)?data.self_hosted.episodes.map(Number).filter(n=>Number.isInteger(n)&&n>0):[]):Object.entries(data.episodes||{}).flatMap(([season,list])=>Array.isArray(list)?list.map(episode=>`${season}:${episode}`):[]);
      if(!episodes.length)continue;
      const previous=snapshot[key],known=new Map((Array.isArray(previous)?previous:[]).map(ep=>[String(ep),ep]));
      const added=[...new Map(episodes.map(ep=>[String(ep),ep])).values()].filter(ep=>!known.has(String(ep)));
      if(Array.isArray(previous)&&added.length)addMobileNotice({id:`${key}:${added.join(',')}`,routeId:slug?`ao:${slug}`:Number(item.id),title:data.title||data.name||item.name,text:`${slug?'Новые серии AnimeOn':'Новые серии'}: ${added.map(ep=>String(ep).replace(':','×')).join(', ')}`,poster:item.poster});
      snapshot[key]=[...known.values(),...added];
    }catch{failures++;}
  }};
  try{await Promise.all(Array.from({length:Math.min(3,entries.length)},worker));save(true);updateMobileNoticeBadge();refreshMobileHomePersonal();}
  finally{mobileCheckingNotices=false;if(mobileNoticesPage)paintMobileNotices(mobileNoticesPage);}
  if(manual&&failures)toast('Не удалось проверить: '+failures);
}
setTimeout(()=>checkMobileNotices().catch(()=>{}),3500);
