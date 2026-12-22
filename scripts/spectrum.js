/**
 * Background Music Spectrum Visualizer
 * Captures playing browser/tab audio via getDisplayMedia and renders an MD3E spectrum canvas.
 */

const AuraSpectrum = (() => {
  let canvas = null;
  let ctx = null;
  let audioCtx = null;
  let analyser = null;
  let mediaStream = null;
  let sourceNode = null;
  let rafId = null;
  let dataArray = null;
  let statusCallback = null;
  let spectrumOpacity = 0.42;
  let spectrumRadius = 8;
  let motionScale = 1;
  let paletteDirty = true;
  let gradient = null;
  let gradientWidth = 0;
  let gradientHeight = 0;

  function invalidatePalette() {
    paletteDirty = true;
  }

  function ensureCanvas() {
    if (!canvas) {
      canvas = document.getElementById('musicSpectrumCanvas');
      if (canvas) {
        ctx = canvas.getContext('2d');
      }
    }
    return Boolean(canvas && ctx);
  }

  function resizeCanvas() {
    if (!ensureCanvas()) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    invalidatePalette();
  }

  function notifyStatus() {
    if (typeof statusCallback === 'function') {
      statusCallback(isActive());
    }
  }

  function isActive() {
    return Boolean(
      mediaStream &&
      mediaStream.getAudioTracks().some((t) => t.readyState === 'live')
    );
  }

  function drawFrame() {
    if (!analyser || !ctx || !canvas) return;
    rafId = requestAnimationFrame(drawFrame);

    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);

    analyser.getByteFrequencyData(dataArray);

    const barCount = 48;
    const step = w / barCount;
    const barW = Math.max(4, step * 0.62);
    const maxBarH = Math.min(h * 0.34, 240);

    if (paletteDirty || !gradient || gradientWidth !== w || gradientHeight !== h) {
      const styles = getComputedStyle(document.documentElement);
      const primary = styles.getPropertyValue('--md-sys-color-primary').trim() || '#1a73e8';
      const tertiary = styles.getPropertyValue('--md-sys-color-tertiary').trim() || '#6b5778';
      gradient = ctx.createLinearGradient(0, h, w, h - maxBarH);
      gradient.addColorStop(0, primary);
      gradient.addColorStop(1, tertiary);
      gradientWidth = w;
      gradientHeight = h;
      paletteDirty = false;
    }

    ctx.save();
    ctx.fillStyle = gradient;
    ctx.globalAlpha = spectrumOpacity;

    const minBin = 1;
    const maxBin = Math.max(minBin + barCount, Math.floor(dataArray.length * 0.19));
    const binSpan = maxBin - minBin;

    for (let i = 0; i < barCount; i++) {
      // Linear frequency mapping with 1024-pt FFT for crisp low-frequency resolution
      const t0 = i / barCount;
      const t1 = (i + 1) / barCount;
      const b0 = Math.min(maxBin, minBin + Math.floor(t0 * binSpan));
      const b1 = Math.min(maxBin, Math.max(b0, minBin + Math.floor(t1 * binSpan) - 1));

      let peak = 0;
      for (let b = b0; b <= b1; b++) {
        if (dataArray[b] > peak) peak = dataArray[b];
      }

      const raw = peak / 255;
      // Contrast curve on raw energy, then progressive treble boost so rightmost bars stay lively
      const base = Math.pow(raw, 1.4);
      const trebleBoost = 1 + Math.pow(t0, 1.25) * 3.0;
      const level = Math.min(1, base * trebleBoost);
      const barH = Math.max(4, level * maxBarH * motionScale);
      const x = i * step + (step - barW) * 0.5;
      const y = h - barH;
      const radius = Math.min(barW * 0.5, barH * 0.5, spectrumRadius);

      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH + radius, [radius, radius, 0, 0]);
      ctx.fill();
    }
    ctx.restore();
  }

  let captureGeneration = 0;

  async function startCapture() {
    if (!ensureCanvas()) return false;
    if (isActive()) return true;
    const generation = ++captureGeneration;

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: 1, height: 1, frameRate: 1 },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });

      // A remote preference change can stop capture while Chrome is still asking.
      if (generation !== captureGeneration) {
        stream.getTracks().forEach((track) => track.stop());
        return false;
      }
      // Stop video track immediately; only audio is needed
      stream.getVideoTracks().forEach((track) => track.stop());

      const audioTracks = stream.getAudioTracks();
      if (!audioTracks.length) {
        stream.getTracks().forEach((t) => t.stop());
        notifyStatus();
        return false;
      }

      mediaStream = stream;
      audioTracks[0].addEventListener('ended', () => {
        if (mediaStream === stream) stopCapture();
      });

      audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
        if (generation !== captureGeneration) return false;
      }
      sourceNode = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.minDecibels = -82;
      analyser.maxDecibels = -6;
      analyser.smoothingTimeConstant = 0.68;
      sourceNode.connect(analyser);
      dataArray = new Uint8Array(analyser.frequencyBinCount);

      resizeCanvas();
      canvas.hidden = false;
      cancelAnimationFrame(rafId);
      drawFrame();
      notifyStatus();
      return true;
    } catch {
      if (generation === captureGeneration) stopCapture();
      return false;
    }
  }

  function stopCapture() {
    captureGeneration++;
    cancelAnimationFrame(rafId);
    rafId = null;

    if (sourceNode) {
      try { sourceNode.disconnect(); } catch {}
      sourceNode = null;
    }
    if (analyser) {
      try { analyser.disconnect(); } catch {}
      analyser = null;
    }
    if (audioCtx) {
      try { audioCtx.close(); } catch {}
      audioCtx = null;
    }
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.hidden = true;
    }
    notifyStatus();
  }

  function setOnStatusChange(cb) {
    statusCallback = cb;
  }

  window.addEventListener('resize', resizeCanvas);
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', invalidatePalette);
  // Theme and generated Monet tokens are written onto the root element.
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(invalidatePalette).observe(document.documentElement, {
      attributes: true, attributeFilter: ['data-theme', 'data-seed', 'style', 'class'],
    });
  }

  function setOptions({ opacity, radius, motion } = {}) {
    if (typeof motion === 'number') motionScale = Math.min(1, Math.max(0, motion));
    if (typeof opacity === 'number') spectrumOpacity = Math.max(0.05, Math.min(1, opacity / 100));
    if (typeof radius === 'number') spectrumRadius = Math.max(0, radius);
  }

  return {
    startCapture,
    stopCapture,
    isActive,
    setOnStatusChange,
    setOptions,
    invalidatePalette,
  };
})();
