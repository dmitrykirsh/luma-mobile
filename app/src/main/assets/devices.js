'use strict';
// Same panel on Windows, Android TV and phone. No untrusted HTML or command strings cross the bridge.
(() => {
const mode = document.currentScript.dataset.platform;
const icons={
tv:'M3 4H21V17H3ZM8 21H16M12 17V21',pc:'M4 4H20V16H4ZM2 20H22L20 16H4Z',phone:'M7 2H17Q18 2 18 3V21Q18 22 17 22H7Q6 22 6 21V3Q6 2 7 2ZM11 18H13',home:'M3 11L12 3 21 11V21H15V14H9V21H3Z',add:'M12 4V20M4 12H20',close:'M5 5L19 19M19 5L5 19',back:'M19 12H5M12 5L5 12 12 19',go:'M9 5L16 12 9 19',check:'M4 12L9 17 20 6',reset:'M4 9A8 8 0 1 1 5 17M4 3V9H10',help:'M22 12A10 10 0 1 1 2 12 10 10 0 1 1 22 12M9 9A3 3 0 1 1 14 11Q12 12 12 14M12 17V17.1',warn:'M12 3L22 20H2ZM12 10V13M12 16V16.2',qr:'M3 3H9V9H3ZM15 3H21V9H15ZM3 15H9V21H3ZM15 15H18V18H21M15 20V21',external:'M9 5H4V20H19V15M13 4H20V11M20 4L10 14',wifi:'M2 8Q12 0 22 8M5 12Q12 6 19 12M8 16Q12 12 16 16M12 20V19.8',remote:'M8 2H16Q18 2 18 4V20Q18 22 16 22H8Q6 22 6 20V4Q6 2 8 2ZM15 9A3 3 0 1 1 9 9 3 3 0 1 1 15 9M10 16H14',
lock:'M5 10H19V21H5ZM8 10V7A4 4 0 0 1 16 7V10M12 14V17',play:'M6 4L20 12 6 20Z',down:'M12 3V16M6 10L12 16 18 10M4 17V21H20V17'};
const ic=x=>x?`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[x]}"/></svg>`:'';
const btn=(a,t,c='btn',i='')=>`<button type="button" class="${c}" data-act="${a}">${ic(i)}${t}</button>`;
const info=(title,t,ok=false)=>`<div class="notice ${ok?'ok':''}">${ic(ok?'check':'warn')}<div><b>${title}</b><p>${t}</p></div></div>`;
const actions=(...a)=>`<div class="actions">${a.join('')}</div>`;
const line=(i,t,v,r='',c='')=>`<div class="line flex"><div class="product">${i==='logo'?lumaLogo({wordmark:false,height:29}):ic(i)}</div><div class="grow"><b>${t}</b><span class="sub">${v}</span></div><div class="right ${c}">${r}</div></div>`;
const choice=(a,i,t,s)=>`<button class="choice" data-act="${a}"><span class="glyph">${ic(i)}</span><span class="grow"><b>${t}</b><span class="sub">${s}</span></span>${ic('go')}</button>`;
const art=()=>`<div class="art"><svg viewBox="0 0 238 146" aria-hidden="true"><defs><linearGradient id="sky" x2=".85" y2="1"><stop stop-color="#382b50"/><stop offset=".46" stop-color="#ad536d"/><stop offset=".82" stop-color="#ffad76"/><stop offset="1" stop-color="#fec293"/></linearGradient><linearGradient id="mt" x2="0" y2="1"><stop stop-color="#492945"/><stop offset="1" stop-color="#21192f"/></linearGradient><clipPath id="screen"><rect x="11" y="12" width="216" height="118" rx="3"/></clipPath></defs>
<path d="M37 129L26 140M201 129L212 140" stroke="#08090c" stroke-width="5" stroke-linecap="round"/><rect x="7" y="8" width="224" height="126" rx="6" fill="#08090c" stroke="#595963"/>
<g clip-path="url(#screen)"><rect x="11" y="12" width="216" height="118" fill="url(#sky)"/><circle cx="163" cy="63" r="20" fill="#ffdb9a"/>
<path d="M10 95L42 73 60 81 98 57 128 79 151 68 180 81 217 49 240 57V133H10Z" fill="#944460"/>
<path d="M10 68L32 62 47 74 61 75 82 92 97 91 113 99 133 90 166 81 184 90 211 71 237 61V138H10Z" fill="#663553"/>
<path d="M10 74L32 81 60 94 98 103 122 114 145 100 177 97 188 85 237 73V135H10Z" fill="url(#mt)"/>
<path d="M10 94L38 102 66 106 86 119 123 126 186 115 207 98 230 95V135H10Z" fill="#191625"/>
<path stroke="#ffd9bc" opacity=".65" d="M39 39h35M61 35h24M118 51h20m50-11h29"/><g fill="#fff6e2"><circle cx="61" cy="24" r="1"/><circle cx="101" cy="40" r=".8"/><circle cx="182" cy="23" r=".8"/></g></g></svg></div>`;

const lumaLogo = (opts) => window.lumaLogo?.(opts) || LOGO.replace('<svg ', `<svg aria-hidden="true" height="${opts.height}" `)+(opts.wordmark===false?'':'<b class="wordmark">LUMA</b>');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const apps = {
  tv: ['Luma TV','tv','Кинотеатр для Android TV','tv'],
  launcher: ['Luma Launcher','launcher','Главный экран для Android TV','home'],
  phone: ['Luma для Android','mobile','Приложение для телефона','phone'],
  pc: ['Luma для Windows','desktop','Установщик для ПК','pc']
};
const url = k => `https://github.com/dmitrykirsh/luma-${apps[k][1]}/releases/latest`;
const ext = k => btn('open-'+k,'GitHub','btn','external');
const primary = (a,t,i) => btn(a,t,'btn primary',i);
const releaseNewer = (a,b) => {
  const name = s => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(s)?.slice(1).map(Number);
  const x = name(a), y = name(b);
  if (!x || !y) return null;
  const first = x.findIndex((v,i)=>v!==y[i]);
  return first === -1 ? 0 : Math.sign(x[first]-y[first]);
};
let qrLib;
async function qr(k) {
  if (!window.qrcode) {
    if (!qrLib) qrLib = new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.onload = resolve;
      script.onerror = () => {qrLib = null;reject(new Error('Не удалось загрузить модуль QR-кодов.'));};
      script.src = 'qrcode.js';
      document.head.appendChild(script);
    });
    await qrLib;
  }
  const q = window.qrcode(0,'M');
  q.addData(url(k)); q.make();
  return `<div class="qr">${q.createSvgTag({cellSize:4,margin:16,scalable:true})}</div>`;
}

