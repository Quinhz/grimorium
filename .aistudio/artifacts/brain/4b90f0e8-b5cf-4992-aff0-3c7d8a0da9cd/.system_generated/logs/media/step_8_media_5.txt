interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  r: number;
  g: number;
  b: number;
  a: number;
  delay: number;
  life: number;
  wobbleAmp: number;
  wobbleFreq: number;
  wobblePhase: number;
  rotation: number;
  vRot: number;
  isText: boolean;
}

const MAX_PARTICLES_PER_MSG = 720;
const MAX_TOTAL_PARTICLES = 2800;

let activeCanvas: HTMLCanvasElement | null = null;
let activeCtx: CanvasRenderingContext2D | null = null;
let activeParticles: DustParticle[] = [];
let rafId: number | null = null;
let lastFrameTime = 0;
let startEpoch = 0;

function ensureCanvas(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return null;
  }
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;

  if (!activeCanvas) {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.position = 'fixed';
    canvas.style.inset = '0';
    canvas.style.width = '100vw';
    canvas.style.height = '100vh';
    canvas.style.pointerEvents = 'none';
    canvas.style.zIndex = '9999';
    document.body.appendChild(canvas);
    activeCanvas = canvas;
    activeCtx = canvas.getContext('2d');
  }

  if (
    activeCanvas.width !== Math.round(w * dpr) ||
    activeCanvas.height !== Math.round(h * dpr)
  ) {
    activeCanvas.width = Math.round(w * dpr);
    activeCanvas.height = Math.round(h * dpr);
  }

  if (activeCtx) {
    activeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  return activeCtx;
}

function teardownCanvas() {
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (activeCanvas && activeCanvas.parentNode) {
    activeCanvas.parentNode.removeChild(activeCanvas);
  }
  activeCanvas = null;
  activeCtx = null;
  activeParticles = [];
}

function parseRgba(color: string): [number, number, number, number] | null {
  const m = color.match(
    /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i
  );
  if (!m) return null;
  return [
    Math.round(Number(m[1])),
    Math.round(Number(m[2])),
    Math.round(Number(m[3])),
    m[4] !== undefined ? Number(m[4]) : 1,
  ];
}

function isVisibleBg(color: string): boolean {
  const parsed = parseRgba(color);
  return Boolean(parsed && parsed[3] > 0.08);
}

