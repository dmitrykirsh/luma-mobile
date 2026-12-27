'use strict';
/* Настройки: ключи сервисов, синхронизация с компьютером и ТВ, обновления, очистка. */
const UPD_REPO = 'dmitrykirsh/luma-mobile';
const UPD = { state: 'idle', cur: '', version: '', notes: '', url: '', pct: 0, err: '', at: 0 };
const semParts = (v) => String(v || '').replace(/^v/i, '').split(/[.\-+]/).map((x) => parseInt(x, 10) || 0);
const semNewer = (a, b) => { const x = semParts(a), y = semParts(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
const lastSyncText = () => (S.synced ? new Date(S.synced).toLocaleString('ru', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'ещё не было');

/* ---------- нижняя шторка ---------- */
let sheetEl = null;
function openSheet(html) {
  closeSheet();
  const surface = document.body.classList.contains('np') ? $('#np') : mobilePageSurface();
  const opener = surface.contains(document.activeElement) ? document.activeElement : null;
  sheetEl = document.createElement('div'); sheetEl.className = 'sheet';
  sheetEl.innerHTML = `<div class="sh-back"></div><div class="sh-box" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`;
  sheetEl._surface = surface; sheetEl._opener = opener;
  surface.inert = true;
  document.body.appendChild(sheetEl);
  const box = $('.sh-box', sheetEl), title = $('h3', box);
  if (title?.textContent) box.setAttribute('aria-label', title.textContent);
  box.focus({ preventScroll:true });
  $('.sh-back', sheetEl).onclick = closeSheet;
  return sheetEl;
}
function closeSheet() {
  if (!sheetEl) return false;
  const s = sheetEl; sheetEl = null;
  s.inert = true; s.classList.add('out'); setTimeout(() => s.remove(), 220);
  const surface = document.body.classList.contains('np') ? $('#np') : mobilePageSurface();
  if (s._surface === surface || s._surface.id === 'np') s._surface.inert = false;
  if (surface.contains(s._opener)) s._opener.focus({ preventScroll:true });
  s._onClose?.();
  return true;
}
window.sheetBack = () => closeSheet();
function animeOnStatus() { try { return JSON.parse(NATIVE?.aoStatus() || '{}'); } catch { return {}; } }
function animeOnDialog() {
  const status = animeOnStatus();
  const s = openSheet(`<h3>AnimeOn</h3><p class="sub">Зарегистрируйтесь на сайте AnimeOn, затем введите почту и пароль здесь. Вход нужен для просмотра через плеер AnimeOn.</p><button class="btn" id="aoSite">Открыть сайт AnimeOn ↗</button>${status.connected ? `<p class="sub">Подключено: ${esc(status.email || 'аккаунт')}</p><button class="btn" id="aoLogout">Выйти из аккаунта</button>` : '<input id="aoEmail" type="email" inputmode="email" aria-label="Почта AnimeOn" placeholder="Почта" autocomplete="username" autocapitalize="off"><input id="aoPassword" type="password" aria-label="Пароль AnimeOn" placeholder="Пароль" autocomplete="current-password"><div class="derr" id="aoError"></div><div class="dbtns"><button class="btn primary" id="aoLogin">Войти</button></div>'}`); s.classList.add('ao-auth-sheet');
  $('#aoSite',s).onclick=()=>NATIVE?.openUrl('https://animeon.cc/');
  $('#aoLogout',s)?.addEventListener('click',()=>{NATIVE?.aoLogout();aoRefreshSecret(true).then(()=>{save();syServe();});closeSheet();refreshMobileSettings();renderTab();toast('Аккаунт AnimeOn отключён');});
  $('#aoLogin',s)?.addEventListener('click',()=>{const email=$('#aoEmail',s).value.trim(),password=$('#aoPassword',s).value;if(!email||!password){$('#aoError',s).textContent='Введите почту и пароль.';return;}if(!NATIVE?.aoLoginAsync){$('#aoError',s).textContent='Вход недоступен в этой сборке.';return;}$('#aoLogin',s).disabled=true;$('#aoError',s).textContent='Входим…';NATIVE.aoLoginAsync(email,password);$('#aoPassword',s).value='';});
}
window.lumaAnimeOnLogin = raw => {let result={};try{result=JSON.parse(raw);}catch{}const s=sheetEl;if(result.ok){aoRefreshSecret(true).then(()=>{save();syServe();});refreshMobileSettings();if(s&&$('#aoError',s)){closeSheet();renderTab();toast('AnimeOn подключён');}return;}if(!s||!$('#aoError',s))return;$('#aoLogin',s).disabled=false;$('#aoError',s).textContent=result.error==='INVALID_CREDENTIALS'?'Неверная почта или пароль.':'Не удалось войти. Проверьте подключение и попробуйте снова.';};

/* ---------- ключи сервисов ---------- */
function keyDlg(name) {
  const K = KEYS[name];
  const s = openSheet(`<h3>Ключ ${esc(K.name)}</h3><p class="sub">${esc(K.use)}</p><div class="help">${K.help}</div>
    <input id="kin" aria-label="Ключ ${esc(K.name)}" type="text" placeholder="Вставьте или введите ключ" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc((S.secrets && S.secrets[name]) || '')}"><div class="derr" id="kerr"></div>
    <div class="dbtns"><button class="btn primary" id="kok">Проверить и сохранить</button>${(S.secrets && S.secrets[name]) ? '<button class="btn" id="kdel">Удалить</button>' : ''}</div>`);
  $('#kok', s).onclick = async () => {
    const key = $('#kin', s).value.trim(), err = $('#kerr', s);
    if (!K.re.test(key)) { err.textContent = 'Это не похоже на ключ ' + K.name + '. Проверьте длину и символы.'; return; }
    const b = $('#kok', s); b.disabled = true; b.style.opacity = .6; err.textContent = '';
    let bad = null; try { bad = await K.check(key); } catch { bad = 'NET'; }
    if (!s.isConnected || s.classList.contains('out')) return;
    b.disabled = false; b.style.opacity = 1;
    if (bad && bad !== 'LIMIT') { err.textContent = KEY_ERR[bad] || 'Не получилось проверить ключ.'; return; }
    S.secrets = S.secrets || {}; S.secrets[name] = key; save();
    tmFindCache.clear(); tmRows = {}; try { localStorage.removeItem('luma.m.rows'); } catch {}
    toast('Ключ ' + K.name + ' сохранён'); closeSheet(); refreshMobileSettings(); renderTab();
  };
  $('#kdel', s)?.addEventListener('click', () => { delete S.secrets[name]; save(); tmFindCache.clear(); tmRows = {}; toast('Ключ удалён'); closeSheet(); refreshMobileSettings(); renderTab(); });
  setTimeout(() => $('#kin', s).focus(), 300);
}

/* ---------- обновления ---------- */
async function updCheck(silent) {
  if (['checking', 'downloading', 'installing'].includes(UPD.state)) return;
  UPD.cur = NATIVE ? NATIVE.version() : 'dev'; UPD.state = 'checking'; updPaint();
  try {
    const r = await fetch(tvPx(`https://api.github.com/repos/${UPD_REPO}/releases/latest`, 'Luma-Mobile', '', true, { Accept: 'application/vnd.github+json' }));
    if (r.status === 404) { UPD.state = 'none'; UPD.at = Date.now(); updPaint(); return; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(), apk = (j.assets || []).find((a) => /\.apk$/i.test(a.name));
    UPD.at = Date.now();
    if (apk && semNewer(j.tag_name, UPD.cur)) {
      UPD.state = 'available'; UPD.version = String(j.tag_name).replace(/^v/i, ''); UPD.notes = String(j.body || '').replace(/[#*`>]/g, '').trim().slice(0, 500); UPD.url = apk.browser_download_url;
      if (silent) toast('Доступно обновление Luma ' + UPD.version + '. Откройте настройки.');
    } else UPD.state = 'none';
  } catch { UPD.state = silent ? 'idle' : 'error'; UPD.err = 'Не получилось проверить обновления. Проверьте интернет.'; }
  updPaint();
}
function updInstall() {
  if (UPD.state !== 'available' && UPD.state !== 'needperm' && UPD.state !== 'error') return;
  if (!NATIVE || !NATIVE.installUpdate) { toast('Установка недоступна в этой сборке'); return; }
  UPD.state = 'downloading'; UPD.pct = 0; updPaint(); NATIVE.installUpdate(UPD.url);
}
window.lumaUpdateState = (s) => {
  UPD.state = s.state; if (s.pct != null) UPD.pct = s.pct; if (s.msg) UPD.err = 'Не получилось скачать обновление: ' + s.msg;
  if (s.state === 'needperm') toast('Разрешите установку из этого приложения и нажмите «Обновить» ещё раз');
  updPaint();
};
function updText() {
  const s = UPD.state, cur = UPD.cur || (NATIVE ? NATIVE.version() : 'dev');
  if (s === 'checking') return ['Проверяем обновления…', ''];
  if (s === 'available') return [`Доступна версия ${UPD.version}`, UPD.notes || 'Нажмите, чтобы скачать и установить'];
  if (s === 'downloading') return [`Скачиваем версию ${UPD.version}… ${UPD.pct}%`, 'После скачивания откроется установщик Android'];
  if (s === 'needperm') return ['Нужно разрешение на установку', 'Включите установку из этого приложения и нажмите ещё раз'];
  if (s === 'installing') return ['Открываем установщик…', 'Подтвердите установку на экране'];
  if (s === 'error') return ['Не получилось', UPD.err || 'Попробуйте ещё раз'];
  if (s === 'none') return ['У вас последняя версия', `Luma ${cur} · проверено в ${new Date(UPD.at).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}`];
  return ['Обновления', `Luma ${cur} · нажмите, чтобы проверить`];
}
function updPaint() { const el = $('.mobile-settings-page:not(.out) #updRow'); if (!el) return; const [h, sub] = updText(); $('div', el).innerHTML = `${esc(h)}<small>${esc(sub)}</small>`; el.dataset.act = UPD.state === 'available' || UPD.state === 'needperm' || (UPD.state === 'error' && UPD.url) ? 'updinstall' : 'updcheck'; }

/* ---------- синхронизация между устройствами ----------
   Первый раз устройства подключаются друг к другу по коду (и заодно получают общий ключ группы). Дальше все устройства группы
   сами находят друг друга в сети и обмениваются данными без кодов: при запуске, при возвращении в приложение, после просмотра,
   каждые несколько минут, по кнопке и (на телефоне) в фоне раз в 15 минут. */
const SY = { code: '', found: [], scanning: false, busy: '', auto: false, again: false, last: 0, peers: [], status: '' };
const rnd = (n, abc) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => abc[b % abc.length]).join('');
const HEX = '0123456789abcdef', B62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
if (!S.did) { S.did = rnd(12, HEX); save(); }
function ensureGroup() { if (!S.group) { S.group = { id: rnd(8, HEX), key: rnd(28, B62) }; save(); } return S.group; }
function exportJson() {
  const x = tvX();
  return JSON.stringify({ app: 'Luma', format: 1, exportedAt: new Date().toISOString(), version: NATIVE ? NATIVE.version() : '',
    data: { ...(x.syncForeign || {}), favs: S.favs, history: S.history, seen: S.seen, done: S.done, watchPrefs: x.watchPrefs || {}, gone: S.gone || {}, progress: S.progress, lists: x.lists || [], tvFav: x.tvFav || [], tvFavMeta: x.tvFavMeta || {}, tvStats: x.tvStats || {}, tvCustom: (x.tvCustom || []).filter((e) => e.url), tvLast: x.tvLast || '' },
    secrets: syncSecrets(), sync: S.group ? { gid: S.group.id, gkey: S.group.key } : undefined });
}
/** Ключи сервисов + вход Google (вход едет только между устройствами по сети, в файл на Диске он не попадает). */
function syncSecrets(withGoogle = true) {
  if(S.secrets?.animeon&&window.LumaAnimeOnSecret){aoAdoptSecret(S.secrets.animeon);delete S.secrets.animeon;save();}
  const sec = { ...(S.secrets || {}) }; delete sec.google; delete sec.animeon;
  if (aoSecretCache) sec.animeon = aoSecretCache;
  if (withGoogle) { try { const g = NATIVE.driveSecret(); if (g) sec.google = g; } catch {} }
  return sec;
}
/** Вход Google пришёл от другого устройства: принимаем, если сами ещё не вошли. */
function adoptGoogle(obj) {
  const g = obj && obj.secrets && obj.secrets.google;
  if (obj && obj.secrets) delete obj.secrets.google;
  if (!g) return;
  try { if (NATIVE.driveAdopt(g)) { renderDriveBox(); setTimeout(() => driveSyncNow(), 1500); } } catch {}
}
const syState = () => JSON.stringify([S.history, S.favs, S.progress, S.seen, S.done, S.gone, S.secrets, S.extra?.watchPrefs || {}, S.extra?.lists || [], S.extra?.tvFav || [], S.extra?.tvFavMeta || {}, S.extra?.tvStats || {}, S.extra?.tvCustom || [], S.extra?.tvLast || '', S.extra?.syncForeign || {}]);
/** Приём данных в нашем сервере и сеть: сервер всегда включён, чтобы другие устройства могли нас найти. */
function syServe() {
  if (!NATIVE || !NATIVE.syncServe) return;
  try { NATIVE.syncServe(S.group ? S.group.id : '', S.group ? S.group.key : '', S.did, exportJson()); } catch {}
}
function adoptGroup(sy) {
  if (!sy || !sy.gid || !sy.gkey) return;
  if (!S.group || sy.gid < S.group.id) { S.group = { id: sy.gid, key: sy.gkey }; save(); syServe(); }
}
function applyIncoming(plain, from, quiet) {
  let obj; try { obj = JSON.parse(plain); if (!validMobileBackup(obj)) throw Error('FORMAT'); } catch { syStatus('Получены повреждённые данные', 'bad'); return false; }
  const before = syState();
  adoptGroup(obj.sync); adoptGoogle(obj);
  let r;try{r=mergeBackup(obj);}catch{syStatus('Не удалось безопасно принять данные AnimeOn. Обновите WebView.','bad');return false;} S.synced = Date.now(); save();
  try { NATIVE.syncUpdate(exportJson()); } catch {}
  tmFindCache.clear();
  const changed = syState() !== before;
  if (!quiet) syStatus(`Готово: данные получены от ${from || 'устройства'}. Избранное ${S.favs.length}, история ${S.history.length}${r.keys.length ? ', ключей ' + r.keys.length : ''}.`, 'ok');
  return changed;
}
function syStatus(txt, cls) { SY.status = txt; const e = $('#syStatus'); if (e) { e.textContent = txt; e.className = 'sy-st ' + (cls || ''); } }

/* ---------- автоматический обмен ---------- */
function autoSync(manual) {
  if (!NATIVE || !NATIVE.syncAuto) return;
  if (!S.group) { if (manual) toast('Сначала подключите устройство: «Подключить новое устройство»'); return; }
  if (SY.auto) return;
  if (!manual && Date.now() - SY.last < 25000) return;
  SY.auto = true; SY.last = Date.now();
  if (manual) syStatus('Ищем устройства в сети…', 'wait');
  syServe();
  NATIVE.syncAuto(S.group.key, exportJson());
}
window.lumaSyncAuto = (json) => {
  SY.auto = false; let r = []; try { r = JSON.parse(json); } catch {}
  let ok = 0, changed = false; const names = [];
  for (const p of r) {
    if (p.ok) { ok++; names.push(p.name); if (applyIncoming(p.data, p.name, true)) changed = true; SY.peers = [...SY.peers.filter((x) => x.did !== p.did), { did: p.did, name: p.name, at: Date.now() }]; }
  }
  if (ok) syStatus(`Синхронизировано: ${names.join(', ')} · ${new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}`, 'ok');
  else syStatus(r.length ? 'Устройства найдены, но обменяться не удалось' : 'Других устройств группы в сети нет', r.length ? 'bad' : '');
  if (changed) { refreshUi(); if (ok > 1 && !SY.again) { SY.again = true; setTimeout(() => { SY.again = false; SY.last = 0; autoSync(false); }, 600); } }
};
function refreshAfterPlay(){
  if(typeof NP!=='undefined'&&NP.on)return;
  const active=document.activeElement;if(active&&(/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)||active.isContentEditable))return;
  const page=typeof PG==='undefined'?null:[...PG].reverse().find(p=>p._refreshAo||p._x?.refresh);
  if(page?._refreshAo)page._refreshAo();else page?._x?.refresh?.();
  if(['home','mine','tv'].includes(tab)){const view=$('#view'),top=view?.scrollTop||0;renderTab();if(view)view.scrollTop=top;}
}
function refreshUi(){refreshAfterPlay();}
window.lumaSyncIn = (plain) => { try { if (applyIncoming(plain, 'устройства', true)) { syStatus('Получены данные от другого устройства', 'ok'); refreshUi(); } } catch {} };
function takePending() {
  try { const l = JSON.parse(NATIVE.takeSyncIn()); let ch = false; for (const plain of l) if (applyIncoming(plain, 'устройства', true)) ch = true; if (ch) refreshUi(); } catch {}
}
setTimeout(() => { syServe(); takePending(); autoSync(false); }, 2500);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { takePending(); autoSync(false); } });
setInterval(() => { if (document.visibilityState === 'visible') autoSync(false); }, 5 * 60 * 1000);
window.syncAfterPlay = () => { setTimeout(() => autoSync(false), 2500); setTimeout(() => driveAutoSync(), 3000); };

/* ---------- подключение нового устройства (по коду, один раз) ---------- */
function openSync() {
  const pg = pushPage();
  pg.classList.add('mobile-utility-page','mobile-sync-page');
  SY.code = String(1000 + Math.floor(Math.random() * 9000)); SY.found = []; SY.scanning = false; SY.busy = '';
  syServe();
  try { NATIVE.syncCode(SY.code); } catch {}
  pg._onClose = () => { try { NATIVE.syncCode(''); } catch {} refreshMobileSettings(); };
  const hasG = !!S.group;
  pg.innerHTML = `<header class="mobile-utility-bar"><button type="button" class="ib" data-back aria-label="Назад">${ico('back')}</button><h1>Синхронизация</h1></header>
    <h2 class="ph3">Google Диск</h2><div id="syDrive">${driveBoxHtml()}</div>
    <h2 class="ph3">Локальная сеть</h2>
    <div class="list" style="margin-bottom:6px"><button class="li" id="syNow">${ico('sync')}<div>Синхронизировать сейчас<small>${hasG ? 'С устройствами вашей группы в этой сети' : 'Сначала подключите хотя бы одно устройство'}</small></div></button></div>
    <div class="sy-st" id="syStatus" style="text-align:center;margin:10px 16px 14px">${esc(SY.status || (hasG ? 'Устройства группы обмениваются сами: при запуске, после просмотра и по кнопке' : ''))}</div>
    <h2 class="ph3">Подключить устройство</h2>
    <div class="mobile-sync-card mobile-sync-code"><div><span>Код этого телефона</span><strong>${SY.code}</strong></div><p>Выберите этот телефон в Luma на другом устройстве и введите код.</p></div>
    <div class="list" style="margin-top:6px"><button class="li" id="syScan">${ico('refresh')}<div>Найти устройство<small>Если Luma запущена на ПК, ТВ или другом телефоне в этой сети</small></div></button></div><div id="syList" class="list" style="margin-top:10px"></div>
    <p class="about">Последняя синхронизация: ${esc(lastSyncText())}${S.group ? ' · группа ' + esc(S.group.id) : ''}</p>`;
  $('#syNow', pg).onclick = () => autoSync(true);
  $('#syScan', pg).onclick = () => { if (SY.scanning) return; SY.scanning = true; $('#syList', pg).innerHTML = '<div class="spin"></div>'; NATIVE.syncScan(); };
  wireDriveBox($('#syDrive', pg));
}
window.lumaSyncFound = (json) => {
  SY.scanning = false; let list = []; try { list = JSON.parse(json); } catch {}
  SY.found = list; const box = $('#syList'); if (!box) return;
  box.innerHTML = list.length ? list.map((p, i) => `<button class="li" data-sypc="${i}">${ico('tv')}<div>${esc(p.name || 'Устройство')}<small>${esc(p.ip)}</small></div></button>`).join('')
    : '<div class="empty"><h3>Устройства не нашлись</h3><p>Запустите Luma на втором устройстве (оно должно быть в той же сети).</p></div>';
  $$('[data-sypc]', box).forEach((b) => (b.onclick = () => sendTo(+b.dataset.sypc)));
};
function sendTo(i) {
  const p = SY.found[i]; if (!p || SY.busy) return;
  const go = (code) => {
    ensureGroup(); syServe();
    SY.busy = p.ip;
    syStatus(p.app === 'luma-tv' ? `Подключаемся к «${p.name}»…` : `Ждём подтверждения на устройстве «${p.name}»: введите там код ${SY.code}`, 'wait');
    NATIVE.syncSend(p.ip, p.port, code, exportJson());
  };
  // компьютер сам спросит наш код; телефон или ТВ код не спрашивают, поэтому его вводим здесь (он показан на экране того устройства)
  if (p.app !== 'luma-tv') { go(SY.code); return; }
  const sh = openSheet(`<h3>Код устройства «${esc(p.name)}»</h3><p class="sub">Введите 4 цифры с экрана этого устройства (раздел «Синхронизация»).</p><input id="scode" aria-label="Код устройства" inputmode="numeric" maxlength="4" placeholder="0000" autocomplete="off"><div class="dbtns"><button class="btn primary" id="sgo">Подключить</button></div>`);
  $('#sgo', sh).onclick = () => { const c = $('#scode', sh).value.trim(); if (!/^\d{4}$/.test(c)) { $('#scode', sh).focus(); return; } closeSheet(); go(c); };
  setTimeout(() => $('#scode', sh).focus(), 300);
}
window.lumaSyncDone = (json) => {
  SY.busy = ''; let r = {}; try { r = JSON.parse(json); } catch {}
  if (r.ok) { applyIncoming(r.data, r.name); toast('Устройство подключено'); setTimeout(() => autoSync(true), 800); }
  else syStatus({ BAD_CODE: 'Код не подошёл. Введите код с экрана этого устройства.', TIMEOUT: 'Устройство не ответило вовремя.', NETWORK: 'Не получилось связаться с устройством.' }[r.error] || 'Не получилось подключиться.', 'bad');
};

/* ---------- Google Drive: основной способ, работает из любой сети ----------
   Телефон — само устройство с браузером: обычный вход Google (выбрали аккаунт, нажали «Разрешить»), без кода.
   Вход потом сам передаётся ТВ и ПК по сети (см. syncSecrets/adoptGoogle). */
const DR = { connecting: false, busy: false, wipe: false, msg: '' };
function driveBoxHtml() {
  let st = { connected: false, last: 0 };
  try { st = JSON.parse(NATIVE.driveState()); } catch {}
  const status = `<p class="mobile-sync-status" id="drStatus" role="status">${esc(DR.msg)}</p>`;
  if (DR.connecting) {
    return `<div class="mobile-sync-card"><p>Завершите вход в браузере и вернитесь в Luma.</p>${status}</div>
      <div class="list"><button class="li" id="drOpenAgain">${ico('globe')}<div>Открыть браузер ещё раз</div></button><button class="li" id="drCancel">${ico('back')}<div>Отменить вход</div></button></div>`;
  }
  if (!st.connected) {
    return `<div class="list"><button class="li" id="drConnect">${ico('sync')}<div>Войти через Google<small>История и избранное на всех устройствах</small></div></button></div>${status}`;
  }
  const when = st.last ? new Date(st.last).toLocaleString('ru', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'ещё не было';
  const av = `<span class="av" aria-hidden="true"><i>${esc((st.name || 'G').trim().charAt(0).toUpperCase())}</i>${st.photo ? `<img src="${esc(st.photo)}" onerror="this.remove()" alt="">` : ''}</span>`;
  return `<div class="mobile-sync-card mobile-sync-account">${av}<div><strong>${esc(st.name || 'Google-аккаунт')}</strong><span>${esc(st.email || 'Подключено')}</span></div><p>Последняя синхронизация: ${esc(when)}</p>${status}</div>
    <div class="list"><button class="li" id="drNow">${ico('sync')}<div>Синхронизировать сейчас</div></button><button class="li" id="drOffer">${ico('tv')}<div>Передать вход на ТВ<small>Телевизор в этой сети спросит подтверждение на экране</small></div></button><button class="li" id="drOff">${ico('back')}<div>Отключить</div></button><button class="li" id="drWipe">${ico('trash')}<div>${DR.wipe ? 'Нажмите ещё раз: удалить с Диска и отключить' : 'Удалить данные с Диска'}<small>Файл синхронизации будет удалён из вашего Google Диска</small></div></button></div>`;
}
function wireDriveBox(pg) {
  $('#drConnect', pg) && ($('#drConnect', pg).onclick = driveConnect);
  $('#drOpenAgain', pg) && ($('#drOpenAgain', pg).onclick = () => { try { NATIVE.driveConnectCancel(); NATIVE.driveConnectBrowser(); } catch {} });
  $('#drCancel', pg) && ($('#drCancel', pg).onclick = () => { try { NATIVE.driveConnectCancel(); } catch {} DR.connecting = false; renderDriveBox(); });
  $('#drNow', pg) && ($('#drNow', pg).onclick = () => driveSyncNow());
  $('#drOffer', pg) && ($('#drOffer', pg).onclick = () => driveOffer(true));
  $('#drOff', pg) && ($('#drOff', pg).onclick = () => { try { NATIVE.driveDisconnect(); } catch {} DR.busy = false; DR.msg = ''; DR.wipe = false; renderDriveBox(); });
  $('#drWipe', pg) && ($('#drWipe', pg).onclick = () => { if (!DR.wipe) { DR.wipe = true; renderDriveBox(); return; } DR.wipe = false; DR.msg = 'Удаляем файл с Диска…'; renderDriveBox(); try { NATIVE.driveDeleteRemote(); } catch {} });
}
function renderDriveBox() { const el = $('.mobile-sync-page:not(.out) #syDrive'); if (!el) return; el.innerHTML = driveBoxHtml(); wireDriveBox(el); }
function driveConnect() { DR.connecting = true; DR.msg = ''; renderDriveBox(); try { NATIVE.driveConnectBrowser(); } catch { DR.connecting = false; DR.msg = 'Не удалось открыть вход Google.'; renderDriveBox(); } }
function driveOffer(manual) { if (manual) { DR.msg = 'Ищем ТВ в сети…'; const e = $('#drStatus'); if (e) e.textContent = DR.msg; } DR.manualOffer = !!manual; try { NATIVE.driveOffer(); } catch {} }
window.lumaDriveOffered = (json) => {
  let r = []; try { r = JSON.parse(json); } catch {}
  const ok = r.filter((x) => x.ok).map((x) => x.name);
  if (ok.length) DR.msg = 'Предложили вход: ' + ok.join(', ') + '. Подтвердите на экране ТВ.';
  else if (DR.manualOffer) DR.msg = r.length ? 'Устройства найдены, но вход принять не смогли (возможно, уже вошли).' : 'ТВ в этой сети не найден. Включите Luma на ТВ.';
  else return;
  renderDriveBox();
};
window.lumaDriveConnected = (json) => {
  DR.connecting = false; let r = {}; try { r = JSON.parse(json); } catch {}
  if (r.error) { DR.msg = { NO_CREDS: 'Не настроены ключи Google в этой сборке.', DEVICE: 'Не получилось начать вход, попробуйте ещё раз.', NETWORK: 'Нет связи с Google.' }[r.error] || 'Вход не удался.'; renderDriveBox(); return; }
  DR.msg = ''; renderDriveBox(); refreshMobileSettings();
  toast('Google-аккаунт подключён'); driveSyncNow(); setTimeout(() => driveOffer(false), 2500);
};
function driveSyncNow() {
  if (DR.busy) return; DR.busy = true;
  const el = $('#drStatus'); if (el) el.textContent = 'Синхронизируем…';
  try { NATIVE.driveFetchRemote(); } catch { driveFinish('NETWORK'); }
}
window.lumaDriveRemote = (json) => {
  if (!DR.busy) return;
  let r; try { r = JSON.parse(json); } catch { driveFinish('MERGE'); return; }
  if (!r?.ok) { driveFinish(r?.error || 'NETWORK'); return; }
  if (Object.hasOwn(r,'data')) {
    try { const obj = JSON.parse(r.data); if (obj?.secrets) delete obj.secrets.google; mergeBackup(obj); }
    catch { driveFinish('MERGE'); return; }
    refreshUi();
  }
  try { const o = JSON.parse(exportJson()); o.secrets = syncSecrets(false); delete o.sync; NATIVE.driveUpload(JSON.stringify(o)); } catch { driveFinish('NETWORK'); }
};
window.lumaDriveUploaded = (json) => { if (!DR.busy) return; let r = {}; try { r = JSON.parse(json); } catch {} driveFinish(r.ok ? undefined : (r.error || 'NETWORK')); };
function driveFinish(err) {
  DR.busy = false;
  DR.msg = err ? ({ NO_AUTH: 'Сессия истекла, войдите заново.', NETWORK: 'Нет связи с Google.', MERGE: 'Не удалось прочитать копию Luma на Google Диске.' }[err] || 'Не получилось синхронизировать.') : 'Готово · ' + new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
  renderDriveBox();
  if (!err) { refreshUi(); toastSync('Синхронизация завершена'); }
}
let driveLastAuto = 0;
function driveAutoSync() {
  if (DR.connecting || DR.busy) return;
  let st = {}; try { st = JSON.parse(NATIVE.driveState()); } catch {}
  if (!st.connected) return;
  if (Date.now() - driveLastAuto < 25000) return;
  driveLastAuto = Date.now();
  driveSyncNow();
}
setTimeout(() => driveAutoSync(), 6000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') driveAutoSync(); });
setInterval(() => { if (document.visibilityState === 'visible') driveAutoSync(); }, 5 * 60 * 1000);

/* ---------- экран настроек ---------- */
function openMobileSettings() {
  if (PG.at(-1)?.classList.contains('mobile-settings-page')) return;
  const opener = $('[data-toolbar-settings]');
  const page = pushPage();
  page.classList.add('mobile-utility-page', 'mobile-settings-page');
  page.innerHTML = `<header class="mobile-utility-bar"><button type="button" class="ib" data-back aria-label="Назад">${ico('back')}</button><h1>Настройки</h1></header><div class="mobile-settings"></div>`;
  if (opener) page._opener = opener;
  refreshMobileSettings();
  $('[data-back]', page).focus({ preventScroll:true });
}
function refreshMobileSettings() {
  const host = $('.mobile-settings-page:not(.out) .mobile-settings');
  if (!host) return;
  host.innerHTML = settingsHtml();
  bindSettings(host);
  updPaint();
}
function settingsHtml() {
  const sec = S.secrets || {};
  const servicePurpose = {tmdb:'Каталог, постеры и актёры',omdb:'Rotten Tomatoes и Metacritic',mdblist:'Подборки MDBList',trakt:'Подборки Trakt'};
  const keyRow = k => `<button type="button" class="li" data-key="${k}">${ico('key')}<div>${esc(KEYS[k].name)}<small>${esc(servicePurpose[k])}</small></div><span class="mobile-setting-meta">${sec[k] ? 'Подключено' : k === 'tmdb' ? 'Общий ключ' : 'Ввести'}</span></button>`;
  const [uh, us] = updText();
  const ao = animeOnStatus();
  let driveConnected = false;
  try { driveConnected = !!JSON.parse(NATIVE?.driveState() || '{}').connected; } catch {}
  const syncStatus = ['Google Диск' + (driveConnected ? ' подключён' : ' не подключён'), 'Wi‑Fi' + (S.group ? ' подключён' : ' не подключён')].join(' · ');
  return `<section class="mobile-settings-group"><h2>Устройства и данные</h2><div class="list">
      <button type="button" class="li" id="devicesRow">${ico('tv')}<div>Устройства<small>Подключить ТВ, установить Luma и лаунчер</small></div><i aria-hidden="true">›</i></button>
      <button type="button" class="li" id="syncRow">${ico('sync')}<div>Синхронизация<small>${esc(syncStatus)}</small></div><i aria-hidden="true">›</i></button>
      <button type="button" class="li" id="clr">${ico('trash')}<div>Очистить историю<small>Записи в «Продолжить просмотр»</small></div><i aria-hidden="true">›</i></button></div></section>
    <section class="mobile-settings-group"><h2>Главная</h2><div class="list"><button type="button" class="li" id="homePersonal" role="switch" aria-label="Подборки из библиотеки на главной" aria-checked="${mobilePersonalHomeEnabled()}">${ico('heart')}<div>Подборки из библиотеки<small>Непросмотренное и даты новых серий</small></div><span class="mobile-setting-switch" aria-hidden="true"></span></button><button type="button" class="li" id="homeHoliday" role="switch" aria-label="Праздничные подборки" aria-checked="${localStorage.getItem('luma.m.holi') !== '0'}">${ico('film')}<div>Праздничные подборки<small>Фильмы к праздникам на главной</small></div><span class="mobile-setting-switch" aria-hidden="true"></span></button></div></section>
    <section class="mobile-settings-group"><h2>Аккаунты и сервисы</h2><div class="list"><button type="button" class="li" id="aoRow">${ico('key')}<div>AnimeOn<small>${ao.connected ? esc(ao.email || 'Аккаунт') : 'Вход для просмотра'}</small></div><span class="mobile-setting-meta">${ao.connected ? 'Подключено' : 'Войти'}</span></button>${['tmdb', 'omdb', 'mdblist', 'trakt'].map(keyRow).join('')}</div></section>
    <section class="mobile-settings-group"><h2>Приложение</h2><div class="list"><button type="button" class="li" id="updRow" data-act="updcheck">${ico('refresh')}<div>${esc(uh)}<small>${esc(us)}</small></div><i aria-hidden="true">›</i></button><button type="button" class="li" id="licensesRow">${ico('info')}<div>Открытые лицензии</div><i aria-hidden="true">›</i></button></div></section>
    <p class="mobile-settings-version">Luma для Android ${esc(NATIVE?.version() || '')}</p>`;
}
function clearViewingHistory() {
  S.history.forEach(item => goneMark('h', item.id));
  S.history = [];
  for (const key of Object.keys(S.progress)) if (/^(?:vk|rutube)~/.test(key)) delete S.progress[key];
  if (S.extra?.syncForeign) S.extra.syncForeign.sourceHistory = {};
  save();
}
function bindSettings(root) {
  $('#aoRow',root).onclick = animeOnDialog;
  $$('[data-key]', root).forEach((b) => (b.onclick = () => keyDlg(b.dataset.key)));
  $('#syncRow', root).onclick = openSync;
  $('#homePersonal',root).onclick = e => {
    const enabled = !mobilePersonalHomeEnabled();
    try { localStorage.setItem('luma.m.personalHome', enabled ? '1' : '0'); }
    catch { toast('Не удалось сохранить настройку'); return; }
    e.currentTarget.setAttribute('aria-checked', String(enabled));
    if (tab === 'home') refreshUi();
  };
  $('#homeHoliday',root).onclick = e => {
    const enabled = localStorage.getItem('luma.m.holi') === '0';
    try { localStorage.setItem('luma.m.holi', enabled ? '1' : '0'); }
    catch { toast('Не удалось сохранить настройку'); return; }
    e.currentTarget.setAttribute('aria-checked', String(enabled));
    if (tab === 'home') refreshUi();
  };
  $('#clr', root).onclick = () => {const sheet=openSheet('<h3>Очистить историю?</h3><p class="sub">Из списка «Продолжить просмотр» исчезнут все записи.</p><div class="dbtns"><button class="btn" data-clear-cancel>Отмена</button><button class="btn primary" data-clear-confirm>Очистить</button></div>');$('[data-clear-cancel]',sheet).onclick=closeSheet;$('[data-clear-confirm]',sheet).onclick=()=>{clearViewingHistory();refreshUi();closeSheet();toast('История очищена');};};
  $('#licensesRow', root).onclick = async()=>{const sheet=openSheet('<h3>Открытые лицензии</h3><p class="sub">ByeDPI · hufrea · MIT</p><pre class="mobile-license">Загрузка…</pre><button class="btn" data-license-close>Закрыть</button>');$('[data-license-close]',sheet).onclick=closeSheet;try{const r=await fetch('licenses/byedpi.txt');if(!r.ok)throw Error();const text=await r.text();if(sheet.isConnected)$('.mobile-license',sheet).textContent=text;}catch{if(sheet.isConnected)$('.mobile-license',sheet).textContent='Не удалось загрузить лицензию.';}};
  $('#devicesRow', root).onclick = () => window.lumaDevicePanel.open();
  $('#updRow', root).onclick = (e) => { const a = e.currentTarget.dataset.act; if (a === 'updinstall') updInstall(); else updCheck(false); };
}
setTimeout(() => { updCheck(true); setInterval(() => updCheck(true), 6 * 3600e3); }, 15000);

window.lumaDriveDeleted = (json) => {
  let r = {}; try { r = JSON.parse(json); } catch {}
  DR.msg = r.error ? 'Не получилось удалить файл с Диска. Проверьте сеть.' : '';
  renderDriveBox(); if (!r.error) toast('Файл удалён с Google Диска, вход отключён');
};
