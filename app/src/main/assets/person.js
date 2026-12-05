/* Страница человека: биография и фильмография из TMDB. */
'use strict';
const ROLE_RU = { actor: 'Актёр', director: 'Режиссёр', crew: 'Съёмочная группа', acting: 'Актёр', directing: 'Режиссёр', writing: 'Сценарист', production: 'Продюсер' };
const plural = (n, a, b, c) => { const m = n % 100, d = n % 10; return m > 10 && m < 20 ? c : d === 1 ? a : d > 1 && d < 5 ? b : c; };
function ageText(b, d) {
  if (!b) return '';
  const born = new Date(b), end = d ? new Date(d) : new Date();
  let y = end.getFullYear() - born.getFullYear();
  if (end < new Date(end.getFullYear(), born.getMonth(), born.getDate())) y--;
  return `${born.toLocaleDateString('ru', { day: 'numeric', month: 'long', year: 'numeric' })}${d ? '' : ' · ' + y + ' ' + plural(y, 'год', 'года', 'лет')}`;
}
const PN_NOISE = (x) => (x.genre_ids || []).some((g) => [10767, 10763, 10764].includes(g)) || /self|himself|herself|archive|uncredited/i.test(x.character || '');
const pnUniq = (arr) => { const m = new Map(); for (const x of arr) { const k = x.media_type + ':' + x.id; if (!m.has(k)) m.set(k, x); } return [...m.values()]; };
const pnByPop = (arr) => arr.sort((a, b) => (b.popularity || 0) - (a.popularity || 0));

async function personGet({ lift, tmdb: tid }) {
  let meta = null, tmdbId = Number(tid) || 0;
  if (lift) {
    const p = await api('/person/' + encodeURIComponent(lift), 3600000);
    if (!p || !p.id) throw new Error('NOT_FOUND');
    meta = { name: p.name, photo: p.photo_url || p.profile_url || '', photoTmdb: '', bio: p.biography || '', birthday: p.birthday || '', deathday: p.deathday || '', place: p.place_of_birth || '', roles: p.roles || [], counts: p.filmography && p.filmography.status === 'ready' ? { actor: p.filmography.actor || 0, director: p.filmography.director || 0 } : null };
    tmdbId = Number(p.external_ids && p.external_ids.tmdb) || 0;
  }
  let credits = null;
  if (tmHas() && tmdbId) {
    const d = await tmdb('/person/' + tmdbId,{append_to_response:'combined_credits'}).catch(error => { if (!meta) throw error; return null; });
    if (d) {
      if (!meta) meta = {name:d.name,photo:'',photoTmdb:'',bio:'',birthday:d.birthday || '',deathday:d.deathday || '',place:d.place_of_birth || '',roles:[d.known_for_department],counts:null};
      if (!meta.photo) meta.photoTmdb = d.profile_path || '';
      meta.bio ||= d.biography || '';
      const cc = d.combined_credits || {};
      credits = {
        actor:pnByPop(pnUniq((cc.cast || []).filter(x => !PN_NOISE(x)))).slice(0,160),
        director:pnByPop(pnUniq((cc.crew || []).filter(x => x.job === 'Director'))).slice(0,80)
      };
      if (!meta.bio) meta.bio = (await tmdb('/person/' + tmdbId,{language:'en-US'}).catch(() => null))?.biography || '';
    }
  }
  if (!meta) throw new Error('NOT_FOUND');
  return { person: meta, credits };
}


