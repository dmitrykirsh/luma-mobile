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

function animeFixture(record) {
  const ctx = createContext({record, URL, esc: String, plural: (n,one,few,many) => n === 1 ? one : many,
    card: (item,opts) => `<button data-ao-slug="${opts.aoSlug}">${item.name} · ${item.year || ''} · ${opts.typeLabel}</button>`, poster: () => ''});
  runInContext(read('animeon.js'),ctx);
  return ctx;
}

test('AnimeOn chronology numbers all parts by date and marks the open title without dropping specials or unavailable parts', () => {
  const ctx = animeFixture({current_id:2,nodes:[
    {id:3,name:'Сиквел',year:2020},{id:2,name:'Наруто: Ураганные хроники',year:2007,date:110,slug:'naruto-1735',anime_link:'ao-id',kind:'ТВ Сериал'},
    {id:1,name:'Наруто',year:2002,date:102,slug:'naruto-20',anime_link:'ao-original',kind:'ТВ Сериал'},
    {id:9,name:'Спецвыпуск',year:2007,date:109,kind:'Спецвыпуск'},
    {id:10,name:'Неизвестный год',date:100}
  ]});
  const timeline = runInContext('aoMobileFranchiseTimeline(record)',ctx);
  assert.deepEqual(Array.from(timeline,x => x.id),[1,9,2,3,10]);
  const html = runInContext('aoMobileFranchiseHTML(record)',ctx);
  assert.match(html,/5 тайтлов · AnimeOn/);
  assert.match(html,/aria-current="true"><small>3 · Вы здесь<\/small><button data-ao-slug="naruto-1735"/);
  assert.match(html,/2007 · Спецвыпуск<\/span><span class="m">Нет в AnimeOn/);
});

test('a TMDB anime attaches only one AnimeOn franchise with matching release type, year and title or alias', async () => {
  const record = {current_id:1735,nodes:[{id:1735,name:'Наруто: Ураганные хроники'}]};
  const ctx = animeFixture(record);
  const title = 'Наруто: Ураганные хроники', slug = 'naruto-uragannye-hroniki-1735';
  ctx.tmAnime = {name:title,origin_name:'ナルト 疾風伝',year:2007,type:7};
  const exact = {anime_url:slug,title,year:2007,kind:'tv'};
  const similar = [{...exact,year:2002,anime_url:'original'},{...exact,kind:'movie',anime_url:'movie'}];
  const calls = [];
  ctx.request = async path => {
    calls.push(path);
    if (path.startsWith('/api/search?')) return {results:[exact,...similar]};
    assert.equal(path, '/api/anime/' + slug);
    return {...exact,title:'Наруто [ТВ-2]',other_title:title,kind:'anime-serial',franchise:record,genres:['Экшен','Сёнен','Боевые искусства']};
  };
  runInContext('aoMobileGet = request',ctx);
  ctx.detail = await runInContext('aoMobileExactDetails(tmAnime)',ctx);
  assert.equal(ctx.detail.franchise,record);
  assert.deepEqual(Array.from(runInContext('aoMobileGenreTags(detail)',ctx)),['Экшен','Сёнен','Боевые искусства']);
  assert.equal(calls.filter(path => path.startsWith('/api/anime/')).length,1);
  similar.push({...exact,anime_url:'another-exact-title'});
  assert.equal(await runInContext('aoMobileExactDetails(tmAnime)',ctx),null);
  assert.equal(calls.filter(path => path.startsWith('/api/anime/')).length,1);
});

