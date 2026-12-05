(function () {
'use strict';
// Shared Wikidata reconciliation from Luma desktop. Android uses its normal HTTP transport.
const wikiFetch = (url, { headers, signal }) => fetch(tvPx(url, '', '', true, headers), { signal });
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const WIKIDATA_QUERY = 'https://query.wikidata.org/sparql';
const MAX_BATCH = 40;
const MAX_REQUEST_BATCH = 8;
const MAX_ACTIVE_REQUESTS = 2;
const MAX_PARENTS = 12;
const REQUEST_TIMEOUT_MS = 3000;
const LARGE_BATCH_TIMEOUT_MS = 6500;
const CACHE_TTL_MS = 6 * 60 * 60_000;
const MAX_CACHE_ENTRIES = 180;
const RELEVANT_PROPERTIES = [
  'P31', 'P279', 'P136', 'P2512', 'P179', 'P8345', 'P527', 'P11805', 'P1434', 'P4947', 'P4983',
  'P50', 'P170', 'P144', 'P155', 'P156', 'P361'
];
const WIKIDATA_HEADERS = { Accept: 'application/json', 'User-Agent': 'LumaDesktop (https://github.com/dmitrykirsh/luma-desktop)' };
const cache = new Map();
const requestQueue = [];
let activeRequests = 0;

const isQid = value => typeof value === 'string' && /^Q[1-9]\d{0,14}$/.test(value);

function parseTmdbId(id) {
  const value = typeof id === 'string' && /^[1-9]\d*$/.test(id) ? Number(id) : id;
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function claimValues(entity, property) {
  const claims = entity?.claims?.[property];
  if (!Array.isArray(claims)) return [];
  return claims.filter(claim => claim?.rank !== 'deprecated' && claim?.mainsnak?.snaktype === 'value')
    .map(claim => claim.mainsnak.datavalue?.value);
}

function compactEntity(entity) {
  const claims = Object.fromEntries(RELEVANT_PROPERTIES.map(property => [property, claimValues(entity, property)]));
  return { claims, labels: entity?.labels };
}

function relatedQids(entity, property) {
  return [...new Set((entity?.claims[property] || []).map(value => value?.id).filter(isQid))];
}

function tmdbIds(entity, property) {
  return [...new Set((entity?.claims[property] || []).map(parseTmdbId).filter(Boolean))];
}

function collectionFor(entity) {
  const ids = tmdbIds(entity, 'P11805');
  if (ids.length !== 1) return null;
  const name = [entity.labels?.ru?.value, entity.labels?.en?.value]
    .find(value => typeof value === 'string' && value.trim());
  return { id: ids[0], name: name?.trim() || '' };
}

function drainRequestQueue() {
  while (activeRequests < MAX_ACTIVE_REQUESTS && requestQueue.length) {
    const run = requestQueue.shift();
    activeRequests++;
    run().finally(() => {
      activeRequests--;
      drainRequestQueue();
    });
  }
}

function enqueueRequest(operation) {
  return new Promise((resolve, reject) => {
    requestQueue.push(() => Promise.resolve().then(operation).then(resolve, reject));
    drainRequestQueue();
  });
}

function cachedRequest(key, operation) {
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.result;

  const result = enqueueRequest(operation).catch(error => {
    if (cache.get(key)?.result === result) cache.delete(key);
    throw error;
  });

  cache.delete(key);
  if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
  cache.set(key, { expires: Date.now() + CACHE_TTL_MS, result });
  return result;
}

function fetchEntityBatch(ids) {
  const key = ids.join('|');
  const query = new URLSearchParams({ action: 'wbgetentities', ids: key, props: 'claims|labels', languages: 'ru|en', format: 'json' });
  return cachedRequest(key, async () => {
    const response = await wikiFetch(`${WIKIDATA_API}?${query}`, {
      headers: WIKIDATA_HEADERS,
      signal: AbortSignal.timeout(ids.length > 1 ? LARGE_BATCH_TIMEOUT_MS : REQUEST_TIMEOUT_MS)
    });
    if (!response.ok) throw new Error(`Wikidata HTTP ${response.status}`);
    const body = await response.json();
    if (!body?.entities || Array.isArray(body.entities) || typeof body.entities !== 'object') {
      throw new Error('Invalid Wikidata response');
    }
    return Object.fromEntries(ids.filter(id => Object.hasOwn(body.entities, id)).map(id => [id, compactEntity(body.entities[id])]));
  });
}

async function entities(qids) {
  const ids = [...new Set(qids.filter(isQid))].slice(0, MAX_BATCH).sort();
  const batches = [];
  for (let offset = 0; offset < ids.length; offset += MAX_REQUEST_BATCH) {
    batches.push(fetchEntityBatch(ids.slice(offset, offset + MAX_REQUEST_BATCH)).catch(() => ({})));
  }
  return Object.assign({}, ...await Promise.all(batches));
}

function universeMediaCandidates(universeId) {
  const query = new URLSearchParams({ format: 'json', query: `
    SELECT DISTINCT ?work ?tmdb ?kind WHERE {
      VALUES (?property ?kind) { (wdt:P4947 "movie") (wdt:P4983 "tv") }
      ?work wdt:P1434 wd:${universeId}; ?property ?tmdb .
    } LIMIT ${MAX_BATCH + 1}`
  });
  return cachedRequest(`universe:${universeId}`, async () => {
    const response = await wikiFetch(`${WIKIDATA_QUERY}?${query}`, {
      headers: { ...WIKIDATA_HEADERS, Accept: 'application/sparql-results+json' },
      signal: AbortSignal.timeout(LARGE_BATCH_TIMEOUT_MS)
    });
    if (!response.ok) throw new Error(`Wikidata Query HTTP ${response.status}`);
    const bindings = (await response.json())?.results?.bindings;
    if (!Array.isArray(bindings)) throw new Error('Invalid Wikidata Query response');
    return bindings;
  });
}

function creatorsOf(entity) {
  return [...relatedQids(entity, 'P170'), ...relatedQids(entity, 'P50')];
}

function creditedCreators(entity, materials) {
  return [...creatorsOf(entity), ...relatedQids(entity, 'P144').flatMap(id => creatorsOf(materials[id]))];
}

async function tvUniverseLinks(wikidataId, source) {
  const sourceMedia = explicitMediaId(source);
  const universeQids = relatedQids(source, 'P1434').slice(0, MAX_PARENTS);
  if (!sourceMedia || !universeQids.length) return [];
  const franchiseQids = mediaFranchiseQids(source).slice(0, MAX_PARENTS);
  const materialQids = relatedQids(source, 'P144').slice(0, MAX_PARENTS);
  const known = await entities([...universeQids, ...franchiseQids, ...materialQids]);
  const sourceCreators = new Set(creditedCreators(source, known));
  const franchises = new Set(await mediaFranchiseRoots(franchiseQids, known));
  const groups = await Promise.all(universeQids.filter(universe => relatedQids(known[universe], 'P31').includes('Q559618'))
    .map(async universe => {
      // A shared universe claim can also describe a fan theory. Verify the franchise or its creator.
      const creators = new Set(creatorsOf(known[universe]).filter(id => sourceCreators.has(id)));
      if (!creators.size && !franchises.size) return [];
      const bindings = await universeMediaCandidates(universe).catch(() => []);
      if (bindings.length > MAX_BATCH) return [];
      const candidates = new Map();
      for (const row of bindings) {
        const qid = /^https?:\/\/www\.wikidata\.org\/entity\/(Q[1-9]\d{0,14})$/.exec(row?.work?.value)?.[1];
        const id = parseTmdbId(row?.tmdb?.value);
        const kind = row?.kind?.value;
        if (!qid || !id || !['movie', 'tv'].includes(kind)) continue;
        const previous = candidates.get(qid);
        candidates.set(qid, candidates.has(qid) && (previous?.id !== id || previous?.kind !== kind) ? null : { kind, id });
      }
      const indexedSource = candidates.get(wikidataId);
      if (candidates.has(wikidataId) && (indexedSource?.id !== sourceMedia.id || indexedSource?.kind !== sourceMedia.kind)) return [];
      candidates.delete(wikidataId);
      const targets = await entities([...candidates.keys()]);
      const matches = [];
      const byCreator = [];
      for (const [qid, indexed] of candidates) {
        const target = targets[qid];
        const media = explicitMediaId(target);
        if (!media || indexed?.id !== media.id || indexed?.kind !== media.kind || !relatedQids(target, 'P1434').includes(universe)) continue;
        if (media.id === sourceMedia.id && media.kind === sourceMedia.kind) continue;
        const match = { ...media, relation: 'universe', wikidataId: qid };
        if (mediaFranchiseQids(target).some(id => franchises.has(id))) matches.push(match);
        else if (creators.size) byCreator.push({ target, match });
      }
      const extraMaterials = byCreator.flatMap(({ target }) => relatedQids(target, 'P144')).filter(id => !Object.hasOwn(known, id));
      const materials = { ...known, ...await entities(extraMaterials) };
      for (const { target, match } of byCreator) {
        if (creditedCreators(target, materials).some(id => creators.has(id))) matches.push(match);
      }
      return matches;
    }));
  const items = new Map();
  for (const link of groups.flat()) {
    const key = `${link.kind}:${link.id}`;
    if (!items.has(key)) items.set(key, link);
    else if (items.get(key)?.wikidataId !== link.wikidataId) items.set(key, null);
  }
  return [...items.values()].filter(Boolean);
}

function explicitMediaId(entity) {
  const movie = tmdbIds(entity, 'P4947');
  const tv = tmdbIds(entity, 'P4983');
  if (movie.length + tv.length !== 1) return null;
  return movie.length ? { kind: 'movie', id: movie[0] } : { kind: 'tv', id: tv[0] };
}

function inverseExplicitLinks(wikidataId) {
  // Resolve the statements that point to this item before expanding their external IDs.
  const query = new URLSearchParams({ format: 'json', query: `
    SELECT DISTINCT ?work ?property ?tv ?movie WHERE {
      hint:Query hint:optimizer "None".
      { ?statement ps:P2512 wd:${wikidataId}. ?work p:P2512 ?statement. BIND("P2512" AS ?property) }
      UNION
      { ?statement ps:P144 wd:${wikidataId}. ?work p:P144 ?statement. BIND("P144" AS ?property) }
      ?statement wikibase:rank ?rank. FILTER(?rank != wikibase:DeprecatedRank)
      OPTIONAL { ?work wdt:P4983 ?tv }
      OPTIONAL { ?work wdt:P4947 ?movie }
      FILTER(BOUND(?tv) || BOUND(?movie))
    } LIMIT ${MAX_BATCH + 1}`
  });
  return cachedRequest(`inverse-links:${wikidataId}`, async () => {
    const response = await wikiFetch(`${WIKIDATA_QUERY}?${query}`, {
      headers: { ...WIKIDATA_HEADERS, Accept: 'application/sparql-results+json' },
      signal: AbortSignal.timeout(LARGE_BATCH_TIMEOUT_MS)
    });
    if (!response.ok) throw new Error(`Wikidata Query HTTP ${response.status}`);
    const bindings = (await response.json())?.results?.bindings;
    if (!Array.isArray(bindings)) throw new Error('Invalid Wikidata Query response');
    if (bindings.length > MAX_BATCH) return [];
    return bindings.flatMap(row => {
      const qid = /^https?:\/\/www\.wikidata\.org\/entity\/(Q[1-9]\d{0,14})$/.exec(row?.work?.value)?.[1];
      const movie = parseTmdbId(row?.movie?.value);
      const tv = parseTmdbId(row?.tv?.value);
      const property = row?.property?.value;
      return qid && Boolean(movie) !== Boolean(tv) && ['P2512', 'P144'].includes(property)
        ? [{ qid, kind: tv ? 'tv' : 'movie', id: tv || movie, property }] : [];
    });
  });
}

function explicitRelation({ current, source, sourceId, outgoing, qid, target, media, inverse }) {
  const fromSource = property => outgoing[property]?.has(qid);
  const fromTarget = property => relatedQids(target, property).includes(current);
  const confirmedInverse = property => fromTarget(property) && (Object.values(outgoing).some(ids => ids.has(qid))
    || inverse.some(row => row.qid === qid && row.property === property && row.kind === media.kind && row.id === media.id));

  if (fromSource('P2512')) return 'spinoff';
  if (!sourceId) return '';
  if (confirmedInverse('P2512')) return 'origin';
  if (sourceId.kind === 'movie' && media.kind === 'movie') {
    if (fromSource('P527') && fromTarget('P361')) return 'parts';
    if (fromSource('P361') && fromTarget('P527')) return 'combined';
  }
  if (fromSource('P144')) return 'basis';
  if (confirmedInverse('P144')) return 'adaptation';
  if (sourceId.kind === 'tv' && media.kind === 'tv'
    && ((fromSource('P155') && fromTarget('P156')) || (fromSource('P156') && fromTarget('P155')))) {
    const sourceUniverses = relatedQids(source, 'P1434');
    const targetUniverses = relatedQids(target, 'P1434');
    if (!sourceUniverses.length || !targetUniverses.length || sourceUniverses.some(id => targetUniverses.includes(id))) return 'sequence';
  }
  return '';
}

async function wikidataLinks(wikidataId) {
  if (!isQid(wikidataId)) return [];
  try {
    const source = (await entities([wikidataId]))[wikidataId];
    const sourceId = explicitMediaId(source);
    const properties = ['P2512'];
    if (sourceId) properties.push('P144', ...(sourceId.kind === 'tv' ? ['P155', 'P156'] : ['P527', 'P361']));
    const outgoing = Object.fromEntries(properties.map(property => [property, new Set(relatedQids(source, property))]));
    const direct = [...new Set(Object.values(outgoing).flatMap(ids => [...ids]))].filter(qid => qid !== wikidataId).slice(0, MAX_BATCH);
    const universeRequest = Promise.all([
      tvUniverseLinks(wikidataId, source).catch(() => []),
      mixedFranchiseLinks(wikidataId, source, sourceId).catch(() => [])
    ]);
    const inverseRequest = sourceId ? inverseExplicitLinks(wikidataId).catch(() => []) : Promise.resolve([]);
    const [directTargets, inverse] = await Promise.all([entities(direct), inverseRequest]);
    const extra = [...new Set(inverse.map(row => row.qid))].filter(qid => qid !== wikidataId && !direct.includes(qid)).slice(0, MAX_BATCH - direct.length);
    const targets = { ...directTargets, ...await entities(extra) };
    const items = new Map();
    for (const qid of [...direct, ...extra]) {
      const target = targets[qid];
      const media = explicitMediaId(target);
      if (!media || (media.kind === sourceId?.kind && media.id === sourceId.id)) continue;
      const relation = explicitRelation({ current: wikidataId, source, sourceId, outgoing, qid, target, media, inverse });
      if (!relation) continue;
      const key = `${media.kind}:${media.id}`;
      items.set(key, items.has(key) ? null : { ...media, relation, wikidataId: qid });
    }
    for (const link of (await universeRequest).flat()) {
      const key = `${link.kind}:${link.id}`;
      if (!items.has(key)) items.set(key, link);
    }
    return [...items.values()].filter(Boolean);
  } catch {
    return [];
  }
}

async function wikidataParallelCollections(wikidataId, currentCollectionId) {
  const collectionId = parseTmdbId(currentCollectionId);
  if (!isQid(wikidataId) || !collectionId) return [];
  try {
    const source = (await entities([wikidataId]))[wikidataId];
    const parentQids = relatedQids(source, 'P179').filter(id => id !== wikidataId).slice(0, MAX_PARENTS);
    const parents = await entities(parentQids);
    const groups = parentQids.map(qid => ({ parent: parents[qid], children: relatedQids(parents[qid], 'P527').filter(id => id !== qid) }))
      .filter(group => group.children.length > 0 && group.children.length <= MAX_BATCH);
    const known = { ...parents, [wikidataId]: source };
    const memberQids = [...new Set(groups.flatMap(group => group.children))].filter(id => !Object.hasOwn(known, id));
    const members = { ...known, ...await entities(memberQids) };
    const items = new Map();
    for (const { parent, children } of groups) {
      const groupCollections = new Map();
      for (const entry of [parent, ...children.map(qid => members[qid])]) {
        const collection = collectionFor(entry);
        if (collection) groupCollections.set(collection.id, groupCollections.has(collection.id) ? null : collection);
      }
      if (!groupCollections.get(collectionId)) continue;
      for (const item of groupCollections.values()) {
        if (item?.id !== collectionId && item?.name) items.set(item.id, item);
      }
    }
    return [...items.values()];
  } catch {
    return [];
  }
}

function mediaFranchiseQids(entity) {
  return [...new Set([...relatedQids(entity, 'P8345'), ...relatedQids(entity, 'P179')])];
}

async function matchingWikidataTypes(types, bases, known = {}) {
  const depthLimit = 3;
  const graph = { ...known };
  const inspected = new Set();
  let level = [...new Set(types)].filter(id => !bases.has(id));
  for (let depth = 0; depth < depthLimit && level.length && inspected.size < MAX_BATCH; depth++) {
    const current = level.slice(0, MAX_BATCH - inspected.size);
    const missing = current.filter(id => !Object.hasOwn(graph, id));
    Object.assign(graph, await entities(missing));
    for (const id of current) inspected.add(id);
    level = [...new Set(current.flatMap(id => relatedQids(graph[id], 'P279')))]
      .filter(id => !inspected.has(id) && !bases.has(id));
  }
  const matches = (id, depth) => bases.has(id) || (depth > 0
    && relatedQids(graph[id], 'P279').some(parent => matches(parent, depth - 1)));
  return new Set(types.filter(id => matches(id, depthLimit)));
}

async function mediaFranchiseRoots(qids, known = {}) {
  const roots = [...new Set(qids.filter(isQid))].slice(0, MAX_PARENTS);
  const entries = { ...known, ...await entities(roots.filter(id => !Object.hasOwn(known, id))) };
  const classes = roots.flatMap(id => relatedQids(entries[id], 'P31')).filter(type => type !== 'Q559618');
  const matching = await matchingWikidataTypes(classes, new Set(['Q196600', 'Q24856']), entries);
  return roots.filter(id => relatedQids(entries[id], 'P31').some(type => matching.has(type)));
}

function hasMixedFranchiseMembership(entity, qid, rootId, listed) {
  return (relatedQids(entity, 'P1434').includes(rootId) && relatedQids(entity, 'P179').includes(rootId))
    || (listed.includes(qid) && relatedQids(entity, 'P8345').includes(rootId));
}

function mixedFranchiseCandidates(rootId, kind) {
  const property = kind === 'movie' ? 'P4947' : 'P4983';
  const query = new URLSearchParams({ format: 'json', query: `
    SELECT DISTINCT ?work ?tmdb WHERE {
      ?work wdt:P1434 wd:${rootId}; wdt:P179 wd:${rootId}; wdt:${property} ?tmdb .
    } LIMIT ${MAX_BATCH + 1}`
  });
  return cachedRequest(`mixed-franchise:${rootId}:${kind}`, async () => {
    const response = await wikiFetch(`${WIKIDATA_QUERY}?${query}`, {
      headers: { ...WIKIDATA_HEADERS, Accept: 'application/sparql-results+json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    if (!response.ok) throw new Error(`Wikidata Query HTTP ${response.status}`);
    const rows = (await response.json())?.results?.bindings;
    if (!Array.isArray(rows)) throw new Error('Invalid Wikidata Query response');
    const candidates = new Map();
    if (rows.length > MAX_BATCH) return candidates;
    for (const row of rows) {
      const qid = /^https?:\/\/www\.wikidata\.org\/entity\/(Q[1-9]\d{0,14})$/.exec(row?.work?.value)?.[1];
      const id = parseTmdbId(row?.tmdb?.value);
      if (qid && id) candidates.set(qid, candidates.has(qid) && candidates.get(qid) !== id ? null : id);
    }
    return candidates;
  });
}

async function mixedFranchiseLinks(wikidataId, source, sourceMedia) {
  if (!sourceMedia) return [];
  const sequence = new Set(relatedQids(source, 'P179'));
  const rootIds = [...new Set([...relatedQids(source, 'P8345'),
    ...relatedQids(source, 'P1434').filter(id => sequence.has(id))])]
    .filter(id => id !== wikidataId).slice(0, MAX_PARENTS);
  const entitiesById = await entities(rootIds);
  const universeIds = rootIds.filter(id => relatedQids(entitiesById[id], 'P31').includes('Q559618'));
  const roots = (await mediaFranchiseRoots(universeIds, entitiesById)).slice(0, MAX_ACTIVE_REQUESTS);
  const otherKind = sourceMedia.kind === 'movie' ? 'tv' : 'movie';
  const groups = await Promise.all(roots.map(async rootId => {
    const listed = relatedQids(entitiesById[rootId], 'P527');
    if (listed.length > MAX_BATCH || !hasMixedFranchiseMembership(source, wikidataId, rootId, listed)) return [];
    const directIds = listed.filter(id => id !== wikidataId && id !== rootId);
    const [direct, indexed] = await Promise.all([
      entities(directIds), mixedFranchiseCandidates(rootId, otherKind).catch(() => new Map())
    ]);
    const extraIds = [...indexed.keys()].filter(id => id !== wikidataId && id !== rootId && !directIds.includes(id));
    const targets = { ...direct, ...await entities(extraIds) };
    const links = [];
    for (const qid of [...directIds, ...extraIds]) {
      const target = targets[qid];
      const media = explicitMediaId(target);
      if (media?.kind !== otherKind || !hasMixedFranchiseMembership(target, qid, rootId, listed)) continue;
      if (extraIds.includes(qid) && indexed.get(qid) !== media.id) continue;
      links.push({ ...media, relation: 'universe', wikidataId: qid });
    }
    return links;
  }));
  const links = new Map();
  for (const link of groups.flat()) {
    if (!links.has(link.id)) links.set(link.id, link);
    else if (links.get(link.id)?.wikidataId !== link.wikidataId) links.set(link.id, null);
  }
  return [...links.values()].filter(Boolean);
}

function franchiseMovieId(entity) {
  const kinds = relatedQids(entity, 'P31');
  const movies = tmdbIds(entity, 'P4947');
  if (!kinds.length || kinds.includes('Q506240') || relatedQids(entity, 'P136').includes('Q93204')) return null;
  return movies.length === 1 && !tmdbIds(entity, 'P4983').length ? movies[0] : null;
}

async function filmTypesOf(movies) {
  const classes = Object.values(movies).filter(franchiseMovieId).flatMap(movie => relatedQids(movie, 'P31'));
  return matchingWikidataTypes(classes, new Set(['Q11424']), movies);
}

function inverseFranchiseMovies(franchiseId) {
  const query = new URLSearchParams({ format: 'json', query: `
    SELECT DISTINCT ?work ?tmdb WHERE {
      ?work wdt:P8345 wd:${franchiseId}; wdt:P4947 ?tmdb .
    } LIMIT ${MAX_BATCH + 1}`
  });
  return cachedRequest(`franchise-members:${franchiseId}`, async () => {
    const response = await wikiFetch(`${WIKIDATA_QUERY}?${query}`, {
      headers: { ...WIKIDATA_HEADERS, Accept: 'application/sparql-results+json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    if (!response.ok) throw new Error(`Wikidata Query HTTP ${response.status}`);
    const bindings = (await response.json())?.results?.bindings;
    if (!Array.isArray(bindings)) throw new Error('Invalid Wikidata Query response');
    if (bindings.length > MAX_BATCH) return new Map();
    const candidates = new Map();
    for (const row of bindings) {
      const qid = /^https?:\/\/www\.wikidata\.org\/entity\/(Q[1-9]\d{0,14})$/.exec(row?.work?.value)?.[1];
      const id = parseTmdbId(row?.tmdb?.value);
      if (qid && id) candidates.set(qid, candidates.has(qid) && candidates.get(qid) !== id ? null : id);
    }
    return candidates;
  });
}

async function wikidataFranchiseMembers(wikidataId) {
  if (!isQid(wikidataId)) return [];
  try {
    const source = (await entities([wikidataId]))[wikidataId];
    if (!franchiseMovieId(source)) return [];
    const parentQids = mediaFranchiseQids(source).filter(id => id !== wikidataId).slice(0, MAX_PARENTS);
    if (!parentQids.length) return [];
    const sourceTypes = await filmTypesOf({ [wikidataId]: source });
    if (!relatedQids(source, 'P31').some(type => sourceTypes.has(type))) return [];
    const parents = await entities(parentQids);
    const roots = await mediaFranchiseRoots(parentQids, parents);
    const groups = roots
      .map(id => {
        const listed = relatedQids(parents[id], 'P527');
        return { id, listed, children: listed.filter(child => child !== id && child !== wikidataId) };
      })
      .filter(({ children }) => children.length <= MAX_BATCH);
    const claimedFranchises = new Set(relatedQids(source, 'P8345'));
    const indexedRoots = groups.filter(({ id, children }) => !children.length || claimedFranchises.has(id)).slice(0, MAX_ACTIVE_REQUESTS);
    const [direct, inverseBatches] = await Promise.all([
      entities(groups.flatMap(({ children }) => children)),
      Promise.all(indexedRoots.map(async ({ id }) => [id, await inverseFranchiseMovies(id).catch(() => new Map())]))
    ]);
    const inverse = new Map(inverseBatches);
    const unseen = inverseBatches.flatMap(([, candidates]) => [...candidates].filter(([, id]) => id).map(([qid]) => qid))
      .filter(id => id !== wikidataId && !Object.hasOwn(direct, id));
    const members = { ...direct, ...await entities(unseen), [wikidataId]: source };
    const types = await filmTypesOf(members);
    const crossoverQids = [];
    const indexed = new Map();
    for (const group of indexedRoots) {
      const candidates = [...inverse.get(group.id)].filter(([qid, id]) => {
        const member = members[qid];
        const kinds = relatedQids(member, 'P31');
        return qid !== wikidataId && !group.listed.includes(qid) && id && franchiseMovieId(member) === id
          && kinds.some(type => types.has(type)) && relatedQids(member, 'P8345').includes(group.id)
          && !kinds.some(type => type === 'Q24862' || type === 'Q1869909');
      });
      indexed.set(group.id, candidates.map(([qid]) => qid));
      if (group.children.length) {
        crossoverQids.push(...candidates.flatMap(([qid]) => relatedQids(members[qid], 'P8345').filter(root => root !== group.id)));
      }
    }
    // A reverse link can supplement a populated feature list when it also declares a different verified franchise.
    const crossoverRoots = new Set(await mediaFranchiseRoots(crossoverQids, parents));
    return groups.flatMap(({ id: franchiseId, children, listed }) => {
      const extra = (indexed.get(franchiseId) || []).filter(qid => !children.length
        || relatedQids(members[qid], 'P8345').some(id => id !== franchiseId && crossoverRoots.has(id)));
      if (!children.length && !extra.length) return [];
      const items = new Map();
      for (const qid of [wikidataId, ...children, ...extra]) {
        const member = members[qid];
        const id = franchiseMovieId(member);
        if (!id || !relatedQids(member, 'P31').some(type => types.has(type)) || !mediaFranchiseQids(member).includes(franchiseId)) continue;
        items.set(id, items.has(id) ? null : { kind: 'movie', id, wikidataId: qid, franchiseId, listed: listed.includes(qid) });
      }
      return [...items.values()].filter(Boolean);
    });
  } catch {
    return [];
  }
}


const releaseOrder = (a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')) || a.tmdbId - b.tmdbId;
const collectionId = record => parseTmdbId(record?.belongs_to_collection?.id);
const empty = () => ({ core: null, groups: [], related: [] });

function collectionTitle(raw) {
  const clean = String(raw || '').replace(/\s*\|?\s*(?:\((?:коллекция|collection)\)|collection)\s*$/iu, '').trim();
  const match = /^(.+?)\s+(?:\[([^\[\]]+)\]|\(([^()]+)\))$/u.exec(clean);
  return match ? { name:match[1], label:match[2] || match[3] } : { name:clean, label:'' };
}

async function mapBounded(items, transform) {
  const output = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, items.length) }, async () => {
    while (next < items.length) {
      const position = next++;
      output[position] = await transform(items[position]).catch(() => null);
    }
  }));
  return output.filter(Boolean);
}

async function load(record, tmdb, mapCard, { includeRelated = true } = {}) {
  const kind = record?.media_type;
  const currentId = parseTmdbId(record?.id);
  if (!currentId || !['movie','tv'].includes(kind)) return empty();
  const entity = record.external_ids?.wikidata_id;
  async function readCollection(id) {
    const result = await tmdb(`/collection/${id}`);
    if (parseTmdbId(result?.id) !== id) return null;
    const items = (result.parts || []).filter(part => !part?.media_type || part.media_type === 'movie')
      .map(part => mapCard(part, 'movie')).filter(Boolean).sort(releaseOrder);
    return { id, ...collectionTitle(result.name), items };
  }
  const id = kind === 'movie' ? collectionId(record) : null;
  const collection = id ? await readCollection(id).catch(() => null) : null;
  const core = collection?.items.some(item => item.tmdbId === currentId) ? collection : null;
  if (!includeRelated) return { ...empty(), core };
  const occupied = new Set([`tmdb:${kind}:${currentId}`, ...(core?.items || []).map(item => item.id)]);
  const coreIds = new Set((core?.items || []).map(item => item.tmdbId));
  const resolveWork = async ref => {
    const result = await tmdb(`/${ref.kind}/${ref.id}`, { append_to_response: 'external_ids' });
    if (parseTmdbId(result?.id) !== ref.id || result.adult) return null;
    const entityFound = result.external_ids?.wikidata_id;
    if (isQid(entityFound) && entityFound !== ref.wikidataId) return null;
    const item = mapCard(result, ref.kind);
    return item && !occupied.has(item.id) ? { item, relation: ref.relation || 'franchise', collectionId: collectionId(result) } : null;
  };
  const explicitRequest = isQid(entity) ? wikidataLinks(entity).catch(() => []) : Promise.resolve([]);
  const anchors = core ? [...new Set([currentId, core.items[0]?.tmdbId].filter(Boolean))] : [];
  const reports = await mapBounded(anchors, async anchor => {
    let qid = anchor === currentId ? entity : '';
    if (!isQid(qid)) {
      const external = await tmdb(`/movie/${anchor}/external_ids`);
      if (parseTmdbId(external?.id) !== anchor) return null;
      qid = external.wikidata_id;
    }
    if (!isQid(qid)) return null;
    const [collections, works] = await Promise.all([wikidataParallelCollections(qid, core.id), wikidataFranchiseMembers(qid)]);
    const corroborated = new Set(works.filter(work => work.id !== anchor && coreIds.has(work.id)).map(work => work.franchiseId));
    const datedPeer = core.items.some(item => item.tmdbId !== currentId && item.date);
    const roots = new Set(works.filter(work => work.id === anchor && work.wikidataId === qid &&
      (corroborated.has(work.franchiseId) || (!datedPeer && work.listed))).map(work => work.franchiseId));
    return { collections, members: works.filter(work => roots.has(work.franchiseId) && !coreIds.has(work.id)) };
  });
  const refs = new Map();
  for (const ref of [...await explicitRequest, ...reports.flatMap(report => report.members)]) {
    const key = `${ref.kind}:${ref.id}`;
    if (!refs.has(key)) refs.set(key, ref);
    else if (refs.get(key)?.wikidataId !== ref.wikidataId) refs.set(key, null);
  }
  const works = await mapBounded([...refs.values()].filter(Boolean), resolveWork);
  const candidates = new Map(reports.flatMap(report => report.collections).map(row => [row.id, { explicit: true, ids: [] }]));
  for (const work of works) {
    if (!work.collectionId || work.collectionId === core?.id) continue;
    if (!candidates.has(work.collectionId)) candidates.set(work.collectionId, { explicit: false, ids: [] });
    candidates.get(work.collectionId).ids.push(work.item.tmdbId);
  }
  const parallel = await mapBounded([...candidates], async ([id, candidate]) => {
    const group = await readCollection(id);
    if (!group?.items.length || group.items.some(item => occupied.has(item.id))) return null;
    if (!candidate.explicit && !group.items.some(item => candidate.ids.includes(item.tmdbId))) return null;
    return group;
  });
  const groups = parallel.sort((a,b) => releaseOrder(a.items[0], b.items[0]));
  for (const group of groups) for (const item of group.items) occupied.add(item.id);
  const related = works.filter(work => !occupied.has(work.item.id)).sort((a,b) => releaseOrder(a.item,b.item));
  return { core, groups, related };
}

window.lumaContinuity = { load };
})();