// Keep pairing data in memory only. Discard late native replies after timeout.
let seq = 0;
const pending = new Map();
const available = () => Boolean(mode==='pc' ? window.lift?.devices : window.LumaDevices?.postMessage);
function receive(event) {
  let response;
  try { response=JSON.parse(event.data); } catch { return; }
  const entry=pending.get(response?.id);
  if (entry) {pending.delete(response.id);clearTimeout(entry.timer);entry.resolve(response.result);}
}
async function call(op,args={}) {
  if (!available()) {
    if (op==='open' && Object.prototype.hasOwnProperty.call(apps,args.app)) {
      if (mode==='pc' && window.lift?.openExternal) return window.lift.openExternal(url(args.app));
      if (typeof NATIVE!=='undefined' && NATIVE?.openUrl) return NATIVE.openUrl(url(args.app));
    }
    throw new Error('В этой версии нет доступа к устройствам. Обновите Luma и Android System WebView.');
  }
  const result = mode==='pc' ? await window.lift.devices(op,args) : await new Promise((resolve,reject)=>{
    const id = 'd'+(++seq);
    const timer=setTimeout(()=>{
      pending.delete(id);
      reject(new Error('Время ожидания истекло. Перед повтором обновите сведения о телевизоре.'));
    }, op==='execute'? 600000 : op==='plan'? 180000 : 90000);
    window.LumaDevices.onmessage=receive;
    pending.set(id,{resolve,timer});
    try { window.LumaDevices.postMessage(JSON.stringify({id,op,args})); }
    catch (e) { clearTimeout(timer);pending.delete(id);reject(e); }
  });
  if (!result?.ok) throw Object.assign(new Error(result?.error || 'Нет ответа от устройства.'),{code:result?.code});
  return result;
}

let host, shadow, root, dlg, opener, current, page, exitFocus, step, busy, lastAction;
let devices=[], versions={}, hint='', versionHint='', scanning=false, loading=false, showDetail=false;
let dest={}, chosen={}, plan=null, awaiting=null, lost=null, homeTest=null, session=0, loadToken=0;
const $ = s=>shadow.querySelector(s);
const narrow = ()=>innerWidth<=740;
const self = ()=>current?.id==='self';
const tv = ()=>current?.data;
const issue = x=>esc(String(x?.message || x || 'Не удалось получить ответ').slice(0,320));
const ip = x => /^(?:\d{1,3}\.){3}\d{1,3}$/.test(x) && x.split('.').every(n=>+n<256);
const port = x => /^\d{1,5}$/.test(x) && +x>0 && +x<=65535;
const kind = c=>c.kind==='desktop'?'pc':c.kind==='mobile'?'phone':'tv';
const localTarget = {name:'Этот телевизор',kind:'tv',id:'self'};
const isTV = c=>kind(c)==='tv';
const title = c=>esc(c?.data?.name || c?.name || 'Телевизор');
const label = c=>c.id==='self'?'Этот телевизор':c.data?'ADB подключён':
  c.kind==='mobile'?'Телефон':c.kind==='desktop'?'Компьютер':c.kind==='android'?'Устройство Android':c.pairPort?'Сопряжение по коду':c.host||'Проверить подключение';
