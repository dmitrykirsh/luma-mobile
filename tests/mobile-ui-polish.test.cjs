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
