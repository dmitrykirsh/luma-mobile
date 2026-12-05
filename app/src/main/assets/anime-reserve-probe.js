'use strict';

(() => {
  const nativePlay = HTMLMediaElement.prototype.play;
  const mute = media => {
    if (!media.defaultMuted) media.defaultMuted = true;
    if (!media.muted) media.muted = true;
  };
  HTMLMediaElement.prototype.play = function () {
    mute(this);
    return nativePlay.apply(this, arguments);
  };
  for (const type of ['play', 'volumechange']) {
    document.addEventListener(type, event => {
      if (event.target instanceof HTMLMediaElement) mute(event.target);
    }, true);
  }

  let clickedAt = 0, clicks = 0;
  const start = () => {
    const video = document.querySelector('.main-player video');
    if (video?.paused && (video.currentSrc || video.getAttribute('src'))) {
      video.play()?.catch(() => {});
    }
    const button = document.querySelector('.play_button');
    if (clicks < 3 && Date.now() - clickedAt >= 1250 && button?.getClientRects().length) {
      clickedAt = Date.now();
      clicks++;
      button.click();
    }
  };
  const timer = setInterval(start, 230);
  setTimeout(() => clearInterval(timer), 10500);
})();
