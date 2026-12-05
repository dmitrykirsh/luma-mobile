'use strict';

(() => {
  const query = new URLSearchParams(location.hash.slice(1));
  const status = document.querySelector('#status'), message = document.querySelector('#message'), retry = document.querySelector('#retry');
  const src = (() => { try { return new URL(query.get('src')); } catch { return null; } })();
  const valid = src?.origin === 'https://kodikplayer.com' && !src.username && !src.password && /^\/(?:seria|video|serial)\/\d+\/[A-Za-z0-9_-]+\/\d+p$/.test(src.pathname);
  const offset = Number(query.get('offset'));
  const hasOffset = Number.isInteger(offset) && offset >= 10 && offset <= 86400;
  const post = data => window.LumaAnimeReserve?.postMessage(JSON.stringify(data));
  let frame, timer, failed = false, seeking = false, awaitingOffset = hasOffset, time = 0, duration = 0, last = 0;

  window.reservePause = () => {
    frame?.contentWindow?.postMessage({key:'kodik_player_api',value:{method:'pause'}},src.origin);
  };
  window.reserveFailed = () => {
    clearTimeout(timer);
    failed = true;
    status.hidden = false;
    retry.hidden = !valid;
    message.textContent = 'Резервный плеер не загрузился';
  };
  document.querySelector('#back').addEventListener('click', event => {
    if (!window.LumaAnimeReserve) return;
    event.preventDefault();
    post({state:'close'});
  });

  addEventListener('message', event => {
    if (failed || !frame || event.source !== frame.contentWindow || event.origin !== src.origin) return;
    let data = event.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return; } }
    const {key,value} = data || {}, seconds = Number(value);
    if (key === 'kodik_player_duration_update' && Number.isFinite(seconds) && seconds > 0) duration = seconds;
    if (key !== 'kodik_player_time_update' || !Number.isFinite(seconds) || seconds < 0) return;
    const advances = seconds > time + 0.2;
    time = seconds;
    if (awaitingOffset && time >= offset - 1) awaitingOffset = false;
    if (!seeking && awaitingOffset && offset < duration - 45 && time >= 0.3) {
      seeking = true;
      frame.contentWindow.postMessage({key:'kodik_player_api',value:{method:'seek',seconds:offset}},src.origin);
    }
    if (awaitingOffset) return;
    if (advances && time >= 1 && duration >= time && (last === 0 || Date.now() - last >= 2200)) {
      last = Date.now();
      post({state:'progress',time,duration});
    }
  });

  const load = () => {
    clearTimeout(timer);
    frame?.remove();
    failed = false; seeking = false; awaitingOffset = hasOffset; time = 0; duration = 0; last = 0;
    retry.hidden = true;
    status.hidden = false;
    message.textContent = 'Открываем резервный плеер…';
    const current = document.createElement('iframe');
    current.title = 'Резервный плеер AnimeOn';
    current.allow = 'autoplay; encrypted-media; fullscreen';
    current.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');
    current.onload = () => { if (frame === current && !failed) { clearTimeout(timer); status.hidden = true; } };
    frame = current;
    current.src = src.href;
    document.querySelector('main').prepend(current);
    timer = setTimeout(window.reserveFailed,15000);
  };
  if (!valid) { window.reserveFailed(); return; }
  document.querySelector('#title').textContent = query.get('title') || 'Резервный плеер';
  if (hasOffset) {
    const position = Math.floor(offset / 60) + ':' + String(offset % 60).padStart(2,'0');
    document.querySelector('#subtitle').textContent += ' · сохранённая позиция ' + position;
  }
  retry.onclick = load;
  load();
})();
