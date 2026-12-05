'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const {createContext,runInContext} = require('node:vm');

const read = filename => readFileSync(join(__dirname,'../app/src/main/assets',filename),'utf8');

test('mobile details open the exact TMDB ID without searching Luma or borrowing media from another kind', async () => {
  const source = read('tmdb.js'), adapter = source.slice(source.indexOf('const TMI ='),source.indexOf('const tmCache ='));
  const calls = [];
  const ctx = createContext({tmdb:async path => {
    calls.push(path);
    return {id:6,name:'Название',first_air_date:'2005-01-01',overview:'Описание',poster_path:'/pic.jpg',vote_average:7.2,seasons:[{season_number:1,episode_count:3}],aggregate_credits:{crew:[{id:19,name:'Режиссёр',jobs:[{job:'Director'}]}]}};
  }});
  runInContext(adapter,ctx);
  assert.equal(runInContext('tmdbCard({id:6,title:"Фильм"},"movie").id',ctx),'tmdb:movie:6');
  ctx.show = await runInContext('mobileTmdbInfo(tmdbCardIdentity("tmdb:tv:6"))',ctx);
  assert.equal(ctx.show.id,'tmdb:tv:6');
  assert.equal(ctx.show.poster,'https://image.tmdb.org/t/p/w342/pic.jpg');
  assert.equal(ctx.show.tmdb_rating,7.2);
  assert.equal(ctx.show.people.directors[0].id,19);
  assert.deepEqual(calls,['/tv/6']);
  assert.equal(runInContext('mobileLumaPlayable(show,1,2)',ctx),false);
  ctx.show.iframe_uri = 'https://example.test';
  ctx.show._lumaEpisodes = {1:[2]};
  assert.equal(runInContext('mobileLumaPlayable(show,1,2)',ctx),true);
  assert.equal(runInContext('mobileLumaPlayable(show,1,3)',ctx),false);
});

test('a synced desktop movie opens with one canonical identity and keeps progress and removal markers', async () => {
  const source = read('tmdb.js'), adapter = source.slice(source.indexOf('const TMI ='),source.indexOf('const tmCache ='));
  const calls = [], now = Date.now(), S = {favs:[],history:[],progress:{},extra:{}}, ctx = createContext({S,window:{},save(){},tmdb:async path => {
    calls.push(path);
    return {id:6,title:'Фильм',release_date:'2020-01-01',overview:'Описание'};
  }});
  runInContext(adapter + '\n' + read('backup.js'),ctx);
  ctx.backup = {app:'Luma',data:{
    favs:[{id:'tmdb:movie:6',at:now-2},{id:'tmdb:6',at:now-1,poster:'tmdbimg://image/t/p/w342/movie.jpg'},{id:'tmdb:7',at:now-2}],
    history:[{id:'tmdb:6',ts:now-1}],gone:{'f:tmdb:7':now},
    progress:{'tmdb:movie:6':{t:30,d:400,ts:now-3},'tmdb:6':{t:55,d:400,ts:now-1},'rutube~video~tmdb:6':{t:65,d:400,ts:now-1}}
  }};
  runInContext('mergeBackup(backup)',ctx);
  assert.deepEqual(Array.from(S.favs,item=>item.id),['tmdb:movie:6']);
  assert.equal(S.favs[0].poster,'https://image.tmdb.org/t/p/w342/movie.jpg');
  assert.equal(S.history[0].id,'tmdb:movie:6');
  assert.equal(S.progress['tmdb:movie:6'].t,55);
  assert.equal(S.progress['rutube~video~tmdb:movie:6'].t,65);
  assert.equal(S.progress['tmdb:6'],undefined);
  const movie = await runInContext('mobileTmdbInfo(tmdbCardIdentity("tmdb:6"))',ctx);
  assert.equal(movie.id,'tmdb:movie:6');
  assert.deepEqual(calls,['/movie/6']);
});

test('AnimeOn order includes confirmed direction and keeps an alternate adaptation outside the order', () => {
  const source = read('animeon.js'), start = source.indexOf('function aoMobileFranchiseGroups'), end = source.indexOf('async function openAoMobileDetails',start);
  const ctx = createContext({record:{current_id:2,nodes:[{id:3,year:2020},{id:2,year:2016},{id:1,year:2011},{id:9,year:2012}],links:[
    {source_id:2,target_id:1,relation:'prequel'},{source_id:2,target_id:3,relation:'sequel'},{source_id:2,target_id:9,relation:'alternative'}
  ]}});
  runInContext(source.slice(start,end),ctx);
  const groups = runInContext('aoMobileFranchiseGroups(record)',ctx);
  assert.deepEqual(Array.from(groups.ordered,x => x.id),[1,2,3]);
  assert.deepEqual(Array.from(groups.other,x => x.id),[9]);
});
