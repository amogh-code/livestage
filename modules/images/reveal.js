// reveal.js: the photo draws itself. Edges are traced from the real image and inked stroke by stroke
// (connected-pixel order, so it reads as a pen moving), then colour develops in like a Polaroid,
// then a slow Ken Burns drift keeps it alive. Canvas 2D only, ~4 ms of compute for a 220 px edge map.
//
//   await revealImage(media, img, { ink: '#1d1d1f', paper: '#f2f2f4', duration: 1300 })

function edgeOrder(img, W) {
  const H = Math.max(8, Math.round((W * img.naturalHeight) / img.naturalWidth));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  const L = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) L[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  const M = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    const gx = -L[i - W - 1] - 2 * L[i - 1] - L[i + W - 1] + L[i - W + 1] + 2 * L[i + 1] + L[i + W + 1];
    const gy = -L[i - W - 1] - 2 * L[i - W] - L[i - W + 1] + L[i + W - 1] + 2 * L[i + W] + L[i + W + 1];
    M[i] = Math.hypot(gx, gy);
  }
  // Adaptive threshold: keep the strongest ~11% of gradients, whatever the photo's contrast.
  const sample = Array.from(M.filter((_, i) => i % 7 === 0)).sort((a, b) => a - b);
  const thr = Math.max(40, sample[Math.floor(sample.length * 0.89)] || 60);
  const edge = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) edge[i] = M[i] > thr ? 1 : 0;
  // Seeds in a ragged diagonal sweep; from each seed follow connected edge pixels (depth-first = pen path).
  const seeds = []; for (let i = 0; i < W * H; i++) if (edge[i]) seeds.push(i);
  const key = (i) => (i % W) / W * 0.55 + Math.floor(i / W) / H * 0.45 + Math.random() * 0.22;
  const keys = new Map(seeds.map((i) => [i, key(i)])); seeds.sort((a, b) => keys.get(a) - keys.get(b));
  const order = [], seen = new Uint8Array(W * H), stack = [];
  for (const s of seeds) {
    if (seen[s]) continue; stack.push(s); seen[s] = 1;
    while (stack.length) {
      const i = stack.pop(); order.push(i, M[i] / (thr * 3));
      const x = i % W, y = (i / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx; if (edge[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      }
    }
  }
  return { order, W, H };
}

export async function revealImage(media, img, { ink = '#1d1d1f', paper = '#f2f2f4', duration = 1300, drift = true } = {}) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const box = media.getBoundingClientRect();
  if (reduce || !box.width || !img.naturalWidth) {
    img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: 'forwards' });
    return;
  }
  const inkMs = duration * 0.55, devMs = duration * 0.6;
  let data;
  try { data = edgeOrder(img, 220); } catch { data = null; }      // tainted canvas etc. -> plain develop
  const dpr = Math.min(2, devicePixelRatio || 1);
  const cv = document.createElement('canvas');
  cv.width = Math.round(box.width * dpr); cv.height = Math.round(box.height * dpr);
  Object.assign(cv.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
  media.append(cv);
  const g = cv.getContext('2d');
  g.fillStyle = paper; g.fillRect(0, 0, cv.width, cv.height);
  if (data) {
    // object-fit: cover mapping from edge grid to canvas
    const s = Math.max(cv.width / data.W, cv.height / data.H);
    const ox = (cv.width - data.W * s) / 2, oy = (cv.height - data.H * s) / 2, dot = Math.max(1, s * 1.05);
    g.fillStyle = ink;
    const n = data.order.length / 2; let drawn = 0; const t0 = performance.now();
    await new Promise((done) => {
      const frame = (now) => {
        const p = Math.min(1, (now - t0) / inkMs), target = Math.floor(n * (1 - Math.pow(1 - p, 2.2)));
        for (; drawn < target; drawn++) {
          const i = data.order[drawn * 2], a = data.order[drawn * 2 + 1];
          g.globalAlpha = Math.min(0.92, 0.35 + a);
          g.fillRect(ox + (i % data.W) * s, oy + ((i / data.W) | 0) * s, dot, dot);
        }
        if (p < 1 && cv.isConnected) requestAnimationFrame(frame); else done();
      };
      requestAnimationFrame(frame);
    });
  }
  // Develop: photo comes up from a cool, flat, overexposed grey into full colour; the ink sheet melts away.
  img.style.opacity = '1';
  const dev = img.animate([
    { opacity: 0, filter: 'grayscale(1) contrast(.7) brightness(1.35)' },
    { opacity: 0.85, filter: 'grayscale(.7) contrast(.9) brightness(1.12)', offset: 0.45 },
    { opacity: 1, filter: 'grayscale(0) contrast(1) brightness(1)' }], { duration: devMs, easing: 'cubic-bezier(.3,.1,.2,1)', fill: 'forwards' });
  cv.animate([{ opacity: 1 }, { opacity: 0.18, offset: 0.6 }, { opacity: 0 }], { duration: devMs * 1.1, easing: 'ease-out', fill: 'forwards' }).onfinish = () => cv.remove();
  await dev.finished.catch(() => {});
  if (drift && img.isConnected) {
    const dx = (Math.random() - 0.5) * 3, dy = (Math.random() - 0.5) * 2.4;
    img.animate([{ transform: 'scale(1.0)' }, { transform: `scale(1.07) translate(${dx}%, ${dy}%)` }],
      { duration: 16000, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' });
  }
}
