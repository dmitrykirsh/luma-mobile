const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const asset = name => fs.readFileSync('app/src/main/assets/' + name + '.js','utf8');
const section = (name,from,to) => {
  const js = asset(name), first = js.indexOf(from), last = js.indexOf(to,first);
  assert.ok(first >= 0 && last > first, from);
  return js.slice(first,last);
};
const tick = () => new Promise(resolve => setImmediate(resolve));
const vk = '-333_45', rt = 'abc'.repeat(10)+'ab';
const title = () => ({id:'tmdb:tv:123',name:'Сериал',type:2,year:2026,episodes:{'6':[1,2]},
  _tmdb:{},kind:'tv',iframe_uri:'test',_lumaEpisodes:{'6':[1,2]}});
const lumaKey = 'tmdb:tv:123:6:2', vkKey = 'vk~'+vk+'~'+lumaKey, rtKey = 'rutube~'+rt+'~'+lumaKey;

function harness() {
  const nodes = new Map(), commands = [], starts = [], searches = [], messages = [];
  function node(selector) {
    if (!nodes.has(selector)) {
      const cls = new Set();
      nodes.set(selector,{
        style:{},dataset:{},value:'',classList:{add:k=>cls.add(k),remove:k=>cls.delete(k),
          toggle:(k,on)=>on?cls.add(k):cls.delete(k),contains:k=>cls.has(k)},
        setAttribute(){},addEventListener(){},focus(){},contains(){return false;},
      });
    }
    return nodes.get(selector);
  }
  function all(selector,parent) {
    if (!selector.startsWith('[data-')) return [];
    const key = selector.slice(1,-1), prop = key.slice(5).replace(/-([a-z])/g,(_,s)=>s.toUpperCase());
    return [...parent.innerHTML.matchAll(new RegExp(key+'="([^"]*)"','g'))].map(([,value])=>{
      const button = node(prop+':'+value);
      button.dataset[prop]=value;
      return button;
    });
  }
  const d = title(), S = {history:[],seen:{},done:{},progress:{},gone:{}};
  const page = node('page');
  const ctx = vm.createContext({
    d,S,PG:[page],tab:'home',window:{},document:{
      body:{classList:node('body').classList,appendChild(){}},documentElement:node('html'),
      addEventListener(){},createElement:()=>node(Symbol()),
    },
    NATIVE:{
      npCmd:(name,arg)=>commands.push([name,arg]),npStart:raw=>starts.push(JSON.parse(raw)),
      npTracks:()=>'{"speed":1.25}',npStop(){},playerMode(){},
    },
    setTimeout:()=>1,clearTimeout(){},$:node,$$:all,esc:String,LOGO:'logo',ico:String,
    save(){},toast:m=>messages.push(m),tvClean(){},mobilePageSurface:()=>page,alivePg:x=>x===page,
    TYPES:{},NP_UA:'ua',npEmbed:async()=>({}),npSource:(_,s,e)=>({hls:'luma/'+s+'/'+e,duration:3200}),
    fakeSearch:(kind,item,s,e)=>{ searches.push([kind,item.id,s,e]); return [{id:kind==='vk'?vk:rt,title:'Test',duration:3100}]; },
  });
  const run = script => vm.runInContext(script,ctx);
  run(section('app','function seasonsOf(','/* ---------- мелочи интерфейса'));
  run(section('app','window.lumaBack =','window.lumaOpen ='));
  run('let sheetEl = null;\n'+section('settings','function openSheet(','function animeOnStatus('));
  run(section('tmdb','function mobileLumaPlayable(','const tmCache'));
  run(section('details','async function mobilePlayDetail(','async function openDetails('));
  for (const name of ['sources','player','watch-sources']) run(asset(name));
  run(`
    mobileVkPlayable = async id => 'vk/'+id;
    mobileRutubePlayable = async id => 'rutube/'+id;
    vkSearch = async (...args) => fakeSearch('vk',...args);
    rtSearch = async (...args) => fakeSearch('rutube',...args);
  `);
  const state = (p,d=3200000,w=true) => ctx.window.npState({p,d,w,pl:w,b:false});
  const ready = (...args) => {ctx.window.npEvent('ready');state(...args);};
  const open = () => run("mobileWatchMenu(d,'6',2,NP.on)");
  const click = async id => {node(id).onclick();await tick();};
  const np = run('NP');
  const startVK = async () => {await ctx.playMobileSource('vk',d,'6',2,{id:vk});ready(611345);};
  return {d,S,ctx,node,run,np,commands,starts,searches,messages,open,click,ready,state,startVK};
}