test('AnimeOn artwork verifies the requested season and rejects a different release or IMDb identity', async () => {
  const ctx = animeFixture(null);
  ctx.item = {name:'Клинок королевы [ТВ-1]',year:2009,type:7};
  ctx.raw = {imdb_id:'tt1407599',material_data:{aired_at:'2009-04-02'}};
  const detail = {id:45502,first_air_date:'2009-04-02',genres:[{id:16}],external_ids:{imdb_id:'tt1407599'},seasons:[
    {season_number:1,air_date:'2009-04-02'},{season_number:2,air_date:'2009-09-24'}
  ],images:{logos:[{iso_639_1:'en',file_path:'/queens-blade.png'}]}};
  const calls = [];
  ctx.tmdb = async (path,params) => {
    calls.push(path);
    if (path === '/find/tt1407599') return {tv_results:[{id:45502,genre_ids:[16]}]};
    assert.equal(path,'/tv/45502');
    assert.equal(params.include_image_language,'ru,en,ja,null');
    return detail;
  };
  runInContext('aoMobileTmdbMatch = async () => ({kind:"tv",id:45502})',ctx);
  assert.equal(await runInContext('aoMobileTmdbArtwork(item,raw)',ctx),detail);
  assert.deepEqual(calls,['/find/tt1407599','/tv/45502']);
  ctx.item.name = 'Клинок королевы [ТВ-2]';
  assert.equal(await runInContext('aoMobileTmdbArtwork(item,raw)',ctx),null);
  ctx.raw.material_data.aired_at = '2009-09-24';
  assert.equal(await runInContext('aoMobileTmdbArtwork(item,raw)',ctx),detail);
  detail.external_ids.imdb_id = 'tt0000001';
  assert.equal(await runInContext('aoMobileTmdbArtwork(item,raw)',ctx),null);
});

test('a TMDB series name can recover the exact AnimeOn installment from subtitle-only search results', async () => {
  const ctx = animeFixture(null);
  ctx.item = {name:'Клинок королевы',origin_name:'クイーンズブレイド',year:2009,type:7,date:'2009-04-02',_tmdb:{external_ids:{imdb_id:'tt1407599'}}};
  const candidates = [
    {anime_url:'first',title:'Клинок королевы: Странствующая воительница',kind:'tv',year:2009},
    {anime_url:'second',title:'Клинок королевы 2: Наследница престола',kind:'tv',year:2009}
  ];
  const records = {
    first:{...candidates[0],title:'Клинок королевы [ТВ-1]',imdb_id:'tt1407599',material_data:{aired_at:'2009-04-02'}},
    second:{...candidates[1],title:'Клинок королевы [ТВ-2]',imdb_id:'tt1515985',material_data:{aired_at:'2009-09-24'}}
  };
  ctx.request = async path => path.startsWith('/api/search?') ? {results:candidates} : records[path.split('/').at(-1)];
  runInContext('aoMobileGet = request',ctx);
  assert.equal(await runInContext('aoMobileExactDetails(item)',ctx),records.first);
  ctx.item.date = '2009-09-24';
  assert.equal(await runInContext('aoMobileExactDetails(item)',ctx),null);
});

test('AnimeOn video stills use its media CDN while older screenshot links keep the API origin', () => {
  const ctx = animeFixture(null);
  const cdn = 'https://ab18cf62-4b99-4613-a8c1-c801eda74545.selcdn.net';
  assert.equal(runInContext('aoMobileImage("/media/vst/1735/1/b34547ff/05.webp")',ctx),cdn+'/vst/1735/1/b34547ff/05.webp');
  assert.equal(runInContext('aoMobileImage("https://api.animeon.co/media/vst/1735/1/b34547ff/05.webp?x=2")',ctx),cdn+'/vst/1735/1/b34547ff/05.webp?x=2');
  assert.equal(runInContext('aoMobileImage("/media/anime/screenshot/4719/1_0.jpg")',ctx),'https://api.animeon.cloud/media/anime/screenshot/4719/1_0.jpg');
  assert.equal(runInContext('aoMobileImage("http://api.animeon.cloud/media/vst/1735/1/example.webp")',ctx),'');
});

test('AnimeOn gallery chooses real episode stills ahead of additional images and skips non-frames', () => {
  const ctx = animeFixture({episode_screenshots:{
    1:['/media/anime/screenshot/4719/1_0.jpg','/media/anime/screenshot/4719/1_1.jpg','/media/anime/screenshot/4719/1_0.jpg'],
    2:['/media/vst/4719/2/abc/01.webp?format=webp','javascript:bad','/api/player'],
    note:['/poster.png'], 3:null
  }});
  const frames = Array.from(runInContext('aoMobileFrames(record)',ctx),x=>x.full);
  assert.deepEqual(frames,[
    'https://api.animeon.cloud/media/anime/screenshot/4719/1_0.jpg',
    'https://ab18cf62-4b99-4613-a8c1-c801eda74545.selcdn.net/vst/4719/2/abc/01.webp?format=webp',
    'https://api.animeon.cloud/media/anime/screenshot/4719/1_1.jpg'
  ]);
  assert.deepEqual(Array.from(runInContext('aoMobileEpisodeStills(record.episode_screenshots[3])',ctx)),[]);
  assert.equal(runInContext('aoMobileFrames({poster:"/poster.jpg"}).length',ctx),0);
});

