const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function context(){const calls=[];const ctx={URL,URLSearchParams,console,tmdb:async(path)=>{calls.push(path);if(path==='/search/tv')return {results:[{id:9,name:'Naruto: The Ocean Cut',first_air_date:'2002-10-03',popularity:0.1},{id:46260,name:'Наруто',original_name:'ナルト',first_air_date:'2002-10-03',popularity:80}]};if(path==='/tv/46260')return {recommendations:{results:[{name:'Инуяся',original_name:'Inuyasha',first_air_date:'2000-10-16'},{name:'Одинаковое',original_name:'Same',first_air_date:'2001-01-01'}]}};throw Error('wrong title');}};vm.createContext(ctx);vm.runInContext(fs.readFileSync('app/src/main/assets/animeon.js','utf8')+'\nthis.runRecs=aoMobileRecommendations;',ctx);vm.runInContext("aoMobileSearch=async(q)=>q==='Инуяся'?[{id:'ao:inu',name:'Инуяся [ТВ-1]',origin_name:'Inuyasha',year:2000,type:7}]:q==='Одинаковое'?[{id:'ao:a',name:'Одинаковое',year:2001,type:7},{id:'ao:b',name:'Одинаковое',year:2001,type:7}]:[]",ctx);return {ctx,calls};}
test('uses Shikimori recommendations, verifies IDs and excludes franchise titles',async()=>{
  const {ctx}=context();
  vm.runInContext(`aoShikiGet=async()=>[{id:20,russian:'Наруто',status:'released'},{id:21,russian:'Ван-Пис',status:'ongoing'},{id:22,russian:'Другой',status:'released'},{id:23,russian:'Анонс',status:'anons'}];
    aoMobileGet=async(path)=>({results:path.includes(encodeURIComponent('Ван-Пис'))?[{anime_url:'one-21',title:'Ван-Пис',shikimori_id:'21',kind:'tv'}]:path.includes(encodeURIComponent('Другой'))?[{anime_url:'wrong',title:'Другой',shikimori_id:'99',kind:'tv'}]:[{anime_url:'naruto-20',title:'Наруто',shikimori_id:'20',kind:'tv'}]});`,ctx);
  const result=await ctx.runRecs({anime_url:'naruto-20',shikimori_id:'20'},['ao:naruto-20']);
  assert.deepEqual(Array.from(result,x=>x.id),['ao:one-21']);
});
test('does not guess recommendations when the Shikimori identity is missing',async()=>{
  const {ctx}=context();const result=await ctx.runRecs({anime_url:'naruto-20'});assert.equal(result.length,0);
});
test('matches a later anime season to the correct remake',async()=>{const {ctx}=context();ctx.tmdb=async(path)=>{if(path==='/search/tv')return {results:[{id:1,name:'Ранма ½',first_air_date:'1989-04-15'},{id:2,name:'Ranma1/2',first_air_date:'2024-10-05'}]};return {recommendations:{results:[]}};};vm.runInContext('this.matchAnime=aoMobileTmdbMatch',ctx);const result=await ctx.matchAnime({id:'ao:ranma',name:'Ранма 1/2 (2024) 3',origin_name:'Ranma ½ (2024) 3rd Season',year:2026,type:7});assert.equal(result.id,2);});