function product(id) {
  const v=tv()[id], nv=versions[id], cmp=releaseNewer(v,nv);
  const detail = !v?'Не установлено':cmp<0?esc(v)+' → '+esc(nv):'Версия '+esc(v);
  return line(id==='tv'?'logo':'home',apps[id][0],detail,
    !nv?'':!v?'Доступно':cmp===1?'Новее релиза':cmp===0?'Актуально':cmp===-1?'Обновить':'На GitHub '+esc(nv),
    cmp===0?'good':cmp===-1?'warn':'faint');
}
function downloads() {
  const cards = Object.entries(apps).map(([k,[t,,desc,i]])=>
    `<article class="panel download"><div class="row"><span class="glyph">${ic(i)}</span><div class="grow"><h3>${t}</h3>
    <span class="sub">${versions[k]?esc(versions[k])+' на GitHub':'Последний релиз на GitHub'}</span></div></div>
    <p>${desc}</p>${actions(ext(k),btn('qr-'+k,'QR-код','btn','qr'))}</article>`);
  return `<div class="cards">${cards.join('')}</div>`;
}
function list() {
  const rows=devices.map((c,i)=>`<button class="dev ${c===current?'active':''}" aria-pressed="${c===current}" data-act="dev-${i}">
    <span class="glyph">${ic(kind(c))}</span><span class="grow"><b>${title(c)}</b><span class="sub">${esc(label(c))}</span></span>${ic('go')}</button>`);
  return `<aside><div class="between"><div class="kicker">В вашей сети</div>${btn('scan',scanning?'Поиск…':'Обновить','mini','reset')}</div>
    ${rows.join('')}${!devices.length?`<p class="note">${scanning?'Ищем устройства Luma…':'Устройства не найдены. Проверьте Wi-Fi или введите адрес ТВ.'}</p>`:''}
    ${!devices.length&&narrow()?primary('add','Подключить ТВ','add'):''}
    ${hint?`<p class="note warn">${hint}</p>`:''}
    ${mode==='pc'&&!adbReady?btn('open-tools','Скачать Platform Tools','btn outline','external'):''}
    <p class="note">Синхронизация передаёт историю и избранное. Для установки на ТВ понадобится отдельное разрешение.</p>
    ${btn('downloads','Все приложения Luma','btn outline','down')}</aside>`;
}
function detail() {
  const c=current;
  if (c&&!isTV(c)) {
    const k=kind(c);
    return `<article class="panel"><div class="hero"><div><div class="status good"><i class="dot"></i>В сети</div><h2>${title(c)}</h2>
      <span class="sub">${esc(label(c))}</span></div><span class="glyph">${ic(k)}</span></div><div class="content">
      <p class="note">Откройте настройки Luma на ${k==='pc'?'ПК':'телефоне'}, затем «Устройства», чтобы подключить телевизор.</p>
      ${actions(ext(k),btn('qr-'+k,'QR-код','btn','qr'))}</div></article>`;
  }
  const x=tv(), here=self(), status=here?'Это устройство':x?'ADB подключён':!c?'Android TV':lost===c?'Нужно подключить заново':'Ожидает подключения';
  const sub = [x?.sdk?'Android TV '+esc(({24:'7',25:'7.1',26:'8',27:'8.1',28:'9',29:'10',30:'11',31:'12',32:'12L',33:'13',34:'14',35:'15',36:'16'})[x.sdk]||'· API '+x.sdk):'',esc(x?.host||c?.host||'')].filter(Boolean).join(' · ');
  let message='',buttons='',rows='',more='';
  if (!x) {
    message = here?info('Сведения об этом ТВ',c.error||'Проверяем приложения и главный экран…',!c.error):
      info(c?'Подтвердите доступ на ТВ':'Установка на телевизор',c?'Убедитесь, что это ваш телевизор. Для первого подключения понадобится пульт.':'Установите Luma TV вместе с лаунчером или выберите одно приложение. Телевизор и это устройство должны быть в одной сети.',!c);
    buttons = here?primary('inspect','Проверить ещё раз','reset')+btn('handoff','Передать настройку'):
      primary(c?'connect':'add',c?'Подключиться':'Подключить ТВ','wifi')+btn('downloads','Скачать вручную');
  } else {
    rows=product('tv')+product('launcher')+
      line('remote','Кнопка «Домой»',!x.launcher?'Требуется Luma Launcher':x.home==null?(self()?'Проверить выбор через ПК или телефон':'Главный экран не определён'):x.home?'Главный экран · Luma Launcher':'Выбран другой главный экран',
        !x.launcher?'':x.service?'Служба активна':x.restricted?'Доступ ограничен':x.service===false?'Служба отключена':'Статус неизвестен',x.service?'good':x.restricted?'warn':'faint');
    const update=['tv','launcher'].some(k=>!x[k]||releaseNewer(x[k],versions[k])===-1);
    const newer=['tv','launcher'].some(k=>releaseNewer(x[k],versions[k])===1);
    const needsHelp=x.launcher&&homeTest!==true&&(homeTest===false||x.restricted&&!x.service||x.home&&x.service===false);
    if (x.watch!==false&&!here) {
      message=info(x.watch?'На телевизоре открыто приложение':'Не удалось проверить активное окно','Чтобы не прервать просмотр, вернитесь на главный экран ТВ. Затем проверьте состояние ещё раз.');
      buttons=primary('inspect','Проверить снова','reset');
    } else {
      if (needsHelp) {
        message=x.restricted&&!x.service?info('Служба пульта недоступна','Android ограничил настройки лаунчера. Можно проверить разрешения без переустановки.'):
          homeTest===false?info('Открылся другой экран','Проверьте назначение главного экрана и службу пульта. Google TV останется доступен.'):
          info('Проверьте кнопку «Домой»','Luma назначена главным экраном. Служба пульта отключена. Если открывается Google TV, проверьте разрешения.');
        buttons=primary('repair','Настроить «Домой»','remote')+btn('plan',update?'Установить или обновить':'Настроить ТВ');
      } else if (update) {
        message=info(!x.tv&&!x.launcher?'Настроить телевизор за один раз':x.tv&&x.launcher?'Есть обновление':'Завершить настройку',here?'Android запрашивает подтверждение для каждого приложения отдельно.':'Выберите приложения и проверьте план перед установкой.',true);
        buttons=primary('plan',!x.tv&&!x.launcher?'Установить комплект':x.tv&&x.launcher?'Обновить приложения':'Настроить ТВ','down');
        if (x.launcher) buttons+=btn('repair','Кнопка «Домой»');
      } else {
        message=info(newer?'Локальная версия новее':'Оба приложения установлены',newer?'Сохраним установленную версию.':homeTest?'Проверка «Домой» прошла успешно.':'Можно проверить кнопку «Домой» и изменить настройки.',true);
        buttons=primary('test','Проверить «Домой»','remote')+btn('repair','Настроить ТВ');
      }
    }
    if (here) buttons+=btn('handoff','Передать настройку','btn','phone');
    more=`<div class="more">${buttons.includes('data-act="inspect"')?'':btn('inspect','Проверить состояние','mini','reset')}${here?'':btn('forget','Отключиться','mini')}</div>`;
  }
  return `<article class="panel"><div class="hero"><div class="grow"><span class="status ${x?'good':'faint'}"><i class="dot"></i>${status}</span>
    <h2>${title(c)}</h2>${sub?`<span class="sub">${sub}</span>`:''}</div>${art()}</div>
    <div class="content">${rows}${message}${actions(buttons)}${more}</div></article>`;
}