test('the mobile gallery can open a single real frame without adding an empty or duplicate tab', () => {
  const source = read('details.js'), inserted = [];
  const next = {insertAdjacentHTML:(_position,html)=>inserted.push(html)};
  const ctx = createContext({TMI:(path,size)=>size+path,$:()=>next,X:{pg:{},frames:[],tabs:[['about','About'],['more','More']]}});
  runInContext(source.slice(source.indexOf('function mobileDetailTmdbCover'),source.indexOf('function mobileRenderFrames')),ctx);
  runInContext(source.slice(source.indexOf('function mobileSetDetailFrames'),source.indexOf('const dFact')),ctx);
  runInContext('mobileSetDetailFrames(X,mobileTmdbFrames(["",null,"https://example.invalid/not-a-TMDB-path.jpg"]))',ctx);
  assert.equal(inserted.length,0);
  runInContext('mobileSetDetailFrames(X,mobileTmdbFrames(["/one.webp","/one.webp"]));mobileSetDetailFrames(X,mobileTmdbFrames(["/other.png"]));',ctx);
  assert.equal(inserted.length,1);
  assert.match(inserted[0],/data-dtab="shots"/);
  assert.deepEqual(Array.from(ctx.X.tabs,row=>row[0]),['about','shots','more']);
  assert.deepEqual(Array.from(ctx.X.frames,x=>x.full),['w1280/one.webp']);
});

test('AnimeOn TMDB fallback uses episode stills from the verified continuation season', async () => {
  const ctx = animeFixture(null), calls = [];
  Object.assign(ctx,{
    item:{name:'Клинок королевы [ТВ-2]',type:7}, raw:{aired_at:'2009-09-24'},
    detail:{id:45502,seasons:[{season_number:2,air_date:'2009-09-24'}],images:{backdrops:[{file_path:'/series.png'}]}},
    mobileTmdbFrames:paths=>paths, tmdb:async path=>{calls.push(path);return {season_number:2,episodes:[{still_path:'/season-two.png'}]};}
  });
  assert.deepEqual(Array.from(await runInContext('aoMobileTmdbFrames(item,raw,detail)',ctx)),['/season-two.png']);
  assert.deepEqual(calls,['/tv/45502/season/2']);
  ctx.tmdb = async () => ({season_number:1,episodes:[{still_path:'/wrong-season.png'}]});
  assert.deepEqual(Array.from(await runInContext('aoMobileTmdbFrames(item,raw,detail)',ctx)),[]);
});

test('an episode image retries only that episode and then its title poster', () => {
  const script = read('details.js');
  const classes = new Set();
  const image = { classList:{toggle:(key,on) => on ? classes.add(key) : classes.delete(key)}, remove(){ this.isConnected = false; } };
  const host = {dataset:{},prepend(img){ img.isConnected = true; }};
  const ctx = createContext({URL,host,document:{createElement:() => image}});
  runInContext(script.slice(script.indexOf('function mobileDetailCoverUrl'),script.indexOf('function mobileDetailSetCover')),ctx);
  runInContext('mobileEpisodeArtwork(host,["https://img.example/e1.webp","https://img.example/e1.webp","https://img.example/e1-alt.webp","javascript:foo"],"https://img.example/poster.jpg")',ctx);
  assert.equal(image.src,'https://img.example/e1.webp');
  image.onerror();
  assert.equal(image.src,'https://img.example/e1-alt.webp');
  image.onerror();
  assert.equal(image.src,'https://img.example/poster.jpg');
  assert.ok(classes.has('episode-poster-fallback'));
  image.onerror();
  assert.equal(image.isConnected,false);
});

test('AnimeOn reserves only provider-listed Kodik voices for the exact episode', () => {
  const ctx = animeFixture(null);
  ctx.tracks = {
    AniDUB:{episodes:{1:{link:'//kodikplayer.com/seria/166723/5299/720p'},2:{link:'https://kodikplayer.com/seria/166724/32/720p'}}},
    Persona99:{episodes:{1:{link:'https://kodikplayer.com/seria/166725/34/720p'}}},
    unknown:{episodes:{2:{link:'https://kodikplayer.com.untrusted.test/seria/166726/53/720p'}}}
  };
  const episodes = runInContext('aoMobileReserveCatalog(tracks)',ctx);
  assert.deepEqual([...episodes.keys()],['1','2']);
  assert.deepEqual(Array.from(episodes.get('1'),x=>x.voice),['AniDUB','Persona99']);
  assert.deepEqual(Array.from(episodes.get('2'),x=>x.id),['166724']);
  assert.equal(episodes.get('1')[0].url,'https://kodikplayer.com/seria/166723/5299/720p');
});

