'use strict';
/* Данные AnimeOn. Интерфейс и плеер подключаются отдельными этапами. */
const AO_MOBILE_HOSTS = ['https://api.animeon.cloud', 'https://api.animeon.co'];
const AO_MOBILE_IMAGE_CDN = 'https://ab18cf62-4b99-4613-a8c1-c801eda74545.selcdn.net';
const aoMobileCache = new Map();
const aoMobileValidSlug = slug => typeof slug === 'string' && /^[a-z0-9_-]{1,200}$/i.test(slug);
let aoMobileHost = AO_MOBILE_HOSTS[0];
function aoMobileImage(path) {
  if (typeof path !== 'string') return '';
  const value = path.startsWith('//') ? 'https:' + path : path.startsWith('/') ? aoMobileHost + path : path;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return '';
    if (AO_MOBILE_HOSTS.includes(url.origin) && /^\/(?:media\/)?vst\//.test(url.pathname)) {
      return AO_MOBILE_IMAGE_CDN + url.pathname.replace(/^\/media\//,'/') + url.search;
    }
    return value;
  } catch { return ''; }
}
function aoMobileEpisodeStills(paths) {
  if (!Array.isArray(paths)) return [];
  return [...new Set(paths.map(aoMobileImage).filter(Boolean))];
}
function aoMobileFrames(raw) {
  const firstFrames = new Set(), additional = [];
  for (const [episode, paths] of Object.entries(raw?.episode_screenshots || {})) {
    if (!/^\d+$/.test(episode)) continue;
    const [first, ...others] = aoMobileEpisodeStills(paths).filter(url => /\.(?:jpe?g|png|webp)$/i.test(new URL(url).pathname));
    if (first) firstFrames.add(first);
    additional.push(...others);
    if (firstFrames.size === 14) break;
  }
  const urls = [...new Set([...firstFrames, ...additional])].slice(0, 14);
  return urls.map(url => ({preview:url,full:url}));
}
function aoMobileResponseValid(path, value) {
  if (!value || typeof value !== 'object') return false;
  const field = path.startsWith('/api/anime?') ? 'items' : path === '/api/anime/filters' ? 'genres' : path.startsWith('/api/search?') ? 'results' : /^\/api\/collections(?:\/search)?\?/.test(path) ? 'collections' : '';
  return !field || Array.isArray(value[field]);
}
async function aoMobileGet(path, ttl = 120000) {
  const cached = aoMobileCache.get(path);
  if (cached && Date.now() - cached.at < ttl && aoMobileResponseValid(path, cached.value)) return cached.value;
  if (cached) aoMobileCache.delete(path);
  let error;
  for (const host of [aoMobileHost, ...AO_MOBILE_HOSTS.filter(h => h !== aoMobileHost)]) {
    try {
      const response = await fetch(tvPx(host + path, '', '', true), { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const value = await response.json();
      if (!aoMobileResponseValid(path, value)) throw new Error('BAD_RESPONSE');
      aoMobileHost = host;
      aoMobileCache.set(path, {at: Date.now(), value});
      return value;
    } catch (e) { error = e; }
  }
  throw error || new Error('AnimeOn недоступен');
}
function aoMobileCompact(item) {
  const md = item?.material_data || {};
  const kind = String(item?.kind || md.anime_kind || '').toLowerCase();
  const image = item?.poster || item?.anime_poster || md.anime_poster || '';
  const poster = aoMobileImage(image);
  const year = Number(item?.year) || Number(String(md.aired_at || item?.aired_at || '').slice(0, 4)) || 0;
  return { id: 'ao:' + (item?.anime_url || ''), name: item?.title || md.anime_title || '', origin_name: item?.title_orig || md.title_en || '', type: ['movie', 'anime', 'music'].includes(kind) ? 6 : 7, year, poster, date:item?.aired_at || md.aired_at || '', kp_rating: Number(md.kinopoisk_rating) || 0, imdb_rating: Number(md.imdb_rating) || 0, status: item?.status || '' };
}
async function aoMobileCatalog({page = 1, limit = 24, sort = 'popular', status = '', genre = '', yearCurrent = false} = {}) {
  const params = new URLSearchParams({page: String(Math.max(1, page)), limit: String(Math.min(48, Math.max(8, limit))), sort: ['popular', 'rating', 'year', 'votes'].includes(sort) ? sort : 'popular'});
  if (sort === 'rating') params.set('order', 'desc');
  if (status) params.set('status', status);
  if (yearCurrent) { const year=String(new Date().getFullYear()); params.set('year_from',year); params.set('year_to',year); }
  if (genre) params.set('genre', genre);
  const data = await aoMobileGet('/api/anime?' + params);
  return {items: (data.items || []).filter(x => x?.anime_url).map(aoMobileCompact), total: Number(data.total_count) || 0};
}
async function aoMobileDetails(slug) {
  if (!aoMobileValidSlug(slug)) throw new Error('Некорректный адрес аниме');
  const path = '/api/anime/' + encodeURIComponent(slug), value = await aoMobileGet(path, 600000);
  if (!value || typeof value !== 'object' || Array.isArray(value) || !(value.title || value.material_data?.anime_title)) { aoMobileCache.delete(path); throw new Error('BAD_DETAILS'); }
  return value;
}
async function aoMobileGenres() {
  const data = await aoMobileGet('/api/anime/filters', 3600000);
  return (Array.isArray(data.genres) ? data.genres : []).filter(x => typeof x === 'string' && x.trim()).map(x => x.trim());
}
async function aoMobileSearch(query) {
  const text = String(query || '').trim();
  if (!text) return [];
  const data = await aoMobileGet('/api/search?q=' + encodeURIComponent(text), 60000);
  return (data.results || []).filter(x => x?.anime_url).map(aoMobileCompact);
}
async function aoMobileCollections({page = 1, query = '', sort = 'popular', tag = ''} = {}) {
  const text = String(query).trim();
  const params = new URLSearchParams({page: String(Math.max(1, Number(page) || 1)), limit: '24'});
  if (text) params.set('q', text); else params.set('sort', sort === 'new' ? 'new' : 'popular');
  if (!text && /^[a-z0-9-]{1,80}$/.test(tag)) params.set('tag', tag);
  const data = await aoMobileGet((text ? '/api/collections/search?' : '/api/collections?') + params, 60000);
  return {total: Number(data.total) || 0, items: (data.collections || []).map(c => ({slug: c.slug, title: c.title, author: c.owner_username, count: c.items_count, description: c.short_description || c.description || '', covers: (c.cover_items || []).map(aoMobileCompact)}))};
}
async function aoMobileCollection(slug) {
  if (!/^[a-z0-9_-]{1,200}$/i.test(String(slug))) throw new Error('Некорректный адрес подборки');
  const path = '/api/collections/' + encodeURIComponent(slug), data = await aoMobileGet(path, 60000);
  if (!data.collection || typeof data.collection !== 'object' || Array.isArray(data.collection)) { aoMobileCache.delete(path); throw new Error('Подборка не найдена'); }
  const c = data.collection;
  return {slug: c.slug, title: c.title, author: c.owner_username, description: c.description || '', count: c.items_count, items: (c.items || []).map(x => aoMobileCompact(x.anime || {})).filter(x => x.id !== 'ao:')};
}

function aoMobileCard(item) {
  return card(item,{aoSlug:String(item.id).slice(3)});
}
function aoCatalogBar(title) {
  return `<header class="mobile-utility-bar ao-catalog-bar"><button type="button" class="ib" data-back aria-label="Назад">${ico('back')}</button><h1 title="${esc(title)}">${esc(title)}</h1></header>`;
}
async function openAoMobileCatalog(host) {
  const inline = host?.nodeType === 1, pg = inline ? host : pushPage();
  const active = () => inline ? pg.isConnected : alivePg(pg);
  pg.innerHTML = `${inline ? '' : aoCatalogBar('Аниме')}<div class="ao-catalog-tools"><label class="ao-mobile-search"><input type="search" placeholder="Найти аниме" autocomplete="off" enterkeyhint="search" aria-label="Поиск аниме"></label><div class="ao-catalog-actions"><button class="chip" data-ao-genres>Все жанры</button><button class="chip" data-ao-collections>Подборки</button></div></div><div class="ao-mobile-search-results" hidden></div><div class="ao-mobile-rows"><div class="spin"></div></div>`;
  $('[data-ao-collections]', pg).onclick = openAoMobileCollections;
  $('[data-ao-genres]', pg).onclick = () => openAoMobileGenres();
  const body = $('.ao-mobile-rows', pg), input=$('.ao-mobile-search input',pg), results=$('.ao-mobile-search-results',pg);
  body.addEventListener('click', e => { const feed=e.target.closest('[data-ao-feed]');if(feed){openAoMobileGenreResults([],{title:({ongoing:'Онгоинги',new:'Популярные новинки',recent:'Новые серии',votes:'Популярное за всё время',rating:'Топ-100 AnimeOn'}[feed.dataset.aoFeed]||'Аниме'),status:['ongoing','recent'].includes(feed.dataset.aoFeed)?'ongoing':'',sort:feed.dataset.aoFeed==='rating'?'rating':'votes',top100:feed.dataset.aoFeed==='rating',yearCurrent:['ongoing','new'].includes(feed.dataset.aoFeed)});return;}const b = e.target.closest('[data-ao-slug]'); if (b) openAoMobileDetails(b.dataset.aoSlug); });
  results.addEventListener('click', e => {const b=e.target.closest('[data-ao-slug]');if(b){input.blur();openAoMobileDetails(b.dataset.aoSlug);}});
  let searchTimer=0, searchSeq=0;
  input.addEventListener('input',()=>{clearTimeout(searchTimer);const q=input.value.trim(),seq=++searchSeq;if(q.length<2){results.hidden=true;body.hidden=false;return;}results.hidden=false;body.hidden=true;results.innerHTML='<div class="spin"></div>';searchTimer=setTimeout(async()=>{if(!active())return;try{const items=await aoMobileSearch(q);if(!active()||seq!==searchSeq)return;results.innerHTML=items.length?`<div class="grid ao-collection-grid">${items.map(aoMobileCard).join('')}</div>`:'<div class="empty"><h3>Ничего не найдено</h3><p>Попробуйте другое название.</p></div>';}catch{if(active()&&seq===searchSeq)results.innerHTML='<div class="empty"><h3>Поиск недоступен</h3><p>Попробуйте ещё раз.</p></div>'; }},350);});
  if (!inline) pg._onClose = () => {clearTimeout(searchTimer);searchSeq++;};
  const load=async()=>{body.innerHTML='<div class="spin"></div>';try {
    const [ongoing, newItems, recent, popular, rating] = await Promise.all([aoMobileCatalog({status:'ongoing',sort:'votes',yearCurrent:true}), aoMobileCatalog({sort:'votes',yearCurrent:true}), aoMobileCatalog({status:'ongoing',sort:'votes'}), aoMobileCatalog({sort:'votes'}), aoMobileCatalog({sort:'rating'})]);
    if (!active()) return;
    body.innerHTML = [[ 'Онгоинги', ongoing.items, 'ongoing' ], [ 'Популярные новинки', newItems.items, 'new' ], [ 'Новые серии', recent.items, 'recent' ], [ 'Популярное за всё время', popular.items, 'votes' ], [ 'Топ-100 AnimeOn', rating.items, 'rating' ]].map(([title, items, feed]) => { const ready = feed === 'rating' ? items : items.filter(mobileReleasedPoster); return ready.length ? `<section class="sec"><h2>${esc(title)}<button class="ao-feed-more" data-ao-feed="${feed}">Все ›</button></h2><div class="row">${ready.map(aoMobileCard).join('')}</div></section>` : ''; }).join('') || '<div class="empty"><h3>Пока нет данных</h3><p>Попробуйте открыть раздел позже.</p></div>';
  } catch {
    if (active()) { body.innerHTML = '<div class="empty"><h3>AnimeOn недоступен</h3><p>Проверьте подключение и попробуйте ещё раз.</p><button class="btn" data-ao-catalog-retry>Повторить</button></div>'; body.querySelector('[data-ao-catalog-retry]').onclick=load; }
  }}; await load();
}
async function openAoMobileGenres(initial=[], onApply=null) {
  const sheet = openSheet('<h3>Жанры аниме</h3><p class="sub">Выберите один или несколько жанров.</p><label class="ao-mobile-search"><input type="search" data-ao-genre-search placeholder="Найти жанр" aria-label="Найти жанр" autocomplete="off"></label><div class="ao-genre-list"><div class="spin"></div></div><div class="dbtns"><button class="btn" data-ao-clear>Сбросить</button><button class="btn primary" data-ao-apply>Показать</button></div>');
  const options = $('.ao-genre-list', sheet), selected = new Set(initial);
  try {
    const genres = await aoMobileGenres();
    if (!sheet.isConnected) return;
    options.innerHTML = genres.map((g,i)=>`<button class="chip ao-genre ${selected.has(g)?'on':''}" data-ao-genre="${i}" aria-pressed="${selected.has(g)}">${esc(g)}</button>`).join('');
    $('[data-ao-genre-search]',sheet).oninput=e=>{const q=e.target.value.trim().toLocaleLowerCase('ru-RU');options.querySelectorAll('[data-ao-genre]').forEach(b=>{b.hidden=!!q&&!genres[Number(b.dataset.aoGenre)].toLocaleLowerCase('ru-RU').includes(q);});};
    options.onclick = e => {const b=e.target.closest('[data-ao-genre]');if(!b)return;const g=genres[Number(b.dataset.aoGenre)];if(selected.has(g))selected.delete(g);else selected.add(g);b.classList.toggle('on',selected.has(g));b.setAttribute('aria-pressed',String(selected.has(g)));};
    $('[data-ao-clear]',sheet).onclick = () => {selected.clear();options.querySelectorAll('.on').forEach(b=>{b.classList.remove('on');b.setAttribute('aria-pressed','false');});};
    $('[data-ao-apply]',sheet).onclick = () => {const genres=[...selected];closeSheet();if(onApply)onApply(genres);else openAoMobileGenreResults(genres);};
  } catch { if(sheet.isConnected) options.innerHTML='<p class="sub">Не удалось загрузить жанры.</p>'; }
}
async function openAoMobileGenreResults(genres, options={}) {
  const pg = pushPage(), label = options.title || (genres.length ? 'Аниме по жанрам' : 'Все жанры');
  const filter = options.title ? '' : `<div class="ao-catalog-tools ao-catalog-filter">${genres.length ? `<p class="ao-catalog-meta">${esc(genres.join(' · '))}</p>` : ''}<button class="chip" data-ao-edit-genres>Изменить жанры</button></div>`;
  pg.innerHTML = `${aoCatalogBar(label)}${filter}<div class="grid ao-collection-grid" id="aoGenreGrid"></div><div class="ao-genre-more"><div class="spin"></div></div>`;
  $('[data-ao-edit-genres]',pg)?.addEventListener('click',()=>openAoMobileGenres(genres,next=>{if(PG.at(-1)!==pg)return;popPage();openAoMobileGenreResults(next);}));
  const grid=$('#aoGenreGrid',pg),more=$('.ao-genre-more',pg),seen=new Set();let page=1,busy=false,done=false,observer,emptyRuns=0,blocked=false;
  pg.addEventListener('click',e=>{const b=e.target.closest('[data-ao-slug]');if(b)openAoMobileDetails(b.dataset.aoSlug);});
  const load=async()=>{if(busy||done||blocked||!alivePg(pg))return;busy=true;let advanced=false;try{const result=await aoMobileCatalog({page,genre:genres.join(','),status:options.status||'',sort:options.sort||'popular',yearCurrent:!!options.yearCurrent});if(!alivePg(pg))return;if(options.top100){result.items=result.items.slice(0,Math.max(0,100-(page-1)*24));result.total=Math.min(100,result.total||100);}const fresh=result.items.filter(item=>{const id=String(item.id);if(seen.has(id))return false;seen.add(id);return true;});if(result.items.length){page++;advanced=true;}if(fresh.length){emptyRuns=0;grid.insertAdjacentHTML('beforeend',fresh.map(aoMobileCard).join(''));}else if(result.items.length)emptyRuns++;done=!result.items.length||(result.total>0&&(page-1)*24>=result.total);blocked=!done&&emptyRuns>=3;more.innerHTML=done?(grid.children.length?'':'<p class="sub">Ничего не найдено.</p>'):blocked?'<button class="btn" data-ao-retry>Искать дальше</button>':'<div class="spin"></div>';if(blocked)more.querySelector('button').onclick=()=>{blocked=false;emptyRuns=0;load();};if(done)observer?.disconnect();}catch{if(alivePg(pg)){blocked=true;more.innerHTML='<button class="btn" data-ao-retry>Повторить загрузку</button>';more.querySelector('button').onclick=()=>{blocked=false;load();};}}finally{busy=false;if(advanced&&!done&&!blocked&&alivePg(pg))requestAnimationFrame(()=>{if(alivePg(pg)&&more.getBoundingClientRect().top<pg.getBoundingClientRect().bottom+400)load();});}};
  observer=new IntersectionObserver(entries=>{if(entries[0].isIntersecting)load();},{root:pg,rootMargin:'400px'});observer.observe(more);pg._onClose=()=>observer.disconnect();await load();
}
async function openAoMobileCollections() {
  const pg=pushPage();
  pg.innerHTML = `${aoCatalogBar('Подборки сообщества')}<div class="ao-catalog-tools"><label class="ao-mobile-search"><input type="search" placeholder="Найти подборку" autocomplete="off" aria-label="Поиск подборки"></label></div><div class="ao-mobile-list"></div><div class="ao-genre-more"><div class="spin"></div></div>`;
  const host=$('.ao-mobile-list',pg),more=$('.ao-genre-more',pg),input=$('.ao-mobile-search input',pg),seen=new Set();let page=1,busy=false,done=false,seq=0,timer=0,observer,emptyRuns=0,blocked=false;
  host.addEventListener('click',e=>{const b=e.target.closest('[data-ao-collection]');if(b)openAoMobileCollection(b.dataset.aoCollection);});
  const load=async()=>{if(busy||done||blocked||!alivePg(pg))return;busy=true;const current=seq,query=input.value.trim();let advanced=false;try{const result=await aoMobileCollections({page,query});if(!alivePg(pg)||current!==seq)return;const fresh=result.items.filter(c=>{const id=String(c.slug||'');if(!id||seen.has(id))return false;seen.add(id);return true;});if(result.items.length){page++;advanced=true;}if(fresh.length){emptyRuns=0;host.insertAdjacentHTML('beforeend',fresh.map(c=>`<button class="ao-collection-card" data-ao-collection="${esc(c.slug)}"><span class="ao-collection-covers">${c.covers.slice(0,3).map(x=>poster(x)).join('')}</span><span class="ao-collection-copy"><b>${esc(c.title)}</b><small>${esc([c.author,c.count!=null?c.count+' тайтлов':''].filter(Boolean).join(' · '))}</small></span><i>›</i></button>`).join(''));}else if(result.items.length)emptyRuns++;done=!result.items.length||(result.total>0&&(page-1)*24>=result.total);blocked=!done&&emptyRuns>=3;more.innerHTML=done?(host.children.length?'':'<p class="sub">Подборок не найдено.</p>'):blocked?'<button class="btn" data-ao-retry>Искать дальше</button>':'<div class="spin"></div>';if(blocked)more.querySelector('button').onclick=()=>{blocked=false;emptyRuns=0;load();};if(done)observer?.disconnect();}catch{if(alivePg(pg)&&current===seq){blocked=true;more.innerHTML='<button class="btn" data-ao-retry>Повторить загрузку</button>';more.querySelector('button').onclick=()=>{blocked=false;load();};}}finally{if(current===seq){busy=false;if(advanced&&!done&&!blocked&&alivePg(pg))requestAnimationFrame(()=>{if(alivePg(pg)&&current===seq&&more.getBoundingClientRect().top<pg.getBoundingClientRect().bottom+400)load();});}}};
  observer=new IntersectionObserver(entries=>{if(entries[0].isIntersecting)load();},{root:pg,rootMargin:'400px'});observer.observe(more);
  input.addEventListener('input',()=>{clearTimeout(timer);seq++;busy=false;done=false;blocked=false;emptyRuns=0;page=1;seen.clear();host.innerHTML='';more.innerHTML='<div class="spin"></div>';observer.disconnect();timer=setTimeout(()=>{if(!alivePg(pg))return;observer.observe(more);load();},350);});
  pg._onClose=()=>{seq++;clearTimeout(timer);observer.disconnect();};await load();
}
async function openAoMobileCollection(slug, existingPg = null) {
  const pg = existingPg || pushPage();
  pg.innerHTML = aoCatalogBar('Подборка') + '<div class="spin"></div>';
  try {
    const data = await aoMobileCollection(slug);
    if (!alivePg(pg)) return;
    const meta = [data.author,data.count != null ? `${data.count} ${plural(data.count,'тайтл','тайтла','тайтлов')}` : ''].filter(Boolean).join(' · ');
    pg.innerHTML = `${aoCatalogBar(data.title)}${meta || data.description ? `<div class="ao-catalog-tools ao-catalog-collection-copy">${meta ? `<p class="ao-catalog-meta">${esc(meta)}</p>` : ''}${data.description ? `<p class="ao-collection-description">${esc(data.description)}</p><button class="mobile-list-expand" data-ao-collection-expand aria-expanded="false" hidden>Читать полностью</button>` : ''}</div>` : ''}<div class="grid ao-collection-grid">${data.items.map(aoMobileCard).join('')}</div>`;
    const desc=pg.querySelector('.ao-collection-description'),expand=pg.querySelector('[data-ao-collection-expand]'); if (desc && expand) { const measure=()=>{if(!desc.classList.contains('expanded'))expand.hidden=desc.scrollHeight<=desc.clientHeight+1;}; measure(); if(typeof ResizeObserver!=='undefined'){const observer=new ResizeObserver(measure);observer.observe(desc);pg._onClose=()=>observer.disconnect();} expand.onclick=()=>{const on=desc.classList.toggle('expanded');expand.setAttribute('aria-expanded',String(on));expand.textContent=on?'Свернуть описание':'Читать полностью';if(!on)measure();}; }
    pg.onclick = e => {const b=e.target.closest('[data-ao-slug]');if(b)openAoMobileDetails(b.dataset.aoSlug);};
  } catch { if (alivePg(pg)) { pg.innerHTML=aoCatalogBar('Подборка')+'<div class="empty"><h3>Не удалось открыть подборку</h3><p>Проверьте подключение и попробуйте ещё раз.</p><button class="btn" data-ao-collection-retry>Повторить</button></div>'; pg.querySelector('[data-ao-collection-retry]').onclick=()=>openAoMobileCollection(slug,pg); } }
}
const aoMobileMatchName=x=>String(x||'').replace(/\[[^\]]*\]/g,' ').normalize('NFKC').toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/(\p{L})(\d)/gu,'$1 $2').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const aoMobileBaseTitle=x=>String(x||'').replace(/\s*\[(?:ТВ|TV)[-\s]*\d+[^\]]*\]/gi,'').replace(/(\((?:19|20)\d{2}\))\s+\d+\s*$/,'$1').replace(/\s+(?:(?:season|сезон)\s*\d+(?:\s*(?:part|часть)\s*\d+)?|\d+(?:st|nd|rd|th)\s+season)\s*$/i,'').replace(/\s*\((?:19|20)\d{2}\)\s*$/g,'').trim();
const aoMobileSeason = name => Number(/\[(?:ТВ|TV)[-\s]*(\d+)\]/i.exec(name)?.[1]) || 0;
async function aoMobileTmdbMatch(item,stillActive=()=>true){
  const kind=Number(item.type)===6?'movie':'tv',year=Number(item.year)||0,queries=[...new Set([item.name,item.origin_name,...(Array.isArray(item._aoAliases)?item._aoAliases:[])].map(aoMobileBaseTitle).filter(Boolean))],names=queries.map(aoMobileMatchName),candidates=new Map();
  for(const q of queries){if(!stillActive())return null;const params={query:q};if(year)params[kind==='tv'?'first_air_date_year':'year']=year;let j=await tmdb('/search/'+kind,params);if(kind==='tv'&&year){delete params.first_air_date_year;const more=await tmdb('/search/'+kind,params);j={results:[...(j.results||[]),...(more.results||[])]};}for(const x of j.results||[]){if(Array.isArray(x.genre_ids)&&!x.genre_ids.includes(16))continue;const actual=[x.name,x.title,x.original_name,x.original_title].map(aoMobileMatchName).filter(Boolean),y=Number(String(x.first_air_date||x.release_date||'').slice(0,4))||0;if(names.some(n=>actual.includes(n))&&(!year||kind==='tv'||y===year))candidates.set(String(x.id),{x,y});}}
  const ranked=[...candidates.values()].sort((a,b)=>Math.abs((a.y||0)-year)-Math.abs((b.y||0)-year));if(!ranked.length)return null;if(ranked.length>1&&(!year||!ranked[0].y||Math.abs(ranked[0].y-year)===Math.abs(ranked[1].y-year)))return null;return {kind,id:ranked[0].x.id};
}
async function aoMobileTmdbArtwork(item, raw, stillActive = () => true) {
  const kind = Number(item.type) === 6 ? 'movie' : 'tv';
  const year = Number(item.year);
  if (!Number.isInteger(year) || year < 1900) return null;
  const imdb = /^tt\d{5,12}$/.test(String(raw.imdb_id || '')) ? raw.imdb_id : '';
  const aired = String(raw.aired_at || raw.material_data?.aired_at || '').slice(0,10);
  const season = kind === 'tv' ? aoMobileSeason(item.name) : 0;
  const load = async id => {
    if (!Number.isSafeInteger(id) || id <= 0 || !stillActive()) return null;
    const detail = await tmdb('/' + kind + '/' + id,{append_to_response:'images,external_ids',include_image_language:'ru,en,ja,null'});
    if (!stillActive() || detail.id !== id || detail.adult || (detail.genres?.length && !detail.genres.some(g => g.id === 16))) return null;
    const remoteImdb = detail.external_ids?.imdb_id || detail.imdb_id;
    if (imdb && remoteImdb && remoteImdb !== imdb) return null;
    const premiere = kind === 'movie' ? detail.release_date : detail.first_air_date;
    const episodeSeason = kind === 'tv' && detail.seasons?.find(x => season ? x.season_number === season : x.season_number > 0 && x.air_date === aired)?.air_date;
    const release = episodeSeason || (season <= 1 ? premiere : '');
    if (Number(String(release || '').slice(0,4)) !== year) return null;
    if (kind === 'tv' && /^\d{4}-\d{2}-\d{2}$/.test(aired) && release !== aired) return null;
    return detail;
  };
  let tried = null;
  if (imdb && stillActive()) {
    try {
      const found = await tmdb('/find/' + imdb, {external_source:'imdb_id'});
      const matches = (found[kind + '_results'] || []).filter(x => !x.adult && (!Array.isArray(x.genre_ids) || x.genre_ids.includes(16)));
      if (matches.length === 1) {
        const id = Number(matches[0].id), detail = await load(id);
        if (detail) return detail;
        tried = id;
      }
    } catch {}
  }
  const match = await aoMobileTmdbMatch(item,stillActive);
  return match && match.kind === kind && Number(match.id) !== tried ? load(Number(match.id)) : null;
}
async function aoMobileTmdbFrames(item, raw, detail) {
  const aired = String(raw.aired_at || raw.material_data?.aired_at || '').slice(0, 10);
  const season = Number(item.type) === 6 ? 0 : aoMobileSeason(item.name) ||
    Number(detail.seasons?.find(row => row.season_number > 0 && row.air_date === aired)?.season_number);
  if (season > 1) {
    const data = await tmdb('/tv/' + detail.id + '/season/' + season);
    return Number(data.season_number) === season ? mobileTmdbFrames((data.episodes || []).map(row => row.still_path)).slice(0, 14) : [];
  }
  return mobileTmdbFrames((detail.images?.backdrops || []).map(image => image.file_path)).slice(0, 14);
}
async function aoMobileRecommendations(raw,excluded=[],stillActive=()=>true){
  const id=String(raw?.shikimori_id||'');if(!/^\d{1,9}$/.test(id))return [];
  const related=await aoShikiGet('animes/'+id+'/similar');if(!Array.isArray(related))return [];
  const candidates=related.filter(x=>/^\d{1,9}$/.test(String(x.id))&&['released','ongoing'].includes(x.status)).slice(0,24),results=new Array(candidates.length);let next=0;
  await Promise.all(Array.from({length:Math.min(4,candidates.length)},async()=>{while(next<candidates.length&&stillActive()){const i=next++,x=candidates[i];for(const q of [...new Set([x.russian,x.name].filter(Boolean))]){try{const data=await aoMobileGet('/api/search?q='+encodeURIComponent(q),60000),matches=(data.results||[]).filter(v=>!v.disabled&&String(v.shikimori_id)===String(x.id));if(matches.length===1){results[i]=aoMobileCompact(matches[0]);break;}}catch{}}}}));
  const used=new Set(['ao:'+String(raw.anime_url||''),...excluded.map(String)]);return results.filter(x=>{if(!x||used.has(String(x.id)))return false;used.add(String(x.id));return true;}).slice(0,16);
}