test('default episode skips specials, but resuming episode 0 and manual selection keep all original values',()=>{
  const {ctx,S,d,node,open} = harness();
  const episodes = [0,1,2];
  assert.equal(ctx.mobileWatchEpisode(episodes),1);
  assert.equal(ctx.mobileWatchEpisode(episodes,'0'),0);
  assert.equal(ctx.mobileWatchEpisode(episodes,2),2);
  assert.equal(ctx.mobileWatchEpisode([0]),0);
  assert.equal(ctx.mobileWatchEpisode(['0','3','2']),'3');
  assert.deepEqual(episodes,[0,1,2]);
  d.episodes['1'] = episodes;
  S.history.push({id:d.id,season:6,episode:0});
  d.episodes['6'] = episodes;
  open();
  const select = node('[data-source-season]');
  select.onchange({target:{value:'1'}});
  assert.match(node('.watch-body').innerHTML,/value="0" >Серия 0.*value="1" selected>Серия 1.*value="2" >Серия 2/);
  select.onchange({target:{value:'6'}});
  assert.match(node('.watch-body').innerHTML,/value="0" selected>Серия 0/);
});

test('TMDB card switches VK to Luma with the selected timestamp, then Continue opens Luma',async()=>{
  const {d,S,ctx,node,open,click,ready,startVK,starts,np} = harness();
  await startVK();
  ctx.npClose();
  S.progress[lumaKey] = {t:123,d:3200,ts:1};
  open();
  assert.match(node('.watch-body').innerHTML,/data-watch-provider="vk" aria-pressed="true"/);
  await click('watchProvider:luma');
  const options = node('.watch-body').innerHTML;
  assert.match(options,/Продолжить с 10:11/);
  assert.match(options,/Позиция в Luma · 2:03/);
  assert.match(options,/С начала/);
  await click('watchStart:resume');
  assert.equal(starts.at(-1).startMs,611000);
  assert.equal(starts.at(-1).url,'luma/6/2');
  assert.equal(S.history[0].source,'vk');
  ready(611000);
  assert.equal(np.key,lumaKey);
  assert.equal(S.history[0].source,'luma');
  assert.equal(S.history[0].vkId,undefined);
  assert.equal(S.progress[vkKey].t,611);
  assert.equal(S.progress[lumaKey].t,611);
  ctx.npClose();
  await ctx.mobilePlayDetail(d,ctx.seasonsOf(d),'6',2,S.history[0]);
  assert.equal(starts.at(-1).url,'luma/6/2');
  assert.equal(starts.at(-1).startMs,611000);
});

test('inside player VK → Luma → Rutube keeps episode, live position, speed, pause and separate keys',async()=>{
  const {S,open,click,startVK,starts,searches,state,ready,np} = harness();
  await startVK();
  state(721863);
  open();
  await click('watchProvider:luma');
  assert.equal(starts.at(-1).startMs,721863);
  assert.equal(starts.at(-1).playing,true);
  assert.equal(starts.at(-1).speed,1.25);
  assert.equal(S.progress[vkKey].t,721);
  ready(721863);
  state(804339,3200000,false);
  open();
  await click('watchProvider:rutube');
  assert.deepEqual(searches,[['rutube','tmdb:tv:123','6',2]]);
  await click('sourceResult:0');
  assert.equal(starts.at(-1).startMs,804339);
  assert.equal(starts.at(-1).playing,false);
  ready(804339,3100000,false);
  assert.equal(np.key,rtKey);
  assert.equal(np.episode,2);
  assert.equal(S.history[0].source,'rutube');
  assert.equal(S.progress[lumaKey].t,804);
  assert.equal(S.progress[rtKey].t,804);
  assert.equal(S.progress[vkKey].t,721);
});

