const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('app/src/main/assets/player.js','utf8'),section=src.slice(src.indexOf('function bindTouch()'),src.indexOf('/* полоса перемотки */'));
function setup(live){const listeners={},calls=[],classes={add(){},remove(){}},target={addEventListener:(name,fn)=>listeners[name]=fn,setPointerCapture(){}},other={classList:classes,innerHTML:'',offsetWidth:0},document={addEventListener:(name,fn)=>listeners['document:'+name]=fn};const ctx={document,NP:{on:true,live,menu:'',st:{p:30000,d:300000},scrub:null,ui:false},NATIVE:{npCmd:(...x)=>calls.push(x),getBrightness:()=>0.5,getVolume:()=>0.5},$:s=>s==='#npTouch'?target:other,NPI:{sun:'',vol:'',rew:'',fwd:''},innerWidth:300,innerHeight:600,setTimeout:()=>1,clearTimeout(){},npUi(){},npUiHide(){},paintSeek(){},showThumb(){},hideThumb(){},closeMenu(){}};vm.createContext(ctx);vm.runInContext(section+';bindTouch();',ctx);return {ctx,listeners,calls};}
function tap(h,x){const e={clientX:x,clientY:100,pointerId:1};h.pointerdown(e);h.pointerup(e);}
test('live stream ignores seek gestures but preserves centre pause',()=>{const {ctx,listeners,calls}=setup({});listeners.pointerdown({clientX:100,clientY:100,pointerId:1});listeners.pointermove({clientX:190,clientY:100});listeners.pointerup({clientX:190,clientY:100});assert.equal(ctx.NP.scrub,null);tap(listeners,250);tap(listeners,250);assert.equal(calls.length,0);tap(listeners,150);tap(listeners,150);assert.deepEqual(calls,[['toggle',0]]);});
test('recorded video keeps double-tap seek',()=>{const {listeners,calls}=setup(null);tap(listeners,250);tap(listeners,250);assert.deepEqual(calls,[['seekBy',10000]]);});
test('taps on opposite sides do not trigger an accidental seek',()=>{const {listeners,calls}=setup(null);tap(listeners,30);tap(listeners,270);assert.equal(calls.length,0);});
test('cancelling a seek drag does not change playback position',()=>{const events={},calls=[],target={addEventListener:(n,f)=>events[n]=f,setPointerCapture(){}},rail={getBoundingClientRect:()=>({left:0,width:300})};const ctx={NP:{st:{p:30000,d:300000},scrub:null},NATIVE:{npCmd:(...v)=>calls.push(v)},$:s=>s==='#npSeek'?target:rail,npUi(){},paintSeek(){},showThumb(){},hideThumb(){}};vm.createContext(ctx);const seek=src.slice(src.indexOf('function bindSeek()'),src.indexOf('function showThumb('));vm.runInContext(seek+';bindSeek();',ctx);events.pointerdown({clientX:200,pointerId:1});assert.notEqual(ctx.NP.scrub,null);events.pointercancel();assert.equal(ctx.NP.scrub,null);assert.equal(calls.length,0);events.pointerdown({clientX:150,pointerId:1});events.pointerup();assert.deepEqual(calls,[['seekTo',150000]]);});
test('a swipe between taps does not trigger an accidental double tap',()=>{const {listeners,calls}=setup(null);tap(listeners,30);listeners.pointerdown({clientX:30,clientY:100,pointerId:1});listeners.pointermove({clientX:100,clientY:100});listeners.pointercancel();tap(listeners,30);assert.equal(calls.length,0);});
test('a cancelled touch clears the pending double-tap state',()=>{const {listeners,calls}=setup(null);tap(listeners,250);listeners.pointerdown({clientX:250,clientY:100,pointerId:1});listeners.pointercancel();tap(listeners,250);assert.equal(calls.length,0);});
test('closing a player clears a pending tap before reopening',()=>{const {ctx,listeners,calls}=setup(null);tap(listeners,250);ctx.NP.resetGesture();tap(listeners,250);assert.equal(calls.length,0);});
test('a second finger cancels an in-progress swipe without seeking',()=>{const {ctx,listeners,calls}=setup(null);listeners.pointerdown({clientX:100,clientY:100,pointerId:1,isPrimary:true});listeners.pointermove({clientX:200,clientY:100,pointerId:1});assert.ok(ctx.NP.scrub);listeners.pointerdown({clientX:250,clientY:100,pointerId:2,isPrimary:false});listeners.pointerup({clientX:250,clientY:100,pointerId:2});listeners.pointerup({clientX:200,clientY:100,pointerId:1});assert.equal(ctx.NP.scrub,null);assert.deepEqual(calls,[]);});
test('a second finger and player close cancel a seek-bar drag',()=>{const events={},calls=[],target={addEventListener:(n,f)=>events[n]=f,setPointerCapture(){}},rail={getBoundingClientRect:()=>({left:0,width:300})};const ctx={NP:{st:{p:30000,d:300000},scrub:null},NATIVE:{npCmd:(...v)=>calls.push(v)},$:s=>s==='#npSeek'?target:rail,npUi(){},paintSeek(){},showThumb(){},hideThumb(){}};vm.createContext(ctx);const seek=src.slice(src.indexOf('function bindSeek()'),src.indexOf('function showThumb('));vm.runInContext(seek+';bindSeek();',ctx);events.pointerdown({clientX:200,pointerId:1,isPrimary:true});events.pointerdown({clientX:100,pointerId:2,isPrimary:false});events.pointerup({pointerId:1});assert.equal(ctx.NP.scrub,null);assert.deepEqual(calls,[]);events.pointerdown({clientX:150,pointerId:3,isPrimary:true});ctx.NP.resetSeek();events.pointerup({pointerId:3});assert.equal(ctx.NP.scrub,null);assert.deepEqual(calls,[]);events.pointerdown({clientX:150,pointerId:4,isPrimary:true});events.pointerup({pointerId:4});assert.deepEqual(calls,[['seekTo',150000]]);});
test('a second finger on another player surface cancels the current seek',()=>{const a={},b={},calls=[],touch={addEventListener:(n,f)=>a[n]=f,setPointerCapture(){}},seek={addEventListener:(n,f)=>b[n]=f,setPointerCapture(){}},rail={getBoundingClientRect:()=>({left:0,width:300})},other={classList:{add(){},remove(){}},innerHTML:'',offsetWidth:0},ctx={document:{addEventListener(){}},NP:{live:null,menu:'',st:{p:30000,d:300000},scrub:null},NATIVE:{npCmd:(...x)=>calls.push(x)},$:s=>s==='#npTouch'?touch:s==='#npSeek'?seek:s==='.rail'?rail:other,NPI:{sun:'',vol:'',rew:'',fwd:''},innerWidth:300,innerHeight:600,setTimeout:()=>1,clearTimeout(){},npUi(){},npUiHide(){},paintSeek(){},showThumb(){},hideThumb(){},closeMenu(){}};vm.createContext(ctx);vm.runInContext(src.slice(src.indexOf('function bindTouch()'),src.indexOf('function showThumb('))+';bindTouch();bindSeek();',ctx);a.pointerdown({clientX:100,clientY:100,pointerId:1,isPrimary:true});a.pointermove({clientX:200,clientY:100,pointerId:1});b.pointerdown({clientX:250,pointerId:2,isPrimary:false});a.pointerup({clientX:200,clientY:100,pointerId:1});assert.deepEqual(calls,[]);assert.equal(ctx.NP.scrub,null);b.pointerdown({clientX:150,pointerId:3,isPrimary:true});a.pointerdown({clientX:250,clientY:100,pointerId:4,isPrimary:false});b.pointerup({pointerId:3});assert.deepEqual(calls,[]);assert.equal(ctx.NP.scrub,null);});
test('a second finger outside player controls also cancels the active seek',()=>{const {ctx,listeners,calls}=setup(null);listeners.pointerdown({clientX:100,clientY:100,pointerId:1,isPrimary:true});listeners.pointermove({clientX:200,clientY:100,pointerId:1});assert.ok(ctx.NP.scrub);listeners['document:pointerdown']({pointerId:2,isPrimary:false});listeners.pointerup({clientX:200,clientY:100,pointerId:1});assert.equal(ctx.NP.scrub,null);assert.deepEqual(calls,[]);});