const AO_MOBILE_FRANCHISE_LABEL = 'Порядок франшизы';

function aoMobileGenreTags(raw) {
  const clean = values => Array.isArray(values) ? [...new Set(values.filter(x => typeof x === 'string').map(x => x.trim()).filter(Boolean))] : [];
  const primary = clean(raw?.genres);
  return primary.length ? primary : clean(raw?.material_data?.anime_genres);
}
const aoMobileGenreChips = genres => genres.map(name => `<button type="button" class="gchip" data-ao-detail-genre="${esc(name)}">${esc(name)}</button>`).join('');
function aoMobileBindGenreChips(root) {
  $$('[data-ao-detail-genre]',root).forEach(button => button.onclick = () => openAoMobileGenreResults([button.dataset.aoDetailGenre]));
}

async function aoMobileExactDetails(item) {
  const year = Number(item.year), type = Number(item.type);
  const queries = new Map([item.name, item.origin_name || item.info?.name_eng]
    .filter(value => typeof value === 'string' && aoMobileMatchName(value))
    .map(value => [aoMobileMatchName(value), value]));
  if (![6, 7].includes(type) || !Number.isInteger(year) || year < 1900 || !queries.size) return null;
  const kinds = type === 6 ? ['movie','anime'] : ['tv','anime-serial','ova','ona','special','tv_special'];
  const imdb = item._tmdb?.external_ids?.imdb_id || item._tmdb?.imdb_id || '';
  const premiere = String(item.date || '').slice(0,10);
  const sameTitle = raw => {
    const md = raw.material_data || {};
    const franchise = raw.franchise;
    const current = Array.isArray(franchise?.nodes) ? franchise.nodes.find(node => String(node?.id) === String(franchise.current_id)) : null;
    return [raw.title, raw.title_orig, md.anime_title, md.title_en, current?.name, ...String(raw.other_title || '').split(/\s+\/\s+/)]
      .some(name => queries.has(aoMobileMatchName(name)));
  };
  const sameRelease = raw => {
    const kind = String(raw.kind || raw.material_data?.anime_kind || '').toLowerCase();
    const release = Number(raw.year) || Number(String(raw.aired_at || raw.material_data?.aired_at || '').slice(0, 4));
    return release === year && kinds.includes(kind);
  };
  const lists = await Promise.all([...queries.values()].map(query => aoMobileGet('/api/search?q=' + encodeURIComponent(query), 60000)));
  const candidates = lists.flatMap(list => list.results || []).filter(raw => aoMobileValidSlug(raw?.anime_url) && sameRelease(raw));
  const named = new Set(candidates.filter(sameTitle).map(raw => raw.anime_url));
  const load = async slug => { const raw = await aoMobileDetails(slug); return raw.anime_url === slug && sameRelease(raw) ? raw : null; };
  if (named.size === 1) {
    const raw = await load(named.values().next().value);
    if (raw && sameTitle(raw) && (!imdb || !raw.imdb_id || raw.imdb_id === imdb)) return raw;
  }
  if (!/^tt\d{5,12}$/.test(imdb)) return null;
  // The short catalog name may omit a season subtitle. Compare the actual release IDs before using its data.
  const slugs = [...new Set(candidates.map(raw => raw.anime_url))];
  if (slugs.length > 6) return null;
  const verified = (await Promise.all(slugs.map(load))).filter(raw => {
    if (!raw || raw.imdb_id !== imdb) return false;
    const aired = String(raw.aired_at || raw.material_data?.aired_at || '').slice(0,10);
    return type === 6 || !premiere || !aired || aired === premiere;
  });
  return verified.length === 1 ? verified[0] : null;
}