test('system Back cancels outstanding requests and unpauses only the original source',async()=>{
  const {ctx,open,commands,startVK,starts,click,np} = harness();
  await startVK();
  let resolve;
  ctx.npEmbed = () => new Promise(done=>{resolve=done;});
  open();
  await click('watchProvider:luma');
  ctx.window.lumaBack();
  ctx.window.lumaBack();
  resolve({});
  await tick();
  assert.equal(np.on,true);
  assert.equal(np.provider,'vk');
  assert.equal(starts.length,1);
  assert.deepEqual(commands.slice(-2),[['pause',0],['play',0]]);
});

for(const mode of ['error','short','back','ignored seek']) test('failed switch restores VK without replacing history or destination progress – '+mode,async()=>{
  const {ctx,S,open,click,startVK,starts,np,ready} = harness();
  await startVK();
  S.progress[lumaKey] = {t:52,d:3200};
  open();
  await click('watchProvider:luma');
  if (mode === 'short') ready(299000,299000);
  else if (mode === 'ignored seek') ready(0);
  else if (mode === 'back') ctx.window.lumaBack();
  else ctx.window.npEvent('error');
  assert.equal(starts.at(-1).url,'vk/'+vk);
  assert.equal(starts.at(-1).startMs,611345);
  ready(611345);
  assert.equal(np.key,vkKey);
  assert.equal(S.progress[lumaKey].t,52);
  assert.equal(S.history[0].source,'vk');
});

test('only the card offers season and episode pickers, a different episode never inherits VK progress',async()=>{
  const {ctx,node,open,click,starts,startVK,ready} = harness();
  await startVK();
  ctx.npClose();
  open();
  assert.match(node('.watch-body').innerHTML,/data-source-episode/);
  node('[data-source-episode]').onchange({target:{value:'1'}});
  await click('watchProvider:luma');
  assert.equal(starts.at(-1).url,'luma/6/1');
  assert.equal(starts.at(-1).startMs,0);
  ready(0);
  open();
  assert.doesNotMatch(node('.watch-body').innerHTML,/data-source-episode/);
});

test('a known shorter alternative asks before resetting and can be cancelled',async()=>{
  const {ctx,node,open,click,starts,np,startVK} = harness();
  await startVK();
  ctx.npSource = ()=>({hls:'short',duration:210});
  open();
  await click('watchProvider:luma');
  assert.match(node('.watch-body').innerHTML,/Видео короче/);
  assert.doesNotMatch(node('.watch-body').innerHTML,/data-watch-start="resume"/);
  ctx.window.lumaBack();
  ctx.window.lumaBack();
  assert.equal(starts.length,1);
  assert.equal(np.provider,'vk');
});

test('pending TMDB lookup resolves the selected episode before playback and ignores history from another episode',async()=>{
  const {d,ctx,starts} = harness();
  delete d.iframe_uri;
  let resolve;
  ctx.mobileExactLumaSource = ()=>new Promise(done=>{resolve=done;});
  ctx.mobileWatchLookup(d);
  const opening = ctx.mobilePlayDetail(d,ctx.seasonsOf(d),'6',2,{source:'vk',vkId:vk,season:'6',episode:1});
  assert.equal(starts.length,0);
  resolve({iframe_uri:'test',episodes:{6:[1,2]}});
  await opening;
  assert.equal(starts.length,1);
  assert.equal(starts[0].url,'luma/6/2');
});