function reservePlayerFixture() {
  const ctx = animeFixture(null), writes = [], history = [], launches = [], native = [], canceled = [], nodes = new Map();
  const select = sel => {
    if (!nodes.has(sel)) {
      const classes = new Set();
      nodes.set(sel, {style:{},dataset:{},classList:{
        add: (...items) => items.forEach(x=>classes.add(x)), remove: (...items) => items.forEach(x=>classes.delete(x)),
        contains: x=>classes.has(x), toggle: (x,on) => on ? classes.add(x) : classes.delete(x)
      },setAttribute(){}});
    }
    return nodes.get(sel);
  };
  Object.assign(ctx, {
    window:{}, $:select, document:{body:select('body'),documentElement:select('html')}, setTimeout:()=>0, clearTimeout(){},
    item:{id:'ao:queen',name:'Клинок королевы'},
    choice:{id:'123',voice:'AniDUB',url:'https://kodikplayer.com/seria/123/xyz/720p'},
    next:{id:'789',voice:'AniDUB',url:'https://kodikplayer.com/seria/789/xyz/720p'},
    NATIVE:{
      aoResolveReserve:(...args)=>launches.push(args),aoCancelReserve:id=>canceled.push(id),
      npStart:p=>native.push(JSON.parse(p)),npStop(){},npTracks:()=>'{}',playerMode(){}
    },
    S:{history:[]},NP_UA:'UA',tvClean(){},mobileSourceProgressKey:(provider,video,id,s,e)=>`${provider}~${video}~${id}:${s}:${e}`,
    resumeInfo:key=>key==='external~123~ao:queen:1:1'?{t:175,d:1200}:null,
    storeProgress:(...args)=>writes.push(args),addHistory:(...args)=>history.push(args)
  });
  runInContext(read('player.js') + '\nnpDom=()=>{}; this.catalog=new Map([["1",[choice]],["2",[next]]]);',ctx);
  return {ctx, writes, history, launches, native, canceled, select, run:expr=>runInContext(expr,ctx)};
}

test('reserve stream opens in the Luma player, resumes its own position, and records it after the first frame', () => {
  const {run,writes,history,launches,native,select} = reservePlayerFixture();
  run('aoMobileStartReserve(item,1,choice,catalog)');
  assert.equal(select('#np .np-title span').textContent,'Серия 1 · Резерв');
  assert.equal(launches[0][1],1);
  run('window.lumaAnimeReserveStream(0, JSON.stringify({url:"unexpected"}))');
  assert.equal(native.length,0);
  run('window.lumaAnimeReserveStream(1, JSON.stringify({url:"https://s.solodcdn.com/playlist.m3u8",quality:720}))');
  assert.equal(native[0].startMs,175000);
  assert.equal(native[0].animeReserve,true);
  assert.equal(native[0].referer,'https://kodikplayer.com/');
  run('window.npState({p:175000,d:1200000,b:false,w:true,pl:true})');
  assert.equal(history.length,0);
  assert.equal(writes.length,0);
  run('window.npEvent("firstFrame"); window.npEvent("firstFrame"); window.npState({p:70000,d:1200000,b:false,w:true,pl:true})');
  assert.equal(history.length,1);
  assert.equal(history[0][3].source,'external');
  assert.equal(history[0][3].reserveId,'123');
  assert.deepEqual(writes,[['external~123~ao:queen:1:1',70,1200]]);
});

test('replacing or closing a pending reserve episode discards stale stream callbacks', () => {
  const {run,launches,native,canceled} = reservePlayerFixture();
  run('aoMobileStartReserve(item,1,choice,catalog); npPlayEpisode("1",2)');
  assert.equal(launches[1][0],'https://kodikplayer.com/seria/789/xyz/720p');
  run('window.lumaAnimeReserveStream(1, JSON.stringify({url:"unexpected"})); npClose(true); window.lumaAnimeReserveStream(2, JSON.stringify({url:"also unexpected"}))');
  assert.deepEqual(canceled,[1,2]);
  assert.equal(native.length,0);
});