function aoMobileFranchiseTimeline(franchise) {
  const providerNodes = Array.isArray(franchise?.nodes) ? franchise.nodes : [];
  const nodes = new Map(providerNodes.filter(x => x?.id != null && x.name).map(x => [String(x.id), x]));
  return [...nodes.values()].sort((a, b) => (Number(a.year) || Infinity) - (Number(b.year) || Infinity)
    || (Number(a.date) || Infinity) - (Number(b.date) || Infinity));
}

const aoMobileFranchiseSlug = node => node.anime_link && aoMobileValidSlug(node.slug) ? node.slug : '';

function aoMobileFranchiseHTML(franchise, nodes = aoMobileFranchiseTimeline(franchise)) {
  if (nodes.length < 2) return '';
  const cards = nodes.map((node, i) => {
    const slug = aoMobileFranchiseSlug(node);
    const current = String(node.id) === String(franchise.current_id);
    const item = {id:'ao:'+slug,name:node.name,poster:aoMobileImage(node.poster_url || node.image_url || ''),year:Number(node.year) || 0,type:/^(movie|music)$/i.test(node.kind_key || node.kind || '') ? 6 : 7};
    const meta = [item.year, node.kind].filter(Boolean).join(' · ');
    const title = slug ? card(item,{aoSlug:slug,typeLabel:node.kind}) : `<div class="card"><div class="pos">${poster(item)}</div><b>${esc(item.name)}</b><span class="m">${esc(meta)}</span><span class="m">Нет в AnimeOn</span></div>`;
    return `<div data-ao-franchise-node ${current ? 'aria-current="true"' : ''}><small>${i+1}${current ? ' · Вы здесь' : ''}</small>${title}</div>`;
  });
  return `<h3 class="ph3 mobile-continuity-heading">По дате выхода <span class="mobile-continuity-label">${nodes.length} ${plural(nodes.length,'тайтл','тайтла','тайтлов')} · AnimeOn</span></h3><div class="row mobile-film-order ao-franchise-row">${cards.join('')}</div>`;
}