let adbReady=true, loadReleases=0;
function select(item) {
  current=item;
  showDetail=Boolean(item);
  chosen={};plan=null;awaiting=null;homeTest=null;
}
function render(focus='',scrollTop=false) {
  if (!host) return;
  const slim=narrow(), detailView=slim&&showDetail&&current, last=shadow.activeElement?.dataset.act;
  root.parentElement.className='devices '+(mode==='phone'?'mobile':mode)+(slim?' narrow':'');
  root.innerHTML=`<div class="crumb between">
    <button class="mini brand" data-act="exit" aria-label="Назад в настройки">${ic('back')}${lumaLogo({height:30})}<span class="divider"></span><span class="faint">Настройки</span></button>
    ${btn('help','Как это работает','mini','help')}</div>
    <div class="title between"><h1>Устройства</h1>${btn('add',mode==='tv'?'Другой ТВ':'Подключить ТВ','btn outline','add')}</div>
    <div class="tabs">${btn('devices','Мои устройства',page==='devices'?'on':'')}${btn('downloads','Скачать Luma',page==='downloads'?'on':'')}</div>
    ${page==='downloads'?downloads():`<div class="grid">${detailView?btn('list','Все устройства','mini','back'):list()}${!slim||detailView?detail():''}</div>`}
    ${versionHint||loading?`<div class="footer">${loading?'Проверяем релизы…':versionHint+btn('releases','Проверить ещё раз','mini','reset')}</div>`:''}`;
  if (scrollTop) host.scrollTop=0;
  if (dlg.open) return;
  const requested=focus||(scrollTop?'':last);
  const target=(requested&&root.querySelector('[data-act="'+requested+'"]'))||
    root.querySelector(page==='downloads'?'.download button':'.primary,.dev.active')||root.querySelector('button');
  target?.focus({preventScroll:true});
  if (mode==='tv'&&target&&focus&&!scrollTop) target.scrollIntoView({block:'nearest'});
}
function closeModal(focus='') {
  if (dlg.open) dlg.close();
  plan=null;lastAction='';awaiting=null;step='';
  render(focus||exitFocus);
}
function modal(title,html,name='',focus='') {
  if (!dlg.open) exitFocus=shadow.activeElement?.dataset.act;
  step=name;
  dlg.innerHTML=`<div class="modal"><div class="between top"><h2 id="modalHeading">${title}</h2>
    ${name==='loading'?'':`<button class="iconbutton" aria-label="Закрыть" data-act="cancel">${ic('close')}</button>`}</div>${html}</div>`;
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop=0;
  const target=focus?dlg.querySelector(focus):dlg.querySelector('input:not(:disabled),.choice,.primary:not(:disabled),.btn');
  const el=target||dlg.querySelector('button')||dlg;
  el.focus({preventScroll:true});
}
function error(text,...extra) {
  modal('Не удалось продолжить',`<p role="alert">${text}</p>`+actions(btn('cancel','Закрыть'),...extra),'error');
}
let operationId=0;
const canLeave=()=>['connect','pair','inspect','plan'].includes(busy);
function stopWaiting() {
  if (!canLeave()) return;
  ++operationId;
  busy='';
  closeModal();
}
async function request(op,args,title,description,complete,fail) {
  if (busy) return;
  const token=session, operation=++operationId;
  busy=op;
  modal(title,`<div class="row"><i class="spin"></i><p role="status">${description}</p></div>`+
    (op==='execute'?'<p class="note">Если появится системное окно, подтвердите установку. Сверим версии после завершения.</p>':'')+
    (canLeave()?actions(btn('stop','Закрыть ожидание')):''),'loading');
  try {
    const result=await call(op,args);
    if (token!==session || operation!==operationId) {
      if (op==='connect' && result.device?.id) call('forget',{id:result.device.id}).catch(()=>{});
      return;
    }
    busy='';
    complete(result);
  } catch(e) {
    if (token!==session||operation!==operationId) return;
    busy='';
    if (fail) fail(e);
    else error(issue(e));
  }
}
function upsert(c,x) {
  if (!x?.id || (c.id==='self') !== (x.id==='self')) throw new Error('Не удалось подтвердить выбранный телевизор.');
  c.data=x; c.name=x.name||c.name; c.host=x.host||c.host;
  if (!devices.includes(c)) devices.unshift(c);
  if (c===lost) lost=null;
}
async function scan() {
  if (scanning) return;
  const token=++loadToken;
  scanning=true; hint=''; render();
  try {
    const result=await call('discover');
    if (token!==loadToken) return;
    adbReady=result.adbAvailable!==false;
    hint=esc(result.hint || (!adbReady?'ADB недоступен. Проверьте настройки разработчика.':''));
    const matches=devices.filter(c=>c.id==='self'||c.data||c===lost);
    for(const c of (result.devices||[]).slice(0,40)){
      if (c.id==='self'||!['tv','android','adb','mobile','desktop'].includes(c.kind)) continue;
      if (matches.some(old=>c.id&&old.id===c.id||c.host&&old.host===c.host&&isTV(old)&&isTV(c)&&old.data)) continue;
      matches.push(c);
    }
    devices=matches;
    if (!devices.includes(current)) {
      const wasOpen=showDetail;
      select(devices.find(isTV)||devices[0]);
      showDetail=wasOpen&&Boolean(current);
    }
  } catch(e) {
    if (token===loadToken) hint=issue(e);
  } finally {
    if (token===loadToken) {scanning=false;render();}
  }
}
async function releases() {
  if (loading) return;
  const token=++loadReleases;
  loading=true;versionHint='';versions={};render();
  try {
    const result=await call('releases');
    if (token!==loadReleases) return;
    versions=result.versions||{};versionHint=esc(result.hint || (!versions.tv||!versions.launcher?'Не все данные GitHub доступны.':''));
  } catch(e) {
    if (token===loadReleases) versionHint=issue(e);
  } finally {
    if (token===loadReleases) {
      loading=false;render();
      if (step==='waiting-releases') openPlan();
    }
  }
}
function inspect(after) {
  const c=current;
  request('inspect',{id:c.data?.id||c.id},'Проверяем телевизор',title(c),r=>{
    upsert(c,r.device);
    if (after) after();
    else closeModal();
  },e=>offline(c,e));
}
function offline(c,e,unknown=false) {
  delete c.data;
  if (c.id==='self') c.error=issue(e);
  else lost=c;
  plan=null;awaiting=null;
  error(issue(e)+(unknown?'<br><br>Результат установки пока неизвестен. Сначала сверьте версии на телевизоре.':''),c.id==='self'?btn('inspect','Проверить'):primary('connect','Подключиться снова','wifi'));
}
function connection(c={}) {
  if (mode==='pc'&&!adbReady) return error(hint || 'Установите Android SDK Platform Tools и откройте раздел заново.',primary('open-tools','Platform Tools','external')+btn('rescan','Обновить'));
  dest={...c};
  if (c===current||devices.includes(c)) dest.ref=c;
  const known=c.host?' · '+esc(c.host):'';
  const direct=mode==='pc' && c.id && c.kind==='adb' ? choice('serial','tv','Проверить подключённый ТВ','Сверим модель и версии приложений') : '';
  modal('Подключение по ADB',`<p class="sub">${c.name?title(c)+known+'. ':''}Подтверждайте доступ только своему устройству. ADB даёт широкие права управления телевизором.</p>`+
    direct+choice('wireless','lock','Беспроводная отладка','Сопряжение по шестизначному коду')+
    choice('network','wifi',c.pairPort||c.port&&c.port!==5555?'Уже сопряжено':'Отладка по сети','IP-адрес и порт подключения')+
    `<p class="note">Включите отладку в настройках разработчика на телевизоре. Оба устройства должны быть в одной сети.</p>`,'connect');
}
function add() {
  // Snapshot candidates so an in-flight rescan cannot switch targets underneath a click.
  const found=devices.filter(c=>c.id!=='self'&&!c.data&&isTV(c));
  if (!found.length) return connection();
  candidates=found;
  modal('Добавить телевизор',found.map((c,i)=>choice('candidate-'+i,'tv',title(c),esc(c.host||label(c)))).join('')+
    choice('manual','add','Ввести адрес вручную','По коду или с подтверждением на ТВ'),'add');
}
let candidates=[];
const field=(key,title,value='',n=5,numeric=true)=>`<label class="field">${title}<input id="${key}" type="${key==='pin'?'password':'text'}" ${numeric?'inputmode="numeric"':''} value="${esc(value)}" maxlength="${n}" autocomplete="off" spellcheck="false" autocapitalize="off"></label>`;
function endpoint(pair,message='') {
  const intro=pair?'На ТВ откройте «Для разработчиков» → «Беспроводная отладка» → «Сопряжение с помощью кода». Введите адрес, порт и код из этого окна.':
    dest.paired?'Сопряжение выполнено. На основном экране беспроводной отладки найдите порт подключения. Он отличается от порта сопряжения.':
    'Введите адрес и порт подключения с экрана ТВ. Для отладки по сети часто используется порт 5555. Подтвердите запрос на телевизоре.';
  modal(pair?'Сопряжение с ТВ':'Адрес телевизора',`<p class="sub">${intro}</p>`+field('host','IP-адрес',dest.host,15,false)+
    field('port',pair?'Порт сопряжения':'Порт подключения',pair?dest.pairPort:dest.port||(dest.paired||dest.pairPort?'':5555))+
    (pair?field('pin','Шестизначный код Android','',6):'')+
    `<p class="warn" role="alert" id="err">${message}</p>`+actions(btn('method','Назад'),primary(pair?'pair':'attach',pair?'Сопрячь':'Подключиться')),
    pair?'pair':'endpoint',dest.host?pair&&dest.pairPort?'#pin':'#port':'#host');
}
function submitEndpoint(pair) {
  const host=$('#host').value.trim(), p=$('#port').value.trim(), code=$('#pin')?.value;
  if (!ip(host)||!port(p)) {$('#err').textContent='Проверьте IP-адрес и порт.';return;}
  if (pair&&!/^\d{6}$/.test(code)) {$('#err').textContent='Введите все шесть цифр с телевизора.';return;}
  if (dest.host!==host) {dest={host};}
  if (!pair) {
    dest.port=+p;
    return connect({host,port:+p});
  }
  dest.pairPort=+p;$('#pin').value='';
  request('pair',{host,port:+p,code},'Проверяем код','Не закрывайте окно сопряжения на ТВ.',()=>{
    dest.paired=true;
    if (dest.port===dest.pairPort) delete dest.port;
    endpoint(false);
  },e=>endpoint(true,issue(e)));
}
function connect(args) {
  request('connect',args,'Подключаемся к телевизору','Посмотрите на экран ТВ и подтвердите запрос отладки с пульта. Ожидание ответа занимает до '+(mode==='pc'?'35':'45')+' секунд. Затем проверим приложения.',r=>{
    const c=dest.ref||devices.find(item=>item.id!=='self'&&item.data?.id===r.device.id)||{kind:'tv',host:dest.host,port:dest.port};
    if (mode!=='pc') {
      // The Android controller maintains a single remote ADB session.
      for (const old of devices) if (old!==c && old.id!=='self') delete old.data;
    }
    upsert(c,r.device);
    if (dest.port) c.port=dest.port;
    select(c);page='devices';closeModal();
    if (r.device.watch===false&&(!r.device.tv||!r.device.launcher)) openPlan();
  },e=>args.id?error(issue(e),btn('connect','Другой способ')):endpoint(false,issue(e)));
}


