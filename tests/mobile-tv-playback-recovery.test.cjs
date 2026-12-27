'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { createContext, runInContext } = require('node:vm');

const assets = path.join(__dirname, '..', 'app', 'src', 'main', 'assets');
const source = name => readFileSync(path.join(assets, name), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
const id = 'c58f502c7bb34a8fcdd976b221fca292';
const media = 'https://bl.rutube.ru/verified.m3u8';
const hls = 'https://zabava-htlive.cdn.ngenix.net/hls/CH_1TVSD/variant.m3u8';
const first = { id:'pervy', tvg:'pervy', name:'Первый канал HD', sources:[{ url:'https://old.invalid/first.mpd' }] };
const other = { id:'other', tvg:'other', name:'Другой канал', sources:[{ url:'https://example.invalid/other.m3u8' }] };

function fixture() {
  const timers = new Map(), nodes = new Map(), eventHandlers = new Map(), started = [], external = [], prepared = [], pages = [];
  const launchOptions = [];
  let sequence = 0, stopped = 0;
  function node() {
    const hidden = new Set();
    return {
      classList:{ add:key=>hidden.add(key), remove:key=>hidden.delete(key), contains:key=>hidden.has(key),
        toggle(key, on) { on ? hidden.add(key) : hidden.delete(key); } },
      replaceChildren(value) { this.child = value; }, querySelector:selector => at(selector), setAttribute() {}, remove() {},
      contentWindow:{ postMessage() {} }
    };
  }
  function at(selector) {
    if (!nodes.has(selector)) nodes.set(selector, node());
    return nodes.get(selector);
  }
  const TVD = { channels:[first,other], timers:{}, list:[] }, NP = {on:false,token:0};
  const window = { addEventListener:(name,fn)=>eventHandlers.set(name,fn), npCue(){} };
  const api = {
    NATIVE:{
      npStart(input) {
        const options = JSON.parse(input);
        launchOptions.push(options);
        started.push(options.url);
      },
      npStop() {}, playerMode() {},
      prepareYoutubeEmbed: video => prepared.push(video), openYoutube: video => external.push(video),
      clearYoutubeEmbed() { stopped++; }
    },
    window, TVD, NP, NP_UA:'test', npDom(){}, npApplySubSize(){}, npSubLast:null, npPaintChips(){}, npUi(){}, closeMenu(){},
    S:{}, tvPx: url=>url, tvNrm: value=>value.toLowerCase(), freeRutubeVideo:()=>true, esc:String, NPI:{check:'✓'},
    tvNowNext:()=>({}), tvStats:()=>({}), tvX:()=>({}), tvIsFav:()=>false, save(){}, toast(){},
    $:at, document:{addEventListener(){},createElement:node,body:node(),documentElement:node()},
    localStorage:{getItem:()=>null,setItem(){}}, location:{origin:'https://liftw.ws'}, AbortController, AbortSignal, URL,
    setTimeout(fn,ms){timers.set(++sequence,{fn,ms});return sequence;}, clearTimeout(key){timers.delete(key);},
    setInterval(fn,ms){timers.set(++sequence,{fn,ms});return sequence;}, clearInterval(key){timers.delete(key);},
    fetch:async () => ({ok:true,json:async()=>({video_balancer:{m3u8:media}})}),
    backBtn:()=>'', pushPage(){const page=node();pages.push(page);return page;}, alivePg:page=>pages.includes(page),
    popPage(){pages.pop()?._onClose?.();}
  };
  const scope = createContext(api);
  return { api, at, started, launchOptions, external, prepared, eventHandlers, stopped:()=>stopped,
    run: code=>runInContext(code, scope), expire(ms){
      for (const [key,timer] of [...timers]) if (timer.ms===ms) { timers.delete(key);timer.fn(); }
    }
  };
}

test('All channels and Rutube prefer their respective First Channel stream, with a native fallback', async () => {
  const f = fixture();
  f.run(source('tv.js'));
  await f.run('tvPlay(TVD.channels[0])');
  assert.deepEqual(f.started, [hls]);
  f.run('tvEvent("error")');
  await flush();
  assert.deepEqual(f.started, [hls, media]);
  f.run('tvEvent("error")');
  assert.equal(f.at('#np .np-live-error').classList.contains('hidden'), false);
  await f.run('TVD.scope="rutube"; tvPlay(TVD.channels[0])');
  assert.equal(f.started.at(-1), media);
  f.expire(8000);
  await flush();
  assert.equal(f.started.at(-1), hls);
  await f.run('tvPlay(TVD.channels[0])');
  f.run('tvEvent("ready"); tvLiveState({b:true,w:true}); tvLiveState({b:false,w:true})');
  f.expire(20000);
  assert.equal(f.started.at(-1), media);
  f.run('tvLiveState({b:true,w:true})');
  f.expire(20000);
  await flush();
  assert.equal(f.started.at(-1), hls);
  assert.ok(f.launchOptions.every(options => options.live && options.startMs === undefined));
});

test('Changing channel cancels the unresolved Rutube stream and leaves the new channel active', async () => {
  const f = fixture();
  let finish, requestedSignal;
  f.api.fetch = (url, { signal }) => { requestedSignal=signal; return new Promise(resolve => { finish=resolve; }); };
  f.run(source('tv.js'));
  const old = f.run('TVD.scope="rutube"; tvPlay(TVD.channels[0])');
  await f.run('tvPlay(TVD.channels[1])');
  assert.equal(requestedSignal.aborted, true);
  finish({ ok:true, json:async()=>({video_balancer:{m3u8:media}}) });
  await old;
  assert.deepEqual(f.started, [other.sources[0].url]);
});

test('The live source picker names both sources and switches only on selection', async () => {
  const f = fixture();
  f.run(source('tv.js'));
  await f.run('tvPlay(TVD.channels[0])');
  const menu = f.run('tvMenu("src")');
  assert.equal(menu.title, 'Источники');
  assert.match(menu.html, /data-tvsource="0" aria-current="true" disabled/);
  assert.match(menu.html, /Прямой поток/);
  assert.match(menu.html, /data-tvsource="1" aria-current="false"/);
  assert.match(menu.html, /Rutube/);
  f.run('tvSelectSource(0); tvSelectSource(12)');
  assert.deepEqual(f.started, [hls]);
  f.run('tvSelectSource(1)');
  await flush();
  assert.deepEqual(f.started, [hls, media]);
  assert.match(f.run('tvMenu("src")').html, /data-tvsource="1" aria-current="true" disabled/);
});

test('YouTube normal entry shows bounded waits and listens only to its own frame', () => {
  const f = fixture();
  const details = source('details.js');
  f.run(details.slice(details.indexOf('let mobileYoutubePage = null'), details.indexOf('function openLightbox(')));
  f.run('openTrailer({src:"YouTube",id:"Ox8ZLF6cGM0"})');
  assert.deepEqual(f.prepared, ['Ox8ZLF6cGM0']);
  assert.deepEqual(f.external, []);
  f.expire(8000);
  assert.equal(f.at('[data-youtube-retry]').classList.contains('hidden'), false);
  f.at('[data-youtube-retry]').onclick();
  f.api.window.lumaMobileYoutubeReady('Ox8ZLF6cGM0', true);
  const frame = f.at('.mobile-youtube-player').child;
  assert.match(frame.src,/^https:\/\/www\.youtube-nocookie\.com\/embed\/Ox8ZLF6cGM0/);
  f.expire(35000);
  assert.equal(f.at('[data-youtube-retry]').classList.contains('hidden'), false);
  const message = f.eventHandlers.get('message'), data = JSON.stringify({event:'infoDelivery',info:{playerState:1,currentTime:1}});
  message({source:{},origin:'https://www.youtube-nocookie.com',data});
  message({source:frame.contentWindow,origin:'https://example.invalid',data});
  assert.equal(f.at('.mobile-youtube-message').classList.contains('hidden'), false);
  message({source:frame.contentWindow,origin:'https://www.youtube-nocookie.com',data});
  assert.equal(f.at('.mobile-youtube-message').classList.contains('hidden'), true);
  f.at('[data-youtube-external]').onclick();
  assert.deepEqual(f.external, ['Ox8ZLF6cGM0']);
  assert.ok(f.stopped() >= 2);
});


test('a late YouTube preparation callback cannot replace a newer retry', () => {
  const f = fixture(), requests = [];
  f.api.NATIVE.prepareYoutubeTrailer = (id, request) => requests.push({id, request});
  const details = source('details.js');
  f.run(details.slice(details.indexOf('let mobileYoutubePage = null'), details.indexOf('function openLightbox(')));
  f.run('openTrailer({src:"YouTube",id:"Ox8ZLF6cGM0"})');
  f.expire(8000);
  f.at('[data-youtube-retry]').onclick();
  assert.equal(requests.length, 2);
  f.api.window.lumaMobileYoutubeReady(requests[0].id, true, requests[0].request);
  assert.equal(f.at('.mobile-youtube-player').child, undefined);
  f.api.window.lumaMobileYoutubeReady(requests[1].id, true, requests[1].request);
  assert.ok(f.at('.mobile-youtube-player').child);
  f.api.window.lumaYoutubeNetworkError(requests[0].request);
  assert.equal(f.at('[data-youtube-retry]').classList.contains('hidden'), true);
  f.api.window.lumaYoutubeNetworkError(requests[1].request);
  assert.equal(f.at('[data-youtube-retry]').classList.contains('hidden'), false);
});