function aoMobileReserveCatalog(translations) {
  const episodes = new Map();
  for (const [voice, entry] of Object.entries(translations || {})) {
    if (!voice.trim()) continue;
    for (const [number, episode] of Object.entries(entry?.episodes || {})) {
      if (!/^[1-9]\d{0,5}$/.test(number) || typeof episode?.link !== 'string') continue;
      let url;
      try { url = new URL(episode.link.startsWith('//') ? 'https:' + episode.link : episode.link); } catch { continue; }
      const key = /^\/(?:seria|video|serial)\/(\d+)\/[A-Za-z0-9_-]+\/\d+p$/.exec(url.pathname);
      if (!key || url.origin !== 'https://kodikplayer.com' || url.username || url.password) continue;
      if (!episodes.has(number)) episodes.set(number,[]);
      episodes.get(number).push({voice,id:key[1],url:url.href});
    }
  }
  return episodes;
}

const aoMobileWasReserve = history => history?.source === 'external' || history?.source === 'reserve';
async function openAoMobileDetails(slug, opts = {}, existingPg = null) {
  const pg = existingPg || pushPage();
  pg.classList.add('mobile-title-page');
  pg.innerHTML = backBtn() + '<div class="spin" style="margin-top:40vh"></div>';
  try {
    const raw = await aoMobileDetails(slug);
    if (!alivePg(pg)) return;
    const item = aoMobileCompact({...raw, anime_url: raw.anime_url || slug});
    const md = raw.material_data || {};
    item._aoAliases=[...String(raw.other_title||'').split(/\s+\/\s+/),...(raw.franchise?.nodes||[]).filter(x=>String(x.id)===String(raw.franchise.current_id)).map(x=>x.name)].filter(Boolean).slice(0,8);
    // Как на ПК: у подробной карточки приоритет у anime_poster, у каталога — poster.
    item.poster = aoMobileImage(raw.anime_poster || raw.poster || md.anime_poster || '') || item.poster;
    const description = raw.description || md.anime_description || md.description || 'Описание пока недоступно.';
    const genres = aoMobileGenreTags(raw);
    const hosted=raw.self_hosted||{}, voices=hosted.translations||{}, reserve=aoMobileReserveCatalog(raw.translations);
    const rating=Number(raw.animeon_rating?.average),ratingCount=Number(raw.animeon_rating?.count)||0,shiki=Number(md.shikimori_rating),studios=(Array.isArray(md.anime_studios)?md.anime_studios:[]).filter(x=>typeof x==='string'&&x.trim()).slice(0,2),duration=Number(md.duration)||0,trailer=/^[\w-]{11}$/.test(String(raw.trailer_id||''))?String(raw.trailer_id):'';

    const nativeEpisodes=[...new Set((Array.isArray(hosted.episodes)?hosted.episodes:[]).map(Number).filter(n=>Number.isInteger(n)&&n>0))].sort((a,b)=>a-b);
    const episodes=[...new Set([...nativeEpisodes,...Array.from(reserve.keys(),Number)])].sort((a,b)=>a-b);
    const franchise = aoMobileFranchiseTimeline(raw.franchise);
    const parts = aoMobileFranchiseHTML(raw.franchise,franchise);
    const partIds = franchise.map(aoMobileFranchiseSlug).filter(Boolean).map(slug => 'ao:' + slug);
    const history=S.history.find(h=>String(h.id)===String(item.id)), last=Number(history?.episode), first=episodes.includes(last)?last:episodes[0];
    item._ao={animeId:String(raw.id||''),translations:voices};
    const seasons=[{season:'1',episodes}];
    const nativeSeasons=[{season:'1',episodes:nativeEpisodes}];
    const stills = raw.episode_screenshots || {};
    let frames = aoMobileFrames(raw);
    const covers = [raw.backdrop_url,raw.backdrop,raw.background,md.backdrop_url,md.backdrop,...Object.values(stills).filter(Array.isArray).flat().slice(0,2)].filter(x => typeof x === 'string' && x).map(aoMobileImage);
    let allEpisodes=false;
    const episodeCard=n=>`<button class="ao-episode" data-ao-episode="${n}"><span class="ao-episode-art"><span class="ao-episode-play">▶</span></span><span class="ao-episode-copy"><b>Серия ${n}</b><small>${voices[n]?.length ? 'Озвучек: '+voices[n].length : 'Резервный плеер'}</small></span></button>`;
    const showRating=rating>0&&rating<=10, showShiki=shiki>0&&shiki<=10;
    const tabs=[['about','Об аниме'],...(episodes.length?[['eps','Серии']]:[]),...(parts?[['franchise',AO_MOBILE_FRANCHISE_LABEL]]:[]),...(trailer?[['trailer','Трейлер']]:[]),...(/^\d{1,9}$/.test(String(raw.shikimori_id||''))?[['characters','Персонажи']]:[]),...(frames.length?[['shots','Кадры']]:[]),['more','Похожее']];
    const rates = (item.kp_rating>0&&item.kp_rating<=10?rateChip('kp',rateCls(item.kp_rating),item.kp_rating.toFixed(1),'Кинопоиск'):'') +
      (item.imdb_rating>0&&item.imdb_rating<=10?rateChip('imdb',rateCls(item.imdb_rating),item.imdb_rating.toFixed(1),'IMDb'):'') +
      (showShiki?rateChip('shikimori',rateCls(shiki),shiki.toFixed(1),'Shikimori'):'') +
      (showRating?`<span class="rate ${rateCls(rating)}" title="AnimeOn${ratingCount?' · '+esc(ratingCount.toLocaleString('ru-RU'))+' оценок':''}"><small>AnimeOn</small><b>${rating.toFixed(1)}</b></span>`:'');
    const title = mobileDetailHeader(item,{type:TYPES[item.type] || 'Аниме',original:item.origin_name,meta:[item.year,duration ? `${duration} мин` : '',episodes.length ? `${episodes.length} сер.` : ''],rates,genres:aoMobileGenreChips(genres)});
    const actions = `<div class="da ao-mobile-play">${episodes.length?`<button class="btn primary" data-ao-play="${first}">${mobileDetailActionLabel(history?'Продолжить':'Смотреть','Серия '+first)}</button>`:''}<button class="ib ao-favorite ${isFav(item.id)?'on':''}" data-ao-favorite aria-label="${isFav(item.id)?'Убрать из избранного':'Добавить в избранное'}" aria-pressed="${isFav(item.id)}">${ico('heart')}</button></div>`;
    pg.innerHTML = `${backBtn()}<div class="ao-mobile-detail ao-detail-unified">${title}${actions}${mobileDetailProviderBar(true,reserve.size > 0)}<div class="dtabs ao-detail-tabs" role="tablist">${tabs.map(([id,label])=>`<button class="chip" role="tab" data-ao-tab="${id}">${label}</button>`).join('')}</div><div class="dpanel ao-detail-panels"><section data-ao-panel="about"><p class="desc ao-mobile-description ${description.length>220?'cl':''}" data-ao-description>${esc(description)}</p>${description.length>220?'<button class="more" data-ao-description-toggle aria-expanded="false">Читать полностью</button>':''}${studios.length?`<div class="facts"><b>Студия</b><span>${esc(studios.join(', '))}</span></div>`:''}</section><section data-ao-panel="eps" hidden>${episodes.length?`<div class="ao-episodes-title">Серии · ${episodes.length}</div><div class="ao-episode-grid">${episodes.slice(0,12).map(episodeCard).join('')}</div>${episodes.length>12?`<button class="ao-episodes-more" data-ao-expand aria-expanded="false">Все серии · ${episodes.length} <span>↓</span></button>`:''}`:'<div class="ao-mobile-notice">Серии AnimeOn пока недоступны.</div>'}</section><section data-ao-panel="trailer" hidden>${trailer?'<button class="ao-trailer-button" data-ao-trailer>▶ Трейлер · YouTube ↗</button>':''}</section><section data-ao-panel="characters" hidden><button class="ao-character-open" data-ao-characters>Персонажи <span>›</span></button></section><section data-ao-panel="franchise" hidden>${parts}</section><section data-ao-panel="more" hidden><section class="ao-recs" hidden></section><p class="ao-more-empty" >Подбираем похожее…</p></section></div></div>`;
    mobileDetailDock(pg,item.name);
    $('[data-ao-panel=more]', pg).insertAdjacentHTML('beforebegin', '<section data-ao-panel="shots" hidden></section>');
    const selectAoTab=id=>{
      $$('[data-ao-tab]',pg).forEach(b=>{const on=b.dataset.aoTab===id;b.classList.toggle('on',on);b.setAttribute('aria-selected',String(on));});
      revealMobileChoice($('.ao-detail-tabs .on',pg));
      $$('[data-ao-panel]',pg).forEach(p=>p.hidden=p.dataset.aoPanel!==id);
      if (id === 'shots') {
        const panel = $('[data-ao-panel=shots]', pg);
        if (!panel.firstElementChild) mobileRenderFrames(panel, frames);
      }
    };
    aoMobileBindGenreChips(pg);
    mobileDetailSetCover(pg,covers);
    selectAoTab(history&&episodes.length?'eps':'about');
    if(!episodes.length)$('[data-ao-panel="about"]',pg).insertAdjacentHTML('afterbegin','<div class="ao-mobile-notice">Серии AnimeOn пока недоступны.</div>');
    (async () => {
      const detail = await aoMobileTmdbArtwork(item,raw,() => alivePg(pg));
      if (!detail || !alivePg(pg)) return;
      const rest = (detail.images?.backdrops || []).slice().sort((a,b) => (b.vote_average || 0) - (a.vote_average || 0)).slice(0,2);
      const backgrounds = [detail.backdrop_path,...rest.map(x => x.file_path)].map(mobileDetailTmdbCover);
      mobileDetailSetCover(pg,[...backgrounds,...covers]);
      if (!frames.length) {
        aoMobileTmdbFrames(item,raw,detail).then(results => {
          if (!results.length || !alivePg(pg)) return;
          frames = results;
          $('[data-ao-tab=more]', pg).insertAdjacentHTML('beforebegin','<button type="button" class="chip" role="tab" data-ao-tab="shots" aria-selected="false">Кадры</button>');
        }).catch(() => {});
      }
      const logos = detail.images?.logos || [], logo = logos.find(x => x.iso_639_1 === 'ru') || logos.find(x => x.iso_639_1 === 'en') || logos[0];
      if (!logo?.file_path) return;
      const img = new Image(); img.className = 'logo-img'; img.alt = item.name;
      img.onload = () => { if (alivePg(pg)) mobileDetailSetLogo(pg,img,logo.iso_639_1,true); };
      img.src = TMI(logo.file_path,'w500');
    })().catch(() => {});
    pg.querySelector('.ao-detail-tabs').addEventListener('click',e=>{const b=e.target.closest('[data-ao-tab]');if(!b)return;if(b.dataset.aoTab==='characters'){openAoMobileCharacters(String(raw.shikimori_id),item.name);return;}selectAoTab(b.dataset.aoTab);});
    aoMobileRecommendations(raw,partIds,()=>alivePg(pg)).then(items=>{if(!alivePg(pg))return;const empty=$('.ao-more-empty',pg);if(!items.length){if(empty)empty.textContent='Похожих аниме пока нет.';return;}if(empty)empty.hidden=true;const host=$('.ao-recs',pg);if(!host)return;host.hidden=false;host.innerHTML=`<h2>Похожее · Shikimori</h2><div class="row ao-recommendations-row">${items.map(aoMobileCard).join('')}</div>`;}).catch(()=>{});
    pg._refreshAo=()=>{
      const h=S.history.find(x=>String(x.id)===String(item.id)),n=Number(h?.episode),current=episodes.includes(n)?n:episodes[0],play=$('[data-ao-play]',pg);
      if(play&&current){play.dataset.aoPlay=String(current);play.innerHTML=mobileDetailActionLabel(h&&!aoMobileWasReserve(h)?'Продолжить':'Смотреть','Серия '+current);}
      $$('[data-ao-episode]',pg).forEach(b=>{
        const ep=b.dataset.aoEpisode,art=$('.ao-episode-art',b);
        if (!art.dataset.episodeArtwork) mobileEpisodeArtwork(art,aoMobileEpisodeStills(stills[ep]),item.poster);
        const sourceId=String(h?.episode)===ep?(h?.source==='vk'?h.vkId:h?.source==='rutube'?h.rutubeId:''):'',sourceProgress=sourceId?resumeInfo(mobileSourceProgressKey(h.source,sourceId,item.id,'1',ep)):null,pct=String(h?.episode)===ep&&(h?.source==='vk'||h?.source==='rutube')?(sourceProgress?Math.min(100,Math.round(sourceProgress.t/sourceProgress.d*100)):0):mobileEpisodeProgressPct(item.id,'1',ep),done=isDone(item.id,'1',ep);
        b.classList.toggle('ao-watched',done);let progress=b.querySelector('.ao-episode-progress');
        if(pct){if(!progress){progress=document.createElement('span');progress.className='ao-episode-progress';art.appendChild(progress);}progress.style.width=pct+'%';}else progress?.remove();
      });
    };
    pg._refreshAo();
    const currentEpisode = () => Number($('[data-ao-play]',pg)?.dataset.aoPlay) || episodes[0] || null;
    const historyFor = n => S.history.find(h=>String(h.id)===String(item.id)&&Number(h.episode)===n);
    const primaryVoices = n => Array.isArray(voices[n]) ? voices[n] : [];
    const resumeSourceId = h => h?.source==='vk' ? h.vkId : h?.source==='rutube' ? h.rutubeId : '';
    const playPrimary = (n,voice) => playItem(item,nativeSeasons,'1',n,{voice,origin:pg});
    const pickEpisode = (n, reserveOnly = false) => {
      const list = reserveOnly ? [] : primaryVoices(n), alternatives = reserve.get(String(n)) || [];
      const h = reserveOnly ? null : historyFor(n), sourceId = resumeSourceId(h);
      const primary = list.length ? `<p class="sub">AnimeOn 2.0</p><div class="ao-genre-list">${list.map((v,i)=>`<button class="chip" data-ao-voice="${i}">${esc(v)}</button>`).join('')}</div>` : '';
      const other = alternatives.length ? `<p class="sub">Резервный плеер · Kodik</p><div class="ao-genre-list">${alternatives.map(({voice},i)=>`<button class="chip" data-ao-reserve-voice="${i}">${esc(voice)}</button>`).join('')}</div>` : '';
      const sheet = openSheet(`<h3>Серия ${n}</h3>${sourceId?`<button class="btn primary ao-resume-source" data-ao-resume-source>Продолжить · ${h.source==='vk'?'VK Видео':'Rutube'}</button>`:''}${primary}${other}${!list.length&&!alternatives.length?'<p class="sub">Нет доступных озвучек.</p>':''}`);
      $$('[data-ao-voice]',sheet).forEach(b=>b.onclick=()=>{closeSheet();playPrimary(n,list[Number(b.dataset.aoVoice)]);});
      $$('[data-ao-reserve-voice]',sheet).forEach(b=>b.onclick=()=>{closeSheet();aoMobileStartReserve(item,n,alternatives[Number(b.dataset.aoReserveVoice)],reserve);});
      $('[data-ao-resume-source]',sheet)?.addEventListener('click',()=>{closeSheet();playMobileSource(h.source,item,'1',n,{id:sourceId,title:item.name});});
    };
    const showReserve = () => {
      const current = currentEpisode(), n = reserve.has(String(current)) ? current : episodes.find(ep=>reserve.has(String(ep)));
      if (n) pickEpisode(n,true);
    };
    $('[data-ao-reserve]',pg)?.addEventListener('click',showReserve);
    $$('.ao-source-bar [data-ao-source]',pg).forEach(b=>b.onclick=()=>{const current=currentEpisode();openMobileSource(b.dataset.aoSource,item,current?'1':null,current,seasons);});
    pg.addEventListener('click', e => {
      const desc=e.target.closest('[data-ao-description-toggle]');
      if(desc){const p=$('[data-ao-description]',pg),expanded=p.classList.toggle('expanded');desc.setAttribute('aria-expanded',String(expanded));desc.textContent=expanded?'Свернуть описание':'Читать полностью';return;}
      if(e.target.closest('[data-ao-trailer]')){openTrailer({src:'YouTube',id:trailer});return;}
      if(e.target.closest('[data-ao-characters]')){openAoMobileCharacters(String(raw.shikimori_id),item.name);return;}
      const expand=e.target.closest('[data-ao-expand]');
      if(expand){allEpisodes=!allEpisodes;expand.setAttribute('aria-expanded',String(allEpisodes));$('.ao-episode-grid',pg).innerHTML=(allEpisodes?episodes:episodes.slice(0,12)).map(episodeCard).join('');expand.innerHTML=allEpisodes?'Свернуть серии <span>↑</span>':'Все серии · '+episodes.length+' <span>↓</span>';pg._refreshAo?.();if(!allEpisodes)$('.ao-episodes-title',pg)?.scrollIntoView({block:'start'});return;}
      const related=e.target.closest('.ao-franchise-row [data-ao-slug],.ao-recommendations-row [data-ao-slug]');
      if(related){openAoMobileDetails(related.dataset.aoSlug);return;}
      const fav=e.target.closest('[data-ao-favorite]');
      if(fav){const on=toggleFav(item);fav.classList.toggle('on',on);fav.setAttribute('aria-pressed',String(on));fav.setAttribute('aria-label',on?'Убрать из избранного':'Добавить в избранное');return;}
      const play=e.target.closest('[data-ao-play]');
      if (play) {
        const n=currentEpisode(), h=historyFor(n), sourceId=resumeSourceId(h), alternatives=reserve.get(String(n)) || [];
        const lastReserve=aoMobileWasReserve(h)&&alternatives.find(choice=>choice.voice===h.voice&&(!h.reserveId||choice.id===h.reserveId));
        if (sourceId) playMobileSource(h.source,item,'1',n,{id:sourceId,title:item.name});
        else if (h?.source==='vk'||h?.source==='rutube') openMobileSource(h.source,item,'1',n,seasons);
        else if (lastReserve) aoMobileStartReserve(item,n,lastReserve,reserve);
        else if (primaryVoices(n).length) playPrimary(n);
        else pickEpisode(n,true);
        return;
      }
      const episode=e.target.closest('[data-ao-episode]');
      if (episode) pickEpisode(Number(episode.dataset.aoEpisode));
    });
    if(opts.chooseReserve)showReserve();
    if(opts.autoplay)$('[data-ao-play]',pg)?.click();
  } catch {
    if (alivePg(pg)) { pg.innerHTML = backBtn() + '<div class="empty" style="padding-top:35vh"><h3>Не удалось открыть аниме</h3><p>Проверьте подключение и попробуйте ещё раз.</p><button class="btn" data-ao-details-retry>Повторить</button></div>'; pg.querySelector('[data-ao-details-retry]').onclick = () => openAoMobileDetails(slug, opts, pg); }
  }
}

