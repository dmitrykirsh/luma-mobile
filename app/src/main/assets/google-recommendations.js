(function () {
'use strict';
const norm = s => String(s || '').toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Do not guess when remakes or different types have equally plausible matches.
function chooseExact(recommendation, candidates) {
  const names = [...new Set([recommendation.title, recommendation.original].map(norm).filter(Boolean))];
  const matches = new Map();
  for (const item of Array.isArray(candidates) ? candidates : []) {
    if (!item) continue;
    const year = Number(String(item.release_date || item.first_air_date || item.year || '').slice(0, 4));
    if (year !== recommendation.year) continue;
    const aliases = [item.title, item.name, item.original_title, item.original_name, item.origin_name].map(norm);
    const score = names.filter(name => aliases.includes(name)).length;
    if (!score) continue;
    const key = `${item.media_type || item.type || ''}:${item.id}`;
    if (score > (matches.get(key)?.score || 0)) matches.set(key, { item, score });
  }
  // A movie that matches both distinct names is stronger than one with only a shared alias.
  const [best, alternative] = [...matches.values()].sort((a, b) => b.score - a.score);
  return best && best.score > (alternative?.score || 0) ? best.item : null;
}

const romanization = {
  а:'a', б:'b', в:'v', г:'g', д:'d', е:'e', ж:'zh', з:'z', и:'i', й:'y', к:'k',
  л:'l', м:'m', н:'n', о:'o', п:'p', р:'r', с:'s', т:'t', у:'u', ф:'f', х:'h',
  ц:'ts', ч:'ch', ш:'sh', щ:'shch', ъ:'', ы:'y', ь:'', э:'e', ю:'yu', я:'ya'
};

function chooseTransliterated(recommendation, candidates) {
  const title = norm(recommendation.title);
  if (recommendation.original || !/^[а-я]+(?: [а-я0-9]+)*$/u.test(title)) return null;
  const fold = value => value.replace(/ph/g, 'f').replace(/ch|kh/g, 'h').replace(/iya\b/g, 'ia');
  const romanized = fold(title.replace(/[а-я]/gu, letter => romanization[letter]));
  if (romanized.length < 7) return null;
  const matches = new Map();
  for (const item of candidates) {
    const original = norm(item.original_title || item.original_name);
    if (/^[a-z0-9 ]+$/u.test(original) && fold(original) === romanized) matches.set(item.id, item);
  }
  return matches.size === 1 ? matches.values().next().value : null;
}

function partTitle(title) {
  const parts = /^([^:：]+)[:：](.+)$/u.exec(title);
  if (!parts) return null;
  const head = norm(parts[1]);
  const numbered = /^(.+?) (?:(?:season|сезон) ([1-9]\d?)|([1-9]))$/u.exec(head);
  const subtitle = norm(parts[2]);
  if (!head || !subtitle) return null;
  return { series: numbered?.[1] || head, number: numbered?.[2] || numbered?.[3], subtitle };
}

const animeOnAliases = new Map([
  ['2009:клинок королевы странствия воительниц', 'Клинок королевы: Странствующая воительница'],
  ['2009:клинок королевы наследница трона', 'Клинок королевы 2: Наследница престола'],
  ['2009:клинок королевы 2 наследница трона', 'Клинок королевы 2: Наследница престола']
]);

function animeOnSearchTitles(recommendation) {
  const names = new Map();
  for (const title of [recommendation?.title, recommendation?.original]) {
    const normalized = norm(title);
    if (!normalized) continue;
    const canonical = animeOnAliases.get(`${recommendation.year}:${normalized}`) || title;
    names.set(norm(canonical), canonical);
  }
  return [...names.values()];
}

// AnimeOn can number a TV season that Google names by subtitle alone.
function chooseAnimeOnExact(recommendation, candidates) {
  if (!Number.isInteger(recommendation?.year) || !Array.isArray(candidates)) return null;
  const names = animeOnSearchTitles(recommendation).map(title => ({ normalized: norm(title), part: partTitle(title) }));
  const expectedType = { movie: 6, tv: 7 }[recommendation.kind];
  const exact = new Map(), numberedAlias = new Map();
  for (const candidate of candidates) {
    if (typeof candidate?.slug !== 'string' || !candidate.slug || Number(candidate.year) !== recommendation.year) continue;
    const type = Number(candidate.type);
    if (![6, 7].includes(type) || (expectedType && type !== expectedType)) continue;
    const aliases = [candidate.title, candidate.titleOrig].filter(Boolean);
    let sameTitle = false, samePart = false, conflictingPart = false;
    for (const { normalized, part } of names) {
      for (const alias of aliases) {
        if (normalized === norm(alias) || (normalized.length >= 8 && norm(alias).startsWith(normalized + ' ') && String(alias).slice(0, String(alias).indexOf(':')).trim() && norm(String(alias).split(':')[0]) === normalized)) sameTitle = true;
        if (type !== 7 || !part) continue;
        const candidatePart = partTitle(alias);
        if (!candidatePart || part.series !== candidatePart.series) continue;
        if (part.number && candidatePart.number && part.number !== candidatePart.number) conflictingPart = true;
        if (part.subtitle === candidatePart.subtitle && Boolean(part.number) !== Boolean(candidatePart.number)) samePart = true;
      }
    }
    if (conflictingPart) continue;
    if (sameTitle) exact.set(candidate.slug, candidate);
    else if (samePart) numberedAlias.set(candidate.slug, candidate);
  }
  const matches = exact.size ? exact : numberedAlias;
  return matches.size === 1 ? matches.values().next().value : null;
}

  let reqId = 0;
  let pending;
  const send = (action, id, query) => window.LumaGoogleSearch?.postMessage(JSON.stringify({ action, id, query }));
  function cancel() {
    if (!pending) return;
    const request = pending;
    pending = null;
    clearTimeout(request.timer);
    send('cancel', request.id);
    request.resolve({ error: 'CANCELLED' });
  }
  window.lumaGoogleOverviewResult = (id, data) => {
    if (id !== pending?.id) return;
    const request = pending;
    pending = null;
    clearTimeout(request.timer);
    try {
      const result = JSON.parse(data);
      request.resolve(result && typeof result === 'object' ? result : { error:'NETWORK' });
    } catch {
      request.resolve({ error:'NETWORK' });
    }
  };

  function request(query) {
    cancel();
    if (!window.LumaGoogleSearch?.postMessage) return Promise.resolve({ error:'NOT_CONFIGURED' });
    return new Promise(resolve => {
      const id = ++reqId;
      const timer = setTimeout(() => {
        if (pending?.id !== id) return;
        pending = null;
        send('cancel', id);
        resolve({ error:'NETWORK' });
      }, 21_000);
      pending = { id, resolve, timer };
      try { send('search', id, query); }
      catch {
        clearTimeout(timer);
        pending = null;
        resolve({ error:'NETWORK' });
      }
    });
  }

  const messages = {
    BAD_QUERY:'Введите запрос о фильмах.',
    CANCELLED:'',
    GOOGLE_UNAVAILABLE:'Google временно не выдаёт рекомендации. Попробуйте позже.',
    GOOGLE_UNREADABLE:'Не удалось прочитать обзор Google.',
    NETWORK:'Не удалось загрузить рекомендации. Попробуйте ещё раз.',
    NOT_CONFIGURED:'Рекомендации Google в этой сборке недоступны.',
    NO_FILMS:'В обзоре Google не нашлось фильмов с названием и годом.',
    NO_OVERVIEW:'Google не показал обзор. Попробуйте уточнить запрос.'
  };

  function within(job, timeout, fallback) {
    let timer;
    return Promise.race([
      Promise.resolve().then(job).catch(() => fallback),
      new Promise(resolve => { timer = setTimeout(() => resolve(fallback), timeout); })
    ]).finally(() => clearTimeout(timer));
  }

  async function lookup(film, sources) {
    const titles = [...new Set([film.title, film.original].filter(Boolean))];
    const tmdbMatch = async () => {
      for (const kind of ['movie','tv']) {
        const params = kind === 'tv' ? { first_air_date_year:film.year } : { year:film.year };
        const results = await Promise.all(titles.map(query => sources.tmdb('/search/' + kind, { query, include_adult:'false', ...params }).catch(() => null)));
        const candidates = results.flatMap(r => r?.results || []).filter(x =>
          Number.isSafeInteger(x?.id) && x.id > 0 && !x.adult &&
          String(x.release_date || x.first_air_date || '').startsWith(film.year + '-'));
        const exact = chooseExact(film, candidates);
        if (exact) return sources.tmdbCard(exact, kind);
        if (candidates.some(item => chooseExact(film, [item]))) return null;
        const transliterated = chooseTransliterated(film, candidates);
        if (transliterated) return sources.tmdbCard(transliterated, kind);
        const translations = new Map(candidates.map(item => [item.id, item]));
        const stem = norm(film.title);
        if (kind === 'movie' && !film.original && translations.size === 1 && /^(?:[а-я]+ ){1,4}семья [а-я]{5,}$/u.test(stem)) {
          const item = translations.values().next().value;
          if ([stem + 'ов', stem + 'ев'].includes(norm(item.title))) return sources.tmdbCard(item, kind);
        }
      }
      return null;
    };

    const remote = await within(tmdbMatch, 7_000, null);
    if (remote) return remote;
    const animeTitles = animeOnSearchTitles(film);
    const [catalogue, anime] = await Promise.all([
      within(async () => (await Promise.all(titles.map(title => sources.search(title).catch(() => [])))).flat(), 6_000, []),
      within(async () => (await Promise.all(animeTitles.map(title => sources.anime(title).catch(() => [])))).flat(), 6_000, [])
    ]);
    const exactAnime = chooseAnimeOnExact(film, anime);
    if (exactAnime) return sources.animeCard(exactAnime);
    return chooseExact(film, catalogue.filter(item => Number(item?.id) > 0));
  }

  async function match(films, sources, alive, onMatch) {
    let next = 0;
    await Promise.all(Array.from({ length:Math.min(4,films.length) }, async () => {
      while (alive() && next < films.length) {
        const index = next++;
        const item = await lookup(films[index], sources).catch(() => null);
        if (alive()) onMatch(item, index);
      }
    }));
  }

  async function matchCandidates(titles, query, sources) {
    const output = [], seen = new Set(), animeIds = new Set();
    const hint = /сериал/iu.test(query) ? 'tv' : /фильм/iu.test(query) ? 'movie' : '';
    for (let i = 0; i < titles.length; i += 2) {
      const batch = await Promise.all(titles.slice(i, i + 2).map(async title => {
        const wanted = norm(title);
        const [anime, ...media] = await Promise.all([
          within(() => sources.anime(title), 7000, []),
          ...(['movie','tv'].filter(kind => !hint || kind === hint).map(kind => within(async () => {
            const data = await sources.tmdb('/search/' + kind, {query:title, include_adult:'false'});
            return (data?.results || []).filter(item => !item.adult).map(item => ({item,kind,exact:[item.title,item.name,item.original_title,item.original_name].some(name => norm(name) === wanted)}));
          },7000,[])))
        ]);
        const matches = (Array.isArray(anime) ? anime : []).filter(item => item.slug && [item.title,item.titleOrig].some(name => norm(name) === wanted));
        if (matches.length === 1) {
          const entry = matches[0], kind = Number(entry.type) === 7 ? 'tv' : 'movie';
          const plausible = media.flat().filter(x => x.kind === kind && Number(String(x.item.first_air_date || x.item.release_date || '').slice(0,4)) === Number(entry.year) && (x.item.genre_ids || []).includes(16) && (x.item.original_language === 'ja' || (x.item.origin_country || []).includes('JP')));
          if (plausible.length === 1) animeIds.add(kind + ':' + plausible[0].item.id);
          return {card:sources.animeCard(entry),key:null};
        }
        const exact = media.flat().filter(x => x.exact);
        return !matches.length && exact.length === 1 ? {card:sources.tmdbCard(exact[0].item, exact[0].kind),key:exact[0].kind + ':' + exact[0].item.id} : null;
      }));
      for (const entry of batch) if (entry?.card && !seen.has(String(entry.card.id))) { seen.add(String(entry.card.id)); output.push(entry); }
    }
    return output.filter(entry => !entry.key || !animeIds.has(entry.key)).map(entry => entry.card);
  }
  window.lumaGoogleFilms = { request, cancel, match, matchCandidates, messages };

})();