/* ---------- страница человека ---------- */
async function openPerson(r, existingPg = null) {
  const pg = existingPg || pushPage();
  pg.classList.add('mobile-person-page');
  pg.innerHTML = backBtn() + '<div class="spin" style="margin-top:40vh"></div>';
  let res;
  try { res = await personGet({lift:r.lift,tmdb:r.tmdb}); }
  catch { if (alivePg(pg)) { pg.innerHTML = backBtn() + '<div class="empty" style="padding-top:35vh"><h3>Не получилось открыть страницу</h3><button class="btn" data-person-retry>Повторить</button></div>'; $('[data-person-retry]',pg).onclick = () => openPerson(r,pg); } return; }
  if (!alivePg(pg)) return;
  const p = res.person, credits = res.credits;
  const photo = p.photo || (p.photoTmdb ? TMI(p.photoTmdb, 'w342') : '');
  const roles = [...new Set((p.roles || []).map((x) => ROLE_RU[String(x).toLowerCase()]).filter(Boolean))];
  const modes = [];
  if (credits) { if (credits.actor.length) modes.push(['actor', 'В ролях']); if (credits.director.length) modes.push(['director', 'Режиссура']); }
  const bio = (p.bio || '').trim();
  pg.innerHTML = backBtn() + `<header class="phead"><div class="pphoto">${photo ? `<img src="${esc(photo)}" alt="" onerror="this.remove()">` : ''}<span>${esc((p.name || '?')[0])}</span></div>
    <div class="pinfo">${roles.length ? `<div class="ty">${esc(roles.join(' · '))}</div>` : ''}<h1>${esc(p.name)}</h1>
    ${p.birthday || p.place ? `<div class="orig">${[p.birthday ? ageText(p.birthday,p.deathday) : '',p.place].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}</div>` : ''}</div></header>
    ${bio ? `<div class="desc cl" id="pbio">${esc(bio)}</div><button class="more" id="pmore" aria-expanded="false" hidden>Читать полностью</button>` : ''}<section id="pBody" aria-label="Фильмография"></section>`;
  const biography = $('#pbio',pg), expand = $('#pmore',pg);
  if (biography && expand) {
    const syncExpand = () => { expand.hidden = biography.classList.contains('cl') && biography.scrollHeight <= biography.clientHeight + 1; };
    syncExpand();
    expand.onclick = () => { const open = !biography.classList.toggle('cl'); expand.setAttribute('aria-expanded',String(open)); expand.textContent = open ? 'Свернуть' : 'Читать полностью'; };
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(syncExpand);
      observer.observe(biography);
      pg._onClose = () => observer.disconnect();
    }
    document.fonts?.ready.then(() => { if (alivePg(pg)) syncExpand(); });
  }
  const body = $('#pBody', pg);
  if (!credits) { body.innerHTML = '<div class="empty"><h3>Фильмография пока недоступна</h3><button class="btn" data-person-retry>Повторить</button></div>'; $('[data-person-retry]',body).onclick = () => openPerson(r,pg); return; }
  let mode = modes[0] ? modes[0][0] : 'actor', kind = 'all';
  body.innerHTML = `<h2 class="mobile-person-credits-title">Фильмография</h2><div id="pf" class="mobile-person-filters">${modes.length > 1 ? `<div class="mobile-person-filter-group" role="group" aria-label="Роль">${modes.map(([k,l]) => `<button class="chip ${k === mode ? 'on' : ''}" data-pmode="${k}" aria-pressed="${k === mode}">${l}</button>`).join('')}</div>` : ''}
    <div class="mobile-person-filter-group" role="group" aria-label="Тип работы">${[['all','Всё'],['film','Фильмы'],['tv','Сериалы']].map(([k,l]) => `<button class="chip ${k === kind ? 'on' : ''}" data-pkind="${k}" aria-pressed="${k === kind}">${l}</button>`).join('')}</div></div>
    <div class="grid" id="pGrid"></div>`;
  const grid = $('#pGrid',pg);
  const paint = () => {
    const list = credits[mode].filter(x => kind === 'all' || (kind === 'tv') === (x.media_type === 'tv'));
    grid.innerHTML = list.map(x => tmdbCard(x)).filter(Boolean).map(card).join('') || '<div class="empty" style="grid-column:1/-1"><h3>В этой категории пока ничего нет</h3></div>';
  };
  $('#pf', pg).onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.pmode) mode = b.dataset.pmode;
    else if (b.dataset.pkind) kind = b.dataset.pkind;
    for (const chip of $$('button',b.parentElement)) { chip.classList.toggle('on',chip === b); chip.setAttribute('aria-pressed',String(chip === b)); }
    paint();
  };
  paint();
}

/* поиск людей (TMDB) для экрана поиска */
async function peopleSearch(q) {
  const j = await tmdb('/search/person', { query: q });
  return (j.results || []).filter((x) => x.profile_path || (x.known_for && x.known_for.length)).slice(0, 12).map((x) => ({ id: x.id, name: x.name, photo: x.profile_path ? TMI(x.profile_path, 'w185') : '', dept: ROLE_RU[String(x.known_for_department || '').toLowerCase()] || '' }));
}
