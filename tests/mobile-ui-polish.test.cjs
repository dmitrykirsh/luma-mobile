const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function source(file,fn) {
  const js = fs.readFileSync('app/src/main/assets/'+file+'.js','utf8');
  const start = js.indexOf(fn);
  assert.ok(start >= 0);
  return js.slice(start,js.indexOf('\n}',start)+2);
}

test('active season scrolls into the visible strip without moving the page or an already visible button',()=>{
  const rail = {scrollWidth:648,clientWidth:320,scrollLeft:0,getBoundingClientRect:()=>({left:16,right:336})};
  const ctx = vm.createContext({});
  vm.runInContext(source('app','function revealMobileChoice('),ctx);
  const show = (left,right) => ctx.revealMobileChoice({parentElement:rail,getBoundingClientRect:()=>({left,right})});
  show(18,107);
  assert.equal(rail.scrollLeft,0);
  show(465,547);
  assert.equal(rail.scrollLeft,330);
  show(138,219);
  assert.equal(rail.scrollLeft,330);
  show(-25,57);
  assert.equal(rail.scrollLeft,170);
});

test('TMDB country labels use the Russian region and keep the original name if the code is missing or unknown',async()=>{
  const countries = [{iso_3166_1:'us',name:'United States'}, {name:'Канада'}, {iso_3166_1:'WWW',name:'Тест'}, {iso_3166_1:'XX',name:'Другое'}];
  const ctx = vm.createContext({tmdb:async()=>({id:42,overview:'Описание',production_countries:countries}),
    tmdbCard:()=>({id:'tmdb:tv:42'}),tvRegion:code=>code==='US'?'США':code});
  vm.runInContext(source('tmdb','async function mobileTmdbInfo('),ctx);
  const get = async()=>[...(await ctx.mobileTmdbInfo({id:42,kind:'tv'})).info.country];
  assert.deepEqual(await get(),['США','Канада','Тест','Другое']);
  delete ctx.tvRegion;
  assert.deepEqual(await get(),countries.map(c=>c.name));
});

test('stacked pages isolate the previous page’s sticky toolbar and positioned cards',()=>{
  const css = fs.readFileSync('app/src/main/assets/style.css','utf8');
  assert.match(css, /\.pg\s*\{[^}]*isolation:\s*isolate\b/);
});

test('audio dynamics keeps the switch label separate from its explanation and restores the selected control',()=>{
  const prefs = {}, calls = [], focused = [], body = {}, title = {};
  const ctx = vm.createContext({
    NP:{menu:'processing'}, npPrefs:()=>prefs, NPI:{check:'✓'},
    NATIVE:{npTracks:()=> '{}',npCmd:(...args)=>calls.push(args)},
    esc:String,save:()=>{},
    $:s=>s==='#npMenuBody'?body:s==='#npMenuTitle'?title:{focus:()=>focused.push(s)}
  });
  vm.runInContext(source('player','function renderMenu(')+'\n'+source('player','function onMenuClick('),ctx);
  ctx.renderMenu();
  assert.equal(title.textContent,'Динамика звука');
  assert.match(body.innerHTML,/aria-checked="false" aria-labelledby="npNightTitle" aria-describedby="npNightHint"/);
  assert.match(body.innerHTML,/<span id="npNightTitle">Выравнивание громкости<\/span>/);
  assert.match(body.innerHTML,/<small id="npNightHint">/);
  assert.equal((body.innerHTML.match(/data-nboost=/g)||[]).length,5);
  const click=dataset=>ctx.onMenuClick({target:{closest:()=>({dataset})}});
  click({nnight:'1'});
  assert.match(body.innerHTML,/aria-checked="true"/);
  click({nboost:'175'});
  click({nnight:'0'});
  assert.deepEqual(calls,[['cinemaNight',1],['cinemaBoost',1.75],['cinemaNight',0]]);
  assert.deepEqual(focused,['[data-nnight]','[data-nboost="175"]','[data-nnight]']);
  assert.equal(prefs.cinemaNight,false);
  assert.equal(prefs.cinemaBoost,1.75);
});
