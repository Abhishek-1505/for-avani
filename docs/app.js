(() => {
  'use strict';

  const panels = Object.fromEntries(['intro', 'plans', 'reply'].map(id => [id, document.getElementById(id)]));
  const desert = document.getElementById('desert');
  const soundToggle = document.getElementById('soundToggle');
  const soundLabel = document.getElementById('soundLabel');
  const replyTitle = document.getElementById('replyTitle');
  const replyText = document.getElementById('replyText');
  const copyButton = document.getElementById('copyReply');
  const copyStatus = document.getElementById('copyStatus');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const phone = window.matchMedia('(max-width: 700px)');

  const plans = {
    sunset: { title: 'Okay. Sunset,\nsea, and you.', text: 'Sunset swim sounds good. When are we going?' },
    film: { title: 'Okay. I’ll share\nthe popcorn.', text: 'Late show sounds good. What are we watching?' },
    arcade: { title: 'Okay. I’ll try to\nlose gracefully.', text: 'Arcade and dessert. Prepare to lose.' },
    custom: { title: 'Your plot twist.\nI’m listening.', text: 'I have a date idea. Hear me out...' }
  };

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
  cueGesture.addEventListener('click', () => {
    if (gestureRunning) return;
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
  });
  document.getElementById('backToPlans').addEventListener('click', () => showPanel('plans'));

  document.querySelectorAll('[data-date]').forEach(button => {
    button.addEventListener('click', () => {
      const key = button.dataset.date;
      const plan = plans[key];
      if (!plan) return;
      replyTitle.replaceChildren();
      plan.title.split('\n').forEach((line, index) => {
        if (index) replyTitle.append(document.createElement('br'));
        replyTitle.append(document.createTextNode(line));
      });
      replyText.value = plan.text;
      document.getElementById('replyEyebrow').textContent = key === 'custom' ? 'I like a good plot twist' : 'a very good choice';
      copyButton.querySelector('span').textContent = 'Copy my reply';
      copyStatus.textContent = 'Then paste it into our Hinge chat.';
      showPanel('reply');
    });
  });

  function fallbackCopy() {
    replyText.focus({ preventScroll: true });
    replyText.select();
    replyText.setSelectionRange(0, replyText.value.length);
    try { return document.execCommand('copy') === true; } catch (_) { return false; }
  }

  copyButton.addEventListener('click', async () => {
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(replyText.value);
        copied = true;
      }
    } catch (_) { /* App browsers can block clipboard access. Use the selected text instead. */ }
    if (!copied) copied = fallbackCopy();
    if (copied) {
      copyButton.querySelector('span').textContent = 'Copied';
      copyStatus.textContent = 'Copied. Paste it into our Hinge chat.';
      copyButton.focus({ preventScroll: true });
    } else {
      copyButton.querySelector('span').textContent = 'Try copying again';
      copyStatus.textContent = 'The reply is selected. Press and hold it to copy, then paste it into Hinge.';
    }
  });

  // A quiet original chord loop. Audio starts only through the sound control.
  let audioContext;
  let master;
  let soundEnabled = false;
  let scheduler;
  let chordIndex = 0;
  let nextChordAt = 0;
  const chords = [[130.81, 196, 246.94, 293.66], [110, 164.81, 196, 261.63], [87.31, 174.61, 220, 261.63], [98, 196, 261.63, 293.66]];

  function playChord(notes, start) {
    notes.forEach((frequency, index) => {
      const oscillator = audioContext.createOscillator();
      const envelope = audioContext.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      oscillator.detune.value = index % 2 ? 3 : -3;
      const begins = start + index * .14;
      envelope.gain.setValueAtTime(0, begins);
      envelope.gain.linearRampToValueAtTime(.055, begins + 1.5);
      envelope.gain.exponentialRampToValueAtTime(.0001, begins + 8);
      oscillator.connect(envelope);
      envelope.connect(master);
      oscillator.start(begins);
      oscillator.stop(begins + 8.2);
      oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
    });
  }

  function scheduleAudio() {
    if (!soundEnabled || !audioContext) return;
    while (nextChordAt < audioContext.currentTime + .3) {
      playChord(chords[chordIndex % chords.length], nextChordAt);
      chordIndex += 1;
      nextChordAt += 6;
    }
  }

  async function setSound(enabled) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      soundLabel.textContent = 'Sound unavailable';
      soundToggle.setAttribute('aria-label', 'Ambient sound is unavailable in this browser');
      soundToggle.disabled = true;
      return;
    }
    try {
      if (enabled) {
        if (!audioContext) {
          audioContext = new AudioContextClass();
          master = audioContext.createGain();
          master.gain.value = 0;
          const filter = audioContext.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 1200;
          master.connect(filter);
          filter.connect(audioContext.destination);
        }
        await audioContext.resume();
        soundEnabled = true;
        master.gain.cancelScheduledValues(audioContext.currentTime);
        master.gain.setTargetAtTime(.65, audioContext.currentTime, .4);
        nextChordAt = audioContext.currentTime + .05;
        scheduleAudio();
        clearInterval(scheduler);
        scheduler = window.setInterval(scheduleAudio, 200);
      } else {
        soundEnabled = false;
        clearInterval(scheduler);
        if (audioContext && master) {
          master.gain.cancelScheduledValues(audioContext.currentTime);
          master.gain.setTargetAtTime(0, audioContext.currentTime, .08);
        }
      }
      soundToggle.setAttribute('aria-pressed', String(soundEnabled));
      soundToggle.setAttribute('aria-label', soundEnabled ? 'Turn off ambient sound' : 'Turn on ambient sound');
      soundLabel.textContent = soundEnabled ? 'Sound on' : 'Sound off';
    } catch (_) {
      soundEnabled = false;
      clearInterval(scheduler);
      soundToggle.setAttribute('aria-pressed', 'false');
      soundToggle.setAttribute('aria-label', 'Try turning on ambient sound');
      soundLabel.textContent = 'Try sound again';
    }
  }

  soundToggle.addEventListener('click', () => setSound(!soundEnabled));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && soundEnabled) setSound(false);
  });
  window.addEventListener('pagehide', () => {
    setSound(false);
    if (audioContext) audioContext.suspend().catch(() => {});
  });
  // Leave the visual gesture clear even when the visitor prefers no animation.
  if (reducedMotion.matches) document.body.classList.add('reduced-motion');
})();
