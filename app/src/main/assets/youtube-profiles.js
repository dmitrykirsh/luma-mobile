'use strict';

// Each trailer gets a bounded queue. Only the native bridge knows the process
// arguments. A WebView message from an old iframe must never promote a profile.
window.lumaYoutubeProfiles = function () {
  const key = 'luma.youtube.profile.v1';
  const order = [0, 1, 2];
  if (typeof NATIVE?.prepareYoutubeProfile !== 'function') return null;
  let saved;
  try { saved = localStorage.getItem(key); } catch {}
  const i = order.findIndex(id => String(id) === saved);
  if (i > 0) order.unshift(...order.splice(i, 1));
  let index = 0, confirmed = false, previous = null;
  const deadline = Date.now() + 39000;
  return {
    get current() { return order[index]; },
    get attempt() { return index + 1; },
    get count() { return order.length; },
    timeout(limit) { return Math.min(limit, Math.max(0, deadline - Date.now())); },
    next() {
      if (confirmed || index + 1 >= order.length || Date.now() >= deadline ||
          document.hidden || (typeof navigator !== 'undefined' && navigator.onLine === false)) return false;
      previous = null;
      index++;
      return true;
    },
    playing(time) {
      if (confirmed) return true;
      if (previous === null || time < previous) previous = time;
      if (time - previous < 0.05) return false;
      confirmed = true;
      try { localStorage.setItem(key, String(order[index])); } catch {}
      return true;
    }
  };
};
