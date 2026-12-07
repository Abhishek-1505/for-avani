(() => {
  'use strict';
  const panels = Object.fromEntries(['intro', 'plans', 'reply'].map(id => [id, document.getElementById(id)]));
  const desert = document.getElementById('desert');
  const soundToggle = document.getElementById('soundToggle');
  const soundLabel = document.getElementById('soundLabel');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const phone = window.matchMedia('(max-width: 700px)');

  function fitScene() {
    desert.setAttribute('viewBox', phone.matches ? '625 -280 690 1330' : '0 0 1440 1000');
  }
  fitScene();
  if (phone.addEventListener) phone.addEventListener('change', fitScene);
  else if (phone.addListener) phone.addListener(fitScene);

  function showPanel(name) {
    Object.entries(panels).forEach(([id, panel]) => { panel.hidden = id !== name; });
    document.body.dataset.stage = name;
    document.body.classList.toggle('is-playing', name !== 'intro');
    window.scrollTo({ top: 0, behavior: 'instant' });
    const heading = panels[name].querySelector('h1, h2');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  }

  const cueGesture = document.getElementById('cueGesture');
  let gestureRunning = false;
  function cueTheGesture() {
    if (gestureRunning) return;
    if (!userPausedMusic && !track.muted) playMusic();
    if (reducedMotion.matches) {
      showPanel('plans');
      return;
    }
    gestureRunning = true;
    cueGesture.disabled = true;
    document.body.classList.add('is-cueing', 'is-playing');
    window.setTimeout(() => {
      document.body.classList.remove('is-cueing');
      showPanel('plans');
      cueGesture.disabled = false;
      gestureRunning = false;
    }, 1050);
  }
  cueGesture.addEventListener('click', cueTheGesture);
  document.getElementById('matchAttention').addEventListener('click', () => showPanel('reply'));
  document.getElementById('replayGesture').addEventListener('click', () => {
    showPanel('intro');
    cueTheGesture();
  });

  const track = document.getElementById('romanticTrack');
  const musicStatus = document.getElementById('musicStatus');
  let userPausedMusic = false;
  let wantsPlayback = false;
  let isPlaying = false;
  let lifecyclePause = false;
  let playRevision = 0;
  let nativeControlUsedAt = -Infinity;
  track.volume = .9;
  ['pointerdown', 'keydown'].forEach(event => {
    track.addEventListener(event, () => { nativeControlUsedAt = performance.now(); });
  });

  function showMusicMessage(message = '') {
    musicStatus.textContent = message;
    musicStatus.hidden = !message;
  }

  function syncMusicControl() {
    const playing = isPlaying && !track.paused && !track.ended && !track.error;
    soundToggle.setAttribute('aria-pressed', String(playing));
    soundToggle.setAttribute('aria-label', playing ? 'Pause music' : wantsPlayback ? 'Cancel music loading' : 'Play music');
    soundLabel.textContent = playing ? 'Pause music' : wantsPlayback ? 'Loading…' : 'Play music';
  }

  function playMusic() {
    const revision = ++playRevision;
    wantsPlayback = true;
    userPausedMusic = false;
    lifecyclePause = false;
    showMusicMessage('');
    if (track.error) track.load();
    track.muted = false;
    syncMusicControl();
    // Keep play() directly in the user's tap; do not wait for an animation or a fetch.
    let request;
    try { request = track.play(); }
    catch (error) { musicPlayFailed(error, revision); return; }
    if (request && typeof request.then === 'function') {
      request.then(() => {
        if (revision !== playRevision) {
          if (!wantsPlayback && !track.paused) track.pause();
          return;
        }
        syncMusicControl();
      }).catch(error => musicPlayFailed(error, revision));
    }
  }

  function musicPlayFailed(error, revision) {
    if (revision !== playRevision) return;
    wantsPlayback = false;
    isPlaying = false;
    showMusicMessage(error && error.name === 'NotAllowedError' ? 'Tap play to start the piano.' : 'Piano didn’t start. Tap play to retry.');
    syncMusicControl();
  }

  function pauseMusic(reason) {
    playRevision += 1;
    wantsPlayback = false;
    isPlaying = false;
    if (reason === 'user') userPausedMusic = true;
    lifecyclePause = reason === 'lifecycle' && !track.paused;
    track.pause();
    showMusicMessage('');
    syncMusicControl();
  }

  soundToggle.addEventListener('click', () => {
    if (!track.paused || wantsPlayback) pauseMusic('user');
    else playMusic();
  });

  // These media events also cover the player's built-in play/pause controls.
  track.addEventListener('play', () => {
    if (track.paused) return;
    wantsPlayback = true;
    userPausedMusic = false;
    lifecyclePause = false;
    nativeControlUsedAt = -Infinity;
    showMusicMessage('');
    syncMusicControl();
  });
  track.addEventListener('playing', () => {
    if (track.paused) return;
    isPlaying = true;
    wantsPlayback = true;
    showMusicMessage('');
    syncMusicControl();
  });
  track.addEventListener('waiting', () => {
    isPlaying = false;
    syncMusicControl();
  });
  track.addEventListener('pause', () => {
    if (!track.paused) return;
    if (!lifecyclePause && performance.now() - nativeControlUsedAt < 1500) userPausedMusic = true;
    nativeControlUsedAt = -Infinity;
    lifecyclePause = false;
    wantsPlayback = false;
    isPlaying = false;
    playRevision += 1;
    syncMusicControl();
  });
  track.addEventListener('ended', () => {
    isPlaying = false;
    wantsPlayback = false;
    syncMusicControl();
  });
  track.addEventListener('error', () => {
    isPlaying = false;
    wantsPlayback = false;
    showMusicMessage('Piano didn’t load. Tap play to retry.');
    syncMusicControl();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (!track.paused || wantsPlayback)) pauseMusic('lifecycle');
    else if (!document.hidden) syncMusicControl();
  });
  window.addEventListener('pagehide', () => pauseMusic('lifecycle'));
  window.addEventListener('pageshow', syncMusicControl);
  if (reducedMotion.matches) document.body.classList.add('reduced-motion');
})();
