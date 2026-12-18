// Tipptöne – per WebAudio erzeugt (keine Sounddateien, offline).
// Klangthemen wie bei keybr: Standard, Mechanisch 1/2, Schreibmaschine 1/2.

const Sounds = (function () {
  let ctx = null;
  let noise = null;

  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      // 0,2 s weißes Rauschen als Grundlage für Klickgeräusche
      noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  // Kurzer Rauschimpuls durch einen Bandpass (Klick/Klack).
  function click(ac, out, t, freq, q, dur, gain) {
    const src = ac.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;   // etwas Abwechslung
    const f = ac.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq * (0.95 + Math.random() * 0.1); f.Q.value = q;
    const g = ac.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 0.1, dur + 0.02);
  }

  // Kurzer Ton (für tiefes „Plopp“ und den Fehlerton).
  function tone(ac, out, t, type, freq, endFreq, dur, gain) {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + dur + 0.02);
  }

  const THEMES = {
    default:     (ac, o, t) => { click(ac, o, t, 3200, 1.2, 0.035, 0.6); },
    mechanical1: (ac, o, t) => { click(ac, o, t, 2400, 2, 0.03, 0.7); tone(ac, o, t, 'sine', 180, 90, 0.05, 0.35); },
    mechanical2: (ac, o, t) => { click(ac, o, t, 4200, 3, 0.02, 0.8); click(ac, o, t + 0.035, 1800, 2, 0.04, 0.45); },
    typewriter1: (ac, o, t) => { click(ac, o, t, 1500, 1, 0.06, 0.9); tone(ac, o, t, 'triangle', 320, 140, 0.04, 0.25); },
    typewriter2: (ac, o, t) => { click(ac, o, t, 900, 0.8, 0.08, 1); click(ac, o, t + 0.01, 5000, 4, 0.02, 0.4); }
  };

  function output(ac, volume) {
    const g = ac.createGain();
    g.gain.value = Math.max(0, Math.min(1, volume)) * 0.6;
    g.connect(ac.destination);
    return g;
  }

  // kind: 'key' | 'error'; mode: none | errorsonly | keysonly | all
  function play(kind, settings) {
    const mode = settings['textInput.playSounds'];
    if (mode === 'none') return;
    if (kind === 'key' && mode === 'errorsonly') return;
    if (kind === 'error' && mode === 'keysonly') return;
    const ac = audio();
    if (!ac) return;
    const out = output(ac, settings['textInput.soundVolume']);
    const t = ac.currentTime + 0.001;
    if (kind === 'error') tone(ac, out, t, 'square', 140, 110, 0.12, 0.25);
    else (THEMES[settings['textInput.soundTheme']] || THEMES.default)(ac, out, t);
  }

  // Hörprobe: ein paar Anschläge im gewählten Thema.
  function preview(settings) {
    const s = Object.assign({}, settings, { 'textInput.playSounds': 'all' });
    [0, 140, 260, 420, 520].forEach(ms => setTimeout(() => play('key', s), ms));
    setTimeout(() => play('error', s), 720);
  }

  return { play, preview };
})();

window.TIPPTAINER_SOUNDS = Sounds;
