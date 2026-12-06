(function () {
'use strict';
function readOverviewPage() {
  if (location.origin !== 'https://www.google.com' || location.pathname !== '/search') return null;
  if (document.querySelector('#captcha-form, form[action^="/sorry/"]')) return { blocked: true };

  const visible = element => element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility === 'visible' &&
    !element.closest('[hidden], [aria-hidden="true"]');
  const plain = value => String(value || '').replace(/\s+/gu, ' ').trim();
  const overviewHeading = [...document.querySelectorAll('[role="heading"]')].find(element =>
    visible(element) && /^(?:Обзор от ИИ|AI Overview)$/iu.test(plain(element.innerText)) &&
    element.closest('.CKgc1d'));
  const overviewBody = overviewHeading?.closest('.CKgc1d');
  if (!overviewBody) {
    const search_blocks = [...document.querySelectorAll('h3')].filter(visible).slice(0, 12)
      .map(element => plain(element.innerText)).filter(Boolean);
    return search_blocks.length ? { present: false, text_blocks: [], search_blocks } : null;
  }

  const answerArea = overviewBody.querySelector('.pWvJNd') || overviewBody;
  const content = [...answerArea.querySelectorAll('.mZJni')].find(visible) || answerArea;
  const normalizeLine = value => plain(value).replace(/\s+([.!?,:;])/gu, '$1');
  const inlineHighlight = /\s*\[(?:начало выделения|конец выделения|start highlight|end highlight)\]\s*/giu;
  const chrome = /^(?:Обзор от ИИ|AI Overview|ИИ может ошибаться[.!].*|AI can make mistakes[.!].*|(?:показать|развернуть|свернуть) (?:всё|[её]ще|обзор|краткий пересказ).*|show (?:more|less)|источники|sources|\+\s*\d{1,3})[.!:]?$/iu;
  const video = /^(?:просмотров|views)\s*:?\s*[\d.,]+|(?:просмотров|views)\s*:?\s*[\d.,]+.*(?:youtube|rutube)|(?:youtube|rutube)\s*[·•]/iu;
  const yearRow = /^\(\s*(?:18|19|20|21)\d{2}\s*\)\s*[—–:.-]/u;
  const titles = new Set();
  for (const element of content.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"],p > strong:only-child,p > b:only-child,div > strong:only-child,div > b:only-child')) {
    if (!visible(element) || element === overviewHeading) continue;
    const title = normalizeLine(element.innerText || element.textContent);
    const emphasis = element.matches('b,strong');
    if (title && title.length <= 120 && (!emphasis || (
      /^(?:block|flex|grid|flow-root)$/u.test(getComputedStyle(element.parentElement).display) &&
      normalizeLine(element.parentElement.innerText) === title && !/[.!?,:;]$/u.test(title)
    ))) titles.add(title);
  }

  // Read the rendered answer in document order. Movie titles are often inline
  // entity controls whose text must stay next to the year and commentary.
  const sourceLabels = new Set([...content.querySelectorAll('.Ioqnib, .ofHStc, cite, g-scrolling-carousel, [role="progressbar"]')]
    .flatMap(element => (element.innerText || element.textContent).split(/\r?\n/u).map(normalizeLine)).filter(Boolean));
  const splitLines = content.innerText.slice(0, 18000).replace(inlineHighlight, ' ')
    .split(/\r?\n/u).map(normalizeLine)
    .filter(line => line && !chrome.test(line) && !video.test(line) && !sourceLabels.has(line));

  const text_blocks = [];
  let hasAnswer = false;
  let remaining = 12000;
  for (let i = 0; i < splitLines.length && text_blocks.length < 60 && remaining > 0; i++) {
    let answer = splitLines[i];
    const type = titles.has(answer) ? 'header' : 'paragraph';
    if (type === 'paragraph' && answer.length <= 150 && !/[.!?;:]$/u.test(answer) && yearRow.test(splitLines[i + 1] || '')) {
      answer += ' ' + splitLines[++i];
    }
    if (type === 'paragraph' && answer.length >= 20) hasAnswer = true;
    const bounded = answer.slice(0, Math.min(1800, remaining));
    text_blocks.push({ type, answer: bounded });
    remaining -= bounded.length;
  }
  return { present: true, text_blocks: hasAnswer ? text_blocks : [] };
}

const MAX_FILMS = 10;
const MAX_ANSWER = 12000;
const MAX_DESCRIPTION = 500;
const MAX_LINES = 100;
const MAX_LINE_LENGTH = 1800;
const MAX_SOURCE = 24000;
const LIST_MARKER = /^(?:[-+*•]\s+|\d{1,2}[.)]\s+)/u;
const HEADER_MARKER = /^#{1,6}\s+/u;
const ENTRY = /^([^()\n]{1,150}?)\s*\((?:([^()\n]{1,150}?)\s*,\s*)?(\d{4})\s*\)\s*(.*)$/u;
const SEPARATOR = /^(?:[—–:]\s*|[-.](?:\s+|$))/u;
const PROSE_PREFIX = /^(?:вот|например|рекомендуем|в список|в подборк[еу]|для любителей|среди|одним из|лучшие фильмы|подойдут|обратите внимание|по данным|источники)(?:\s|:)/iu;

function cleanLine(input) {
  return input.trim()
    .replace(HEADER_MARKER, '')
    .replace(LIST_MARKER, '')
    // Keep link labels, apart from images and numbered references.
    .replace(/(!?)\[([^\]\n]{0,250})\]\((?:[^()\n]|\([^()\n]*\))*\)/gu,
      (_, image, label) => image || /^\d+$/u.test(label) ? '' : label)
    .replace(/\*\*|__|[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

function blockLines(blocks) {
  const lines = [];
  let visited = 0;
  let remaining = MAX_SOURCE;

  function visit(items, depth) {
    if (!Array.isArray(items) || depth > 6) return;
    for (const block of items) {
      if (++visited > 150 || lines.length >= MAX_LINES || remaining <= 0) return;
      if (!block || typeof block !== 'object') continue;
      if (typeof block.answer === 'string') {
        const answer = block.answer.slice(0, remaining);
        remaining -= answer.length;
        for (const line of answer.split(/\r?\n/u)) {
          if (lines.length >= MAX_LINES) return;
          const text = cleanLine(line.slice(0, MAX_LINE_LENGTH));
          if (text) lines.push({ text, header: block.type === 'header' });
        }
      }
      visit(block.items, depth + 1);
    }
  }

  visit(blocks, 0);
  return lines;
}

function markdownLines(markdown) {
  if (typeof markdown !== 'string') return [];
  return markdown.slice(0, MAX_SOURCE).split(/\r?\n/u).slice(0, MAX_LINES)
    .map(line => ({ text: cleanLine(line.slice(0, MAX_LINE_LENGTH)), header: HEADER_MARKER.test(line.trim()) }))
    .filter(line => line.text);
}

function parseTitle(text) {
  const match = ENTRY.exec(text);
  if (!match) return null;
  const [, name, alternate, releaseYear, tail] = match;
  if (tail && !SEPARATOR.test(tail)) return null;
  const year = Number(releaseYear);
  if (year < 1888 || year > 2100) return null;

  const quoted = /^(?:«([^»]+)»|"([^"]+)"|„([^“]+)“|“([^”]+)”)$/u.exec(name.trim());
  const title = (quoted ? quoted[1] || quoted[2] || quoted[3] || quoted[4] : name).trim();
  if (!/\p{L}/u.test(title) || (!quoted && (/[«»"“”„]/u.test(title) || PROSE_PREFIX.test(title))) ||
      title.split(' ').length > 16) return null;
  const season = /^(?:[1-9]\d?\s*[-–]?\s*(?:й|я|е)?\s*сезон|сезон\s*[1-9]\d?)$/iu.test(String(alternate || '').trim());
  const original = season ? '' : String(alternate || '').trim();
  return { title, original, year, description: tail.replace(SEPARATOR, '').trim() || (season ? String(alternate).trim() : '') };
}

function filmEntries(lines) {
  const films = [];
  for (let index = 0; index < lines.length; index++) {
    const entry = parseTitle(lines[index].text);
    if (!entry) continue;
    const next = lines[index + 1];
    if (!entry.description && next && !next.header && !ENTRY.test(next.text) && !PROSE_PREFIX.test(next.text)) {
      entry.description = next.text.replace(SEPARATOR, '').trim();
    }
    if (entry.description.length < 8 || !/\p{L}/u.test(entry.description)) continue;
    entry.description = entry.description.slice(0, MAX_DESCRIPTION);
    films.push(entry);
  }
  return films;
}

const comparableTitle = title => title.normalize('NFKC').toLocaleLowerCase('ru')
  .replace(/ё/gu, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function parseOverview(overview) {
  const structured = blockLines(overview?.text_blocks);
  const markdown = markdownLines(overview?.markdown);
  const descriptions = new Map();
  const conflicts = new Set();

  for (const entry of [...filmEntries(structured), ...filmEntries(markdown)]) {
    const key = comparableTitle(entry.title) + ':' + entry.year;
    if (conflicts.has(key)) continue;
    const existing = descriptions.get(key);
    if (!existing) {
      descriptions.set(key, entry);
    } else if (existing.original && entry.original &&
      comparableTitle(existing.original) !== comparableTitle(entry.original)) {
      descriptions.delete(key);
      conflicts.add(key);
    } else if (!existing.original && entry.original) {
      existing.original = entry.original;
    }
  }

  const answer = (structured.length ? structured : markdown).map(line => line.text).join('\n\n').slice(0, MAX_ANSWER);
  const films = [...descriptions.values()].slice(0, MAX_FILMS);
  // A direct identification often puts the title in a sentence, followed by
  // a parenthesis with the original title and year. Preserve that year so a
  // remake with the same Russian title cannot make the match ambiguous.
  {
    const named = /(?:фильм|картин[аы]|сериал|аниме)\s+(?:(?:называется|называют|носит название|под названием|—|это)\s*[:—-]?\s*)?«([^»\n]{2,100})»([^\n]{0,200})/giu;
    for (const match of answer.matchAll(named)) {
      const context = match[2].split(/[.!?](?:\s|$)/u)[0];
      const yearMatch = /(?:^|[^\d])((?:18|19|20|21)\d{2})(?!\d)/u.exec(context);
      if (!yearMatch) continue;
      const year = Number(yearMatch[1]);
      const originalMatch = /^\s*\((?:оригинальное название\s*[—:–-]\s*)?([A-Za-z][A-Za-z0-9 .:'!?-]{2,100}?)(?=\s*[,)]|\s+(?:18|19|20|21)\d{2})/iu.exec(context);
      const original = (originalMatch?.[1] || '').replace(/[,\s]+$/u, '').trim();
      const description = answer.slice(match.index, Math.min(answer.length, match.index + MAX_DESCRIPTION)).split(/\n\s*\n/u)[0].trim();
      const title = match[1].trim();
      // The following sections can contain trailers or sequels; a direct
      // identification is the answer, not those incidental year headings.
      films.splice(0, films.length, { title, original, year, description });
      break;
    }
  }
  if (!films.length) {
    // Google also returns plain lists of titles and years without summaries.
    // Require at least two consecutive entries to distinguish a list from an
    // incidental year heading or a source label.
    const lines = structured.length ? structured : markdown;
    for (let i = 0; i < lines.length; i++) {
      const group = [];
      while (i < lines.length) {
        const entry = parseTitle(lines[i].text);
        if (!entry) break;
        group.push(entry); i++;
      }
      if (group.length >= 2) { films.push(...group.slice(0, MAX_FILMS).map(entry => ({ ...entry, description: entry.description || 'По ответу Google' }))); break; }
    }
  }
  // Character-identification answers often name one work in prose without a year.
  // Treat these as search candidates, never as confirmed catalog identities.
  const candidates = [];
  if (!films.length) {
    const pattern = /(?:аниме(?:-франшиз[аеы]?)?|сериал[ае]?|фильм[ае]?)\s+(?:«([^»\n]{2,100})»|"([^"\n]{2,100})"|([\p{L}\p{N}][\p{L}\p{N} \t:!'-]{1,80}?)(?=\s*\(|[,.!?\n]|$))/giu;
    for (const match of answer.matchAll(pattern)) {
      const title = (match[1] || match[2] || match[3] || '').replace(/^и\s+(?:манг[аеы]|ранобэ)\s+/iu, '').trim();
      if (title && !/^(?:про|в жанре|вышел|вышла|это|где|о том|называется|на|и кто)(?:\s|$)/iu.test(title) && !candidates.some(item => comparableTitle(item) === comparableTitle(title))) candidates.push(title);
      if (candidates.length >= 5) break;
    }
    // Overview prose may list titles in quotes without repeating “anime” or “film”.
    // They still have to match an unambiguous catalogue entry before display.
    for (const match of answer.matchAll(/«([^»\n]{2,100})»/gu)) {
      const title = match[1].trim();
      if (!candidates.some(item => comparableTitle(item) === comparableTitle(title))) candidates.push(title);
      if (candidates.length >= 8) break;
    }
  }
  return candidates.length ? { answer, films, candidates } : { answer, films };
}

const snapshot = readOverviewPage();
if (!snapshot || snapshot.blocked) return snapshot;
if (snapshot.present === false) { const p = parseOverview({text_blocks:(snapshot.search_blocks || []).map(answer => ({answer}))}); return {present:false, candidates:p.candidates || [], source:'results'}; }
if (!window.__lumaGoogleExpanded) { const expand=[...document.querySelectorAll('[aria-expanded="false"][aria-label]')].find(e=>/^(?:Развернуть краткий пересказ от ИИ|Expand AI Overview)$/iu.test(e.getAttribute('aria-label')) && e.getClientRects().length>0); if(expand){window.__lumaGoogleExpanded=true;expand.click();return {present:true};} }
if ([...document.querySelectorAll('[role="progressbar"]')].some(e=>/^(?:Генерация|Generating)$/iu.test(e.getAttribute('aria-label')||'') && e.getClientRects().length>0)) return {present:true};
const overview=parseOverview(snapshot);
return {present:true,text:Boolean(snapshot.text_blocks.length),films:overview.films,candidates:overview.candidates||[]};
})()