const aoShikiCache=new Map();
async function aoShikiGet(path){const old=aoShikiCache.get(path);if(old&&Date.now()-old.at<3600000)return old.value;const r=await fetch(tvPx('https://shikimori.io/api/'+path,'Luma/1.0','',true),{signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('SHIKIMORI');const value=await r.json();aoShikiCache.set(path,{at:Date.now(),value});return value;}
function aoShikiImage(path){if(!path)return '';try{const u=new URL(String(path),'https://shikimori.io');return u.protocol==='https:'&&u.hostname==='shikimori.io'&&!/\/assets\/globals\/missing_/i.test(u.pathname)?u.href:'';}catch{return '';}}
async function openAoMobileCharacters(id,title,existingPg=null){if(!/^\d{1,9}$/.test(String(id)))return;const pg=existingPg||pushPage();pg.innerHTML=aoCatalogBar('Персонажи')+'<div class="spin"></div>';let items;try{const data=await aoShikiGet('animes/'+id+'/roles');if(!Array.isArray(data))throw Error('FORMAT');const seen=new Set();items=data.filter(x=>x?.character?.id&&/^\d{1,9}$/.test(String(x.character.id))).map(x=>({id:String(x.character.id),name:String(x.character.russian||x.character.name||'Персонаж').slice(0,120),image:aoShikiImage(x.character.image?.preview),role:Array.isArray(x.roles)&&x.roles.includes('Main')?'Главный персонаж':'Персонаж'})).filter(x=>{if(seen.has(x.id))return false;seen.add(x.id);return true;});}catch{if(alivePg(pg)){pg.innerHTML=aoCatalogBar('Персонажи')+'<div class="empty"><h3>Не удалось загрузить персонажей</h3><p>Проверьте подключение и попробуйте ещё раз.</p><button class="btn" data-character-retry>Повторить</button></div>';pg.querySelector('[data-character-retry]').onclick=()=>openAoMobileCharacters(id,title,pg);}return;}if(!alivePg(pg))return;
  pg.innerHTML=`${aoCatalogBar('Персонажи')}<div class="ao-catalog-tools">${title ? `<p class="ao-catalog-meta">${esc(title)}</p>` : ''}<label class="ao-mobile-search"><input type="search" data-character-search placeholder="Найти персонажа" autocomplete="off" aria-label="Поиск персонажа"></label></div><p class="ao-character-count" data-character-count hidden></p><div class="ao-character-grid"></div><div class="ao-genre-more" data-character-more></div>`;const grid=$('.ao-character-grid',pg),more=$('[data-character-more]',pg),input=$('[data-character-search]',pg),count=$('[data-character-count]',pg);let shown=0,observer,timer=0,filtered=items;const append=()=>{if(!alivePg(pg)||shown>=filtered.length)return;const base=shown,part=filtered.slice(shown,shown+36);shown+=part.length;grid.insertAdjacentHTML('beforeend',part.map((x,i)=>`<button class="ao-character-card" data-ao-character="${base+i}"><span class="ao-character-art"><span>Нет изображения</span>${x.image?`<img loading="lazy" src="${esc(tvPx(x.image))}" alt="" onload="this.parentElement.classList.add('has-image')" onerror="this.remove()">`:''}</span><b>${esc(x.name)}</b><small>${esc(x.role)}</small></button>`).join(''));if(shown>=filtered.length)observer?.disconnect();};observer=new IntersectionObserver(entries=>{if(entries[0].isIntersecting)append();},{root:pg,rootMargin:'400px'});const paint=()=>{observer.disconnect();shown=0;grid.innerHTML='';if(filtered.length){observer.observe(more);append();}else grid.innerHTML='<div class="empty">Персонажей не найдено.</div>';};input.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{const q=input.value.trim().toLocaleLowerCase('ru-RU');filtered=q?items.filter(x=>x.name.toLocaleLowerCase('ru-RU').includes(q)):items;count.hidden=!q;count.textContent=q?'Найдено: '+filtered.length:'';paint();},200);};paint();grid.onclick=e=>{const b=e.target.closest('[data-ao-character]'),x=b&&filtered[Number(b.dataset.aoCharacter)];if(x)openAoMobileCharacter(x);};pg._onClose=()=>{clearTimeout(timer);observer?.disconnect();};}
