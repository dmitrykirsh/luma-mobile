const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const desktop=require('../../app/backup.js');
function android(kind){const S={favs:[],history:[],seen:{},done:{},gone:{},progress:{},secrets:{},extra:{}};const c={S,window:{LumaAnimeOnSecret:{}},save(){},aoAdoptSecret(){}};vm.createContext(c);const file=kind==='mobile'?'app/src/main/assets/backup.js':'../tv/app/src/main/assets/app.js',src=fs.readFileSync(file,'utf8');const code=kind==='mobile'?src:src.slice(src.indexOf('const mergeFavorites ='),src.indexOf('/* ================= API'));vm.runInContext(code+'\nthis.merge=mergeBackup',c);return {state:S,data:S.extra,merge:data=>c.merge({app:'Luma',format:1,data}),importBackup:payload=>c.merge(payload)};}
function pc(){const store={};const backup=desktop({ipcMain:{handle(){}},app:{getVersion:()=>''},getStore:()=>store,saveStore(){},getWindow(){},secrets:{}});return {data:store,merge:data=>backup.applyObj({app:'Luma',data})};}
for(const [name,setup] of [['phone',()=>android('mobile')],['TV',()=>android('tv')],['PC',pc]])test(name+' merges channel additions, removals, old lists and re-additions',()=>{const d=setup(),now=Date.now(),id='tnt';d.merge({tvFav:[id,'legacy']});assert.deepEqual(Array.from(d.data.tvFav),[id,'legacy']);d.merge({tvFav:[],tvFavMeta:{[id]:{on:false,ts:now}}});assert.deepEqual(Array.from(d.data.tvFav),['legacy']);d.merge({tvFav:[id,'legacy']});assert.deepEqual(Array.from(d.data.tvFav),['legacy']);d.merge({tvFav:[id],tvFavMeta:{[id]:{on:true,ts:now-1}}});assert.deepEqual(Array.from(d.data.tvFav),['legacy']);d.merge({tvFav:[id],tvFavMeta:{[id]:{on:true,ts:now+1}}});assert.deepEqual(new Set(d.data.tvFav),new Set([id,'legacy']));d.merge({tvFavMeta:{[id]:{on:false,ts:now+1}}});assert.equal(d.data.tvFav.includes(id),false);});
for (const [name,kind] of [['phone','mobile'],['TV','tv']]) {
  test(name+' accepts a legacy Lift backup without optional metadata',()=>{
    const target=android(kind);
    target.importBackup({app:'Lift',data:{tvFav:['legacy'],favs:[{id:42}],seen:{'42:1':['1']},progress:{'42:1:1':{t:50,d:400}}}});
    assert.deepEqual(Array.from(target.data.tvFav),['legacy']);
    assert.deepEqual(Array.from(target.state.favs,x=>x.id),[42]);
    assert.equal(target.state.progress['42:1:1'].t,50);
  });
  test(name+' rejects malformed backups before changing local data',()=>{
    const target=android(kind);
    target.merge({favs:[{id:1}],tvFav:['local']});
    const invalid=[
      {data:{favs:[{id:2}]}},
      {app:'Other',data:{favs:[{id:2}]}},
      {app:'Luma',data:{favs:[{id:2}],tvStats:{broken:null}}},
      {app:'Luma',data:{favs:[{id:2}],progress:{broken:null}}},
      {app:'Luma',data:{favs:[{id:2}],done:{broken:false}}},
      {app:'Luma',data:{favs:[{id:2}],lists:{}},secrets:[]}
    ];
    for (const payload of invalid) assert.throws(()=>target.importBackup(payload),/FORMAT/);
    assert.deepEqual(Array.from(target.state.favs,x=>x.id),[1]);
    assert.deepEqual(Array.from(target.data.tvFav),['local']);
  });
}
test('channel timestamps advance even when local clock is behind',()=>{for(const file of ['app/src/main/assets/tvdata.js','../tv/app/src/main/assets/tv.js']){const src=fs.readFileSync(file,'utf8'),line=src.split(/\r?\n/).find(x=>x.startsWith('function tvToggleFav(')),future=Date.now()+100000;const x={tvFav:['tnt'],tvFavMeta:{tnt:{on:true,ts:future}}},c={tvX:()=>x,tvFavs:()=>x.tvFav,save(){}};vm.createContext(c);vm.runInContext(line+'\nthis.toggle=tvToggleFav',c);c.toggle('tnt');assert.equal(x.tvFavMeta.tnt.on,false);assert.ok(x.tvFavMeta.tnt.ts>future);c.toggle('tnt');assert.equal(x.tvFavMeta.tnt.on,true);}});
test('PC channel toggle persists both the timestamped change and the visible list',()=>{const src=fs.readFileSync('../app/renderer/tv.js','utf8'),block=src.slice(src.indexOf('const tvFav ='),src.indexOf('const tvStat =')),future=Date.now()+100000,state={tvFav:['tnt'],tvFavMeta:{tnt:{on:true,ts:future}}},saved=[],c={state,persist:k=>saved.push(k)};vm.createContext(c);vm.runInContext(block+';this.toggle=tvToggleFav',c);assert.equal(c.toggle('tnt'),false);assert.equal(state.tvFavMeta.tnt.on,false);assert.ok(state.tvFavMeta.tnt.ts>future);assert.deepEqual(saved,['tvFavMeta','tvFav']);assert.equal(c.toggle('tnt'),true);assert.equal(state.tvFavMeta.tnt.on,true);});
