'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

function loadFunctions(file, from, to, context) {
  const source = fs.readFileSync(`app/src/main/assets/${file}.js`, 'utf8');
  const start = source.indexOf(`function ${from}(`), end = source.indexOf(`function ${to}(`, start);
  assert.ok(start >= 0 && end > start);
  vm.createContext(context);
  vm.runInContext(source.slice(start, end), context);
  return context;
}

test('Home shows the exact TMDB backdrop and keeps a posterless fallback', () => {
  const ui = loadFunctions('app', 'mobileHeroBackdrop', 'mobilePersonalHomeEnabled', {
    esc: String, ico: () => '', ratingOf: () => '', TMI: (path,size) => `/img/${size}${path}`
  });
  const movie = { id:'tmdb:movie:693134', name:'Дюна: Часть вторая', poster:'/catalog-poster.jpg' };
  const withArt = ui.heroHtml([{ it:movie, bd:'/backdrop.jpg', alt:'/portrait.jpg' }]);
  assert.match(withArt, /src="\/img\/w780\/backdrop\.jpg"/);
  assert.match(withArt, /data-home-play data-id="tmdb:movie:693134" data-play="1"/);
  assert.doesNotMatch(withArt, /portrait|catalog-poster/);
  const withoutArt = ui.heroHtml([{ it:movie, alt:'/portrait.jpg' }]);
  assert.match(withoutArt, /mobile-home-text-hero/);
  assert.doesNotMatch(withoutArt, /<img|<picture/);
});

test('clear history preserves ordinary progress and seen episodes like desktop', () => {
  const S = {
    history:[{id:19}], seen:{'19:1':['1']}, done:{'19:1':['1']},
    progress:{'19:1:2':{t:80,d:1000},'vk~v~19:1:2':{t:46},'rutube~r~19:1:2':{t:50}},
    extra:{syncForeign:{sourceHistory:{'vk~v~19:1:2':{ts:1}}}}
  };
  const deleted=[];
  const ui=loadFunctions('settings','clearViewingHistory','bindSettings',{S,save(){},goneMark:(kind,id)=>deleted.push([kind,id])});
  ui.clearViewingHistory();
  assert.equal(S.history.length,0);
  assert.deepEqual(deleted,[['h',19]]);
  assert.deepEqual(Object.keys(S.progress),['19:1:2']);
  assert.deepEqual(S.seen['19:1'],['1']);
  assert.deepEqual(S.done['19:1'],['1']);
  assert.deepEqual(Object.keys(S.extra.syncForeign.sourceHistory),[]);
});

test('upcoming shelves use synced series and AnimeOn dates without duplicate titles', () => {
  const native = { id:19, type:3, name:'Сериал' };
  const anime = { id:'ao:test', name:'Аниме', type:7 };
  const unrelated = { id:23, name:'Фильм', type:1 };
  const snapshot = {
    'schedule:luma:19':{date:'2026-12-10',kind:'tv'},
    'schedule:luma:23':{date:'2026-12-10',kind:'movie'},
    'air:test':'2026-12-06T15:00:00Z'
  };
  const ui=loadFunctions('notifications','mobileUpcomingEpisodes','paintMobileNotices',{
    S:{favs:[native,anime,unrelated],history:[native]},mobileNoticeState:()=>({animeNotificationSnapshot:snapshot}),mobileNoticeDate:()=> 'date'
  });
  const upcoming=ui.mobileUpcomingEpisodes(new Date('2026-12-05T12:00:00Z'));
  assert.deepEqual(Array.from(upcoming, x=>x.item.id),['ao:test',19]);
});