function findBubbleElement(row: HTMLElement): {
  el: HTMLElement;
  isRightAligned: boolean;
} {
  const isRightAligned = row.classList.contains('justify-end');
  const article = row.querySelector('article');
  if (article instanceof HTMLElement) {
    return { el: article, isRightAligned: false };
  }

  const rowRect = row.getBoundingClientRect();
  let bestEl: HTMLElement = row;
  let bestScore = 0;

  const candidates = row.querySelectorAll<HTMLElement>('div');
  for (const el of candidates) {
    if (el.getAttribute('aria-hidden') === 'true') continue;
    const style = window.getComputedStyle(el);
    if (!isVisibleBg(style.backgroundColor)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 28 || r.height < 20) continue;
    // Ignore tiny checkbox dots or avatar circles
    if (r.width <= 44 && r.height <= 44 && el.querySelector('img')) continue;
    const area = Math.min(r.width, rowRect.width) * r.height;
    if (area > bestScore) {
      bestScore = area;
      bestEl = el;
    }
  }

  return { el: bestEl, isRightAligned };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function sampleBubbleParticles(
  bubbleEl: HTMLElement,
  dirSign: 1 | -1,
  nowOffset: number,
  budget: number
): DustParticle[] {
  const rect = bubbleEl.getBoundingClientRect();
  if (
    rect.width < 4 ||
    rect.height < 4 ||
    rect.bottom < -40 ||
    rect.top > window.innerHeight + 40
  ) {
    return [];
  }

  const maxOffW = 240;
  const scale = rect.width > maxOffW ? maxOffW / rect.width : 1;
  const ow = Math.max(8, Math.round(rect.width * scale));
  const oh = Math.max(8, Math.round(rect.height * scale));

  const off = document.createElement('canvas');
  off.width = ow;
  off.height = oh;
  const octx = off.getContext('2d', { willReadFrequently: true });
  if (!octx) return [];

  const computed = window.getComputedStyle(bubbleEl);
  const bgRgba = parseRgba(computed.backgroundColor) ?? [140, 140, 150, 1];
  const isDarkTheme = document.documentElement.classList.contains('dark');
  const radius = parseFloat(computed.borderTopLeftRadius || '14') * scale;

  // 1) Bubble background silhouette
  octx.save();
  drawRoundedRect(octx, 0, 0, ow, oh, radius);
  octx.clip();

  if (bgRgba[3] < 0.15) {
    octx.fillStyle = isDarkTheme ? 'rgba(32, 36, 46, 0.95)' : 'rgba(240, 241, 243, 0.95)';
  } else {
    octx.fillStyle = `rgba(${bgRgba[0]}, ${bgRgba[1]}, ${bgRgba[2]}, ${Math.max(0.85, bgRgba[3])})`;
  }
  octx.fillRect(0, 0, ow, oh);

  // 2) Draw embedded images / GIFs into matching region
  const imgs = bubbleEl.querySelectorAll('img');
  imgs.forEach((img) => {
    if (!img.complete || img.naturalWidth === 0) return;
    const ir = img.getBoundingClientRect();
    const ix = (ir.left - rect.left) * scale;
    const iy = (ir.top - rect.top) * scale;
    const iw = ir.width * scale;
    const ih = ir.height * scale;
    if (iw <= 2 || ih <= 2) return;
    try {
      octx.drawImage(img, ix, iy, iw, ih);
    } catch {
      // Ignore cross-origin taint if any external image ever sneaks in
    }
  });

  // 3) Paint actual text line rectangles using Range API so text crumbles with real color
  const walker = document.createTreeWalker(bubbleEl, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let node = walker.nextNode();
  const textMasks: Array<{ x: number; y: number; w: number; h: number }> = [];

  while (node) {
    const val = node.textContent;
    if (val && val.trim().length > 0 && node.parentElement) {
      try {
        range.selectNodeContents(node);
        const rects = range.getClientRects();
        const textColor = window.getComputedStyle(node.parentElement).color;
        const tRgba = parseRgba(textColor) ?? (isDarkTheme ? [244, 244, 245, 1] : [24, 24, 27, 1]);
        octx.fillStyle = `rgb(${tRgba[0]}, ${tRgba[1]}, ${tRgba[2]})`;
        for (let i = 0; i < rects.length; i++) {
          const tr = rects[i];
          if (tr.width < 2 || tr.height < 2) continue;
          const tx = (tr.left - rect.left) * scale;
          const ty = (tr.top - rect.top + tr.height * 0.22) * scale;
          const tw = tr.width * scale;
          const th = Math.max(2, tr.height * 0.56 * scale);
          octx.fillRect(tx, ty, tw, th);
          textMasks.push({ x: tx, y: ty, w: tw, h: th });
        }
      } catch {
        // Ignore unexpected range issues
      }
    }
    node = walker.nextNode();
  }
  octx.restore();

  let pixels: Uint8ClampedArray;
  try {
    pixels = octx.getImageData(0, 0, ow, oh).data;
  } catch {
    return [];
  }

  // Choose grid step based on area so every bubble emits rich, crisp dust without lag
  const targetCount = Math.max(120, Math.min(MAX_PARTICLES_PER_MSG, budget));
  const step = Math.max(2.6, Math.sqrt((ow * oh) / (targetCount * 1.15)));

  const particles: DustParticle[] = [];
  const isLightBg =
    (bgRgba[0] * 299 + bgRgba[1] * 587 + bgRgba[2] * 114) / 1000 > 175;

  const isInText = (ox: number, oy: number) => {
    for (let i = 0; i < textMasks.length; i++) {
      const m = textMasks[i];
      if (ox >= m.x && ox <= m.x + m.w && oy >= m.y && oy <= m.y + m.h) {
        return true;
      }
    }
    return false;
  };

  for (let oy = 0; oy < oh; oy += step) {
    for (let ox = 0; ox < ow; ox += step) {
      if (particles.length >= targetCount) break;
      const sx = Math.min(ow - 1, Math.round(ox + (Math.random() - 0.5) * step * 0.7));
      const sy = Math.min(oh - 1, Math.round(oy + (Math.random() - 0.5) * step * 0.7));
      const idx = (sy * ow + sx) * 4;
      const a = pixels[idx + 3];
      if (a < 40) continue;

      let r = pixels[idx];
      let g = pixels[idx + 1];
      let b = pixels[idx + 2];
      const textHit = isInText(sx, sy);

      // Subtle tonal contrast boost so dust remains unmistakable against the canvas behind it
      if (!textHit) {
        const shift = isLightBg ? -22 : 18;
        r = Math.max(0, Math.min(255, r + shift + Math.round((Math.random() - 0.5) * 20)));
        g = Math.max(0, Math.min(255, g + shift + Math.round((Math.random() - 0.5) * 20)));
        b = Math.max(0, Math.min(255, b + shift + Math.round((Math.random() - 0.5) * 20)));
      }

      const normX = ow > 1 ? sx / ow : 0.5;
      const wavePos = dirSign === 1 ? normX : 1 - normX;
      // Progressive sweeping release wave across the bubble (Telegram-like crumble)
      const delay = nowOffset + wavePos * 290 + Math.random() * 145;
      const vx =
        dirSign * (28 + Math.random() * 92 + wavePos * 35) +
        (Math.random() - 0.5) * 24;
      const vy = -(22 + Math.random() * 76);

      particles.push({
        x: rect.left + sx / scale,
        y: rect.top + sy / scale,
        vx,
        vy,
        size: textHit
          ? 1.8 + Math.random() * 2.1
          : 2.0 + Math.random() * 2.8,
        r,
        g,
        b,
        a: textHit ? 0.96 : 0.86,
        delay,
        life: 520 + Math.random() * 440,
        wobbleAmp: 8 + Math.random() * 22,
        wobbleFreq: 3.5 + Math.random() * 4.5,
        wobblePhase: Math.random() * Math.PI * 2,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 5.2,
        isText: textHit,
      });
    }
    if (particles.length >= targetCount) break;
  }

  return particles;
}

function tick(now: number) {
  const ctx = activeCtx;
  if (!ctx || !activeCanvas) {
    teardownCanvas();
    return;
  }

  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;
  const elapsed = now - startEpoch;

  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

  const nextAlive: DustParticle[] = [];

  for (let i = 0; i < activeParticles.length; i++) {
    const p = activeParticles[i];
    const age = elapsed - p.delay;

    if (age < 0) {
      // Waiting in bubble before the wave front hits this speck — keep alive
      nextAlive.push(p);
      continue;
    }

    if (age >= p.life) {
      continue;
    }

    const t = age / p.life;
    const sec = age / 1000;

    // Smooth drift with gentle air drag and upward float
    const drag = Math.pow(0.92, dt * 60);
    p.vx *= drag;
    p.vy = p.vy * 0.985 - 24 * dt;
    p.x += (p.vx + Math.sin(sec * p.wobbleFreq + p.wobblePhase) * p.wobbleAmp) * dt;
    p.y += p.vy * dt;
    p.rotation += p.vRot * dt;

    // Fade out with slight crisp hold at launch so particles pop visibly
    const alpha = p.a * (1 - Math.pow(t, 1.45));
    const curSize = p.size * (1 - t * 0.52);

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = `rgb(${p.r}, ${p.g}, ${p.b})`;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);
    ctx.fillRect(-curSize / 2, -curSize / 2, curSize, curSize);
    ctx.restore();

    nextAlive.push(p);
  }

  activeParticles = nextAlive;

  if (activeParticles.length > 0) {
    rafId = window.requestAnimationFrame(tick);
  } else {
    teardownCanvas();
  }
}

export function spawnDisintegrationParticles(ids: string[]): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (ids.length === 0) return;

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return;

  const ctx = ensureCanvas();
  if (!ctx) return;

  const now = performance.now();
  if (activeParticles.length === 0) {
    startEpoch = now;
    lastFrameTime = now;
  }
  const nowOffset = now - startEpoch;

  const remainingGlobal = Math.max(0, MAX_TOTAL_PARTICLES - activeParticles.length);
  if (remainingGlobal <= 0) return;
  const perMsgBudget = Math.max(
    110,
    Math.min(MAX_PARTICLES_PER_MSG, Math.floor(remainingGlobal / ids.length))
  );

  let spawned = 0;

  for (const id of ids) {
    const escaped =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(id)
        : id;
    const row = document.querySelector(`[data-msg-id="${escaped}"]`);
    if (!(row instanceof HTMLElement)) continue;
    const { el, isRightAligned } = findBubbleElement(row);
    const dirSign: 1 | -1 = isRightAligned ? 1 : -1;
    const batch = sampleBubbleParticles(el, dirSign, nowOffset, perMsgBudget);
    if (batch.length > 0) {
      activeParticles.push(...batch);
      spawned += batch.length;
    }
  }

  if (spawned > 0 && rafId === null) {
    lastFrameTime = now;
    rafId = window.requestAnimationFrame(tick);
  } else if (activeParticles.length === 0) {
    teardownCanvas();
  }
}
