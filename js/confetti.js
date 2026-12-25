// Konfetti-Effekt: ein Canvas-Overlay über der ganzen Seite, das einmalig knallt,
// wenn das Tagesziel erreicht wird (gesteuert aus main.js, Schalter „ui.confetti“).
// Variante „bunt“: viele farbige Teile (Rechtecke, Kreise, Streifen), Ursprung ist der Ziel-Ring.

const CONFETTI = (function () {
  const FARBEN = ['#60a5fa', '#f472b6', '#facc15', '#4ade80', '#fb923c', '#a78bfa'];
  const ANZAHL = 300;          // mehr Teile als in der Demo (170)
  const GRAVITATION = 0.16;
  const VERTEILUNG = 9;        // Streuung des Knalls
  const LEBEN = [90, 150];     // Frames

  let canvas = null, ctx = null, W = 0, H = 0;
  let teile = [], laeuft = false;

  function setup() {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.id = 'confetti-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    Object.assign(canvas.style, {
      position: 'fixed', inset: '0', width: '100%', height: '100%',
      pointerEvents: 'none', zIndex: '9999'
    });
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d');
    fit();
    window.addEventListener('resize', fit);
  }

  function fit() { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight; }

  function ursprung() {
    const ring = document.getElementById('goal-ring');
    if (ring) {
      const r = ring.getBoundingClientRect();
      if (r.width > 0) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    return { x: W - 40, y: 40 };
  }

  function knall() {
    setup();
    const o = ursprung();
    for (let i = 0; i < ANZAHL; i++) {
      const w = Math.random() * Math.PI * 2, s = Math.random() * VERTEILUNG + 2;
      const form = Math.random();
      teile.push({
        x: o.x, y: o.y,
        vx: Math.cos(w) * s, vy: Math.sin(w) * s - 3,
        rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 0.3,
        // 70 % Rechtecke, 20 % Kreise, 10 % lange Streifen
        form: form < 0.7 ? 'rect' : form < 0.9 ? 'circle' : 'streifen',
        s: 5 + Math.random() * 4,
        c: FARBEN[(Math.random() * FARBEN.length) | 0],
        leben: LEBEN[0] + Math.random() * (LEBEN[1] - LEBEN[0]), t: 0
      });
    }
    if (!laeuft) { laeuft = true; requestAnimationFrame(zeichnung); }
  }

  function zeichnung() {
    ctx.clearRect(0, 0, W, H);
    teile = teile.filter(p => p.t < p.leben && p.y < H + 30);
    for (const p of teile) {
      p.t++; p.vy += GRAVITATION; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      const verblass = p.t > p.leben * 0.7 ? 1 - (p.t - p.leben * 0.7) / (p.leben * 0.3) : 1;
      ctx.save();
      ctx.globalAlpha = verblass;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.c;
      if (p.form === 'rect') ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.6);
      else if (p.form === 'circle') { ctx.beginPath(); ctx.arc(0, 0, p.s / 2, 0, 7); ctx.fill(); }
      else ctx.fillRect(-p.s * 0.15, -p.s, p.s * 0.3, p.s * 2);   // Streifen
      ctx.restore();
    }
    if (teile.length) requestAnimationFrame(zeichnung);
    else { laeuft = false; ctx.clearRect(0, 0, W, H); }
  }

  return { fire: knall };
})();

window.TIPPTAINER_CONFETTI = CONFETTI;