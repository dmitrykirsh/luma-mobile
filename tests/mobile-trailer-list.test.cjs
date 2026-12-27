const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const read = name => fs.readFileSync('app/src/main/assets/'+name+'.js','utf8');
const details = read('details');
function section(js,start,end) {
  const first = js.indexOf(start), last = js.indexOf(end,first);
  assert.ok(first >= 0 && last > first, start);
  return js.slice(first,last);
}
const videos = [1,1,1,2,3,4,5].map(i=>({
  key:'abcDEF_123'+i,name:'Ролик '+i,site:'YouTube',type:'Trailer',official:true,iso_639_1:'ru',
}));
const trailer = {id:'a'.repeat(32),title:'Гримм (2011) — трейлер',duration:90};
function fixture() {
  let finish, matches=0, rutube=0;
  const matching = new Promise(resolve=>{finish=resolve;});
  const calls = [], opened = [], pg = {};
  const state = {d:{id:123,name:'Гримм',year:2011,type:3},inf:{},tab:'trailers',pg,token:1};
  pg._x = state;
  const ctx = vm.createContext({
    state,pg,DX:state,alive:t=>t===1,alivePg:p=>p===pg,esc:String,ico:String,$$:()=>[],
    NATIVE:{openYoutube(){}},AbortSignal,tmHas:()=>true,tvPx:u=>u,freeRutubeVideo:()=>true,
    tmFind:()=>{matches++;return matching;},
    tmdb:async path=>{calls.push(path);return {id:456,results:[...videos,{...videos[0],key:'bad'}]};},
    fetch:async()=>{rutube++;return {json:async()=>({results:[trailer,trailer]})};},
    openTrailer:item=>opened.push(item),toast(){},
  });
  const run = script => vm.runInContext(script,ctx);
  run(section(read('tmdb'),'function tmdbCardIdentity(','\n}')+'\n}');
  run(section(read('extras'),'const trNrm', 'return [...a, ...b];')+'return [...a, ...b];\n}');
  run(section(details,'function detailTrailers(','const PANELS ='));
  const load = run('({'+section(details,'  async trailers(p','  cast(p')+'}).trailers');
  return {ctx,run,state,finish,calls,opened,load:p=>load(p,state),matches:()=>matches,rutube:()=>rutube};
}

test('open before metadata completes shares the lookup and lists each YouTube key once before limiting to four',async()=>{
  const f = fixture(), old = {}, panel = {};
  const a = f.load(old), b = f.load(panel);
  assert.equal(f.matches(),1);
  assert.ok(f.rutube()>0);
  assert.equal(f.calls.length,0);
  f.finish({tmdb:456,kind:'tv'});
  await Promise.all([a,b]);
  assert.deepEqual(f.calls,['/tv/456/videos']);
  assert.doesNotMatch(old.innerHTML,/YouTube/);
  assert.equal(panel.innerHTML.match(/YouTube/g).length,4);
  assert.equal(panel.innerHTML.match(/Rutube/g).length,1);
  assert.match(panel.innerHTML,/Ролик 4/);
  await f.load({});
  assert.equal(f.calls.length,1);
});

test('native TMDB card uses its own kind and id even before the artwork loads',async()=>{
  const f = fixture();
  f.state.d.id = 'tmdb:movie:456';
  await f.load({});
  assert.equal(f.matches(),0);
  assert.deepEqual(f.calls,['/movie/456/videos']);
});

test('a failed TMDB match leaves Rutube available and permits a retry',async()=>{
  const f = fixture(), panel = {};
  f.ctx.tmFind = async()=>{throw Error('offline');};
  await f.load(panel);
  assert.match(panel.innerHTML,/Rutube/);
  assert.doesNotMatch(panel.innerHTML,/YouTube/);
  f.state.T = {tmdb:456,kind:'tv'};
  await f.load(panel);
  assert.match(panel.innerHTML,/YouTube/);
  assert.deepEqual(f.calls,['/tv/456/videos']);
});

test('a failed videos query or a result from another title cannot replace Rutube',async()=>{
  const f = fixture(), panel = {};
  f.state.T = {tmdb:456,kind:'tv'};
  f.ctx.tmdb = async()=>{throw Error('offline');};
  await f.load(panel);
  assert.match(panel.innerHTML,/Rutube/);
  f.ctx.tmdb = async()=>({id:42,results:videos});
  await f.load(panel);
  assert.match(panel.innerHTML,/Rutube/);
  assert.doesNotMatch(panel.innerHTML,/YouTube/);
});

test('a late response does not redraw a different card',async()=>{
  const f = fixture(), panel = {};
  const loading = f.load(panel);
  f.state.pg._x = {...f.state};
  panel.innerHTML = 'другая карточка';
  f.finish({tmdb:456,kind:'tv'});
  await loading;
  assert.equal(panel.innerHTML,'другая карточка');
  assert.equal(f.state.trList,undefined);
});
