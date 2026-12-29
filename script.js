/* ============================================================
   Romantic Birthday Card — Interactive Engine
   Targeted for Android Chrome & modern mobile browsers
   ============================================================ */

(() => {
  'use strict';

  /* ------------------------------------------------------------
     1. Easy Customization (or override name via ?name=...)
     ------------------------------------------------------------ */
  const params = new URLSearchParams(window.location.search);
  const urlName = params.get('name')?.trim();

  const CONFIG = {
    recipientName: urlName || 'زهراء',
    celebrationPrefix: ['كل', 'عام', 'وأنتِ', 'بخير', 'يا'],
    wishMessage: 'زهراء، ولكِ من اسمكِ نصيب؛ فأنتِ زهرةٌ لا تذبل، ونورٌ لا يخفت، وجمالٌ لا تشبهه الأشياء. في حضوركِ تزهر الأيام، وبابتسامتكِ يشرق الصباح، وفي قربكِ تصبح الحياة أجمل. أتمنى أن تبقى روحكِ نقيّةً كاسمكِ، وأيامكِ مزهرةً كقلبكِ، وأن يرافقكِ الفرح أينما حللتِ.',
    wishClosing: 'كل عام وأنتِ أجمل من اسمكِ، وأقرب إلى قلبي من كل الأمنيات.',
    wishPersonal: 'زهراء حتى لو متريدين تحجين ويايه بس بين فترة وفترة طمنيني عليج لان يضل بالي عليج لان أخاف عليج وعادي وياج باي قرار تختاري نحجي او لا بس كل سنه ادزلج بعيد ميلادج',
    birthdayDate: '30 ديسمبر',
    birthdayShortDate: '30 / 12',
    calibrationMs: 450,
    blowHoldMs: 450, // ultra-sensitive ~0.45s blow
    lowFreqMinHz: 40,
    lowFreqMaxHz: 1800,
    targetMusicVolume: 0.82,
    musicFadeInMs: 3200,
    darkThemeColor: '#1A0E12',
    lightThemeColor: '#FFF6F0',
  };

  /* ------------------------------------------------------------
     2. DOM References
     ------------------------------------------------------------ */
  const body = document.body;
  const themeColorMeta = document.getElementById('themeColorMeta');
  const fxCanvas = document.getElementById('fxCanvas');
  const fxCtx = fxCanvas.getContext('2d');

  const eyebrowText = document.getElementById('eyebrowText');
  const introTitle = document.getElementById('introTitle');
  const subtitleText = document.getElementById('subtitleText');
  const wordsContainer = document.getElementById('wordsContainer');
  const celebrationTitle = document.getElementById('celebrationTitle');
  const wishNote = document.getElementById('wishNote');

  const flameAnchor = document.getElementById('flameAnchor');
  const lightBloom = document.getElementById('lightBloom');
  const progressArc = document.getElementById('progressArc');

  const startBtn = document.getElementById('startBtn');
  const listeningControls = document.getElementById('listeningControls');
  const statusPill = document.getElementById('statusPill');
  const statusText = document.getElementById('statusText');
  const blowTouchBtn = document.getElementById('blowTouchBtn');
  const celebrationControls = document.getElementById('celebrationControls');
  const replayBtn = document.getElementById('replayBtn');
  const muteBtn = document.getElementById('muteBtn');
  const footnoteText = document.getElementById('footnoteText');
  const bgMusic = document.getElementById('bgMusic');

  const giftPrompt = document.getElementById('giftPrompt');
  const giftBox0 = document.getElementById('giftBox0');
  const giftBox1 = document.getElementById('giftBox1');
  const giftBoxes = [giftBox0, giftBox1].filter(Boolean);
  const giftReveal = document.getElementById('giftReveal');
  const giftRevealTitle = document.getElementById('giftRevealTitle');
  const giftRevealDesc = document.getElementById('giftRevealDesc');

  const GIFTS = [
    {
      title: 'يوم كامل ويايه اني اختارلج',
      desc: 'يوم كامل نطلعه سوية وكلشي فيه من اختياري لعيونج.',
    },
    {
      title: 'عزيمة بخان مندي وهدية من فانيلا',
      desc: 'عزيمة بخان مندي وهدية من فانيلا من اختيارج.',
    },
  ];
  let shuffledGifts = [];
  let giftChosen = false;

  const ARC_CIRCUMFERENCE = 2 * Math.PI * 54; // matches r="54" in SVG
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------
     3. Application State
     ------------------------------------------------------------ */
  let state = 'intro'; // intro | calibrating | listening | extinguishing | celebration
  let audioCtx = null;
  let micStream = null;
  let micSource = null;
  let analyser = null;
  let timeData = null;
  let freqData = null;
  let rafMicId = null;

  let calibrationSamples = [];
  let calibrationStartTime = 0;
  let noiseFloorRms = 0.015;
  let noiseFloorLow = 0.02;
  let blowAccumulatedMs = 0;
  let lastFrameTime = 0;
  let smoothPower = 0;

  let isMuted = false;
  let musicFadeTimer = null;
  let usingFallbackMusic = false;
  let musicBoxTimer = null;
  let musicBoxActive = false;
  let musicBoxGain = null;
  let audioFileAvailable = null; // null = unknown, true/false after check

  let wordTimers = [];
  let particles = [];
  let fxRafId = null;

  /* ------------------------------------------------------------
     4. Helpers: Theme Color, Haptics, Canvas Sizing
     ------------------------------------------------------------ */
  function setThemeColor(hex) {
    if (themeColorMeta) themeColorMeta.setAttribute('content', hex);
  }

  function vibrate(pattern) {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore silently on unsupported devices
      }
    }
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    fxCanvas.width = Math.floor(window.innerWidth * dpr);
    fxCanvas.height = Math.floor(window.innerHeight * dpr);
    fxCanvas.style.width = `${window.innerWidth}px`;
    fxCanvas.style.height = `${window.innerHeight}px`;
    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  resizeCanvas();
  window.addEventListener('resize', resizeCanvas, { passive: true });

  /* ------------------------------------------------------------
     5. Build Word-by-Word Greeting Markup
     ------------------------------------------------------------ */
  function buildGreetingWords() {
    wordsContainer.innerHTML = '';
    const fullText = [...CONFIG.celebrationPrefix, CONFIG.recipientName].join(' ');
    celebrationTitle.setAttribute('aria-label', fullText);

    CONFIG.celebrationPrefix.forEach((word) => {
      const span = document.createElement('span');
      span.className = 'reveal-word';
      span.textContent = word;
      wordsContainer.appendChild(span);
    });

    const nameSpan = document.createElement('span');
    nameSpan.className = 'reveal-word is-name';
    nameSpan.textContent = CONFIG.recipientName;
    wordsContainer.appendChild(nameSpan);

    wishNote.innerHTML = '';
    const bodySpan = document.createElement('span');
    bodySpan.className = 'wish-body';
    bodySpan.textContent = CONFIG.wishMessage;
    wishNote.appendChild(bodySpan);

    if (CONFIG.wishClosing) {
      const closingSpan = document.createElement('span');
      closingSpan.className = 'wish-closing';
      closingSpan.textContent = CONFIG.wishClosing;
      wishNote.appendChild(closingSpan);
    }

    if (CONFIG.wishPersonal) {
      const personalSpan = document.createElement('span');
      personalSpan.className = 'wish-personal';
      personalSpan.textContent = CONFIG.wishPersonal;
      wishNote.appendChild(personalSpan);
    }
  }

  buildGreetingWords();

  /* ------------------------------------------------------------
     6. Audio Engine (Android Chrome + iOS Safe Unlock & Fallback)
     ------------------------------------------------------------ */
  function ensureAudioContext() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!audioCtx) {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function checkAudioFileAvailability() {
    if (audioFileAvailable !== null) return Promise.resolve(audioFileAvailable);
    const src = bgMusic ? (bgMusic.getAttribute('src') || '').trim() : '';
    if (!src) {
      audioFileAvailable = false;
      return Promise.resolve(false);
    }
    // External HTTPS audio URLs play via <audio> directly without needing a CORS HEAD check
    if (/^https?:\/\//i.test(src)) {
      audioFileAvailable = true;
      return Promise.resolve(true);
    }
    return fetch(src, { method: 'HEAD' })
      .then((res) => {
        audioFileAvailable = res.ok;
        return audioFileAvailable;
      })
      .catch(() => {
        audioFileAvailable = false;
        return false;
      });
  }

  function unlockMusicElement() {
    if (!bgMusic) return;
    bgMusic.muted = false;
    bgMusic.volume = 0;
    const playPromise = bgMusic.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          bgMusic.pause();
          bgMusic.currentTime = 0;
        })
        .catch(() => {
          // Will gracefully fall back if missing or blocked
        });
    }
  }

  /* Gentle synthesized puff/whoosh on candle extinguish */
  function playExtinguishWhoosh() {
    if (isMuted) return;
    const ctx = ensureAudioContext();
    if (!ctx) return;

    try {
      const duration = 0.55;
      const sampleRate = ctx.sampleRate;
      const buffer = ctx.createBuffer(1, Math.floor(sampleRate * duration), sampleRate);
      const data = buffer.getChannelData(0);

      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / data.length);
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(520, ctx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(160, ctx.currentTime + duration);
      filter.Q.value = 1.1;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.14, ctx.currentTime + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start();
    } catch {
      // Non-critical SFX
    }
  }

  /* Warm Romantic Music Box Fallback (if music.mp3 is absent) */
  function startMusicBoxFallback() {
    const ctx = ensureAudioContext();
    if (!ctx || musicBoxActive) return;

    usingFallbackMusic = true;
    musicBoxActive = true;

    musicBoxGain = ctx.createGain();
    musicBoxGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    musicBoxGain.gain.linearRampToValueAtTime(isMuted ? 0.0001 : 0.2, ctx.currentTime + 2.2);
    musicBoxGain.connect(ctx.destination);

    // Gentle Happy Birthday music-box phrasing in F Major (Hz)
    const melody = [
      [261.63, 0.36], [261.63, 0.22], [293.66, 0.58], [261.63, 0.58], [349.23, 0.58], [329.63, 1.05],
      [261.63, 0.36], [261.63, 0.22], [293.66, 0.58], [261.63, 0.58], [392.00, 0.58], [349.23, 1.05],
      [261.63, 0.36], [261.63, 0.22], [523.25, 0.58], [440.00, 0.58], [349.23, 0.58], [329.63, 0.52], [293.66, 0.92],
      [466.16, 0.36], [466.16, 0.22], [440.00, 0.58], [349.23, 0.58], [392.00, 0.58], [349.23, 1.45],
    ];

    let index = 0;

    function playNextNote() {
      if (!musicBoxActive || !audioCtx || !musicBoxGain) return;
      const [freq, dur] = melody[index];
      const now = ctx.currentTime;

      // Primary bell tone
      const osc = ctx.createOscillator();
      const harm = ctx.createOscillator();
      const noteGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      harm.type = 'triangle';
      harm.frequency.setValueAtTime(freq * 2, now);

      const harmGain = ctx.createGain();
      harmGain.gain.setValueAtTime(0.14, now);

      noteGain.gain.setValueAtTime(0.0001, now);
      noteGain.gain.linearRampToValueAtTime(0.42, now + 0.025);
      noteGain.gain.exponentialRampToValueAtTime(0.0008, now + Math.max(dur * 1.45, 0.7));

      osc.connect(noteGain);
      harm.connect(harmGain);
      harmGain.connect(noteGain);
      noteGain.connect(musicBoxGain);

      osc.start(now);
      harm.start(now);
      osc.stop(now + Math.max(dur * 1.5, 0.75));
      harm.stop(now + Math.max(dur * 1.5, 0.75));

      index = (index + 1) % melody.length;
      const extraPause = index === 0 ? 1100 : 0;
      musicBoxTimer = window.setTimeout(playNextNote, dur * 1000 + extraPause);
    }

    playNextNote();
  }

  function stopMusic() {
    if (musicFadeTimer) {
      clearInterval(musicFadeTimer);
      musicFadeTimer = null;
    }
    if (musicBoxTimer) {
      clearTimeout(musicBoxTimer);
      musicBoxTimer = null;
    }
    musicBoxActive = false;
    if (musicBoxGain && audioCtx) {
      try {
        musicBoxGain.gain.cancelScheduledValues(audioCtx.currentTime);
        musicBoxGain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
      } catch {
        // ignore
      }
      musicBoxGain = null;
    }
    if (bgMusic) {
      bgMusic.pause();
      bgMusic.currentTime = 0;
      bgMusic.volume = 0;
    }
  }

  async function playCelebrationMusic() {
    stopMusic();
    const hasFile = await checkAudioFileAvailability();

    if (hasFile && bgMusic) {
      usingFallbackMusic = false;
      bgMusic.currentTime = 0;
      bgMusic.volume = 0;
      bgMusic.muted = isMuted;

      try {
        await bgMusic.play();
        const steps = 32;
        const intervalMs = CONFIG.musicFadeInMs / steps;
        let step = 0;
        musicFadeTimer = window.setInterval(() => {
          step += 1;
          const progress = step / steps;
          // Gentle ease-out fade-in curve
          const eased = 1 - Math.pow(1 - progress, 2);
          bgMusic.volume = isMuted ? 0 : Math.min(CONFIG.targetMusicVolume, eased * CONFIG.targetMusicVolume);
          if (step >= steps) {
            clearInterval(musicFadeTimer);
            musicFadeTimer = null;
          }
        }, intervalMs);
      } catch {
        startMusicBoxFallback();
      }
    } else {
      startMusicBoxFallback();
    }
  }

  function toggleMute() {
    isMuted = !isMuted;
    vibrate(10);
    muteBtn.classList.toggle('is-muted', isMuted);
    muteBtn.setAttribute('aria-pressed', String(isMuted));

    if (bgMusic) {
      bgMusic.muted = isMuted;
      if (!usingFallbackMusic && state === 'celebration') {
        bgMusic.volume = isMuted ? 0 : CONFIG.targetMusicVolume;
      }
    }

    if (musicBoxGain && audioCtx) {
      const now = audioCtx.currentTime;
      musicBoxGain.gain.cancelScheduledValues(now);
      musicBoxGain.gain.setTargetAtTime(isMuted ? 0.0001 : 0.2, now, 0.18);
    }
  }

  /* ------------------------------------------------------------
     7. Microphone Blow Detection (Web Audio API)
     ------------------------------------------------------------ */
  function stopMicrophone() {
    if (rafMicId) {
      cancelAnimationFrame(rafMicId);
      rafMicId = null;
    }
    if (micSource) {
      try {
        micSource.disconnect();
      } catch {
        // ignore
      }
      micSource = null;
    }
    if (micStream) {
      micStream.getTracks().forEach((track) => track.stop());
      micStream = null;
    }
    analyser = null;
  }

  function measureAudioFrame() {
    if (!analyser || !timeData || !freqData || !audioCtx) {
      return { rms: 0, lowEnergy: 0 };
    }

    analyser.getByteTimeDomainData(timeData);
    analyser.getByteFrequencyData(freqData);

    // 1. Time-domain RMS energy
    let sumSq = 0;
    for (let i = 0; i < timeData.length; i++) {
      const normalized = (timeData[i] - 128) / 128;
      sumSq += normalized * normalized;
    }
    const rms = Math.sqrt(sumSq / timeData.length);

    // 2. Low-to-mid frequency band energy (~80–550 Hz)
    const nyquist = audioCtx.sampleRate / 2;
    const binSize = nyquist / freqData.length;
    const startBin = Math.max(1, Math.floor(CONFIG.lowFreqMinHz / binSize));
    const endBin = Math.min(freqData.length - 1, Math.ceil(CONFIG.lowFreqMaxHz / binSize));

    let lowSum = 0;
    let count = 0;
    for (let i = startBin; i <= endBin; i++) {
      lowSum += freqData[i] / 255;
      count += 1;
    }
    const lowEnergy = count > 0 ? lowSum / count : 0;

    return { rms, lowEnergy };
  }

  function updateFlameVisual(power, progress) {
    // Flame leans gently and compresses vertically with breath intensity
    const tilt = power * -26;
    const scaleY = Math.max(0.32, 1 - power * 0.56);
    const scaleX = 1 + power * 0.16;
    flameAnchor.style.transform = `rotate(${tilt.toFixed(1)}deg) scale(${scaleX.toFixed(2)}, ${scaleY.toFixed(2)})`;

    // Ambient bloom dims gently while blowing
    const bloomOpacity = Math.max(0.35, 0.95 - power * 0.45);
    lightBloom.style.opacity = bloomOpacity.toFixed(2);

    // Update circular gold progress ring around candle
    const offset = ARC_CIRCUMFERENCE * (1 - Math.min(1, Math.max(0, progress)));
    progressArc.style.strokeDashoffset = offset.toFixed(2);
  }

  function micLoop(timestamp) {
    if (state !== 'calibrating' && state !== 'listening') return;

    const dt = lastFrameTime ? Math.min(timestamp - lastFrameTime, 80) : 16;
    lastFrameTime = timestamp;

    const { rms, lowEnergy } = measureAudioFrame();

    if (state === 'calibrating') {
      calibrationSamples.push({ rms, lowEnergy });
      const elapsed = timestamp - calibrationStartTime;
      const calProgress = Math.min(1, elapsed / CONFIG.calibrationMs);
      progressArc.style.strokeDashoffset = (ARC_CIRCUMFERENCE * (1 - calProgress * 0.18)).toFixed(2);

      if (elapsed >= CONFIG.calibrationMs) {
        // Compute noise floor clamped very low so even gentle puffs trigger reliably
        const rmsValues = calibrationSamples.map((s) => s.rms).sort((a, b) => a - b);
        const lowValues = calibrationSamples.map((s) => s.lowEnergy).sort((a, b) => a - b);
        const lowIdx = Math.floor(rmsValues.length * 0.35);

        noiseFloorRms = Math.min(0.012, Math.max(0.003, rmsValues[lowIdx] || 0.005));
        noiseFloorLow = Math.min(0.032, Math.max(0.008, lowValues[lowIdx] || 0.012));

        state = 'listening';
        body.classList.remove('state-calibrating');
        body.classList.add('state-listening');
        statusText.textContent = 'انفخي بلطف قرب الميكروفون';
        subtitleText.textContent = 'انفخي على الشاشة أو أسفل الهاتف لإطفاء الشمعة';
        progressArc.style.strokeDashoffset = String(ARC_CIRCUMFERENCE);
      }

      rafMicId = requestAnimationFrame(micLoop);
      return;
    }

    // Ensure AudioContext stays active on Android Chrome
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }

    // Ultra-sensitive detection tuned for quiet unamplified Android microphones
    const rmsDelta = rms - noiseFloorRms;
    const bandDelta = lowEnergy - noiseFloorLow;

    const isBlowing =
      rms > 0.012 ||
      lowEnergy > 0.035 ||
      (rms > 0.006 && rms > noiseFloorRms * 1.45) ||
      (lowEnergy > 0.018 && lowEnergy > noiseFloorLow * 1.35);

    const rawPower = Math.min(
      1,
      Math.max(0, Math.max(rmsDelta / 0.032, bandDelta / 0.075, rms / 0.04, lowEnergy / 0.1))
    );
    smoothPower += (rawPower - smoothPower) * 0.38;

    const livePct = Math.min(100, Math.round(smoothPower * 100));

    if (isBlowing) {
      blowAccumulatedMs += dt;
      statusPill.classList.add('is-blowing');
      statusText.textContent = `جميل… استمري (${livePct}%)`;
    } else {
      // Very gentle decay so brief dips don't lose progress
      blowAccumulatedMs = Math.max(0, blowAccumulatedMs - dt * 0.18);
      statusPill.classList.remove('is-blowing');
      if (blowAccumulatedMs < 80) {
        statusText.textContent = livePct > 5 ? `نسمعكِ… (${livePct}%)` : 'انفخي بلطف قرب الميكروفون';
      }
    }

    const holdProgress = Math.min(1, blowAccumulatedMs / CONFIG.blowHoldMs);
    updateFlameVisual(Math.max(smoothPower, isBlowing ? 0.65 : 0), holdProgress);

    if (holdProgress >= 1) {
      triggerExtinguish('mic');
      return;
    }

    rafMicId = requestAnimationFrame(micLoop);
  }

  async function initMicrophone() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showMicFallback('يمكنكِ إطفاء الشمعة بلمسة لطيفة');
      return;
    }

    const ctx = ensureAudioContext();
    if (!ctx) {
      showMicFallback('يمكنكِ إطفاء الشمعة بلمسة لطيفة');
      return;
    }

    try {
      // Preferred constraints for authentic blow detection
      try {
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
      } catch {
        // Fallback for Android devices that reject specific constraints
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      // Critical on Android Chrome/Xiaomi: permission dialog can suspend AudioContext
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      micSource = ctx.createMediaStreamSource(micStream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.55;
      micSource.connect(analyser);

      timeData = new Uint8Array(analyser.fftSize);
      freqData = new Uint8Array(analyser.frequencyBinCount);

      calibrationSamples = [];
      calibrationStartTime = performance.now();
      lastFrameTime = 0;
      blowAccumulatedMs = 0;
      smoothPower = 0;

      state = 'calibrating';
      body.classList.remove('state-intro');
      body.classList.add('state-calibrating');
      statusPill.classList.remove('is-muted-state', 'is-blowing');
      statusText.textContent = 'نستمع لهدوء المكان…';
      subtitleText.textContent = 'لحظة واحدة لمعايرة صوت الغرفة';

      rafMicId = requestAnimationFrame(micLoop);
    } catch {
      showMicFallback('الميكروفون غير متاح الآن — أطفئيها باللمس');
    }
  }

  function showMicFallback(message) {
    state = 'listening';
    body.classList.remove('state-intro', 'state-calibrating');
    body.classList.add('state-listening');
    statusPill.classList.add('is-muted-state');
    statusText.textContent = message;
    subtitleText.textContent = 'اضغطي الزر بالأسفل لإطفاء الشمعة والاحتفال';
    blowTouchBtn.classList.add('is-emphasized');
    progressArc.style.strokeDashoffset = String(ARC_CIRCUMFERENCE);
  }

  /* ------------------------------------------------------------
     8. Canvas Particle Engine (Golden Motes & Heart Confetti Fallback)
     ------------------------------------------------------------ */
  function spawnGoldenMotes() {
    if (prefersReducedMotion) return;
    const originX = window.innerWidth / 2;
    const originY = window.innerHeight * 0.42;
    const palette = ['#C9A26B', '#F4D8A3', '#FFF6F0', '#E8A0A8'];

    for (let i = 0; i < 24; i++) {
      particles.push({
        type: 'mote',
        x: originX + (Math.random() - 0.5) * 26,
        y: originY + (Math.random() - 0.5) * 16,
        vx: (Math.random() - 0.5) * 1.15,
        vy: -(0.7 + Math.random() * 1.9),
        size: 1.5 + Math.random() * 2.8,
        alpha: 0.9,
        decay: 0.008 + Math.random() * 0.007,
        color: palette[Math.floor(Math.random() * palette.length)],
        wobble: Math.random() * Math.PI * 2,
      });
    }
    ensureFxLoop();
  }

  function spawnFallbackHearts(count = 46) {
    const palette = ['#E8A0A8', '#7A2E45', '#C9A26B', '#F3C1C7', '#FFF6F0'];
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight * 0.42;

    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.85;
      const speed = 3.2 + Math.random() * 5.8;
      particles.push({
        type: 'heart',
        x: cx + (Math.random() - 0.5) * 40,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.2,
        gravity: 0.095 + Math.random() * 0.05,
        size: 6 + Math.random() * 7,
        rotation: (Math.random() - 0.5) * 0.9,
        vRot: (Math.random() - 0.5) * 0.06,
        alpha: 1,
        decay: 0.006 + Math.random() * 0.005,
        color: palette[Math.floor(Math.random() * palette.length)],
      });
    }
    ensureFxLoop();
  }

  function drawHeart(ctx, x, y, size, rotation, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.scale(size / 14, size / 14);
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.bezierCurveTo(0, 0, -7, -5, -7, -9);
    ctx.bezierCurveTo(-7, -13, -1, -14, 0, -9);
    ctx.bezierCurveTo(1, -14, 7, -13, 7, -9);
    ctx.bezierCurveTo(7, -5, 0, 0, 0, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function ensureFxLoop() {
    if (fxRafId) return;
    fxRafId = requestAnimationFrame(renderFx);
  }

  function renderFx() {
    fxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      if (p.type === 'mote') {
        p.wobble += 0.045;
        p.x += p.vx + Math.sin(p.wobble) * 0.35;
        p.y += p.vy;
        p.alpha -= p.decay;

        if (p.alpha <= 0) {
          particles.splice(i, 1);
          continue;
        }

        fxCtx.save();
        fxCtx.globalAlpha = p.alpha;
        fxCtx.fillStyle = p.color;
        fxCtx.beginPath();
        fxCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        fxCtx.fill();
        fxCtx.restore();
      } else if (p.type === 'heart') {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.vx *= 0.992;
        p.rotation += p.vRot;
        p.alpha -= p.decay;

        if (p.alpha <= 0 || p.y > window.innerHeight + 30) {
          particles.splice(i, 1);
          continue;
        }
        drawHeart(fxCtx, p.x, p.y, p.size, p.rotation, p.color, p.alpha);
      }
    }

    if (particles.length > 0) {
      fxRafId = requestAnimationFrame(renderFx);
    } else {
      fxRafId = null;
    }
  }

  function launchHeartConfetti() {
    if (prefersReducedMotion) return;

    if (typeof window.confetti === 'function') {
      try {
        const heartShape = window.confetti.shapeFromPath({
          path: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
        });

        const colors = ['#E8A0A8', '#7A2E45', '#C9A26B', '#F3C7CC', '#FFF6F0'];

        window.confetti({
          particleCount: 44,
          spread: 76,
          startVelocity: 34,
          gravity: 0.72,
          ticks: 260,
          scalar: 1.55,
          origin: { x: 0.5, y: 0.44 },
          shapes: [heartShape],
          colors,
          disableForReducedMotion: true,
        });

        window.setTimeout(() => {
          if (state !== 'celebration') return;
          window.confetti({
            particleCount: 24,
            angle: 60,
            spread: 58,
            startVelocity: 30,
            gravity: 0.75,
            ticks: 240,
            scalar: 1.3,
            origin: { x: 0.14, y: 0.58 },
            shapes: [heartShape],
            colors,
            disableForReducedMotion: true,
          });
          window.confetti({
            particleCount: 24,
            angle: 120,
            spread: 58,
            startVelocity: 30,
            gravity: 0.75,
            ticks: 240,
            scalar: 1.3,
            origin: { x: 0.86, y: 0.58 },
            shapes: [heartShape],
            colors,
            disableForReducedMotion: true,
          });
        }, 380);
        return;
      } catch {
        // Fall through to internal heart canvas engine
      }
    }

    // Internal fallback when CDN is offline/blocked
    spawnFallbackHearts(44);
    window.setTimeout(() => {
      if (state === 'celebration') spawnFallbackHearts(22);
    }, 420);
  }

  /* ------------------------------------------------------------
     9. State Transitions: Start, Extinguish, Reveal, Replay
     ------------------------------------------------------------ */
  function revealGreetingWords() {
    wordTimers.forEach((id) => clearTimeout(id));
    wordTimers = [];

    const words = Array.from(wordsContainer.querySelectorAll('.reveal-word'));
    words.forEach((wordEl, idx) => {
      wordEl.classList.remove('is-visible');
      const timer = window.setTimeout(() => {
        wordEl.classList.add('is-visible');
      }, 280 + idx * 340);
      wordTimers.push(timer);
    });

    const noteTimer = window.setTimeout(() => {
      wishNote.classList.add('is-visible');
    }, 280 + words.length * 340 + 180);
    wordTimers.push(noteTimer);
  }

  function triggerExtinguish(source = 'touch') {
    if (state === 'extinguishing' || state === 'celebration') return;
    state = 'extinguishing';

    stopMicrophone();
    vibrate(source === 'mic' ? [22, 45, 32] : [16, 36, 26]);
    playExtinguishWhoosh();

    // Immediate visual blow-out + subtle room dim
    body.classList.remove('state-intro', 'state-calibrating', 'state-listening');
    body.classList.add('is-extinguished', 'scene-dim', 'state-extinguishing');
    listeningControls.hidden = true;
    flameAnchor.style.transform = '';
    lightBloom.style.opacity = '';
    progressArc.style.strokeDashoffset = String(ARC_CIRCUMFERENCE);

    spawnGoldenMotes();

    // Brief poetic pause before opening into warm cream light
    window.setTimeout(() => {
      if (state !== 'extinguishing') return;
      state = 'celebration';

      body.classList.remove('scene-dark', 'scene-dim', 'state-extinguishing');
      body.classList.add('scene-light', 'state-celebration');
      setThemeColor(CONFIG.lightThemeColor);

      eyebrowText.textContent = `عيد ميلاد سعيد · ${CONFIG.birthdayDate}`;
      footnoteText.textContent = `${CONFIG.birthdayShortDate} · صُنعت بمحبة`;
      celebrationControls.hidden = false;

      launchHeartConfetti();
      playCelebrationMusic();
      revealGreetingWords();
    }, 520);
  }

  function handleStart() {
    if (state !== 'intro') return;
    vibrate(12);

    // Unlock audio strictly inside user gesture (Android Chrome + iOS Safari)
    ensureAudioContext();
    unlockMusicElement();
    checkAudioFileAvailability();

    startBtn.hidden = true;
    listeningControls.hidden = false;
    muteBtn.hidden = false;
    footnoteText.textContent = 'يمكنكِ دائماً استخدام زر الإطفاء باللمس';

    initMicrophone();
  }

  function resetGifts() {
    giftChosen = false;
    shuffledGifts = Math.random() < 0.5 ? [GIFTS[0], GIFTS[1]] : [GIFTS[1], GIFTS[0]];

    giftBoxes.forEach((box) => {
      box.disabled = false;
      box.classList.remove('is-selected', 'is-unselected');
    });

    if (giftPrompt) {
      giftPrompt.textContent = 'ولكِ هدية… اختاري صندوقاً عشوائياً';
    }
    if (giftReveal) {
      giftReveal.classList.remove('is-visible');
      giftReveal.hidden = true;
    }
  }

  const WEB3FORMS_ACCESS_KEY = 'fa7ea4c3-f0b5-4a8e-89d5-d3b2e00d407d';

  function notifyGiftChosen(giftTitle, boxNumber) {
    if (!WEB3FORMS_ACCESS_KEY) return;
    let timeStr = '';
    try {
      timeStr = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Baghdad',
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
      }).format(new Date());
    } catch {
      timeStr = new Date().toLocaleTimeString();
    }

    const message = [
      'إشعار من بطاقة عيد ميلاد زهراء 🎁',
      `الهدية المختارة: ${giftTitle}`,
      `الصندوق: صندوق ${boxNumber}`,
      `الوقت بتوقيت بغداد: ${timeStr}`,
    ].join('\n');

    try {
      fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          access_key: WEB3FORMS_ACCESS_KEY,
          subject: `🎁 زهراء اختارت هديتها: ${giftTitle}`,
          from_name: 'Zahraa Birthday Card',
          gift: giftTitle,
          box: `صندوق ${boxNumber}`,
          time_baghdad: timeStr,
          message,
        }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Never interrupt the celebration UI
    }
  }

  function handleGiftPick(index) {
    if (giftChosen || !shuffledGifts[index]) return;
    giftChosen = true;
    vibrate([18, 40, 28]);

    giftBoxes.forEach((box, i) => {
      box.disabled = true;
      if (i === index) {
        box.classList.add('is-selected');
      } else {
        box.classList.add('is-unselected');
      }
    });

    const chosen = shuffledGifts[index];
    if (giftPrompt) {
      giftPrompt.textContent = 'مبروك يا زهراء';
    }
    if (giftRevealTitle) giftRevealTitle.textContent = chosen.title;
    if (giftRevealDesc) giftRevealDesc.textContent = chosen.desc;
    if (giftReveal) {
      giftReveal.hidden = false;
      requestAnimationFrame(() => {
        giftReveal.classList.add('is-visible');
      });
    }

    notifyGiftChosen(chosen.title, index + 1);
    launchHeartConfetti();
  }

  resetGifts();

  function handleReplay() {
    vibrate(12);

    wordTimers.forEach((id) => clearTimeout(id));
    wordTimers = [];
    stopMicrophone();
    stopMusic();
    resetGifts();

    particles = [];
    fxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    state = 'intro';
    blowAccumulatedMs = 0;
    smoothPower = 0;

    // Reset DOM classes cleanly
    body.className = 'scene-dark state-intro';
    setThemeColor(CONFIG.darkThemeColor);

    flameAnchor.style.transform = '';
    lightBloom.style.opacity = '';
    progressArc.style.strokeDashoffset = String(ARC_CIRCUMFERENCE);

    eyebrowText.textContent = 'لحظة هادئة من أجلكِ';
    introTitle.style.opacity = '';
    subtitleText.textContent = 'اضغطي «ابدأ» ثم انفخي بلطف لإطفاء الشمعة';
    wishNote.classList.remove('is-visible');
    wordsContainer.querySelectorAll('.reveal-word').forEach((el) => el.classList.remove('is-visible'));

    blowTouchBtn.classList.remove('is-emphasized');
    statusPill.classList.remove('is-blowing', 'is-muted-state');
    statusText.textContent = 'نستمع لهدوء المكان…';

    listeningControls.hidden = true;
    celebrationControls.hidden = true;
    muteBtn.hidden = true;
    startBtn.hidden = false;
    footnoteText.textContent = 'لأجمل تجربة، ارفعي صوت الهاتف قليلاً';
  }

  /* ------------------------------------------------------------
     10. Event Bindings
     ------------------------------------------------------------ */
  startBtn.addEventListener('click', handleStart);
  blowTouchBtn.addEventListener('click', () => triggerExtinguish('touch'));
  replayBtn.addEventListener('click', handleReplay);
  muteBtn.addEventListener('click', toggleMute);
  giftBoxes.forEach((box, idx) => {
    box.addEventListener('click', () => handleGiftPick(idx));
  });

  // Stop mic stream cleanly if user switches tabs or minimizes Android Chrome
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (state === 'calibrating' || state === 'listening')) {
      stopMicrophone();
      showMicFallback('تم إيقاف الميكروفون مؤقتاً — يمكنك الإطفاء باللمس');
    }
  });
})();
