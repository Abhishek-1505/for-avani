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
  let musicIntroduced = false;
  function cueTheGesture() {
    if (gestureRunning) return;
    if (!musicIntroduced) {
      musicIntroduced = true;
      void setSound(true);
    }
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
  soundToggle.addEventListener('click', () => { musicIntroduced = true; });
  document.getElementById('matchAttention').addEventListener('click', () => showPanel('reply'));
  document.getElementById('replayGesture').addEventListener('click', () => {
    showPanel('intro');
    cueTheGesture();
  });

  // An original, gentle desert theme: warm chords, a melody and soft arpeggios.
  // This block stays inside the existing application closure.
  let audioContext;
  let musicBus;
  let musicMaster;
  let musicTimer = 0;
  let soundEnabled = false;
  let musicRequested = false;
  let musicManuallyMuted = false;
  let musicRevision = 0;
  let phraseIndex = 0;
  let nextPhraseAt = 0;
  const musicVoices = new Set();
  const beat = 60 / 74;
  const phraseLength = beat * 8;
  const notesToHz = note => 440 * Math.pow(2, (note - 69) / 12);
  const musicScore = [
    { chord: [50, 57, 62, 65], bass: 38, melody: [69, 74, 77, 76, 74, 69], arp: [62, 65, 69, 74] },
    { chord: [46, 53, 57, 62], bass: 34, melody: [65, 69, 74, 72, 69, 65], arp: [58, 62, 65, 69] },
    { chord: [53, 60, 64, 69], bass: 41, melody: [69, 72, 76, 74, 72, 69], arp: [60, 64, 65, 69] },
    { chord: [48, 55, 60, 64], bass: 36, melody: [67, 69, 76, 74, 72, 64], arp: [60, 64, 67, 72] }
  ];

  function updateMusicControl(enabled) {
    soundToggle.setAttribute('aria-pressed', String(enabled));
    soundToggle.setAttribute('aria-label', enabled ? 'Turn off music' : 'Turn on music');
    soundLabel.textContent = enabled ? 'Music on' : 'Music off';
  }

  function holdGain(param, at) {
    if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(at);
    else {
      const current = param.value;
      param.cancelScheduledValues(at);
      param.setValueAtTime(current, at);
    }
  }

  function makeMusicGraph() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return false;
    audioContext = new AudioContextClass();
    musicBus = audioContext.createGain();
    musicMaster = audioContext.createGain();
    musicMaster.gain.value = 0;

    const tone = audioContext.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2300;
    tone.Q.value = .35;
    const compressor = audioContext.createDynamicsCompressor();
    compressor.threshold.value = -20;
    compressor.knee.value = 22;
    compressor.ratio.value = 3;
    compressor.attack.value = .025;
    compressor.release.value = .3;
    musicBus.connect(tone);
    tone.connect(compressor);
    compressor.connect(musicMaster);
    musicMaster.connect(audioContext.destination);

    // Locally synthesized room reflections; no recordings or external requests.
    const reverb = audioContext.createConvolver();
    const impulseLength = Math.floor(audioContext.sampleRate * 2.2);
    const impulse = audioContext.createBuffer(2, impulseLength, audioContext.sampleRate);
    let seed = 137;
    for (let channel = 0; channel < 2; channel += 1) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < impulseLength; i += 1) {
        seed = (seed * 16807) % 2147483647;
        const noise = (seed / 2147483647) * 2 - 1;
        const fadeIn = Math.min(1, i / (audioContext.sampleRate * .012));
        data[i] = noise * Math.pow(1 - i / impulseLength, 3) * fadeIn;
      }
    }
    reverb.buffer = impulse;
    const reverbLevel = audioContext.createGain();
    reverbLevel.gain.value = .2;
    tone.connect(reverb);
    reverb.connect(reverbLevel);
    reverbLevel.connect(compressor);

    const echo = audioContext.createDelay(1);
    echo.delayTime.value = beat * .75;
    const feedback = audioContext.createGain();
    feedback.gain.value = .2;
    const echoTone = audioContext.createBiquadFilter();
    echoTone.type = 'lowpass';
    echoTone.frequency.value = 1500;
    const echoLevel = audioContext.createGain();
    echoLevel.gain.value = .12;
    tone.connect(echo);
    echo.connect(echoTone);
    echoTone.connect(feedback);
    feedback.connect(echo);
    echoTone.connect(echoLevel);
    echoLevel.connect(compressor);
    return true;
  }

  function addTone(note, start, duration, volume, type = 'sine', detune = 0, attack = .025) {
    const oscillator = audioContext.createOscillator();
    const envelope = audioContext.createGain();
    const voice = { oscillator, envelope };
    oscillator.type = type;
    oscillator.frequency.value = notesToHz(note);
    oscillator.detune.value = detune;
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(volume, start + attack);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
    oscillator.connect(envelope);
    envelope.connect(musicBus);
    musicVoices.add(voice);
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
      musicVoices.delete(voice);
    };
    oscillator.start(start);
    oscillator.stop(start + duration + .035);
  }

  function playMusicPhrase(index, start) {
    const phrase = musicScore[index % musicScore.length];
    phrase.chord.forEach((note, voice) => {
      addTone(note, start + voice * .07, phraseLength + 1.4, .037, 'sine', voice % 2 ? 3 : -3, .8);
      addTone(note + 12, start + voice * .07, phraseLength + 1, .009, 'sine', voice % 2 ? -2 : 2, 1.05);
    });
    addTone(phrase.bass + 12, start, phraseLength - .3, .055, 'sine', 0, .25);

    // A small six-note theme repeats with the harmony instead of becoming a drone.
    const positions = [.5, 1.5, 2.5, 3.25, 4.5, 6];
    const lengths = [1.05, 1.25, 1, 1, 1.6, 1.75];
    phrase.melody.forEach((note, i) => {
      const begins = start + positions[i] * beat;
      const lasts = lengths[i] * beat + .55;
      addTone(note, begins, lasts, .135, 'sine', 0, .028);
      addTone(note + 12, begins, lasts * .7, .022, 'sine', 1, .018);
    });
    for (let step = 0; step < 8; step += 1) {
      const note = phrase.arp[step % phrase.arp.length];
      addTone(note, start + (step + .12) * beat, beat * 1.55, .027, 'triangle', 0, .018);
    }
  }

  function stopMusicVoices(at) {
    musicVoices.forEach(({ oscillator }) => {
      try { oscillator.stop(at); } catch (_) { /* The voice may already have ended. */ }
    });
  }

  function scheduleMusic() {
    if (!musicRequested || !soundEnabled || !audioContext || audioContext.state !== 'running') return;
    if (nextPhraseAt < audioContext.currentTime - .05) nextPhraseAt = audioContext.currentTime + .05;
    while (nextPhraseAt < audioContext.currentTime + .3) {
      playMusicPhrase(phraseIndex, nextPhraseAt);
      phraseIndex += 1;
      nextPhraseAt += phraseLength;
    }
  }

  async function setSound(enabled) {
    // The gesture may start music, but it never undoes an explicit mute.
    if (enabled && musicManuallyMuted) return;
    const revision = ++musicRevision;
    musicRequested = Boolean(enabled);
    clearInterval(musicTimer);
    musicTimer = 0;

    if (!musicRequested) {
      soundEnabled = false;
      updateMusicControl(false);
      if (!audioContext || !musicMaster) return;
      const now = audioContext.currentTime;
      holdGain(musicMaster.gain, now);
      musicMaster.gain.setTargetAtTime(0, now, .035);
      stopMusicVoices(now + .13);
      await new Promise(resolve => window.setTimeout(resolve, 145));
      // A newer tap can resume the music while this fade is finishing.
      if (revision !== musicRevision || musicRequested) return;
      try { await audioContext.suspend(); } catch (_) { /* Muting already succeeded. */ }
      return;
    }

    try {
      if (!audioContext && !makeMusicGraph()) {
        musicRequested = false;
        soundEnabled = false;
        updateMusicControl(false);
        soundLabel.textContent = 'Music unavailable';
        soundToggle.setAttribute('aria-label', 'Music is unavailable in this browser');
        soundToggle.disabled = true;
        return;
      }
      await audioContext.resume();
      if (revision !== musicRevision || !musicRequested) return;
      if (audioContext.state !== 'running') throw new Error('Audio did not resume.');
      // Clear scheduled notes from an interrupted or rapidly toggled session.
      stopMusicVoices(audioContext.currentTime);
      soundEnabled = true;
      phraseIndex = 0;
      nextPhraseAt = audioContext.currentTime + .06;
      holdGain(musicMaster.gain, audioContext.currentTime);
      musicMaster.gain.setTargetAtTime(.72, audioContext.currentTime, .16);
      scheduleMusic();
      musicTimer = window.setInterval(scheduleMusic, 120);
      updateMusicControl(true);
    } catch (_) {
      if (revision !== musicRevision) return;
      musicRequested = false;
      soundEnabled = false;
      clearInterval(musicTimer);
      musicTimer = 0;
      if (musicMaster && audioContext) musicMaster.gain.setValueAtTime(0, audioContext.currentTime);
      updateMusicControl(false);
      soundToggle.setAttribute('aria-label', 'Try turning on music');
    }
  }

  soundToggle.addEventListener('click', () => {
    const next = !musicRequested;
    musicManuallyMuted = !next;
    setSound(next);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (musicRequested || soundEnabled)) setSound(false);
  });
  window.addEventListener('pagehide', () => {
    musicRevision += 1;
    musicRequested = false;
    soundEnabled = false;
    clearInterval(musicTimer);
    musicTimer = 0;
    updateMusicControl(false);
    if (!audioContext) return;
    const now = audioContext.currentTime;
    if (musicMaster) {
      musicMaster.gain.cancelScheduledValues(now);
      musicMaster.gain.setValueAtTime(0, now);
    }
    stopMusicVoices(now);
    audioContext.suspend().catch(() => {});
  });

  if (reducedMotion.matches) document.body.classList.add('reduced-motion');
})();