async function openAoMobileCharacter(x){const sheet=openSheet(`<div class="ao-character-sheet"><div class="ao-character-sheet-art"><span>Нет изображения</span>${x.image?`<img src="${esc(tvPx(x.image))}" alt="" onerror="this.remove()">`:""}</div><div class="ao-character-sheet-info"><h3>${esc(x.name)}</h3><p class="sub">Описание загружается…</p><div class="ao-character-description" data-character-description></div><p class="sub">Описание может содержать спойлеры.</p></div></div><button class="btn" data-character-close>Закрыть</button>`);$('[data-character-close]',sheet).onclick=closeSheet;const hint=$('.sub',sheet),host=$('[data-character-description]',sheet);const load=async()=>{hint.textContent='Описание загружается…';try{const d=await aoShikiGet('characters/'+x.id);if(sheetEl!==sheet||!host.isConnected)return;const original=aoShikiImage(d.image?.original);if(original){const art=sheet.querySelector('.ao-character-sheet-art');let image=art.querySelector('img');if(!image){image=document.createElement('img');image.alt='';image.onerror=()=>image.remove();art.appendChild(image)}image.src=tvPx(original)}const doc=new DOMParser().parseFromString(String(d.description_html||d.description||'').slice(0,30000),'text/html');doc.querySelectorAll('.b-spoiler_block,.b-spoiler,script,style').forEach(el=>el.remove());doc.querySelectorAll('br').forEach(el=>el.replaceWith('\n'));host.textContent=(doc.body.textContent||'').trim()||'Описание пока недоступно.';hint.remove();}catch{if(sheetEl===sheet&&host.isConnected){hint.textContent='Не удалось загрузить описание. ';const retry=document.createElement('button');retry.className='mobile-search-retry';retry.textContent='Повторить';retry.onclick=load;hint.appendChild(retry);}}};await load();}
