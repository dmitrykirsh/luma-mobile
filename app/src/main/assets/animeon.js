'use strict';
/* Данные AnimeOn. Интерфейс и плеер подключаются отдельными этапами. */
const AO_MOBILE_HOSTS = ['https://api.animeon.cloud', 'https://api.animeon.co'];
const aoMobileCache = new Map();
let aoMobileHost = AO_MOBILE_HOSTS[0];
function aoMobileImage(path) {
  if (typeof path !== 'string') return '';
  const url=path.startsWith('//')?'https:'+path:path.startsWith('/')?aoMobileHost+path:path;
  try { return new URL(url).protocol==='https:'?url:''; } catch { return ''; }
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
async function aoMobileCatalog({page = 1, limit = 24, sort = 'popular', status = '', genre = ''} = {}) {
  const params = new URLSearchParams({page: String(Math.max(1, page)), limit: String(Math.min(48, Math.max(8, limit))), sort: ['popular', 'rating', 'year'].includes(sort) ? sort : 'popular'});
  if (sort === 'rating') params.set('order', 'desc');
  if (status) params.set('status', status);
  if (genre) params.set('genre', genre);
  const data = await aoMobileGet('/api/anime?' + params);
  return {items: (data.items || []).filter(x => x?.anime_url).map(aoMobileCompact), total: Number(data.total_count) || 0};
}
async function aoMobileDetails(slug) {
  if (!/^[a-z0-9_-]{1,200}$/i.test(String(slug))) throw new Error('Некорректный адрес аниме');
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
  body.addEventListener('click', e => { const feed=e.target.closest('[data-ao-feed]');if(feed){openAoMobileGenreResults([],{title:feed.dataset.aoFeed==='ongoing'?'Онгоинги':'Высокий рейтинг',status:feed.dataset.aoFeed==='ongoing'?'ongoing':'',sort:feed.dataset.aoFeed==='rating'?'rating':'popular'});return;}const b = e.target.closest('[data-ao-slug]'); if (b) openAoMobileDetails(b.dataset.aoSlug); });
  results.addEventListener('click', e => {const b=e.target.closest('[data-ao-slug]');if(b){input.blur();openAoMobileDetails(b.dataset.aoSlug);}});
  let searchTimer=0, searchSeq=0;
  input.addEventListener('input',()=>{clearTimeout(searchTimer);const q=input.value.trim(),seq=++searchSeq;if(q.length<2){results.hidden=true;body.hidden=false;return;}results.hidden=false;body.hidden=true;results.innerHTML='<div class="spin"></div>';searchTimer=setTimeout(async()=>{if(!active())return;try{const items=await aoMobileSearch(q);if(!active()||seq!==searchSeq)return;results.innerHTML=items.length?`<div class="grid ao-collection-grid">${items.map(aoMobileCard).join('')}</div>`:'<div class="empty"><h3>Ничего не найдено</h3><p>Попробуйте другое название.</p></div>';}catch{if(active()&&seq===searchSeq)results.innerHTML='<div class="empty"><h3>Поиск недоступен</h3><p>Попробуйте ещё раз.</p></div>'; }},350);});
  if (!inline) pg._onClose = () => {clearTimeout(searchTimer);searchSeq++;};
  const load=async()=>{body.innerHTML='<div class="spin"></div>';try {
    const [ongoing, rating] = await Promise.all([aoMobileCatalog({status:'ongoing'}), aoMobileCatalog({sort:'rating'})]);
    if (!active()) return;
    body.innerHTML = [[ 'Онгоинги', ongoing.items, 'ongoing' ], [ 'Высокий рейтинг', rating.items, 'rating' ]].map(([title, items, feed]) => { const ready = items.filter(mobileReleasedPoster); return ready.length ? `<section class="sec"><h2>${esc(title)}<button class="ao-feed-more" data-ao-feed="${feed}">Все ›</button></h2><div class="row">${ready.map(aoMobileCard).join('')}</div></section>` : ''; }).join('') || '<div class="empty"><h3>Пока нет данных</h3><p>Попробуйте открыть раздел позже.</p></div>';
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
  const load=async()=>{if(busy||done||blocked||!alivePg(pg))return;busy=true;let advanced=false;try{const result=await aoMobileCatalog({page,genre:genres.join(','),status:options.status||'',sort:options.sort||'popular'});if(!alivePg(pg))return;const fresh=result.items.filter(item=>{const id=String(item.id);if(seen.has(id))return false;seen.add(id);return true;});if(result.items.length){page++;advanced=true;}if(fresh.length){emptyRuns=0;grid.insertAdjacentHTML('beforeend',fresh.map(aoMobileCard).join(''));}else if(result.items.length)emptyRuns++;done=!result.items.length||(result.total>0&&(page-1)*24>=result.total);blocked=!done&&emptyRuns>=3;more.innerHTML=done?(grid.children.length?'':'<p class="sub">Ничего не найдено.</p>'):blocked?'<button class="btn" data-ao-retry>Искать дальше</button>':'<div class="spin"></div>';if(blocked)more.querySelector('button').onclick=()=>{blocked=false;emptyRuns=0;load();};if(done)observer?.disconnect();}catch{if(alivePg(pg)){blocked=true;more.innerHTML='<button class="btn" data-ao-retry>Повторить загрузку</button>';more.querySelector('button').onclick=()=>{blocked=false;load();};}}finally{busy=false;if(advanced&&!done&&!blocked&&alivePg(pg))requestAnimationFrame(()=>{if(alivePg(pg)&&more.getBoundingClientRect().top<pg.getBoundingClientRect().bottom+400)load();});}};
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
async function aoMobileTmdbMatch(item,stillActive=()=>true){
  const kind=Number(item.type)===6?'movie':'tv',year=Number(item.year)||0,queries=[...new Set([item.name,item.origin_name,...(Array.isArray(item._aoAliases)?item._aoAliases:[])].map(aoMobileBaseTitle).filter(Boolean))],names=queries.map(aoMobileMatchName),candidates=new Map();
  for(const q of queries){if(!stillActive())return null;const params={query:q};if(year)params[kind==='tv'?'first_air_date_year':'year']=year;let j=await tmdb('/search/'+kind,params);if(kind==='tv'&&year){delete params.first_air_date_year;const more=await tmdb('/search/'+kind,params);j={results:[...(j.results||[]),...(more.results||[])]};}for(const x of j.results||[]){if(Array.isArray(x.genre_ids)&&!x.genre_ids.includes(16))continue;const actual=[x.name,x.title,x.original_name,x.original_title].map(aoMobileMatchName).filter(Boolean),y=Number(String(x.first_air_date||x.release_date||'').slice(0,4))||0;if(names.some(n=>actual.includes(n))&&(!year||kind==='tv'||y===year))candidates.set(String(x.id),{x,y});}}
  const ranked=[...candidates.values()].sort((a,b)=>Math.abs((a.y||0)-year)-Math.abs((b.y||0)-year));if(!ranked.length)return null;if(ranked.length>1&&(!year||!ranked[0].y||Math.abs(ranked[0].y-year)===Math.abs(ranked[1].y-year)))return null;return {kind,id:ranked[0].x.id};
}
async function aoMobileRecommendations(item,excluded=[],stillActive=()=>true){
  const match=await aoMobileTmdbMatch(item,stillActive);if(!match)return [];const {kind,id}=match;
  const detail=await tmdb('/'+kind+'/'+id,{append_to_response:'recommendations'}),list=(detail.recommendations?.results||[]).slice(0,16),results=new Array(list.length);let next=0;
  await Promise.all(Array.from({length:Math.min(4,list.length)},async()=>{while(next<list.length&&stillActive()){const i=next++,x=list[i],wanted=[x.name,x.title,x.original_name,x.original_title].map(aoMobileMatchName).filter(Boolean),y=Number(String(x.first_air_date||x.release_date||'').slice(0,4))||0;for(const q of [...new Set([x.name||x.title,x.original_name||x.original_title].filter(Boolean))]){try{const matches=await aoMobileSearch(q),valid=matches.filter(v=>{const actual=[v.name,v.origin_name].map(aoMobileMatchName).filter(Boolean);return Number(v.type)===(kind==='movie'?6:7)&&wanted.some(n=>actual.includes(n))&&(!y||(v.year&&Math.abs(v.year-y)<=1));}),unique=new Map(valid.map(v=>[String(v.id),v]));if(unique.size===1){results[i]=unique.values().next().value;break;}}catch{}}}}));
  const used=new Set([String(item.id),...excluded.map(String)]);return results.filter(x=>{if(!x||used.has(String(x.id)))return false;used.add(String(x.id));return true;}).slice(0,10);
}

function aoMobileFranchiseGroups(franchise) {
  const current = String(franchise?.current_id || '');
  const providerNodes = Array.isArray(franchise?.nodes) ? franchise.nodes : [];
  const links = Array.isArray(franchise?.links) ? franchise.links : [];
  const nodes = new Map(providerNodes.filter(x => x?.id != null).map(x => [String(x.id),x]));
  const byDate = (a,b) => (Number(a.date) || Infinity) - (Number(b.date) || Infinity) || (Number(a.year) || Infinity) - (Number(b.year) || Infinity);
  const edges = [];
  for (const link of links.filter(Boolean)) {
    let from = String(link.source_id), to = String(link.target_id);
    if (link.relation === 'prequel') [from,to] = [to,from];
    else if (link.relation !== 'sequel') continue;
    if (from !== to && nodes.has(from) && nodes.has(to)) edges.push([from,to]);
  }
  const connected = nodes.has(current) ? new Set([current]) : new Set();
  for (let changed = true; changed;) {
    const before = connected.size;
    for (const [from,to] of edges) if (connected.has(from) || connected.has(to)) { connected.add(from); connected.add(to); }
    changed = connected.size > before;
  }
  const remaining = [...connected].sort((a,b) => byDate(nodes.get(a),nodes.get(b))), ordered = [];
  while (remaining.length) {
    const next = remaining.findIndex(id => !edges.some(([from,to]) => to === id && remaining.includes(from)));
    if (next < 0) { ordered.length = 0; break; }
    ordered.push(nodes.get(remaining.splice(next,1)[0]));
  }
  if (ordered.length < 2) ordered.length = 0;
  const known = new Set(ordered.map(x => String(x.id)));
  return {ordered,other:[...nodes.values()].filter(x => String(x.id) !== current && !known.has(String(x.id))).sort(byDate)};
}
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
    const genres = Array.isArray(raw.genres) ? raw.genres : Array.isArray(md.anime_genres) ? md.anime_genres : [];
    const hosted=raw.self_hosted||{}, voices=hosted.translations||{};
    const rating=Number(raw.animeon_rating?.average),ratingCount=Number(raw.animeon_rating?.count)||0,shiki=Number(md.shikimori_rating),studios=(Array.isArray(md.anime_studios)?md.anime_studios:[]).filter(x=>typeof x==='string'&&x.trim()).slice(0,2),duration=Number(md.duration)||0,trailer=/^[\w-]{11}$/.test(String(raw.trailer_id||''))?String(raw.trailer_id):'';

    const episodes=[...new Set((Array.isArray(hosted.episodes)?hosted.episodes:[]).map(Number).filter(n=>Number.isInteger(n)&&n>0))].sort((a,b)=>a-b);
    const groups = aoMobileFranchiseGroups(raw.franchise);
    const relatedItem = x => ({id:'ao:'+x.slug,name:x.name || '',poster:aoMobileImage(x.poster_url || x.image_url || ''),year:Number(x.year) || 0,type:/^(movie|music)$/i.test(x.kind_key || x.kind || '') ? 6 : 7});
    const available = x => x.anime_link && x.slug;
    const franchise = [...groups.ordered,...groups.other].filter(available).map(relatedItem);
    const franchiseCards = (nodes,numbered = false) => nodes.map((x,i) => {
      const linked = available(x), it = relatedItem(x), current = String(x.id) === String(raw.franchise?.current_id);
      return `<div><small>${[numbered ? String(i+1) : '',current ? 'Вы здесь' : ''].filter(Boolean).join(' · ')}</small>${linked ? aoMobileCard(it) : `<div class="card"><div class="pos">${poster(it)}</div><b>${esc(it.name)}</b><span class="m">Недоступно в AnimeOn</span></div>`}</div>`;
    }).join('');
    const parts = (groups.ordered.length ? `<h2>Порядок просмотра</h2><div class="row mobile-film-order ao-franchise-row">${franchiseCards(groups.ordered,true)}</div>` : '') + (groups.other.length ? `<h2>Другие части</h2><div class="row mobile-film-order ao-franchise-row">${franchiseCards(groups.other)}</div>` : '');
    const history=S.history.find(h=>String(h.id)===String(item.id)), last=Number(history?.episode), first=episodes.includes(last)?last:episodes[0];
    item._ao={animeId:String(raw.id||''),translations:voices};
    const seasons=[{season:'1',episodes}];
    const stills=raw.episode_screenshots||{};
    const covers = [raw.backdrop_url,raw.backdrop,raw.background,md.backdrop_url,md.backdrop,...Object.values(stills).filter(Array.isArray).flat().slice(0,2)].filter(x => typeof x === 'string' && x).map(aoMobileImage);
    let allEpisodes=false;const episodeCard=n=>{const images=Array.isArray(stills[String(n)])?stills[String(n)]:[],image=images.map(aoMobileImage).find(Boolean)||'';return `<button class="ao-episode" data-ao-episode="${n}"><span class="ao-episode-art">${image?`<img src="${esc(image)}" loading="lazy" alt="" onerror="this.remove()">`:''}<span class="ao-episode-play">▶</span></span><span class="ao-episode-copy"><b>Серия ${n}</b><small>Озвучек: ${(voices[String(n)]||[]).length}</small></span></button>`;};
    const showRating=rating>0&&rating<=10, showShiki=shiki>0&&shiki<=10;
    const tabs=[['about','Об аниме'],...(episodes.length?[['eps','Серии']]:[]),...(parts?[['franchise','Части']]:[]),...(trailer?[['trailer','Трейлер']]:[]),...(/^\d{1,9}$/.test(String(raw.shikimori_id||''))?[['characters','Персонажи']]:[]),['more','Похожее']];
    const rates = (item.kp_rating>0&&item.kp_rating<=10?rateChip('kp',rateCls(item.kp_rating),item.kp_rating.toFixed(1),'Кинопоиск'):'') +
      (item.imdb_rating>0&&item.imdb_rating<=10?rateChip('imdb',rateCls(item.imdb_rating),item.imdb_rating.toFixed(1),'IMDb'):'') +
      (showShiki?rateChip('shikimori',rateCls(shiki),shiki.toFixed(1),'Shikimori'):'') +
      (showRating?`<span class="rate ${rateCls(rating)}" title="AnimeOn${ratingCount?' · '+esc(ratingCount.toLocaleString('ru-RU'))+' оценок':''}"><small>AnimeOn</small><b>${rating.toFixed(1)}</b></span>`:'');
    const title = mobileDetailHeader(item,{type:TYPES[item.type] || 'Аниме',original:item.origin_name,meta:[item.year,duration ? `${duration} мин` : '',episodes.length ? `${episodes.length} сер.` : ''],rates,genres:genres.filter(x => typeof x === 'string').map(g => `<span class="gchip">${esc(g)}</span>`).join('')});
    const actions = `<div class="da ao-mobile-play">${episodes.length?`<button class="btn primary" data-ao-play="${first}">${mobileDetailActionLabel(history?'Продолжить':'Смотреть','Серия '+first)}</button>`:''}<button class="ib ao-favorite ${isFav(item.id)?'on':''}" data-ao-favorite aria-label="${isFav(item.id)?'Убрать из избранного':'Добавить в избранное'}" aria-pressed="${isFav(item.id)}">${ico('heart')}</button></div>`;
    pg.innerHTML = `${backBtn()}<div class="ao-mobile-detail ao-detail-unified">${title}${actions}${mobileDetailProviderBar(true)}<div class="dtabs ao-detail-tabs" role="tablist">${tabs.map(([id,label])=>`<button class="chip" role="tab" data-ao-tab="${id}">${label}</button>`).join('')}</div><div class="dpanel ao-detail-panels"><section data-ao-panel="about"><p class="desc ao-mobile-description ${description.length>220?'cl':''}" data-ao-description>${esc(description)}</p>${description.length>220?'<button class="more" data-ao-description-toggle aria-expanded="false">Читать полностью</button>':''}${studios.length?`<div class="facts"><b>Студия</b><span>${esc(studios.join(', '))}</span></div>`:''}</section><section data-ao-panel="eps" hidden>${episodes.length?`<div class="ao-episodes-title">Серии · ${episodes.length}</div><div class="ao-episode-grid">${episodes.slice(0,12).map(episodeCard).join('')}</div>${episodes.length>12?`<button class="ao-episodes-more" data-ao-expand aria-expanded="false">Все серии · ${episodes.length} <span>↓</span></button>`:''}`:'<div class="ao-mobile-notice">Серии AnimeOn пока недоступны.</div>'}</section><section data-ao-panel="trailer" hidden>${trailer?'<button class="ao-trailer-button" data-ao-trailer>▶ Трейлер · YouTube ↗</button>':''}</section><section data-ao-panel="characters" hidden><button class="ao-character-open" data-ao-characters>Персонажи <span>›</span></button></section><section data-ao-panel="franchise" hidden>${parts}</section><section data-ao-panel="more" hidden><section class="ao-recs" hidden></section><p class="ao-more-empty" >Подбираем похожее…</p></section></div></div>`;
    const selectAoTab=id=>{$$('[data-ao-tab]',pg).forEach(b=>{const on=b.dataset.aoTab===id;b.classList.toggle('on',on);b.setAttribute('aria-selected',String(on));});$$('[data-ao-panel]',pg).forEach(p=>p.hidden=p.dataset.aoPanel!==id);};
    mobileDetailSetCover(pg,covers);
    selectAoTab(history&&episodes.length?'eps':'about');
    if(!episodes.length)$('[data-ao-panel="about"]',pg).insertAdjacentHTML('afterbegin','<div class="ao-mobile-notice">Серии AnimeOn пока недоступны.</div>');
    (async () => {
      const match = await aoMobileTmdbMatch(item,() => alivePg(pg));
      if (!match || !alivePg(pg)) return;
      const detail = await tmdb('/' + match.kind + '/' + match.id,{append_to_response:'images',include_image_language:'ru,en,null'});
      if (!alivePg(pg) || Number(detail.id) !== Number(match.id)) return;
      const rest = (detail.images?.backdrops || []).slice().sort((a,b) => (b.vote_average || 0) - (a.vote_average || 0)).slice(0,2);
      const backgrounds = [detail.backdrop_path,...rest.map(x => x.file_path)].map(mobileDetailTmdbCover);
      mobileDetailSetCover(pg,[...backgrounds,...covers]);
      const logos = detail.images?.logos || [], logo = logos.find(x => x.iso_639_1 === 'ru') || logos.find(x => x.iso_639_1 === 'en') || logos[0];
      if (!logo?.file_path) return;
      const img = new Image(); img.className = 'logo-img'; img.alt = item.name;
      img.onload = () => { if (alivePg(pg)) mobileDetailSetLogo(pg,img,logo.iso_639_1); };
      img.src = TMI(logo.file_path,'w500');
    })().catch(() => {});
    pg.querySelector('.ao-detail-tabs').addEventListener('click',e=>{const b=e.target.closest('[data-ao-tab]');if(!b)return;if(b.dataset.aoTab==='characters'){openAoMobileCharacters(String(raw.shikimori_id),item.name);return;}selectAoTab(b.dataset.aoTab);});
    aoMobileRecommendations(item,franchise.map(x=>x.id),()=>alivePg(pg)).then(items=>{if(!alivePg(pg))return;const empty=$('.ao-more-empty',pg);if(!items.length){if(empty)empty.textContent='Похожих аниме пока нет.';return;}if(empty)empty.hidden=true;const host=$('.ao-recs',pg);if(!host)return;host.hidden=false;host.innerHTML=`<h2>Похожее · TMDB</h2><div class="row ao-recommendations-row">${items.map(aoMobileCard).join('')}</div>`;}).catch(()=>{});
    pg._refreshAo=()=>{const h=S.history.find(x=>String(x.id)===String(item.id)),n=Number(h?.episode),current=episodes.includes(n)?n:episodes[0],play=$('[data-ao-play]',pg);if(play&&current){play.dataset.aoPlay=String(current);play.innerHTML=mobileDetailActionLabel(h?'Продолжить':'Смотреть','Серия '+current);}$$('[data-ao-episode]',pg).forEach(b=>{const ep=b.dataset.aoEpisode,sourceId=String(h?.episode)===ep?(h?.source==='vk'?h.vkId:h?.source==='rutube'?h.rutubeId:''):'',sourceProgress=sourceId?resumeInfo(mobileSourceProgressKey(h.source,sourceId,item.id,'1',ep)):null,pct=String(h?.episode)===ep&&(h?.source==='vk'||h?.source==='rutube')?(sourceProgress?Math.min(100,Math.round(sourceProgress.t/sourceProgress.d*100)):0):mobileEpisodeProgressPct(item.id,'1',ep),done=isDone(item.id,'1',ep);b.classList.toggle('ao-watched',done);let progress=b.querySelector('.ao-episode-progress');if(pct){if(!progress){progress=document.createElement('span');progress.className='ao-episode-progress';b.querySelector('.ao-episode-art').appendChild(progress);}progress.style.width=pct+'%';}else progress?.remove();});};
    pg._refreshAo();
    $$('.ao-source-bar [data-ao-source]',pg).forEach(b=>b.onclick=()=>{const current=Number($('[data-ao-play]',pg)?.dataset.aoPlay)||episodes[0]||null;openMobileSource(b.dataset.aoSource,item,current?'1':null,current,seasons);});
    pg.addEventListener('click', e => {const desc=e.target.closest('[data-ao-description-toggle]');if(desc){const p=$('[data-ao-description]',pg),expanded=p.classList.toggle('expanded');desc.setAttribute('aria-expanded',String(expanded));desc.textContent=expanded?'Свернуть описание':'Читать полностью';return;}if(e.target.closest('[data-ao-trailer]')){openTrailer({src:'YouTube',id:trailer});return;}if(e.target.closest('[data-ao-characters]')){openAoMobileCharacters(String(raw.shikimori_id),item.name);return;}const expand=e.target.closest('[data-ao-expand]');if(expand){allEpisodes=!allEpisodes;expand.setAttribute('aria-expanded',String(allEpisodes));$('.ao-episode-grid',pg).innerHTML=(allEpisodes?episodes:episodes.slice(0,12)).map(episodeCard).join('');expand.innerHTML=allEpisodes?'Свернуть серии <span>↑</span>':'Все серии · '+episodes.length+' <span>↓</span>';pg._refreshAo?.();if(!allEpisodes)$('.ao-episodes-title',pg)?.scrollIntoView({block:'start'});return;}const related=e.target.closest('.ao-franchise-row [data-ao-slug],.ao-recommendations-row [data-ao-slug]');if(related){openAoMobileDetails(related.dataset.aoSlug);return;}const fav=e.target.closest('[data-ao-favorite]');if(fav){const on=toggleFav(item);fav.classList.toggle('on',on);fav.setAttribute('aria-pressed',String(on));fav.setAttribute('aria-label',on?'Убрать из избранного':'Добавить в избранное');return;}const play=e.target.closest('[data-ao-play]');if(play){const ep=Number(play.dataset.aoPlay),h=S.history.find(x=>String(x.id)===String(item.id)&&Number(x.episode)===ep),sourceId=h?.source==='vk'?h.vkId:h?.source==='rutube'?h.rutubeId:'';if(sourceId)playMobileSource(h.source,item,'1',ep,{id:sourceId,title:item.name});else if(h?.source==='vk'||h?.source==='rutube')openMobileSource(h.source,item,'1',ep,seasons);else playItem(item,seasons,'1',ep,{origin:pg});return;}const b=e.target.closest('[data-ao-episode]');if(!b)return;const n=Number(b.dataset.aoEpisode),list=Array.isArray(voices[String(n)])?voices[String(n)]:[],h=S.history.find(x=>String(x.id)===String(item.id)&&Number(x.episode)===n),sourceId=h?.source==='vk'?h.vkId:h?.source==='rutube'?h.rutubeId:'';const sheet=openSheet(`<h3>Серия ${n}</h3>${sourceId?`<button class="btn primary ao-resume-source" data-ao-resume-source>Продолжить · ${h.source==='vk'?'VK Видео':'Rutube'}</button>`:''}<p class="sub">Выберите озвучку AnimeOn.</p><div class="ao-genre-list">${list.map((v,i)=>`<button class="chip" data-ao-voice="${i}">${esc(v)}</button>`).join('')||'<p class="sub">Нет доступных озвучек.</p>'}</div>`);sheet.addEventListener('click',ev=>{if(ev.target.closest('[data-ao-resume-source]')){closeSheet();playMobileSource(h.source,item,'1',n,{id:sourceId,title:item.name});return;}const choice=ev.target.closest('[data-ao-voice]');if(!choice)return;const voice=list[Number(choice.dataset.aoVoice)];closeSheet();playItem(item,seasons,'1',n,{voice,origin:pg});});});
    if(opts.autoplay)$('[data-ao-play]',pg)?.click();
  } catch {
    if (alivePg(pg)) { pg.innerHTML = backBtn() + '<div class="empty" style="padding-top:35vh"><h3>Не удалось открыть аниме</h3><p>Проверьте подключение и попробуйте ещё раз.</p><button class="btn" data-ao-details-retry>Повторить</button></div>'; pg.querySelector('[data-ao-details-retry]').onclick = () => openAoMobileDetails(slug, opts, pg); }
  }
}

const aoShikiCache=new Map();
async function aoShikiGet(path){const old=aoShikiCache.get(path);if(old&&Date.now()-old.at<3600000)return old.value;const r=await fetch(tvPx('https://shikimori.io/api/'+path,'Luma/1.0','',true),{signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('SHIKIMORI');const value=await r.json();aoShikiCache.set(path,{at:Date.now(),value});return value;}
function aoShikiImage(path){if(!path)return '';try{const u=new URL(String(path),'https://shikimori.io');return u.protocol==='https:'&&u.hostname==='shikimori.io'&&!/\/assets\/globals\/missing_/i.test(u.pathname)?u.href:'';}catch{return '';}}
async function openAoMobileCharacters(id,title,existingPg=null){if(!/^\d{1,9}$/.test(String(id)))return;const pg=existingPg||pushPage();pg.innerHTML=aoCatalogBar('Персонажи')+'<div class="spin"></div>';let items;try{const data=await aoShikiGet('animes/'+id+'/roles');if(!Array.isArray(data))throw Error('FORMAT');const seen=new Set();items=data.filter(x=>x?.character?.id&&/^\d{1,9}$/.test(String(x.character.id))).map(x=>({id:String(x.character.id),name:String(x.character.russian||x.character.name||'Персонаж').slice(0,120),image:aoShikiImage(x.character.image?.preview),role:Array.isArray(x.roles)&&x.roles.includes('Main')?'Главный персонаж':'Персонаж'})).filter(x=>{if(seen.has(x.id))return false;seen.add(x.id);return true;});}catch{if(alivePg(pg)){pg.innerHTML=aoCatalogBar('Персонажи')+'<div class="empty"><h3>Не удалось загрузить персонажей</h3><p>Проверьте подключение и попробуйте ещё раз.</p><button class="btn" data-character-retry>Повторить</button></div>';pg.querySelector('[data-character-retry]').onclick=()=>openAoMobileCharacters(id,title,pg);}return;}if(!alivePg(pg))return;
  pg.innerHTML=`${aoCatalogBar('Персонажи')}<div class="ao-catalog-tools">${title ? `<p class="ao-catalog-meta">${esc(title)}</p>` : ''}<label class="ao-mobile-search"><input type="search" data-character-search placeholder="Найти персонажа" autocomplete="off" aria-label="Поиск персонажа"></label></div><p class="ao-character-count" data-character-count hidden></p><div class="ao-character-grid"></div><div class="ao-genre-more" data-character-more></div>`;const grid=$('.ao-character-grid',pg),more=$('[data-character-more]',pg),input=$('[data-character-search]',pg),count=$('[data-character-count]',pg);let shown=0,observer,timer=0,filtered=items;const append=()=>{if(!alivePg(pg)||shown>=filtered.length)return;const base=shown,part=filtered.slice(shown,shown+36);shown+=part.length;grid.insertAdjacentHTML('beforeend',part.map((x,i)=>`<button class="ao-character-card" data-ao-character="${base+i}"><span class="ao-character-art"><span>${esc([...(x.name||'?')][0])}</span>${x.image?`<img loading="lazy" src="${esc(tvPx(x.image))}" alt="" onload="this.parentElement.classList.add('has-image')" onerror="this.remove()">`:''}</span><b>${esc(x.name)}</b><small>${esc(x.role)}</small></button>`).join(''));if(shown>=filtered.length)observer?.disconnect();};observer=new IntersectionObserver(entries=>{if(entries[0].isIntersecting)append();},{root:pg,rootMargin:'400px'});const paint=()=>{observer.disconnect();shown=0;grid.innerHTML='';if(filtered.length){observer.observe(more);append();}else grid.innerHTML='<div class="empty">Персонажей не найдено.</div>';};input.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{const q=input.value.trim().toLocaleLowerCase('ru-RU');filtered=q?items.filter(x=>x.name.toLocaleLowerCase('ru-RU').includes(q)):items;count.hidden=!q;count.textContent=q?'Найдено: '+filtered.length:'';paint();},200);};paint();grid.onclick=e=>{const b=e.target.closest('[data-ao-character]'),x=b&&filtered[Number(b.dataset.aoCharacter)];if(x)openAoMobileCharacter(x);};pg._onClose=()=>{clearTimeout(timer);observer?.disconnect();};}
async function openAoMobileCharacter(x){const sheet=openSheet(`<h3>${esc(x.name)}</h3><p class="sub">Описание загружается…</p><div class="ao-character-description" data-character-description></div><p class="sub">Описание может содержать спойлеры.</p><button class="btn" data-character-close>Закрыть</button>`);$('[data-character-close]',sheet).onclick=closeSheet;const hint=$('.sub',sheet),host=$('[data-character-description]',sheet);const load=async()=>{hint.textContent='Описание загружается…';try{const d=await aoShikiGet('characters/'+x.id);if(sheetEl!==sheet||!host.isConnected)return;const doc=new DOMParser().parseFromString(String(d.description_html||d.description||'').slice(0,30000),'text/html');doc.querySelectorAll('.b-spoiler_block,.b-spoiler,script,style').forEach(el=>el.remove());doc.querySelectorAll('br').forEach(el=>el.replaceWith('\n'));host.textContent=(doc.body.textContent||'').trim()||'Описание пока недоступно.';hint.remove();}catch{if(sheetEl===sheet&&host.isConnected){hint.textContent='Не удалось загрузить описание. ';const retry=document.createElement('button');retry.className='mobile-search-retry';retry.textContent='Повторить';retry.onclick=load;hint.appendChild(retry);}}};await load();}