const check=(id,t,sub,on=false,lock=false,type='checkbox')=>`<label class="check">
  <input id="set-${id}" type="${type}" name="${type==='radio'?'package':id}" ${on?'checked':''} ${lock?'disabled':''}>
  <span><b>${t}</b><small>${sub}</small></span></label>`;
function openPlan(restore=false) {
  const x=tv();
  if (!x || x.watch!==false&&!self()) return closeModal();
  if (loading) return modal('Проверяем релизы',
    '<div class="row"><i class="spin"></i><p role="status">Получаем номера версий с GitHub. Затем откроется выбор приложений.</p></div>'+
    actions(btn('cancel','Позже')),'waiting-releases');
  if (!versions.tv&&!versions.launcher&&!x.launcher) return error(
    versionHint||'Не удалось получить номера версий с GitHub.',btn('retry','Проверить ещё раз'),btn('downloads','Скачать вручную'));
  plan=null;
  const local=self();
  let selected=false;
  const row=k=>{
    const v=x[k], nv=versions[k], diff=releaseNewer(v,nv);
    const lock=diff===0||diff===1||!nv;
    const desc=!nv?'Релиз не найден':!v?'Установить '+esc(nv):diff===1?'Установлена более новая версия '+esc(v):
      diff===0?'Уже установлена '+esc(v):esc(v)+' → '+esc(nv);
    const on=!lock&&(restore?chosen[k]:!local||!selected);
    selected=selected||on;
    return check(k,apps[k][0],desc,on,lock,local?'radio':'checkbox');
  };
  if (!restore) chosen={};
  modal('Настроить ТВ',`<p class="sub">${title(current)}${x.host?' · '+esc(x.host):''}</p>`+
    (local?'<p class="note">На самом ТВ устанавливайте по одному приложению. После обновления Luma TV раздел может закрыться.</p>':'')+
    row('tv')+row('launcher')+
    check('home',x.home?'Сохранить главный экран Luma':'Выбрать Luma главным экраном','С подтверждением владельца',x.home||chosen.home,x.home)+
    check('service',x.service?'Служба пульта включена':'Настроить кнопку «Домой»','Служба получает события кнопок и смены окон. Разрешение выдаётся отдельно.',x.service||chosen.service,x.service)+
    `<p class="note">${loading?'Идёт проверка релизов. Вернитесь к плану после её завершения.':versionHint||'Сохраним данные приложений. Google TV останется доступен.'}</p>`+
    actions(btn('cancel','Отмена'),primary('review','Проверить выбор')),'plan');
  validate();
}
function validate() {
  if (step!=='plan') return;
  const ready=!!tv().launcher||$('#set-launcher').checked;
  for (const id of ['home','service']) {
    const input=$('#set-'+id);
    input.disabled=!ready||Boolean(tv()[id]);
    if (!ready) input.checked=false;
  }
  $('[data-act="review"]').disabled=!dlg.querySelector('input:checked:not(:disabled)');
}
function review() {
  for (const k of ['tv','launcher','home','service']) {
    const input=$('#set-'+k);
    chosen[k]=input.checked&&!input.disabled;
  }
  if (!Object.values(chosen).some(Boolean)) return;
  if (!chosen.tv&&!chosen.launcher) return guide();
  request('plan',{id:tv().id,tv:chosen.tv,launcher:chosen.launcher},'Проверяем выбор','Сверяем версии и доступные выпуски GitHub.',r=>{
    const keys=['tv','launcher'].filter(k=>chosen[k]);
    if (!r.planId||!r.items?.length||r.items.length!==keys.length||keys.some(k=>!r.items.some(i=>i.app===k))) {
      return error('Набор приложений изменился. Обновите сведения о телевизоре.',btn('inspect','Проверить состояние'));
    }
    plan=r;
    modal('План изменений',`<p class="sub">${esc(r.name||tv().name)}${tv().host?' · '+esc(tv().host):''}</p>`+
      r.items.map(i=>line(i.app==='launcher'?'home':'logo',apps[i.app][0],esc(i.version),i.size>0?(i.size/1048576).toFixed(1)+' МБ':'')).join('')+
      (chosen.home||chosen.service?`<p class="note">После установки отдельно проверим ${[chosen.home?'главный экран':'',chosen.service?'службу пульта':''].filter(Boolean).join(' и ')}.</p>`:'')+
      info('Проверьте телевизор','Установка может перезапустить приложения. Подтверждайте только на своём устройстве.')+
      actions(btn('edit','Назад'),primary('execute','Установить','down')),'review','[data-act="edit"]');
  },e=>error(issue(e),btn('inspect','Проверить состояние'),btn('downloads','Скачать вручную')));
}
function execute() {
  if (!plan) return;
  const c=current, approved=plan;
  plan=null;
  request('execute',{planId:approved.planId},'Установка на ТВ',title(c)+' · '+approved.items.map(k=>apps[k.app][0]).join(' и '),result=>{
    awaiting=approved.items;
    if (result.device) upsert(c,result.device);
    if (self()||!result.device) {
      modal('Подтвердите установку',`<p>${esc(result.message || 'После системного диалога вернитесь в Luma и проверьте установку.')}</p>`+
        actions(btn('cancel','Позже'),primary('recheck','Проверить установку','reset')),'system');
    } else verified();
  },e=>{
    if (['OFFLINE','RESULT_UNKNOWN','UNAUTHORIZED'].includes(e.code)) return offline(c,e,true);
    error(issue(e)+'<br><br>Перед повторной установкой проверьте версии приложений.',primary('inspect','Проверить состояние','reset'));
  });
}
function verified() {
  if (!awaiting) return closeModal();
  const expected=awaiting;
  awaiting=null;
  if (expected.some(i=>tv()[i.app]!==i.version)) {
    return modal('Нужно проверить установку',expected.map(i=>line(i.app==='tv'?'logo':'home',apps[i.app][0],'Ожидалась '+esc(i.version),esc(tv()[i.app]||'Нет на ТВ'))).join('')+
      info('Версии различаются','Возможно, Android ещё устанавливает приложение или вы отменили установку.')+
      actions(btn('cancel','К устройству'),primary('inspect','Обновить сведения','reset')),'verify');
  }
  const done=expected.map(i=>line(i.app==='tv'?'logo':'home',apps[i.app][0],'Установлено',esc(i.version),'good')).join('');
  const next=chosen.home||chosen.service||chosen.launcher;
  modal('Установка проверена',done+
    (next?'<p class="note">Проверьте главный экран и кнопку пульта. Google TV останется доступен.</p>':'')+
    actions(btn('cancel','К устройству'),next?primary('guide','Проверить «Домой»','remote'):''));
}
function guide(note='') {
  const x=tv();
  if (!x?.launcher) return closeModal();
  if (x.watch!==false&&!self()) return error('Открыто другое приложение. Вернитесь на главный экран ТВ и повторите проверку.',btn('inspect','Проверить'));
  const recommend = chosen.home&&!x.home?'home':chosen.service&&!x.service?(x.restricted?'details':'service'):'test';
  const action=(id,label,icon)=>btn(id,label,recommend===id?'btn primary':'btn',icon);
  modal('Кнопка «Домой»',`<p class="sub">${title(current)}</p>`+
    line('home','Главный экран',x.home?'Luma Launcher':x.home===false?'Другое приложение':'Не определён')+
    line('remote','Служба пульта',x.service?'Включена':x.restricted?'Доступ ограничен':x.service===false?'Отключена':'Нужно проверить')+
    (note?`<p class="note">${note}</p>`:'')+
    (x.restricted&&!x.service?info('Android ограничил настройки','Откройте сведения о Luma Launcher. Если есть пункт «Разрешить ограниченные настройки», проверьте его и вернитесь сюда.'): '')+
    actions(!x.home?action('home','Выбрать Luma главным экраном','home'):'',
      !x.service?action('details','Сведения о лаунчере','lock'):'',
      !x.service?action('service','Настроить службу пульта','remote'):'',
      action('test','Проверить «Домой»','check'),btn('resync','Обновить','btn','reset')),'guide');
}
const prompts={
  home:['Главный экран','На телевизоре выберите Luma Launcher для кнопки «Домой». Штатный лаунчер останется доступен.','Выбрать главный экран'],
  details:['Сведения о лаунчере','Откроется системная карточка Luma Launcher. Если Android заблокировал переключатель службы, откройте меню ⋮ и проверьте «Разрешить ограниченные настройки».','Открыть сведения'],
  service:['Служба пульта','В разделе специальных возможностей выберите Luma Launcher. Служба получает события кнопок и смены окон и обрабатывает «Домой». Включайте её только при необходимости.','Открыть настройки'],
  test:['Проверка кнопки','Телевизор перейдёт на главный экран. Затем проверьте «Домой» на самом пульте.','Проверить']
};
function confirmAction(action) {
  if (!tv()?.launcher||tv().watch!==false&&!self()) return closeModal();
  lastAction=action;
  const [titleText,body,label]=prompts[action];
  modal(titleText,`<p class="sub">${title(current)}</p><p>${body}</p>`+
    actions(btn('cancel','Пропустить'),primary('confirm',label)),'consent','[data-act="cancel"]');
}
function perform() {
  const action=lastAction;
  if (!action) return;
  lastAction='';
  request('action',{id:tv().id,action},prompts[action][0],'Отправляем запрос на телевизор…',r=>{
    if (r.device) upsert(current,r.device);
    if (action==='test') {
      homeTest=r.passed??null;
      const note=r.passed==null?'Проверьте, какой экран открылся на телевизоре.':r.passed?'Открылся Luma Launcher.':'Телевизор не вернулся в Luma Launcher.';
      return modal('Проверка «Домой»',info(note,esc(r.message||'Нажмите «Домой» на пульте и выберите результат.'),r.passed===true)+
        `<p class="note">Что открылось после нажатия кнопки на пульте?</p>`+
        actions(btn('stock','Другой экран'),btn('passed','Luma Launcher')),'test');
    }
    homeTest=null;
    modal('Проверьте настройки на ТВ',`<p>${esc(r.message||prompts[action][1])}</p>
      <p class="note">Завершите действие на телевизоре. Вернитесь в Luma и обновите сведения.</p>`+
      actions(btn('cancel','Позже'),primary('resync','Проверить состояние','reset')),'system');
  },e=>error(issue(e),btn('inspect','Проверить состояние')));
}