function screenMenu(saved = {}) {
  const ui = new Map(), resized = [], savedImmediately = [];
  const element = selector => {
    if (!ui.has(selector)) ui.set(selector, {
      dataset:{}, children:[], classList:{add(){},remove(){}},
      addEventListener(){}, focus(){}, scrollIntoView(){},
    });
    return ui.get(selector);
  };
  const ctx = vm.createContext({
    window:{}, document:{addEventListener(){}}, S:{player:{...saved}},
    $:element, $$:()=>[], esc:String, setTimeout:()=>1, clearTimeout(){},
    NATIVE:{npSetScreenMode:mode=>resized.push(mode), npTracks:()=>'{}',npCmd(){}},
    save:immediate=>savedImmediately.push(immediate),
  });
  vm.runInContext(src + '\nnpDom();', ctx);
  return {ctx, element, resized, savedImmediately};
}

test('screen menu updates native sizing immediately and restores the choice on reopen', () => {
  const {ctx, element, resized, savedImmediately} = screenMenu();
  assert.deepEqual(resized, ['fit']);
  assert.match(element('#np').innerHTML, /id="npScreen"/);
  element('#npScreen').onclick();
  assert.equal(element('#npMenuTitle').textContent, 'Экран');
  assert.match(element('#npMenuBody').innerHTML, /data-nscreen="fit" aria-pressed="true"/);
  assert.match(element('#npMenuBody').innerHTML, /Заполнить с обрезкой/);
  const choose = mode => {
    ctx.option = {target:{closest:()=>({dataset:{nscreen:mode}})}};
    vm.runInContext('onMenuClick(option)', ctx);
  };
  choose('invalid');
  choose('zoom');
  assert.deepEqual(resized, ['fit', 'zoom']);
  assert.equal(ctx.S.player.screen, 'zoom');
  assert.deepEqual(savedImmediately, [true]);
  vm.runInContext('NP.live = {}; npDom();', ctx);
  element('#npScreen').onclick();
  assert.match(element('#npMenuBody').innerHTML, /data-nscreen="zoom" aria-pressed="true"/);
  choose('fill');
  assert.deepEqual(resized, ['fit', 'zoom', 'fill']);
  assert.deepEqual(screenMenu(ctx.S.player).resized, ['fill']);
  assert.deepEqual(screenMenu({screen:'invalid'}).resized, ['fit']);
});