function handoff() {
  const x=tv();
  modal('Передать настройку',`<p>На телефоне или ПК в той же сети откройте Luma → Настройки → Устройства.</p>
    <div class="step"><span class="round">1</span><span>Выберите «${title(current)}»${x?.host?' · '+esc(x.host):''} или введите адрес ТВ вручную.</span></div>
    <div class="step"><span class="round">2</span><span>Подтвердите доступ от своего устройства на телевизоре.</span></div>
    <div class="step"><span class="round">3</span><span>На телефоне или ПК выберите приложения и проверьте кнопку «Домой». Затем обновите сведения здесь.</span></div>`+
    actions(btn('downloads','Скачать Luma'),primary('inspect','Проверить состояние','reset')));
}
function help() {
  modal('Как это работает',`<p>С помощью ADB можно установить Luma TV и лаунчер на свой телевизор. Сначала включите отладку по сети в настройках разработчика.</p>
    <p>Выберите телевизор или введите его IP-адрес. На новых моделях для сопряжения понадобится код Android, на других достаточно подтвердить запрос на ТВ.</p>
    <p>Сверьте модель, приложения и версии. Настройка главного экрана и службы пульта требует отдельного согласия.</p>
    <p class="note">Когда закончите, отладку можно выключить. Чтобы отозвать доступ, удалите сопряжённое устройство в настройках разработчика на телевизоре.</p>`+
    actions(btn('downloads','Скачать Luma'),primary('cancel','Понятно')));
}
async function act(a) {
  if (a==='stop') return stopWaiting();
  if (!a||busy) return;
  const active=session;
  const [cmd,arg]=a.split('-');
  if (cmd==='open') {
    try {await call('open',{app:arg});}
    catch(e){if(host&&active===session)error(issue(e),Object.prototype.hasOwnProperty.call(apps,arg)?btn('qr-'+arg,'QR-код','btn','qr'):'');}
    return;
  }
  if (cmd==='qr') {
    const code=await qr(arg);
    if (host&&active===session) modal(apps[arg][0],code+`<p class="sub">Отсканируйте код камерой телефона, чтобы открыть официальный релиз на GitHub.</p>`+actions(ext(arg),primary('cancel','Готово')));
    return;
  }
  if (cmd==='dev') {
    select(devices[+arg]);render(narrow()?'':a,true);
    if (!self()&&tv()) inspect();
    return;
  }
  if (cmd==='candidate') return connection(candidates[+arg]);
  switch(a) {
    case 'exit': return close();
    case 'cancel': return closeModal();
    case 'help': return help();
    case 'list': showDetail=false;return render('scan',true);
    case 'downloads': case 'devices':
      if (dlg.open) dlg.close();
      step='';page=a;return render(a,true);
    case 'scan': return scan();
    case 'rescan':closeModal();return scan();
    case 'releases': return releases();
    case 'retry': releases();return openPlan();
    case 'add': return add();
    case 'manual': return connection();
    case 'connect': return connection(current);
    case 'method': return connection(dest);
    case 'serial': return connect({id:dest.id});
    case 'wireless': return endpoint(true);
    case 'network': return endpoint(false);
    case 'pair': return submitEndpoint(true);
    case 'attach': return submitEndpoint(false);
    case 'inspect': return inspect();
    case 'forget': return request('forget',{id:tv().id},'Отключаемся',title(current),()=>{
      delete current.data;
      modal('Соединение закрыто','<p>Чтобы полностью отозвать доступ, удалите это устройство в настройках отладки на ТВ.</p>'+actions(primary('cancel','Готово')));
    });
    case 'plan': return openPlan();
    case 'edit': return openPlan(true);
    case 'review': return review();
    case 'execute': return execute();
    case 'recheck': return inspect(verified);
    case 'resync': return inspect(()=>guide('Состояние обновлено.'));
    case 'repair': chosen={};return guide();
    case 'guide': return guide();
    case 'service': case 'home': case 'details': case 'test': return confirmAction(a);
    case 'confirm': return perform();
    case 'stock': homeTest=false;return guide('Проверьте назначение главного экрана и доступность службы пульта.');
    case 'passed': homeTest=true;return modal('Кнопка «Домой» работает','<p>После проверки с пульта открылся Luma Launcher.</p>'+actions(primary('cancel','Готово')));
    case 'handoff': return handoff();
  }
}
function back() {
  if (!host) return false;
  if (busy) {stopWaiting();return true;}
  if (dlg.open) {
    if (step==='review') openPlan(true);
    else if (['pair','endpoint'].includes(step)) connection(dest);
    else closeModal();
  } else if (page==='downloads') { page='devices';render('devices',true); }
  else if (showDetail&&current&&narrow()) {showDetail=false;render('scan',true);}
  else close();
  return true;
}
function keyboard(e) {
  if (!host) return;
  const el=shadow.activeElement||host;
  const input=el.matches('input:not([type="checkbox"]):not([type="radio"])');
  e.stopImmediatePropagation();
  if (e.key==='Escape'||(e.key==='Backspace'&&!input)||(e.altKey&&e.key==='ArrowLeft')) {
    e.preventDefault(); if (!e.repeat) back(); return;
  }
  if (busy&&!canLeave()) {e.preventDefault();return;}
  if (e.key==='Enter'||e.key==='Select') {
    e.preventDefault();
    if (e.repeat) return;
    if (input) {
      const fields=[...dlg.querySelectorAll('input')];
      const next=fields[fields.indexOf(el)+1];
      if (next) next.focus(); else dlg.querySelector('.primary')?.click();
    } else if (el!==host) el.click();
    return;
  }
  const scope=dlg.open?dlg:root;
  const controls=[...scope.querySelectorAll('button:not(:disabled),input:not(:disabled)')].filter(k=>k.getBoundingClientRect().width);
  if (e.key==='Tab') {
    e.preventDefault();
    controls[(controls.indexOf(el)+(e.shiftKey?-1:1)+controls.length)%controls.length]?.focus();
    return;
  }
  if (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) return;
  const x=e.key==='ArrowLeft'||e.key==='ArrowRight', s=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1;
  if (input&&x) return;
  e.preventDefault();
  const point=b=>{const r=b.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];};
  const [u,v]=point(el);
  const scores=controls.map(b=>{
    const [cx,cy]=point(b), straight=(x?cx-u:cy-v)*s, side=Math.abs(x?cy-v:cx-u);
    return {b,cost:straight>5?straight+side*2.7:Infinity};
  }).sort((a,b)=>a.cost-b.cost);
  if (scores[0]?.cost<Infinity) {
    scores[0].b.focus({preventScroll:true});
    scores[0].b.scrollIntoView({block:'nearest'});
  }
}
function mouse(e) {
  if (e.button===3||e.button===4) {
    e.preventDefault();e.stopImmediatePropagation();
    if (e.button===3) back();
  }
}
function resized() {
  if (host&&root.parentElement.classList.contains('narrow')!==narrow()) render();
}
function titleClick(e) {
  const b=e.target.closest('button');
  if (!b||b.dataset.win) return;
  e.preventDefault();e.stopImmediatePropagation();
  back();
}
function open(tab='devices') {
  if (host) return;
  const token=++session;
  opener=document.activeElement;
  page=tab==='downloads'?'downloads':'devices';
  devices=mode==='tv'?[{...localTarget}]:[];
  select(devices[0]);
  hint='';versionHint='';versions={};loading=false;scanning=false;adbReady=true;
  busy='';lost=null;step='';dest={};candidates=[];
  host=document.createElement('div');host.id='luma-devices';
  host.setAttribute('role','dialog');host.setAttribute('aria-label','Устройства Luma');host.setAttribute('aria-modal','true');
  Object.assign(host.style,{position:'fixed',top:mode==='pc'?'var(--tb,42px)':'0',left:'0',right:'0',bottom:'0',zIndex:'2147483600',background:'#0b0c10',overflow:'auto'});
  shadow=host.attachShadow({mode:'open'});
  shadow.innerHTML='<link rel="stylesheet" href="devices.css"><div class="devices"><main></main><dialog aria-labelledby="modalHeading" tabindex="-1"></dialog></div>';
  root=$('main'); dlg=$('dialog');
  // Avoid flashing unstyled buttons before the shadow stylesheet has loaded.
  root.parentElement.style.opacity='0';
  const reveal=()=>{if (session===token) root.parentElement.style.opacity='1';};
  $('link').onload=reveal;
  $('link').onerror=reveal;
  dlg.addEventListener('change',validate);
  dlg.addEventListener('cancel',e=>{e.preventDefault();back();});
  shadow.addEventListener('click',e=>{
    e.stopPropagation();
    const action=e.target.closest('[data-act]')?.dataset.act;
    if (action) act(action).catch(err=>{if(token===session)error(issue(err));});
  });
  document.body.appendChild(host);
  if ($('link').sheet) reveal();
  else setTimeout(reveal,1200);
  window.addEventListener('keydown',keyboard,true);
  window.addEventListener('mouseup',mouse,true);
  window.addEventListener('resize',resized);
  document.getElementById('titlebar')?.addEventListener('click',titleClick,true);
  render();
  if (mode==='tv') {
    const local=devices[0];
    call('inspect',{id:'self'}).then(r=>{
      if (token===session&&!local.data) {upsert(local,r.device);render();}
    }).catch(e=>{if (token===session) {local.error=issue(e);render();}});
  }
  scan();releases();
}
function close() {
  if (!host||busy) return;
  ++session;++loadToken;++loadReleases;
  if (dlg.open) dlg.close();
  window.removeEventListener('keydown',keyboard,true);
  window.removeEventListener('mouseup',mouse,true);
  window.removeEventListener('resize',resized);
  document.getElementById('titlebar')?.removeEventListener('click',titleClick,true);
  host.remove();host=null;root=null;shadow=null;dlg=null;
  const ids = devices.filter(c=>c.id!=='self'&&c.data).map(c=>c.data.id);
  // Both backends serialize ADB calls. Close each session in order.
  ids.reduce((chain,id)=>chain.then(()=>call('forget',{id})).catch(()=>{}),Promise.resolve());
  devices=[];select(null);dest={};candidates=[];lost=null;
  opener?.focus({preventScroll:true});opener=null;
}
window.lumaDevicePanel=Object.freeze({open,back});
})();

