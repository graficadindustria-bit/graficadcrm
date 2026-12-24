/* Taller de imagen del Cotizador: de la foto del cliente a un vector medido.
   Pasos: poner de frente (4 esquinas) → mejorar (300 dpi a la medida real) → blanco y negro →
   vectorizar (rectas limpias y curvas Bézier suaves, nunca escalones de píxel) → medir en mm.
   Sin librerías ni internet: todo corre en el navegador del teléfono. No depende del resto de la app,
   así se puede usar igual en el CRM. */
// Copia de graficad-web/cotizador/imagen.js: si se corrige uno, corregir el otro.

export const Imagen = (() => {
  const MAX_ENTRADA = 3000;   // px, lado mayor de la foto que se procesa
  const MAX_MEJORADA = 4000;  // px, lado mayor de la imagen mejorada (memoria del teléfono)
  const MAX_TRABAJO = 2400;   // px, lado mayor sobre el que se vectoriza

  const lienzo = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  const ctx = (c) => c.getContext("2d", { willReadFrequently: true });
  const espera = () => new Promise((r) => setTimeout(r, 0));

  /* ---------- abrir ---------- */
  function abrir(src) {
    return new Promise((ok, mal) => {
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, MAX_ENTRADA / Math.max(im.naturalWidth, im.naturalHeight));
        const c = lienzo(im.naturalWidth * k, im.naturalHeight * k), g = ctx(c);
        g.imageSmoothingQuality = "high"; g.drawImage(im, 0, 0, c.width, c.height);
        // un fondo transparente dice exactamente dónde termina la pieza, también si es blanca: se guarda antes de pintar el papel
        const d = g.getImageData(0, 0, c.width, c.height).data; let vacios = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 128) vacios++;
        if (vacios > d.length / 4 * 0.02) { c.alfa = lienzo(c.width, c.height); ctx(c.alfa).drawImage(c, 0, 0); }
        g.globalCompositeOperation = "destination-over"; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = "source-over";
        ok(c);
      };
      im.onerror = () => mal(new Error("No se pudo abrir la imagen."));
      im.src = src;
    });
  }

  /* ---------- poner de frente (homografía de 4 esquinas) ---------- */
  // Resuelve la matriz que lleva el rectángulo de salida al cuadrilátero de la foto.
  function homografia(de, a) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = de[i], [u, v] = a[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    for (let c = 0; c < 8; c++) { // Gauss con pivote
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
    }
    return b.map((v, i) => v / A[i][i]);
  }
  // pts: [sup-izq, sup-der, inf-der, inf-izq] en píxeles de la foto
  function enderezar(src, pts, razon) {
    const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    let W = Math.max(d(pts[0], pts[1]), d(pts[3], pts[2])), H = Math.max(d(pts[0], pts[3]), d(pts[1], pts[2]));
    if (razon) { const A = Math.sqrt(W * H * razon); W = Math.max(A, W); H = W / razon; }
    const k = Math.min(1, MAX_ENTRADA / Math.max(W, H)); W = Math.round(W * k); H = Math.round(H * k);
    const h = homografia([[0, 0], [W, 0], [W, H], [0, H]], pts);
    const sw = src.width, sh = src.height, s = ctx(src).getImageData(0, 0, sw, sh).data;
    const out = lienzo(W, H), og = ctx(out), od = og.createImageData(W, H), o = od.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const den = h[6] * x + h[7] * y + 1, u = (h[0] * x + h[1] * y + h[2]) / den, v = (h[3] * x + h[4] * y + h[5]) / den;
      const i = (y * W + x) * 4;
      if (u < 0 || v < 0 || u > sw - 1 || v > sh - 1) { o[i] = o[i + 1] = o[i + 2] = 255; o[i + 3] = 255; continue; }
      const x0 = u | 0, y0 = v | 0, x1 = Math.min(x0 + 1, sw - 1), y1 = Math.min(y0 + 1, sh - 1), fx = u - x0, fy = v - y0;
      for (let c = 0; c < 3; c++) {
        const a = s[(y0 * sw + x0) * 4 + c], bb = s[(y0 * sw + x1) * 4 + c], cc = s[(y1 * sw + x0) * 4 + c], dd = s[(y1 * sw + x1) * 4 + c];
        o[i + c] = (a * (1 - fx) + bb * fx) * (1 - fy) + (cc * (1 - fx) + dd * fx) * fy;
      }
      o[i + 3] = 255;
    }
    og.putImageData(od, 0, 0);
    return out;
  }

  /* ---------- poner de frente con las líneas del propio diseño ---------- */
  // Rayas rectas de la foto (renglones, bases y palos de las letras, bordes de la placa): se juntan los píxeles vecinos cuyo borde apunta igual.
  function rayas(L, w, h, dentro) {
    const n = w * h, B = gauss(L, w, h, 1), mag = new Float32Array(n), ang = new Float32Array(n), uso = new Uint8Array(n), hist = new Uint32Array(256), pila = new Int32Array(n), S = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, a = B[i + 1] - B[i - 1], b = B[i + w] - B[i - w]; mag[i] = Math.hypot(a, b); ang[i] = Math.atan2(b, a); hist[Math.min(255, mag[i] | 0)]++; }
    let q = 0, tope = 255; while (tope > 3 && q < n * 0.12) q += hist[tope--];
    const cubo = Array.from({ length: 256 }, () => []); for (let i = 0; i < n; i++) if (mag[i] > tope && mag[i] > 3) cubo[Math.min(255, mag[i] | 0)].push(i);
    const minimo = Math.max(9, Math.max(w, h) * 0.014);
    for (let c = 255; c >= 0; c--) for (const i0 of cubo[c]) {
      if (uso[i0]) continue; let p = 0, k = 0, sx = Math.cos(ang[i0]), sy = Math.sin(ang[i0]); pila[p++] = i0; uso[i0] = 1;
      while (k < p) { const i = pila[k++], l = Math.hypot(sx, sy); for (const j of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) if (!uso[j] && mag[j] > tope && mag[j] > 3 && (Math.cos(ang[j]) * sx + Math.sin(ang[j]) * sy) / l > 0.93) { uso[j] = 1; sx += Math.cos(ang[j]); sy += Math.sin(ang[j]); pila[p++] = j; } }
      if (p < minimo) continue;
      let W = 0, mx = 0, my = 0; for (let t = 0; t < p; t++) { const i = pila[t]; W += mag[i]; mx += mag[i] * (i % w); my += mag[i] * ((i / w) | 0); } mx /= W; my /= W;
      let xx = 0, xy = 0, yy = 0; for (let t = 0; t < p; t++) { const i = pila[t], a = (i % w) - mx, b = ((i / w) | 0) - my; xx += mag[i] * a * a; xy += mag[i] * a * b; yy += mag[i] * b * b; }
      const th = 0.5 * Math.atan2(2 * xy, xx - yy), cx = Math.cos(th), cy = Math.sin(th); let a = 1e9, b = -1e9, e = 0; for (let t = 0; t < p; t++) { const i = pila[t], u = ((i % w) - mx) * cx + (((i / w) | 0) - my) * cy; if (u < a) a = u; if (u > b) b = u; e += Math.abs(-((i % w) - mx) * cy + (((i / w) | 0) - my) * cx); }
      const largo = b - a; if (largo < minimo || e / p > Math.max(1.3, largo * 0.04) || !dentro(mx, my)) continue;
      S.push({ x: mx, y: my, cx, cy, largo });
    }
    return S.sort((a, b) => b.largo - a.largo).slice(0, 900);
  }
  // Pone la foto de frente sola. `zona`: 4 puntos alrededor del diseño (no hace falta que sean sus esquinas exactas).
  // Busca hacia dónde se juntan los renglones y hacia dónde los palos verticales, y gira la cámara hasta dejarlos derechos:
  // al ser un giro, también recupera la proporción real entre ancho y alto. Devuelve null si no hay líneas suficientes.
  function frontal(src, zona) {
    const k = Math.min(1, 1000 / Math.max(src.width, src.height)), w = Math.round(src.width * k), h = Math.round(src.height * k), c = lienzo(w, h), g = ctx(c); g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, L = new Float32Array(w * h); for (let i = 0; i < w * h; i++) L[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
    const Z = zona ? zona.map(([x, y]) => [x * k, y * k]) : [[0, 0], [w, 0], [w, h], [0, h]];
    const dentro = (x, y) => { let r = false; for (let i = 0, j = 3; i < 4; j = i++) if (Z[i][1] > y !== Z[j][1] > y && x < ((Z[j][0] - Z[i][0]) * (y - Z[i][1])) / (Z[j][1] - Z[i][1]) + Z[i][0]) r = !r; return r; };
    const S = rayas(L, w, h, dentro), ox = Z.reduce((a, p) => a + p[0], 0) / 4, oy = Z.reduce((a, p) => a + p[1], 0) / 4, R = Math.max(w, h) / 2, G = Math.PI / 180;
    // familia de rayas: dirección en el centro (th) y cuánto se juntan (q, en 1/R); vota cada raya según su largo
    const buscar = (base, ancho) => {
      const T = S.filter((s) => { let a = Math.atan2(s.cy, s.cx) - base; a -= Math.PI * Math.round(a / Math.PI); return Math.abs(a) < ancho + 12 * G; });
      const punto = (th, q, tol) => { let t = 0; const ux = Math.cos(th), uy = Math.sin(th); for (const s of T) { const px = ux - (q * (s.x - ox)) / R, py = uy - (q * (s.y - oy)) / R, e = Math.abs(px * s.cy - py * s.cx) / Math.hypot(px, py) / tol; if (e < 1) t += s.largo * (1 - e * e); } return t * (1 - 0.06 * Math.abs(q)); };
      let m = { t: 0, th: base, q: 0 }; const prueba = (th, q, tol) => { const t = punto(th, q, tol); if (t > m.t) m = { t, th, q }; };
      for (let a = -ancho; a <= ancho; a += G) for (let q = -1; q <= 1.001; q += 0.1) prueba(base + a, q, 2.5 * G);
      for (const [pa, pq, tol] of [[0.25 * G, 0.03, 1.6 * G], [0.08 * G, 0.01, 1.2 * G]]) { const o = m; m = { ...o, t: 0 }; for (let a = -5; a <= 5; a++) for (let q = -5; q <= 5; q++) prueba(o.th + a * pa, o.q + q * pq, tol); }
      const total = T.reduce((a, s) => a + s.largo, 0); return { ...m, total, apoyo: total ? m.t / total : 0, n: T.length };
    };
    const H = buscar(0, 38 * G), lado = Math.max(...Z.map((p) => p[0])) - Math.min(...Z.map((p) => p[0]));
    if (H.t < lado * 0.3 || H.apoyo < 0.12) return null; // un dibujo sin renglones ni rectas no dice cómo está girado
    const cx = w / 2, cy = h / 2, fuga = (o) => [R * Math.cos(o.th) + o.q * (ox - cx), R * Math.sin(o.th) + o.q * (oy - cy), o.q];
    const a = fuga(H), f = 0.95 * 2 * R; // distancia de la cámara: la usual de un teléfono
    const U = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); }, X = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    // Los palos son perpendiculares a los renglones: queda una sola incógnita (cuánto se inclinó el teléfono hacia arriba o abajo).
    const r1 = U([a[0] / f, a[1] / f, a[2]]), e2 = U(X([0, 0, 1], r1)), e3 = X(r1, e2), abajo = (t) => [0, 1, 2].map((i) => e2[i] * Math.cos(t) + e3[i] * Math.sin(t));
    const P = S.filter((s) => Math.abs(s.cy) > 0.8), palos = (t, tol) => { const v = abajo(t); let n = 0; for (const s of P) { const px = v[0] * f - v[2] * (s.x - cx), py = v[1] * f - v[2] * (s.y - cy), e = Math.abs(px * s.cy - py * s.cx) / Math.hypot(px, py) / tol; if (e < 1) n += s.largo * (1 - e * e); } return n * (1 - Math.abs(t) / (90 * G)); };
    let V = { t: palos(0, 3 * G) * 1.05, g: 0 }; for (let t = -32; t <= 32; t++) { const n = palos(t * G, 3 * G); if (n > V.t) V = { t: n, g: t }; }
    { const o = V.g; V = { t: 0, g: o }; for (let t = -1; t <= 1; t += 0.1) { const n = palos((o + t) * G, 1.8 * G); if (n > V.t) V = { t: n, g: o + t }; } if (V.t < lado * 0.06) V.g = 0; }
    const r2 = abajo(V.g * G), r3 = X(r1, r2);
    const ir = ([x, y]) => { const p = [(x - cx) / f, (y - cy) / f, 1], e = r3[0] * p[0] + r3[1] * p[1] + r3[2]; return e > 0.15 ? [(r1[0] * p[0] + r1[1] * p[1] + r1[2]) / e, (r2[0] * p[0] + r2[1] * p[1] + r2[2]) / e] : null; };
    const E = Z.map(ir); if (E.some((p) => !p)) return null;
    const x0 = Math.min(...E.map((p) => p[0])), x1 = Math.max(...E.map((p) => p[0])), y0 = Math.min(...E.map((p) => p[1])), y1 = Math.max(...E.map((p) => p[1]));
    const vuelve = (x, y) => { const p = [0, 1, 2].map((i) => r1[i] * x + r2[i] * y + r3[i]); return [((p[0] / p[2]) * f + cx) / k, ((p[1] / p[2]) * f + cy) / k]; };
    const out = enderezar(src, [vuelve(x0, y0), vuelve(x1, y0), vuelve(x1, y1), vuelve(x0, y1)], (x1 - x0) / (y1 - y0));
    const giro = Math.acos(Math.min(1, Math.abs(r3[2]))) / G; return { lienzo: out, giro, inclinacion: Math.atan2(r1[1], r1[0]) / G, cabeceo: V.g, apoyo: H.apoyo, rayas: S.length };
  }

  /* ---------- mejorar ---------- */
  // Desenfoque de caja separable sobre un canal (Float32), radio r. Tres pasadas ≈ gaussiano.
  function cajaBlur(a, w, h, r) {
    if (r < 1) return a;
    const t = new Float32Array(a.length), n = 2 * r + 1;
    for (let y = 0; y < h; y++) {
      const f = y * w; let s = 0;
      for (let x = -r; x <= r; x++) s += a[f + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) { t[f + x] = s / n; s += a[f + Math.min(w - 1, x + r + 1)] - a[f + Math.max(0, x - r)]; }
    }
    const o = new Float32Array(a.length);
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += t[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) { o[y * w + x] = s / n; s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; }
    }
    return o;
  }
  const gauss = (a, w, h, r) => cajaBlur(cajaBlur(cajaBlur(a, w, h, r), w, h, r), w, h, r);

  // Mediana 3×3 por canal: quita el ruido y los bloques de compresión de WhatsApp sin borrar bordes.
  function mediana(c) {
    const w = c.width, h = c.height, g = ctx(c), id = g.getImageData(0, 0, w, h), s = id.data, o = new Uint8ClampedArray(s);
    const v = new Array(9);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) for (let ch = 0; ch < 3; ch++) {
      let k = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) v[k++] = s[((y + dy) * w + x + dx) * 4 + ch];
      v.sort((a, b) => a - b); o[(y * w + x) * 4 + ch] = v[4];
    }
    id.data.set(o); g.putImageData(id, 0, 0); return c;
  }

  // anchoMM: medida real del diseño. Lleva la imagen a 300 dpi (o al máximo que aguanta el teléfono),
  // limpia ruido, estira el contraste y afila bordes.
  async function mejorar(src, anchoMM, dpi = 300) {
    let c = lienzo(src.width, src.height); ctx(c).drawImage(src, 0, 0);
    if (Math.max(c.width, c.height) <= 1600) mediana(c);
    await espera();
    const objetivo = anchoMM > 0 ? (anchoMM / 25.4) * dpi : Math.max(c.width, c.height) * 2;
    let k = Math.min(8, Math.max(1, objetivo / c.width));
    k = Math.min(k, MAX_MEJORADA / Math.max(c.width, c.height));
    const W = Math.round(c.width * k), H = Math.round(c.height * k);
    while (c.width * 2 <= W) { const n = lienzo(c.width * 2, c.height * 2), g = ctx(n); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, n.width, n.height); c = n; }
    if (c.width !== W) { const n = lienzo(W, H), g = ctx(n); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, W, H); c = n; }
    await espera();
    // contraste (1 % – 99 %) y máscara de enfoque sobre la luminancia
    const g = ctx(c), id = g.getImageData(0, 0, W, H), d = id.data, n = W * H, L = new Float32Array(n), hist = new Uint32Array(256);
    for (let i = 0; i < n; i++) { const v = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; L[i] = v; hist[v | 0]++; }
    let lo = 0, hi = 255, acc = 0;
    for (let t = 0; t < 256; t++) { acc += hist[t]; if (acc > n * 0.01) { lo = t; break; } }
    acc = 0; for (let t = 255; t >= 0; t--) { acc += hist[t]; if (acc > n * 0.01) { hi = t; break; } }
    const esc = hi > lo + 20 ? 255 / (hi - lo) : 1, base = hi > lo + 20 ? lo : 0;
    const r = Math.max(1, Math.round(k * 0.8)), B = gauss(L, W, H, r), fuerza = 0.8;
    for (let i = 0; i < n; i++) {
      const det = (L[i] - B[i]) * fuerza;
      for (let ch = 0; ch < 3; ch++) d[i * 4 + ch] = (d[i * 4 + ch] - base) * esc + det;
    }
    g.putImageData(id, 0, 0);
    return { lienzo: c, dpi: anchoMM > 0 ? Math.round(W / (anchoMM / 25.4)) : null };
  }

  /* ---------- blanco y negro ---------- */
  function otsu(hist, n) {
    let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sB = 0, wB = 0, mejor = -1, u = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue; const wF = n - wB; if (!wF) break;
      sB += t * hist[t]; const v = wB * wF * (sB / wB - (sum - sB) / wF) ** 2;
      if (v > mejor) { mejor = v; u = t; }
    }
    return u;
  }
  // Componentes conectados (4 vecinos) de valor `val`; devuelve etiquetas y tamaños.
  function componentes(m, w, h, val) {
    const lab = new Int32Array(w * h).fill(-1), tam = [], toca = [], pila = new Int32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (m[i] !== val || lab[i] >= 0) continue;
      const id = tam.length; let n = 0, p = 0, borde = false; pila[p++] = i; lab[i] = id;
      while (p) {
        const j = pila[--p]; n++; const x = j % w, y = (j / w) | 0;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) borde = true;
        if (x > 0 && m[j - 1] === val && lab[j - 1] < 0) { lab[j - 1] = id; pila[p++] = j - 1; }
        if (x < w - 1 && m[j + 1] === val && lab[j + 1] < 0) { lab[j + 1] = id; pila[p++] = j + 1; }
        if (y > 0 && m[j - w] === val && lab[j - w] < 0) { lab[j - w] = id; pila[p++] = j - w; }
        if (y < h - 1 && m[j + w] === val && lab[j + w] < 0) { lab[j + w] = id; pila[p++] = j + w; }
      }
      tam.push(n); toca.push(borde);
    }
    return { lab, tam, toca };
  }
  /* ---------- marca del cliente ---------- */
  // Un trazo de marcador hecho a mano alrededor del diseño quiere decir «esto es lo que quiero».
  // Devuelve solo lo encerrado, sin la marca; o null si no hay una marca clara.
  // Un marco propio del diseño es regular (óvalo, rectángulo o simétrico) y no cuenta como marca.
  function marcaDelCliente(src) {
    const k = Math.min(1, 640 / Math.max(src.width, src.height)), c = lienzo(src.width * k, src.height * k), g = ctx(c);
    g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, c.width, c.height);
    const w = c.width, h = c.height, n = w * h, d = g.getImageData(0, 0, w, h).data;
    // colores vivos más usados
    const cubos = new Map();
    for (let i = 0; i < n; i++) {
      const r = d[i * 4], v = d[i * 4 + 1], a = d[i * 4 + 2]; if (Math.max(r, v, a) - Math.min(r, v, a) < 90) continue;
      const q = ((r >> 5) << 6) | ((v >> 5) << 3) | (a >> 5), x = cubos.get(q) || [0, 0, 0, 0];
      x[0]++; x[1] += r; x[2] += v; x[3] += a; cubos.set(q, x);
    }
    const colores = [...cubos.values()].filter((x) => x[0] > n * 0.002).sort((a, b) => b[0] - a[0]).slice(0, 10).map((x) => [x[1] / x[0], x[2] / x[0], x[3] / x[0]]);
    let mejor = null;
    for (const col of colores) {
      const m = new Uint8Array(n);
      for (let i = 0; i < n; i++) m[i] = Math.hypot(d[i * 4] - col[0], d[i * 4 + 1] - col[1], d[i * 4 + 2] - col[2]) < 70 ? 1 : 0;
      const { lab, tam } = componentes(m, w, h, 1);
      tam.forEach((t, id) => {
        if (t < n * 0.002 || t > n * 0.2) return;
        const lazo = lazoAMano(lab, id, w, h, d);
        if (lazo && (!mejor || lazo.area > mejor.area)) mejor = { ...lazo, col };
      });
    }
    return mejor ? soloLoEncerrado(src, mejor, w, h, d) : null;
  }
  // Distancia (en píxeles) de cada punto de la forma `es` a su borde. `orilla`: lo que vale fuera de la imagen.
  function distancia(es, w, h, orilla = 0) {
    const D = new Float32Array(w * h), R = Math.SQRT2;
    const en = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? orilla : D[y * w + x]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (es(i)) D[i] = Math.min(en(x - 1, y) + 1, en(x, y - 1) + 1, en(x - 1, y - 1) + R, en(x + 1, y - 1) + R); }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (D[i]) D[i] = Math.min(D[i], en(x + 1, y) + 1, en(x, y + 1) + 1, en(x + 1, y + 1) + R, en(x - 1, y + 1) + R); }
    return D;
  }
  // ¿El componente `id` es un trazo de grosor parejo, irregular, que encierra una zona? Tolera que no cierre del todo.
  function lazoAMano(lab, id, w, h, d) {
    const n = w * h, D = distancia((i) => lab[i] === id, w, h), centro = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, v = D[i]; if (v >= 1 && v >= D[i - 1] && v >= D[i + 1] && v >= D[i - w] && v >= D[i + w]) centro.push(v); }
    if (centro.length < 60) return null;
    centro.sort((a, b) => a - b);
    const medio = centro[centro.length >> 1], grueso = centro[Math.floor(centro.length * 0.9)];
    if (medio < 1.2 || medio > Math.max(w, h) * 0.03 || grueso > medio * 1.6) return null;
    // el marcador del celular es de un solo tono; la luz de un letrero o una pieza fotografiada, no
    let disp = 0; for (let ch = 0; ch < 3; ch++) { let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) if (D[i] > Math.min(2, medio * 0.7)) { const v = d[i * 4 + ch]; a += v; b += v * v; c++; } disp = Math.max(disp, Math.sqrt(Math.max(0, b / c - (a / c) ** 2))); }
    if (disp > 14) return null;
    // cerrar huecos: se engorda el trazo, se busca lo que queda adentro y se devuelve a su tamaño
    const hueco = Math.max(3, Math.round(medio * 1.6)), F = distancia((i) => lab[i] !== id, w, h, 1e6), pared = new Uint8Array(n);
    for (let i = 0; i < n; i++) pared[i] = F[i] <= hueco ? 1 : 0;
    const libre = componentes(pared, w, h, 0); let gana = -1;
    libre.tam.forEach((t, j) => { if (!libre.toca[j] && (gana < 0 || t > libre.tam[gana])) gana = j; });
    if (gana < 0) return null;
    const lejos = distancia((i) => libre.lab[i] !== gana, w, h, 1e6), zona = new Uint8Array(n);
    let area = 0, x0 = w, y0 = h, x1 = 0, y1 = 0, sx = 0, sy = 0;
    for (let i = 0; i < n; i++) if (libre.lab[i] === gana || (lab[i] !== id && lejos[i] <= hueco)) { zona[i] = 1; area++; const x = i % w, y = (i / w) | 0; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (area < n * 0.03 || area < bw * bh * 0.5) return null;
    // regularidad: parecido con un rectángulo, un óvalo y su propio espejo
    const mx = sx / area, my = sy / area; let xx = 0, yy = 0, xy = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (zona[y * w + x]) { xx += (x - mx) ** 2; yy += (y - my) ** 2; xy += (x - mx) * (y - my); }
    xx /= area; yy /= area; xy /= area; const det = xx * yy - xy * xy || 1;
    let ova = 0, ovaU = 0, esp = 0, espV = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const z = zona[y * w + x], a = x - mx, b = y - my, e = (yy * a * a - 2 * xy * a * b + xx * b * b) / det <= 4;
      if (z && e) ova++; if (z || e) ovaU++;
      if (z) { if (zona[y * w + Math.min(w - 1, Math.max(0, Math.round(2 * mx - x)))]) esp++; if (zona[Math.min(h - 1, Math.max(0, Math.round(2 * my - y))) * w + x]) espV++; }
    }
    const regular = { rect: area / (bw * bh), ovalo: ova / ovaU, espejo: Math.max(esp, espV) / area };
    const lazo = { lab, id, zona, area, caja: [x0, y0, x1, y1], medio, regular };
    return regular.rect > 0.96 || regular.ovalo > 0.97 || regular.espejo > 0.965 ? null : lazo;
  }
  // Recorta lo encerrado, y tapa la marca y lo de afuera con el color de fondo que hay junto a ella.
  // `toca`: el diseño llega hasta la marca y puede haber quedado cortado.
  function soloLoEncerrado(src, { zona, col, caja: [x0, y0, x1, y1], medio }, w, h, d) {
    const n = w * h, D = distancia((i) => zona[i] === 1, w, h), cubos = new Map(), aro = [], lejos = 3 + medio * 2;
    for (let i = 0; i < n; i++) {
      if (D[i] <= 3 || D[i] > lejos) continue; aro.push(i);
      const r = d[i * 4], v = d[i * 4 + 1], a = d[i * 4 + 2], q = ((r >> 4) << 8) | ((v >> 4) << 4) | (a >> 4), x = cubos.get(q) || [0, 0, 0, 0];
      x[0]++; x[1] += r; x[2] += v; x[3] += a; cubos.set(q, x);
    }
    if (!aro.length) return null;
    const f = [...cubos.values()].sort((a, b) => b[0] - a[0])[0], fondo = [f[1] / f[0], f[2] / f[0], f[3] / f[0]];
    if (Math.hypot(fondo[0] - col[0], fondo[1] - col[1], fondo[2] - col[2]) < 100) return null; // un color del propio diseño
    // Una marca encierra un diseño: adentro tiene que haber algo que no sea ni el fondo ni el mismo color del trazo.
    let algo = 0, total = 0;
    for (let i = 0; i < n; i++) { if (D[i] <= lejos) continue; total++; const q = i * 4, a = Math.hypot(d[q] - fondo[0], d[q + 1] - fondo[1], d[q + 2] - fondo[2]), b = Math.hypot(d[q] - col[0], d[q + 1] - col[1], d[q + 2] - col[2]); if (a > 90 && b > 90) algo++; }
    if (algo < total * 0.02) return null;
    const otros = aro.filter((i) => Math.hypot(d[i * 4] - fondo[0], d[i * 4 + 1] - fondo[1], d[i * 4 + 2] - fondo[2]) > 60).length;
    const mc = lienzo(w, h), mg = ctx(mc), id = mg.createImageData(w, h);
    for (let i = 0; i < n; i++) id.data[i * 4 + 3] = D[i] > 2.5 ? 255 : 0;
    mg.putImageData(id, 0, 0);
    const k = src.width / w, sal = lienzo((x1 - x0 + 1) * k, (y1 - y0 + 1) * k), g = ctx(sal);
    g.imageSmoothingQuality = "high"; g.drawImage(mc, -x0 * k, -y0 * k, w * k, h * k);
    g.globalCompositeOperation = "source-in"; g.drawImage(src, -x0 * k, -y0 * k);
    g.globalCompositeOperation = "destination-over"; g.fillStyle = `rgb(${fondo.map(Math.round).join(",")})`; g.fillRect(0, 0, sal.width, sal.height);
    return { lienzo: sal, toca: otros > aro.length * 0.06 };
  }

  // Partes tenues: líneas finas o colores muy claros que el umbral general toma por fondo.
  // Solo con fondo liso, y solo formas nítidas, separadas del resto y que no tocan el borde (una sombra es difusa).
  // Las agrega a la máscara `m`. Devuelve { n, zona, dif, alto }: cuántas, dónde, el contraste y su máximo cercano.
  function partesTenues(L, m, w, h, inv, motaPx) {
    const n = w * h, nada = { n: 0 };
    const hist = new Uint32Array(256); let papel = 0;
    for (let i = 0; i < n; i++) if (!m[i]) { hist[Math.min(255, L[i] | 0)]++; papel++; }
    let fondo = 0; for (let t = 1; t < 256; t++) if (hist[t] > hist[fondo]) fondo = t;
    const dif = new Float32Array(n); for (let i = 0; i < n; i++) dif[i] = inv ? L[i] - fondo : fondo - L[i];
    // ruido del fondo: contraste que no supera el 95 % del papel, lejos de la tinta (cerca está el borrón de la foto)
    const lejos = new Float32Array(n); for (let i = 0; i < n; i++) lejos[i] = m[i];
    const halo = gauss(lejos, w, h, Math.max(2, Math.round(Math.max(w, h) / 150)));
    const hd = new Uint32Array(256); papel = 0; for (let i = 0; i < n; i++) if (halo[i] < 1e-4) { hd[Math.min(255, Math.abs(dif[i]) | 0)]++; papel++; }
    if (!papel) return nada;
    let ruido = 0, ac = 0; for (let t = 0; t < 256; t++) { ac += hd[t]; if (ac >= papel * 0.95) { ruido = t; break; } }
    if (ruido > 12) return nada;
    const t = Math.max(5, ruido * 1.5), f = new Uint8Array(n); for (let i = 0; i < n; i++) f[i] = m[i] || dif[i] > t ? 1 : 0;
    const cc = componentes(f, w, h, 1), N = cc.tam.length;
    const tinta = new Uint8Array(N), pico = new Float32Array(N), x0 = new Int32Array(N).fill(w), x1 = new Int32Array(N), y0 = new Int32Array(N).fill(h), y1 = new Int32Array(N);
    for (let i = 0; i < n; i++) {
      const id = cc.lab[i]; if (id < 0) continue;
      if (m[i]) tinta[id] = 1; if (dif[i] > pico[id]) pico[id] = dif[i];
      const x = i % w, y = (i / w) | 0; if (x < x0[id]) x0[id] = x; if (x > x1[id]) x1[id] = x; if (y < y0[id]) y0[id] = y; if (y > y1[id]) y1[id] = y;
    }
    const minLado = Math.max(w, h) * 0.025, R = Math.max(3, Math.round(Math.max(w, h) / 400)), zona = new Uint8Array(n), alto = new Float32Array(n); let total = 0;
    for (let id = 0; id < N; id++) {
      const an = x1[id] - x0[id] + 1, al = y1[id] - y0[id] + 1;
      if (tinta[id] || cc.toca[id] || cc.tam[id] < motaPx || Math.max(an, al) < minLado || pico[id] < t * 1.6) continue;
      // nitidez: desde el borde, el contraste sube a la mitad del pico en pocos píxeles
      let borde = 0, nitido = 0;
      for (let y = y0[id]; y <= y1[id]; y++) for (let x = x0[id]; x <= x1[id]; x++) {
        const i = y * w + x; if (cc.lab[i] !== id || (cc.lab[i - 1] === id && cc.lab[i + 1] === id && cc.lab[i - w] === id && cc.lab[i + w] === id)) continue;
        borde++; let max = 0;
        for (let k = -R; k <= R; k++) { const a = x + k, b = y + k; if (a >= 0 && a < w && cc.lab[y * w + a] === id) max = Math.max(max, dif[y * w + a]); if (b >= 0 && b < h && cc.lab[b * w + x] === id) max = Math.max(max, dif[b * w + x]); }
        if (max > pico[id] * 0.4) nitido++;
      }
      if (nitido < borde * 0.6) continue;
      // El borde va a media altura del contraste de cada tramo: queda pegado al trazo aunque la línea sea despareja.
      const W = an + 2, H = al + 2, tope = new Float32Array(W * H), idx = (j) => ((j / W | 0) - 1 + y0[id]) * w + (j % W) - 1 + x0[id];
      for (let j = 0; j < W * H; j++) {
        const X = (j % W) - 1 + x0[id], Y = (j / W | 0) - 1 + y0[id]; let max = 0;
        for (let b = Math.max(0, Y - R); b <= Math.min(h - 1, Y + R); b++) for (let a = Math.max(0, X - R); a <= Math.min(w - 1, X + R); a++) { const q = b * w + a; if (cc.lab[q] === id && dif[q] > max) max = dif[q]; }
        tope[j] = max;
      }
      const probar = (fr) => {
        const loc = new Uint8Array(W * H); let area = 0, otra = 0, hueco = 0;
        for (let j = 0; j < W * H; j++) if (tope[j] && dif[idx(j)] >= tope[j] * fr) { loc[j] = 1; area++; }
        const ch = componentes(loc, W, H, 0), dentro = (j) => !loc[j] && !ch.toca[ch.lab[j]];
        for (let j = 0; j < W * H; j++) if (dentro(j)) { hueco++; const q = idx(j); if (f[q] && cc.lab[q] !== id) otra++; }
        return { fr, loc, dentro, llenar: hueco > area * 2.5 && otra <= Math.max(motaPx, hueco * 0.02) }; // con otra forma adentro es un marco: queda como línea
      };
      // Contorno dibujado con línea fina y vacío por dentro: es una pieza. Se corta una vez por afuera, no dos (una por cada lado de la línea).
      // Si a media altura la línea queda cortada en algún tramo débil, se baja un poco hasta que cierre.
      let r = null; for (const fr of [0.5, 0.35, 0.22]) { const q = probar(fr); if (!r || q.llenar) r = q; if (q.llenar) break; }
      for (let j = 0; j < W * H; j++) {
        if (!tope[j] && !(r.llenar && r.dentro(j))) continue;
        const q = idx(j); alto[q] = tope[j] * 2 * r.fr;
        zona[q] = r.llenar && r.dentro(j) ? 2 : 1; if (r.loc[j] || zona[q] === 2) m[q] = 1;
      }
      total++;
    }
    return { n: total, zona, dif, alto };
  }
  // Trazos finísimos de una letra (los remates de una tipografía elegante): quedan más claros que el umbral y la letra salía cortada.
  // Se buscan como crestas: un punto más marcado que sus dos costados. Solo cuentan si siguen a una forma ya encontrada y son largos;
  // un puente corto entre dos piezas es una separación, y se respeta. Se cortan a media altura de su propio contraste.
  function trazosFinos(L, m, w, h, inv, u) {
    const n = w * h, hist = new Uint32Array(256); let papel = 0;
    for (let i = 0; i < n; i++) if (!m[i]) { hist[Math.min(255, L[i] | 0)]++; papel++; }
    let fondo = 0; for (let t = 1; t < 256; t++) if (hist[t] > hist[fondo]) fondo = t;
    let parejo = 0; for (let t = Math.max(0, fondo - 8); t <= Math.min(255, fondo + 8); t++) parejo += hist[t];
    if (parejo < papel * 0.85) return { n: 0 };
    const dif = (i) => (inv ? L[i] - fondo : fondo - L[i]), corte = Math.abs(fondo - u), piso = Math.max(20, corte * 0.3);
    const R = Math.max(4, Math.round(Math.max(w, h) / 500)), lados = [[R, 0], [0, R], [Math.round(R * 0.7), Math.round(R * 0.7)], [Math.round(R * 0.7), -Math.round(R * 0.7)]];
    const c = new Uint8Array(n);
    for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) {
      const i = y * w + x, v = dif(i); if (v < piso || v > corte * 1.25) continue;
      for (const [a, b] of lados) { const k = b * w + a; if (Math.max(dif(i - k), dif(i + k)) < v * 0.5) { c[i] = 1; break; } }
    }
    const cc = componentes(c, w, h, 1), N = cc.tam.length, junto = new Uint8Array(N), x0 = new Int32Array(N).fill(w), x1 = new Int32Array(N), y0 = new Int32Array(N).fill(h), y1 = new Int32Array(N);
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      const i = y * w + x, id = cc.lab[i]; if (id < 0) continue;
      if (m[i] || m[i - 2] || m[i + 2] || m[i - 2 * w] || m[i + 2 * w]) junto[id] = 1;
      if (m[i]) continue;
      if (x < x0[id]) x0[id] = x; if (x > x1[id]) x1[id] = x; if (y < y0[id]) y0[id] = y; if (y > y1[id]) y1[id] = y;
    }
    const alto = new Float32Array(n); let total = 0;
    for (let id = 0; id < N; id++) if (junto[id] && Math.max(x1[id] - x0[id], y1[id] - y0[id]) >= R * 2.5) { total++; junto[id] = 2; }
    if (!total) return { n: 0 };
    const r = Math.ceil(R / 2);
    for (let i = 0; i < n; i++) {
      if (cc.lab[i] < 0 || junto[cc.lab[i]] !== 2) continue;
      const v = dif(i); for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const q = i + b * w + a; if (q >= 0 && q < n && alto[q] < v) alto[q] = v; }
    }
    const campo = new Float32Array(n).fill(-1);
    for (let i = 0; i < n; i++) if (alto[i] && !m[i]) { const v = Math.max(0, Math.min(1, dif(i) / alto[i])); campo[i] = v; if (v >= 0.5) m[i] = 1; }
    return { n: total, campo };
  }
  // Colores claros (amarillo, naranja, celeste) que por su brillo se confunden con el papel: se reconocen por el color.
  // Solo con papel parejo. Se agrega la mancha de color que da al papel; si está encerrada en la tinta es un hueco del
  // dibujo, y si tiene letras o figuras encima es un panel de fondo: esas quedan como estaban.
  // Devuelve { n, campo, limpio }: cuántas, el borde fino de cada una y qué parte del papel es pareja (0 a 1).
  function coloresClaros(d, L, m, w, h, inv, motaPx, otro) {
    const n = w * h, cb = new Float32Array(n), cr = new Float32Array(n), cubo = new Map();
    // el papel es lo que llega al borde de la imagen; si un marco lo encierra, todo lo que no es tinta
    const cp = componentes(m, w, h, 0), fuera = new Uint8Array(n); let nf = 0, np = 0;
    for (let i = 0; i < n; i++) if (!m[i]) { np++; if (cp.toca[cp.lab[i]]) { fuera[i] = 1; nf++; } }
    if (otro || nf < np * 0.15) for (let i = 0; i < n; i++) fuera[i] = m[i] ? 0 : 1;
    for (let i = 0; i < n; i++) {
      const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2];
      cb[i] = -0.169 * R - 0.331 * G + 0.5 * B; cr[i] = 0.5 * R - 0.419 * G - 0.081 * B;
      if (fuera[i] && i % 7 === 0) { const q = ((L[i] >> 3) << 12) | (((cb[i] + 128) >> 3) << 6) | ((cr[i] + 128) >> 3); cubo.set(q, (cubo.get(q) || 0) + 1); }
    }
    let q = 0, mx = 0; for (const [a, b] of cubo) if (b > mx) { mx = b; q = a; }
    if (!mx) return { n: 0, limpio: 0 };
    const [pL, pb, pr] = otro || [((q >> 12) << 3) + 4, (((q >> 6) & 63) << 3) - 124, ((q & 63) << 3) - 124];
    const croma = (i) => Math.hypot(cb[i] - pb, cr[i] - pr), D = (i) => Math.hypot(L[i] - pL, cb[i] - pb, cr[i] - pr);
    // sobre un fondo de color, el borde de una letra blanca o gris es el mismo tono más apagado: solo cuenta un tono distinto
    const vivo = Math.hypot(pb, pr), otroTono = (i) => { if (vivo < 40) return true; const p = Math.hypot(cb[i], cr[i]); return p > 26 && (cb[i] * pb + cr[i] * pr) / (p * vivo) < 0.6; };
    let papel = 0, parejo = 0; const f = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (!m[i]) { const c = croma(i); if (fuera[i]) { papel++; if (c < 14 && Math.abs(L[i] - pL) < 18) parejo++; } if (c > 24 && otroTono(i)) f[i] = 1; }
    const limpio = parejo / papel, nada = { n: 0, limpio };
    if (limpio < 0.35) return nada;
    const cc = componentes(f, w, h, 1), N = cc.tam.length; if (!N) return nada;
    // interior liso de cada mancha: el borde borroso de otra figura también tiene color, pero nunca es liso
    const semillas = Array.from({ length: N }, () => null), alPapel = new Uint32Array(N), aTinta = new Uint32Array(N);
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      const i = y * w + x, id = cc.lab[i]; if (id < 0) continue;
      for (const j of [i - 1, i + 1, i - w, i + w]) if (cc.lab[j] !== id) { if (fuera[j]) alPapel[id]++; else aTinta[id]++; }
      if (cc.lab[i - 2] === id && cc.lab[i + 2] === id && cc.lab[i - 2 * w] === id && cc.lab[i + 2 * w] === id
        && Math.abs(L[i + 2] - L[i - 2]) < 8 && Math.abs(L[i + 2 * w] - L[i - 2 * w]) < 8) { const s = semillas[id] || (semillas[id] = new Uint32Array(400)); s[0]++; s[1 + Math.min(398, D(i) | 0)]++; }
    }
    // tinta rodeada por una sola mancha: letras sobre un panel
    const ct = componentes(m, w, h, 1), vec = new Uint32Array(ct.tam.length), quien = new Int32Array(ct.tam.length).fill(-1), igual = new Uint32Array(ct.tam.length);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, t = ct.lab[i]; if (t < 0) continue;
      for (const j of [i - 1, i + 1, i - w, i + w]) if (!m[j]) { vec[t]++; const id = cc.lab[j]; if (id < 0 || !semillas[id]) continue; if (quien[t] < 0) quien[t] = id; if (quien[t] === id) igual[t]++; }
    }
    const brilloT = new Float32Array(ct.tam.length), brilloC = new Float32Array(N), bT = new Float32Array(ct.tam.length), rT = new Float32Array(ct.tam.length), bC = new Float32Array(N), rC = new Float32Array(N);
    for (let i = 0; i < n; i++) { const t = ct.lab[i], id = cc.lab[i]; if (t >= 0) { brilloT[t] += L[i]; bT[t] += cb[i]; rT[t] += cr[i]; } else if (id >= 0) { brilloC[id] += L[i]; bC[id] += cb[i]; rC[id] += cr[i]; } }
    // el brillo o la nervadura de una hoja: mismo tono que la mancha, no es una letra encima
    const mismoTono = (t, id) => { const p = Math.hypot(bT[t], rT[t]), q = Math.hypot(bC[id], rC[id]); return vivo >= 40 && p > ct.tam[t] * 20 && (bT[t] * bC[id] + rT[t] * rC[id]) / (p * q) > 0.9; };
    const panel = new Uint8Array(N), pisa = new Uint16Array(N);
    for (let t = 0; t < ct.tam.length; t++) {
      const id = quien[t]; if (id < 0 || ct.tam[t] <= motaPx * 3 || Math.abs(brilloT[t] / ct.tam[t] - brilloC[id] / cc.tam[id]) < 35 || mismoTono(t, id)) continue; // casi del mismo tono: es parte de la mancha
      if (igual[t] > vec[t] * 0.8) panel[id] = 1; else if (inv && igual[t] > vec[t] * 0.15 && ++pisa[id] >= 2) panel[id] = 1;
    }
    const tope = new Float32Array(N), tono = new Float32Array(N), cuantos = new Uint32Array(N), propio = new Float32Array(N); let total = 0;
    for (let i = 0; i < n; i++) { const id = cc.lab[i]; if (id >= 0) { tono[id] += croma(i); propio[id] += Math.hypot(cb[i], cr[i]); cuantos[id]++; } }
    for (let id = 0; id < N; id++) {
      const s = semillas[id]; if (!s || cc.toca[id] || panel[id] || cc.tam[id] < motaPx * 3 || tono[id] < cuantos[id] * 40 || propio[id] < cuantos[id] * 30 || s[0] < cc.tam[id] * 0.15 || alPapel[id] < (alPapel[id] + aTinta[id]) * 0.25) continue;
      let ac = 0, t = 0; while (t < 398 && (ac += s[1 + t]) < s[0] / 2) t++;
      tope[id] = t; total++;
    }
    // un panel grande (letrero crema sobre fondo blanco) es el papel de lo que tiene encima: se busca otra vez sobre ese color
    let mayor = -1; if (!otro) for (let id = 0; id < N; id++) if (panel[id] && tono[id] < cuantos[id] * 40 && cc.tam[id] > papel * 0.25 && (mayor < 0 || cc.tam[id] > cc.tam[mayor])) mayor = id;
    let sobre = null;
    if (mayor >= 0) {
      let b = 0, c = 0; for (let i = 0; i < n; i++) if (cc.lab[i] === mayor) { b += cb[i]; c += cr[i]; }
      const k = cc.tam[mayor]; sobre = coloresClaros(d, L, m, w, h, inv, motaPx, [brilloC[mayor] / k, b / k, c / k]);
    }
    if (!total) return sobre && sobre.n ? { ...sobre, limpio } : nada;
    const campo = sobre && sobre.n ? sobre.campo : new Float32Array(n).fill(-1); if (sobre) total += sobre.n;
    for (let i = 0; i < n; i++) { const id = cc.lab[i]; if (id >= 0 && tope[id]) { const v = Math.min(1, D(i) / tope[id]); campo[i] = v; if (v >= 0.5) m[i] = 1; } }
    return { n: total, campo, limpio };
  }
  // Tinta a medio tono: qué parte es y qué ancho tiene alrededor de la tinta firme (px). En un dibujo limpio es solo el borde.
  function difuso(L, w, h, inv, u, fr) {
    const n = w * h, H = new Uint32Array(256), es = (i, t) => (inv ? L[i] >= t : L[i] < t); let tinta = 0;
    for (let i = 0; i < n; i++) if (es(i, u)) { tinta++; H[Math.min(255, L[i] | 0)]++; }
    let pico = inv ? 255 : 0, ac = 0; for (; pico >= 0 && pico <= 255; pico += inv ? -1 : 1) { ac += H[pico]; if (ac > tinta * 0.1) break; }
    const t = u + (pico - u) * fr; let suave = 0, per = 0;
    for (let i = w; i < n - w; i++) { if (es(i, t)) { if (!es(i - 1, t) || !es(i + 1, t) || !es(i - w, t) || !es(i + w, t)) per++; } else if (es(i, u)) suave++; }
    return { ancho: suave / Math.max(1, per), parte: suave / Math.max(1, tinta), pico };
  }
  // Borde borroso: donde el dibujo pasa a fondo de a poco (brillo de un metal, sombra, degradado) el vector adivina el contorno.
  // Se compara con el borde nítido de la misma imagen. Devuelve la parte del contorno que es dudosa y los lugares, para marcarlos.
  function bordeDudoso(L, m, w, h) {
    const P = [], n = 24, cel = Math.max(w, h) / n, C = new Map();
    for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) {
      const i = y * w + x; if (!m[i] || (m[i - 1] && m[i + 1] && m[i - w] && m[i + w])) continue;
      P.push([i, Math.hypot(L[i + 3] - L[i - 3], L[i + 3 * w] - L[i - 3 * w])]);
    }
    if (P.length < 50) return { parte: 0, zonas: [] };
    const G = Float32Array.from(P, (p) => p[1]).sort(), nitido = G[Math.floor(P.length * 0.8)]; let flojo = 0;
    for (const [i, g] of P) {
      const q = ((((i / w) | 0) / cel) | 0) * 100 + (((i % w) / cel) | 0), c = C.get(q) || [0, 0]; c[0]++;
      if (g < nitido * 0.3) { flojo++; c[1]++; } C.set(q, c);
    }
    const zonas = [...C].filter(([, c]) => c[1] > cel * 0.5 && c[1] > c[0] * 0.3).map(([q]) => [((q % 100) + 0.5) * cel / w, (((q / 100) | 0) + 0.5) * cel / h]);
    return { parte: flojo / P.length, zonas };
  }
  const mediosTonos = (q) => q.ancho > 8 && q.parte > 0.33;
  function enElBorde(L, w, h, inv, u) {
    let b = 0; const es = (i) => (L[i] < u) !== inv;
    for (let x = 0; x < w; x++) b += es(x) + es((h - 1) * w + x);
    for (let y = 0; y < h; y++) b += es(y * w) + es(y * w + w - 1);
    return b / (2 * (w + h));
  }
  // ¿Es la foto de un lugar o de un producto y no un dibujo limpio? Entonces los metros incluyen fondo, sombras y objetos
  // y no sirven para cotizar: hay que limpiar la imagen antes. (Reglas medidas con 93 trabajos ya entregados.)
  function esFoto(bn, v) {
    const f = v.formas.length;
    return (bn.borde >= 0.1 && bn.limpio < 0.9) || bn.limpio < 0.35 || (f > 150 && bn.limpio < 0.7) || (bn.medios && (bn.limpio < 0.75 || (f > 60 && bn.limpio < 0.85)));
  }
  // op: { colores (false = solo por brillo), tenues (false = no buscar partes tenues), umbral (0-255 o null = automático), invertir, rellenar (todo en negro: silueta), motasMM, anchoMM }
  async function blancoNegro(src, op = {}) {
    const k = Math.min(1, MAX_TRABAJO / Math.max(src.width, src.height));
    const w = Math.round(src.width * k), h = Math.round(src.height * k);
    const c = lienzo(w, h), g = ctx(c); g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, n = w * h;
    const claridad = (deColor) => {
      const a = new Float32Array(n);
      for (let i = 0; i < n; i++) { const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2]; a[i] = deColor ? Math.max(R, G, B) : 0.299 * R + 0.587 * G + 0.114 * B; }
      return gauss(a, w, h, 1);
    };
    let L = claridad(false);
    const partir = () => {
      const hist = new Uint32Array(256); for (let i = 0; i < n; i++) hist[Math.min(255, L[i] | 0)]++;
      return op.umbral == null ? otsu(hist, n) : op.umbral;
    };
    let u = partir();
    // ¿fondo oscuro? (el borde de la imagen es mayormente "tinta") → invertir solo
    let oscuros = 0, tot = 0;
    for (let x = 0; x < w; x++) { tot += 2; if (L[x] < u) oscuros++; if (L[(h - 1) * w + x] < u) oscuros++; }
    for (let y = 0; y < h; y++) { tot += 2; if (L[y * w] < u) oscuros++; if (L[y * w + w - 1] < u) oscuros++; }
    const fondoOscuro = oscuros / tot > 0.6, inv = op.invertir == null ? fondoOscuro : !!op.invertir;
    // Resplandor de un letrero encendido: la mitad de abajo del brillo es luz sobre el fondo, no pieza. Se corta más arriba.
    let borde; const sinResplandor = () => {
      borde = enElBorde(L, w, h, inv, u);
      const luz = difuso(L, w, h, inv, u, 0.25);
      if (op.umbral != null || !inv || borde >= 0.05 || luz.ancho <= 3.5 || luz.parte <= 0.2) return false;
      u = Math.round(u + (luz.pico - u) * 0.5); return true;
    };
    if (!sinResplandor() && op.umbral == null && op.colores !== false && inv && fondoOscuro) {
      // Fondo negro parejo: un rojo o un azul vivos «pesan» poco en brillo y se perdían; ahí manda el color más fuerte del punto.
      const M = claridad(true); let negro = 0;
      for (let x = 0; x < w; x++) negro += (M[x] < 45) + (M[(h - 1) * w + x] < 45);
      for (let y = 0; y < h; y++) negro += (M[y * w] < 45) + (M[y * w + w - 1] < 45);
      if (negro / (2 * (w + h)) > 0.9) {
        const antes = [L, u, borde], foto = mediosTonos(difuso(L, w, h, inv, u, 0.5)); L = M; u = partir();
        if (sinResplandor() && foto) [L, u, borde] = antes; // brillos y reflejos de una foto: el color engaña, queda el brillo
      }
    }
    const m = new Uint8Array(n), crudo = new Uint8Array(n), medio = difuso(L, w, h, inv, u, 0.5);
    for (let i = 0; i < n; i++) crudo[i] = m[i] = (L[i] < u) !== inv ? 1 : 0;
    await espera();
    // limpiar motas de tinta y huecos chicos (polvo, ruido, compresión)
    const mmPx = op.anchoMM > 0 ? op.anchoMM / w : null;
    const motaPx = Math.max(4, mmPx ? Math.round(((op.motasMM ?? 0.8) / mmPx) ** 2) : Math.round(n * 0.00002));
    // con el umbral puesto a mano manda la persona
    const ten = op.tenues === false || op.umbral != null ? { n: 0 } : partesTenues(L, m, w, h, inv, motaPx);
    const col = op.colores === false || op.umbral != null ? { n: 0, limpio: 1 } : coloresClaros(d, L, m, w, h, inv, motaPx);
    const fin = op.umbral != null ? { n: 0 } : trazosFinos(L, m, w, h, inv, u);
    let cc = componentes(m, w, h, 1);
    // raya fina pegada al borde de la imagen: es el recorte de la captura, no parte del dibujo
    const raya = new Uint8Array(cc.tam.length), caja = cc.tam.map(() => [w, h, 0, 0]);
    for (let i = 0; i < n; i++) { const id = cc.lab[i]; if (id < 0 || !cc.toca[id]) continue; const x = i % w, y = (i / w) | 0, c = caja[id]; if (x < c[0]) c[0] = x; if (y < c[1]) c[1] = y; if (x > c[2]) c[2] = x; if (y > c[3]) c[3] = y; }
    caja.forEach((c, id) => { const an = c[2] - c[0] + 1, al = c[3] - c[1] + 1, fino = Math.max(w, h) * 0.01; if (cc.toca[id] && ((an <= fino && al > h * 0.5) || (al <= fino && an > w * 0.5))) raya[id] = 1; });
    for (let i = 0; i < n; i++) if (m[i] && (cc.tam[cc.lab[i]] < motaPx || raya[cc.lab[i]])) m[i] = 0;
    cc = componentes(m, w, h, 0);
    for (let i = 0; i < n; i++) if (!m[i] && !cc.toca[cc.lab[i]] && (op.rellenar || cc.tam[cc.lab[i]] < motaPx)) m[i] = 1;
    // campo continuo para trazar el borde con precisión subpíxel (usa el antialias de la imagen);
    // donde la limpieza cambió algo, manda la máscara limpia
    const campo = new Float32Array(n), sx = 1 / 48;
    for (let i = 0; i < n; i++) {
      if (ten.n && ten.zona[i]) { const v = ten.zona[i] === 2 ? 1 : ten.dif[i] / Math.max(1, ten.alto[i]); campo[i] = v < 0 ? 0 : v > 1 ? 1 : v; continue; }
      if (col.n && col.campo[i] >= 0) { campo[i] = m[i] === (col.campo[i] >= 0.5 ? 1 : 0) ? col.campo[i] : m[i]; continue; }
      if (fin.n && fin.campo[i] >= 0) { campo[i] = m[i] === (fin.campo[i] >= 0.5 ? 1 : 0) ? fin.campo[i] : m[i]; continue; }
      if (m[i] !== crudo[i]) { campo[i] = m[i]; continue; }
      const v = 0.5 + (inv ? L[i] - u : u - L[i]) * sx;
      campo[i] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
    const dudoso = bordeDudoso(L, m, w, h);
    return { m, campo, w, h, dudoso: dudoso.parte, zonas: dudoso.zonas, umbral: u, tenues: ten.n, finos: fin.n, colores: col.n, limpio: col.limpio, borde, medios: mediosTonos(medio), invertida: inv, fondoOscuro, escala: src.width / w };
  }
  function vistaMascara(bn) {
    const c = lienzo(bn.w, bn.h), g = ctx(c), id = g.createImageData(bn.w, bn.h), d = id.data;
    for (let i = 0; i < bn.w * bn.h; i++) { const v = bn.m[i] ? 17 : 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
    g.putImageData(id, 0, 0); return c;
  }

  /* ---------- contornos subpíxel (marching squares) ---------- */
  function contornos(bn, suave) {
    const { w, h } = bn, W = w + 2, H = h + 2;
    let f = new Float32Array(W * H);
    const src = bn.campo || bn.m;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f[(y + 1) * W + x + 1] = src[y * w + x];
    // suavizado del borde: quita escalones de píxel antes de trazar (el vector no sigue píxeles).
    // Es leve a propósito: un desenfoque fuerte cerraría las separaciones finas entre piezas.
    const pasadas = Math.max(0, Math.min(3, Math.round(suave)));
    for (let i = 0; i < pasadas; i++) f = cajaBlur(f, W, H, 1);
    for (let x = 0; x < W; x++) { f[x] = 0; f[(H - 1) * W + x] = 0; }
    for (let y = 0; y < H; y++) { f[y * W] = 0; f[y * W + W - 1] = 0; }
    const iso = 0.5, pts = new Map(), seg = [];
    const idH = (x, y) => 2 * (y * W + x), idV = (x, y) => 2 * (y * W + x) + 1;
    const punto = (id, x, y, a, b, vert) => {
      if (!pts.has(id)) { const t = (iso - a) / (b - a); pts.set(id, vert ? [x - 1, y + t - 1] : [x + t - 1, y - 1]); }
      return id;
    };
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
      const a = f[y * W + x], b = f[y * W + x + 1], c = f[(y + 1) * W + x + 1], d = f[(y + 1) * W + x];
      const caso = (a > iso ? 8 : 0) | (b > iso ? 4 : 0) | (c > iso ? 2 : 0) | (d > iso ? 1 : 0);
      if (caso === 0 || caso === 15) continue;
      const T = () => punto(idH(x, y), x, y, a, b, false), R = () => punto(idV(x + 1, y), x + 1, y, b, c, true);
      const Bo = () => punto(idH(x, y + 1), x, y + 1, d, c, false), Le = () => punto(idV(x, y), x, y, a, d, true);
      const centro = (a + b + c + d) / 4 > iso;
      switch (caso) {
        case 1: case 14: seg.push([Le(), Bo()]); break;
        case 2: case 13: seg.push([Bo(), R()]); break;
        case 3: case 12: seg.push([Le(), R()]); break;
        case 4: case 11: seg.push([T(), R()]); break;
        case 6: case 9: seg.push([T(), Bo()]); break;
        case 7: case 8: seg.push([Le(), T()]); break;
        case 5: if (centro) { seg.push([Le(), T()]); seg.push([Bo(), R()]); } else { seg.push([T(), R()]); seg.push([Le(), Bo()]); } break;
        case 10: if (centro) { seg.push([T(), R()]); seg.push([Le(), Bo()]); } else { seg.push([Le(), T()]); seg.push([Bo(), R()]); } break;
      }
    }
    // unir segmentos en lazos cerrados
    const ady = new Map();
    seg.forEach(([p, q], i) => { for (const e of [p, q]) { const l = ady.get(e); if (l) l.push(i); else ady.set(e, [i]); } });
    const usado = new Uint8Array(seg.length), lazos = [];
    for (let i = 0; i < seg.length; i++) {
      if (usado[i]) continue;
      usado[i] = 1; const inicio = seg[i][0]; let act = seg[i][1]; const lazo = [pts.get(inicio)];
      while (act !== inicio) {
        lazo.push(pts.get(act));
        const sig = (ady.get(act) || []).find((j) => !usado[j]);
        if (sig == null) break;
        usado[sig] = 1; act = seg[sig][0] === act ? seg[sig][1] : seg[sig][0];
      }
      if (lazo.length >= 6) lazos.push(lazo);
    }
    return lazos;
  }

  /* ---------- geometría ---------- */
  const areaPoli = (p) => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return s / 2; };
  const dentro = (pt, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { if ((p[i][1] > pt[1]) !== (p[j][1] > pt[1]) && pt[0] < ((p[j][0] - p[i][0]) * (pt[1] - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; } return c; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], suma = (a, b) => [a[0] + b[0], a[1] + b[1]], por = (a, s) => [a[0] * s, a[1] * s];
  const punto2 = (a, b) => a[0] * b[0] + a[1] * b[1], largo = (a) => Math.hypot(a[0], a[1]);
  const unit = (a) => { const l = largo(a) || 1; return [a[0] / l, a[1] / l]; };

  /* ---------- ajuste de curvas (Schneider) ---------- */
  const bez = (c, t) => { const s = 1 - t; return [s * s * s * c[0][0] + 3 * s * s * t * c[1][0] + 3 * s * t * t * c[2][0] + t * t * t * c[3][0], s * s * s * c[0][1] + 3 * s * s * t * c[1][1] + 3 * s * t * t * c[2][1] + t * t * t * c[3][1]]; };
  const bezD1 = (c, t) => { const s = 1 - t; return [3 * (s * s * (c[1][0] - c[0][0]) + 2 * s * t * (c[2][0] - c[1][0]) + t * t * (c[3][0] - c[2][0])), 3 * (s * s * (c[1][1] - c[0][1]) + 2 * s * t * (c[2][1] - c[1][1]) + t * t * (c[3][1] - c[2][1]))]; };
  const bezD2 = (c, t) => [6 * ((1 - t) * (c[2][0] - 2 * c[1][0] + c[0][0]) + t * (c[3][0] - 2 * c[2][0] + c[1][0])), 6 * ((1 - t) * (c[2][1] - 2 * c[1][1] + c[0][1]) + t * (c[3][1] - 2 * c[2][1] + c[1][1]))];
  function generar(p, u, t1, t2) {
    const a = u.map((t) => [por(t1, 3 * t * (1 - t) ** 2), por(t2, 3 * t * t * (1 - t))]);
    let C00 = 0, C01 = 0, C11 = 0, X0 = 0, X1 = 0; const f = p[0], l = p[p.length - 1];
    u.forEach((t, i) => {
      C00 += punto2(a[i][0], a[i][0]); C01 += punto2(a[i][0], a[i][1]); C11 += punto2(a[i][1], a[i][1]);
      const s = 1 - t, tmp = sub(p[i], suma(por(f, s * s * s + 3 * s * s * t), por(l, 3 * s * t * t + t * t * t)));
      X0 += punto2(a[i][0], tmp); X1 += punto2(a[i][1], tmp);
    });
    const det = C00 * C11 - C01 * C01;
    let al = det ? (X0 * C11 - X1 * C01) / det : 0, ar = det ? (C00 * X1 - C01 * X0) / det : 0;
    const dist = largo(sub(l, f)), eps = 1e-6 * dist;
    if (al < eps || ar < eps) al = ar = dist / 3;
    // con pocos puntos el cálculo puede mandar la curva muy lejos (una espina): nunca más allá de lo que mide el tramo
    let arco = 0; for (let i = 1; i < p.length; i++) arco += largo(sub(p[i], p[i - 1]));
    if (al > arco || ar > arco) { al = Math.min(al, arco / 3); ar = Math.min(ar, arco / 3); }
    return [f, suma(f, por(t1, al)), suma(l, por(t2, ar)), l];
  }
  function reparam(c, p, u) {
    return u.map((t, i) => { const d = sub(bez(c, t), p[i]), d1 = bezD1(c, t), d2 = bezD2(c, t), den = punto2(d1, d1) + punto2(d, d2); const n = den ? t - punto2(d, d1) / den : t; return Math.min(1, Math.max(0, n)); });
  }
  function errorMax(c, p, u) {
    let max = 0, idx = (p.length / 2) | 0;
    for (let i = 1; i < p.length - 1; i++) { const d = sub(bez(c, u[i]), p[i]), e = punto2(d, d); if (e >= max) { max = e; idx = i; } }
    return [max, idx];
  }
  function ajustar(p, t1, t2, err, out, prof = 0) {
    if (p.length === 2) { const d = largo(sub(p[1], p[0])) / 3; out.push([p[0], suma(p[0], por(t1, d)), suma(p[1], por(t2, d)), p[1]]); return; }
    let u = [0]; for (let i = 1; i < p.length; i++) u.push(u[i - 1] + largo(sub(p[i], p[i - 1])));
    const tot = u[u.length - 1] || 1; u = u.map((v) => v / tot);
    let c = generar(p, u, t1, t2), [e, sp] = errorMax(c, p, u);
    if (e < err) { out.push(c); return; }
    if (e < err * 16) for (let it = 0; it < 12; it++) { u = reparam(c, p, u); c = generar(p, u, t1, t2); [e, sp] = errorMax(c, p, u); if (e < err) { out.push(c); return; } }
    if (prof > 40 || p.length < 4) { out.push(c); return; }
    const tc = unit(sub(p[sp - 1], p[sp + 1]));
    ajustar(p.slice(0, sp + 1), t1, tc, err, out, prof + 1);
    ajustar(p.slice(sp), por(tc, -1), t2, err, out, prof + 1);
  }

  /* ---------- de lazo de puntos a trazado limpio ---------- */
  // Remuestrea el lazo a paso fijo (px) para que el ajuste sea parejo.
  function remuestrear(lazo, paso) {
    const out = [lazo[0]]; let resto = 0;
    for (let i = 1; i <= lazo.length; i++) {
      const a = lazo[i - 1], b = lazo[i % lazo.length], l = largo(sub(b, a)); if (!l) continue;
      let t = paso - resto;
      while (t <= l) { out.push(suma(a, por(sub(b, a), t / l))); t += paso; }
      resto = l - (t - paso);
    }
    if (out.length > 3 && largo(sub(out[out.length - 1], out[0])) < paso * 0.5) out.pop();
    return out;
  }
  // Esquinas: giro fuerte medido a ±k puntos, y máximo local.
  function esquinas(p, k, angMin) {
    const n = p.length, giro = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = unit(sub(p[i], p[(i - k + n) % n])), b = unit(sub(p[(i + k) % n], p[i]));
      giro[i] = Math.acos(Math.max(-1, Math.min(1, punto2(a, b))));
    }
    const res = [];
    for (let i = 0; i < n; i++) {
      if (giro[i] < angMin) continue;
      let max = true; for (let j = -k; j <= k; j++) if (j && giro[(i + j + n) % n] > giro[i]) { max = false; break; }
      if (max && (!res.length || i - res[res.length - 1] > k)) res.push(i);
    }
    if (res.length > 1 && res[0] + n - res[res.length - 1] <= k) res.pop();
    return res;
  }
  // Devuelve lista de segmentos: { l: [p0, p1] } recta o { c: [p0, c1, c2, p3] } curva.
  // Una pieza angosta (la «i» de un texto chico) mide menos que la ventana de esquinas y sus dos lados se juntarían en
  // una línea sin cuerpo. Se controla cada trazado: si perdió o ganó área, se repite con más detalle.
  function trazar(lazo, op) {
    const real = Math.abs(areaPoli(lazo)); let per = 0;
    for (let i = 0; i < lazo.length; i++) per += largo(sub(lazo[(i + 1) % lazo.length], lazo[i]));
    const grosor = 2 * real / (per || 1), base = op.ventana || 6; let mejor = null, dif = Infinity;
    for (const k of new Set([base, Math.max(2, Math.min(base, Math.round(grosor))), 3, 2])) {
      if (k > base) continue;
      const segs = trazarCon(lazo, { ...op, ventana: k }); if (!segs) continue;
      const pol = []; for (const s of segs) { if (s.l) pol.push(s.l[0]); else for (let i = 0; i < 8; i++) pol.push(bez(s.c, i / 8)); }
      const e = Math.abs(Math.abs(areaPoli(pol)) - real);
      if (e < dif) { dif = e; mejor = segs; }
      if (e <= Math.max(real * 0.06, 1.5)) break;
    }
    return dif <= Math.max(real * 0.2, 4) || !mejor ? mejor : lazoCurvo(lazo);
  }
  // último recurso: el contorno medido, sin buscar esquinas ni rectas
  function lazoCurvo(lazo) {
    const p = remuestrear(lazo, 1.5), s = []; for (let i = 0; i < p.length; i++) s.push({ l: [p[i], p[(i + 1) % p.length]] });
    return s;
  }
  function trazarCon(lazo, op) {
    const paso = 1;
    const p = remuestrear(lazo, paso);
    if (p.length < 8 || p.length <= (op.ventana || 6)) return null;
    // ventana de esquina proporcional a la imagen: una esquina algo redondeada por la mala resolución
    // sigue siendo esquina; un redondeo de diseño (radio grande) no lo es
    const k = op.ventana || 6, esq = esquinas(p, k, (op.anguloEsquina ?? 55) * Math.PI / 180);
    const n = p.length, err = (op.tolerancia ?? 0.6) ** 2, tolRecta = op.tolRecta ?? 0.55;
    const tramos = [];
    if (!esq.length) {
      // curva cerrada sin esquinas (círculo, O): se corta en un punto y se ajusta con tangente continua
      const tc = unit(sub(p[1], p[n - 1]));
      tramos.push({ pts: [...p, p[0]], t1: tc, t2: por(tc, -1) });
    } else {
      for (let e = 0; e < esq.length; e++) {
        const i0 = esq[e], i1 = esq[(e + 1) % esq.length], pts = [];
        for (let i = i0; ; i = (i + 1) % n) { pts.push(p[i]); if (i === i1 && pts.length > 1) break; if (pts.length > n + 1) break; }
        tramos.push({ pts });
      }
    }
    const segs = [];
    for (const tr of tramos) {
      const q = tr.pts, a = q[0], b = q[q.length - 1], ab = sub(b, a), lab = largo(ab);
      // ¿recta? distancia máxima a la cuerda
      let dmax = 0;
      const centro = q.length > 3 * k ? q.slice(k, -k) : q, rf = ajusteRecta(centro);
      if (lab > 2 * k) for (const pt of centro) { const d = Math.abs(rf.d[0] * (pt[1] - rf.p[1]) - rf.d[1] * (pt[0] - rf.p[0])); if (d > dmax) dmax = d; }
      if (lab > 2 * k && dmax <= tolRecta + lab * 0.0015) {
        // extremos proyectados sobre la recta ajustada
        const pr = (pt) => { const t = punto2(sub(pt, rf.p), rf.d); return suma(rf.p, por(rf.d, t)); };
        segs.push({ l: [pr(a), pr(b)], recta: rf }); continue;
      }
      const m = Math.min(4, q.length - 1);
      const t1 = tr.t1 || unit(sub(q[m], a)), t2 = tr.t2 || unit(sub(q[q.length - 1 - m], b));
      const out = []; ajustar(q, t1, t2, err, out);
      for (const c of out) segs.push({ c });
    }
    // esquinas filosas: dos rectas seguidas se cortan en su punto de cruce exacto
    for (let i = 0; i < segs.length && segs.length > 1; i++) {
      const A = segs[i], B = segs[(i + 1) % segs.length];
      if (!A.recta || !B.recta) continue;
      const x = cruce(A.recta, B.recta), viejo = A.l[1];
      if (x && largo(sub(x, viejo)) < (op.punta || 4) * (op.ventana || 6)) { A.l[1] = x; B.l[0] = x; }
    }
    // continuidad: cada tramo empieza donde termina el anterior
    for (let i = 0; i < segs.length; i++) {
      const A = segs[i], B = segs[(i + 1) % segs.length];
      const fa = A.l ? A.l[1] : A.c[3], ib = B.l ? B.l[0] : B.c[0], d = sub(fa, ib);
      if (!d[0] && !d[1]) continue;
      if (A.l && !B.l) { B.c[0] = fa; B.c[1] = suma(B.c[1], d); }
      else if (!A.l && B.l) { A.c[3] = ib; A.c[2] = suma(A.c[2], por(d, -1)); }
      else { const m = por(suma(fa, ib), 0.5); if (A.l) A.l[1] = m; else A.c[3] = m; if (B.l) B.l[0] = m; else B.c[0] = m; }
    }
    // rectas casi horizontales o verticales (menos de 0,6°) quedan exactas
    for (const s of segs) if (s.l) {
      const d = sub(s.l[1], s.l[0]), ang = Math.abs(Math.atan2(d[1], d[0])) % (Math.PI / 2);
      if (Math.min(ang, Math.PI / 2 - ang) < 0.0105) s.horizVert = Math.abs(d[0]) > Math.abs(d[1]) ? "h" : "v";
    }
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i]; if (!s.horizVert) continue;
      const prev = segs[(i - 1 + segs.length) % segs.length], next = segs[(i + 1) % segs.length];
      if (s.horizVert === "h") { const y = (s.l[0][1] + s.l[1][1]) / 2; s.l[0] = [s.l[0][0], y]; s.l[1] = [s.l[1][0], y]; }
      else { const x = (s.l[0][0] + s.l[1][0]) / 2; s.l[0] = [x, s.l[0][1]]; s.l[1] = [x, s.l[1][1]]; }
      if (prev.l) prev.l[1] = s.l[0]; else prev.c[3] = s.l[0];
      if (next.l) next.l[0] = s.l[1]; else next.c[0] = s.l[1];
    }
    return segs;
  }
  // recta por mínimos cuadrados (punto medio y dirección), sin los extremos redondeados
  function ajusteRecta(q) {
    const r = q;
    let mx = 0, my = 0; for (const [x, y] of r) { mx += x; my += y; } mx /= r.length; my /= r.length;
    let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of r) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    return { p: [mx, my], d: [Math.cos(ang), Math.sin(ang)] };
  }
  function cruce(a, b) {
    const den = a.d[0] * b.d[1] - a.d[1] * b.d[0]; if (Math.abs(den) < 0.17) return null; // casi paralelas (< 10°)
    const t = ((b.p[0] - a.p[0]) * b.d[1] - (b.p[1] - a.p[1]) * b.d[0]) / den;
    return [a.p[0] + a.d[0] * t, a.p[1] + a.d[1] * t];
  }

  /* ---------- vectorizar y medir ---------- */
  // bn: resultado de blancoNegro. op: { anchoMM (obligatorio), suave (px), tolerancia, anguloEsquina, intervaloMM, sobrecarreraMM }
  // Letras chicas de un letrero (menos de 70 px de alto en la foto): seguir su borde las deforma. Se comparan con letras de verdad
  // (letras.json, fuentes libres) y, si TODO el renglón coincide con una, se ponen con su forma exacta y en su sitio.
  // Las letras grandes sí muestran su forma: solo se cambian cuando la fuente calza encima de cada una.
  let abecedario = null;
  const ALTO_CHICA = 70, CELDA = 40, DENTRO = 32;
  const REDONDAS = ["Nunito", "Quicksand", "Comfortaa"]; // en una foto borrosa toda punta parece redonda
  async function traerLetras() { abecedario ??= fetch(Imagen.letras).then((x) => (x.ok ? x.json() : null)).catch(() => null); const f = await abecedario; if (!f) abecedario = null; return f; }
  function normal(v) { let a = 0, b = 0; for (const x of v) a += x; a /= v.length; for (let i = 0; i < v.length; i++) { v[i] -= a; b += v[i] * v[i]; } b = Math.sqrt(b) || 1; for (let i = 0; i < v.length; i++) v[i] /= b; return v; }
  const parecido = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  // cada letra de la fuente, estirada a la misma celda y con la borrosidad de la foto
  function moldes(F, borroso) {
    const cs = Object.keys(F.g), c = lienzo(CELDA * 10, CELDA * Math.ceil(cs.length / 10)), g = ctx(c), k = (CELDA - DENTRO) / 2; g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#fff";
    cs.forEach((q, i) => { const [x0, y0, x1, y1, d] = F.g[q], sx = DENTRO / (x1 - x0), sy = DENTRO / (y1 - y0); g.setTransform(sx, 0, 0, -sy, (i % 10) * CELDA + k - x0 * sx, ((i / 10) | 0) * CELDA + k + y1 * sy); g.fill(new Path2D(d)); });
    g.setTransform(1, 0, 0, 1, 0, 0); const D = g.getImageData(0, 0, c.width, c.height).data, nucleo = (s) => { const r = Math.min(12, Math.ceil(s * 2.5)), z = []; let t = 0; for (let i = -r; i <= r; i++) { const e = Math.exp(-(i * i) / (2 * s * s)); z.push(e); t += e; } return [r, z.map((x) => x / t)]; };
    return cs.map((q, i) => {
      const [x0, y0, x1, y1] = F.g[q], forma = (x1 - x0) / (y1 - y0), [ry, ny] = nucleo(Math.max(0.4, borroso * DENTRO)), [rx, nx] = nucleo(Math.max(0.4, Math.min(5, (borroso * DENTRO) / forma))), X = (i % 10) * CELDA, Y = ((i / 10) | 0) * CELDA, a = new Float32Array(CELDA * CELDA), v = new Float32Array(CELDA * CELDA);
      for (let y = 0; y < CELDA; y++) for (let x = 0; x < CELDA; x++) { let t = 0; for (let j = -rx; j <= rx; j++) if (x + j >= 0 && x + j < CELDA) t += nx[j + rx] * D[((Y + y) * c.width + X + x + j) * 4]; a[y * CELDA + x] = t; }
      for (let y = 0; y < CELDA; y++) for (let x = 0; x < CELDA; x++) { let t = 0; for (let j = -ry; j <= ry; j++) if (y + j >= 0 && y + j < CELDA) t += ny[j + ry] * a[(y + j) * CELDA + x]; v[y * CELDA + x] = t; }
      return { q, forma, v: normal(v) };
    });
  }
  // trazo de la fuente (M L Q C Z) a tramos exactos
  function tramos(d, pos) {
    const lazos = []; let segs = [], a = null, ini = null;
    for (const [, o, z] of d.matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
      const v = z.trim() ? z.trim().split(/\s+/).map(Number) : [], p = []; for (let i = 0; i < v.length; i += 2) p.push(pos(v[i], v[i + 1]));
      if (o === "M") { segs = []; a = ini = p[0]; continue; }
      if (o === "L") { if (largo(sub(p[0], a)) > 1e-6) segs.push({ l: [a, p[0]] }); a = p[0]; }
      else if (o === "Q") { segs.push({ c: [a, suma(a, por(sub(p[0], a), 2 / 3)), suma(p[1], por(sub(p[0], p[1]), 2 / 3)), p[1]] }); a = p[1]; }
      else if (o === "C") { segs.push({ c: [a, ...p] }); a = p[2]; }
      else { if (largo(sub(ini, a)) > 1e-6) segs.push({ l: [a, ini] }); if (segs.length) lazos.push(segs); }
    }
    return lazos;
  }
  async function reconocerLetras(det, w, h, esc) {
    const { L, claro, m0 } = det, signo = claro ? 1 : -1, F = componentes(m0, w, h, 1), K = F.tam.map((t, i) => ({ i, t, x0: w, y0: h, x1: 0, y1: 0, px: [] }));
    for (let i = 0; i < w * h; i++) if (m0[i]) { const q = K[F.lab[i]], x = i % w, y = (i / w) | 0; if (!q.px.length) q.px.push(i); if (x < q.x0) q.x0 = x; if (y < q.y0) q.y0 = y; if (x > q.x1) q.x1 = x; if (y > q.y1) q.y1 = y; }
    let P = K.filter((q) => q.t > 8 && q.t < w * h * 0.1).map((q) => ({ ...q, ids: [q.i], alto: q.y1 - q.y0 + 1 })).sort((a, b) => b.t - a.t);
    // la tilde y el punto van con su letra
    const letras = []; for (const q of P) { const base = letras.find((b) => q.t < b.t * 0.3 && Math.min(q.x1, b.x1) - Math.max(q.x0, b.x0) > (q.x1 - q.x0) * 0.6 && b.y0 - q.y1 > -b.alto * 0.1 && b.y0 - q.y1 < b.alto * 0.35); if (base) { base.y0 = Math.min(base.y0, q.y0); base.x0 = Math.min(base.x0, q.x0); base.x1 = Math.max(base.x1, q.x1); base.ids.push(q.i); base.px.push(...q.px); base.alto = base.y1 - base.y0 + 1; } else letras.push(q); }
    P = letras.filter((q) => q.alto * esc > 11 && q.x1 - q.x0 < q.alto * 2.2).sort((a, b) => a.x0 - b.x0);
    const filas = []; for (const q of P) { const f = filas.find((r) => { const u = r[r.length - 1], c = Math.min(u.y1, q.y1) - Math.max(u.y0, q.y0); return c > Math.min(u.alto, q.alto) * 0.6 && q.alto < u.alto * 2 && u.alto < q.alto * 2 && q.x0 - u.x1 < Math.max(u.alto, q.alto) * 3.5; }); if (f) f.push(q); else filas.push([q]); }
    const buenas = filas.filter((f) => f.length >= 4); if (!buenas.length) return []; const fuentes = await traerLetras(); if (!fuentes) return [];
    const res = [], renglones = [], mediana = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
    // una letra fina que la foto partió en dos (la M, la N): sus pedazos casi se tocan. Se prueba el renglón con ellos unidos y sin unir
    const unir = (f) => {
      const alto = mediana(f.map((q) => q.alto)), sep = f.slice(1).map((q, i) => q.x0 - f[i].x1), lim = Math.min(alto * 0.14, mediana(sep) * 0.4), z = [f[0]];
      f.slice(1).forEach((q, i) => { const u = z[z.length - 1]; if (sep[i] < lim && Math.max(u.x1, q.x1) - u.x0 < alto * 1.7) { const y0 = Math.min(u.y0, q.y0), y1 = Math.max(u.y1, q.y1); z[z.length - 1] = { ...u, x1: Math.max(u.x1, q.x1), y0, y1, alto: y1 - y0 + 1, ids: [...u.ids, ...q.ids], px: [...u.px, ...q.px] }; } else z.push(q); });
      return z.length < f.length && z.length >= 4 ? z : null;
    };
    const variantes = buenas.flatMap((f) => { const u = unir(f); return u ? [{ f, de: f }, { f: u, de: f }] : [{ f, de: f }]; });
    for (const { f: fila, de } of variantes) {
      const alto = mediana(fila.map((q) => q.alto)), borde = Math.max(3, Math.round(alto * 0.2));
      for (const q of fila) { const muro = [], tinta = []; for (let y = Math.max(0, q.y0 - borde); y <= Math.min(h - 1, q.y1 + borde); y++) for (let x = Math.max(0, q.x0 - borde); x <= Math.min(w - 1, q.x1 + borde); x++) { const i = y * w + x; if (q.ids.includes(F.lab[i]) && m0[i]) tinta.push(signo * L[i]); else if (!m0[i]) muro.push(signo * L[i]); } muro.sort((a, b) => a - b); tinta.sort((a, b) => a - b); q.muro = muro[Math.floor(muro.length * 0.4)] ?? 0; q.tinta = tinta[Math.floor(tinta.length * 0.8)]; }
      const muestra = (q, dx, dy) => {
        const v = new Float32Array(CELDA * CELDA), k = (CELDA - DENTRO) / 2, W = q.x1 - q.x0 + 1 + dx, H = q.y1 - q.y0 + 1 + dy, X = q.x0 - 0.5 - dx / 2, Y = q.y0 - 0.5 - dy / 2, r = q.tinta - q.muro || 1;
        for (let y = 0; y < CELDA; y++) for (let x = 0; x < CELDA; x++) { const a = Math.min(w - 1.01, Math.max(0, X + ((x + 0.5 - k) / DENTRO) * W)), b = Math.min(h - 1.01, Math.max(0, Y + ((y + 0.5 - k) / DENTRO) * H)), i = a | 0, j = b | 0, u = a - i, t = b - j, z = j * w + i; const otra = F.lab[Math.round(b) * w + Math.round(a)]; v[y * CELDA + x] = otra >= 0 && !q.ids.includes(otra) ? 0 : Math.min(1.1, Math.max(0, (signo * ((L[z] * (1 - u) + L[z + 1] * u) * (1 - t) + (L[z + w] * (1 - u) + L[z + w + 1] * u) * t) - q.muro) / r)); }
        return { v: normal(v), W, H };
      };
      const borroso = 1.35 / (alto * esc), uno = fila.map((q) => muestra(q, -1, -1));
      const orden = []; for (const f of fuentes) { const M = moldes(f, borroso); let s = 0; for (const u of uno) { let b = 0; for (const z of M) { const e = Math.abs(Math.log(u.W / u.H / z.forma)); if (e < 0.3) b = Math.max(b, parecido(u.v, z.v) - e * 0.3); } s += b; } orden.push({ f, M, s: s / uno.length }); if (orden.length % 12 === 0) await espera(); }
      orden.sort((a, b) => b.s - a.s); const porFuente = new Map();
      for (const { f, M: M1 } of orden.slice(0, 10)) for (const [M, bl] of [[M1, 1], [moldes(f, borroso * 0.7), 0.7], [moldes(f, borroso * 1.4), 1.4]]) {
        // por letra, sus mejores candidatas; después una sola medida para todo el renglón decide entre «O» y «o»
        const C = fila.map((q) => { const V = []; for (const dx of [-3, -1, 1]) for (const dy of [-3, -1, 1]) V.push(muestra(q, dx, dy)); return M.map((z) => { let b = null; for (const u of V) { const p = parecido(u.v, z.v); if (!b || p > b.p) b = { p, W: u.W, H: u.H }; } return { ...b, q: z.q, g: f.g[z.q] }; }).filter((c) => Math.abs(Math.log((c.W / c.H) / ((c.g[2] - c.g[0]) / (c.g[3] - c.g[1])))) < 0.35).sort((a, b) => b.p - a.p).slice(0, 9); }); if (C.some((c) => !c.length)) continue;
        for (const base of C.flatMap((c) => c.slice(0, 2))) {
          const u = base.H / (base.g[3] - base.g[1]), a = C.map((c) => c.reduce((m, z) => { const n = z.p - 0.6 * Math.abs(Math.log(z.H / (u * (z.g[3] - z.g[1])))); return !m || n > m.n ? { ...z, n } : m; }, null)), P2 = a.map((z) => z.p).sort((x, y) => x - y), nota = a.reduce((t, z) => t + z.n, 0) / a.length;
          if (nota > (porFuente.get(f)?.nota ?? -1)) porFuente.set(f, { nota, media: P2.reduce((x, y) => x + y, 0) / P2.length, peor: P2[Math.floor(P2.length * 0.1)], a, f });
        }
      }
      if (porFuente.size) renglones.push({ de, fila, chica: alto * esc < ALTO_CHICA, op: [...porFuente.values()].map((o) => ({ ...o, nota: o.nota - (REDONDAS.includes(o.f.n) ? 0.006 : 0) })).sort((p, q) => q.nota - p.nota) });
    }
    for (let i = renglones.length - 1; i > 0; i--) if (renglones[i].de === renglones[i - 1].de) renglones.splice(renglones[i].op[0].nota > renglones[i - 1].op[0].nota ? i - 1 : i, 1);
    // un letrero suele usar la misma familia en todos sus renglones: ante un empate, gana esa
    const familia = {}; for (const n of new Set(renglones.flatMap((r) => r.op.map((o) => o.f.n)))) familia[n] = renglones.reduce((t, r) => t + Math.max(0.8, ...r.op.filter((o) => o.f.n === n).map((o) => o.nota)), 0); const deGrande = renglones.find((r) => !r.chica)?.op[0].f.n, sirve = deGrande && renglones.every((r) => !r.chica || r.op.some((o) => o.f.n === deGrande && o.nota > r.op[0].nota - 0.035)); // las letras grandes se ven mejor: mandan si a las chicas también les queda
    const comun = sirve ? deGrande : Object.keys(familia).sort((a, b) => familia[b] - familia[a])[0];
    // `segura`: familia ya confirmada en otro renglón del letrero. `tambien`: el renglón chico salió con ella y el grande la elige por su cuenta
    let segura = null, tambien = null;
    for (const { fila, chica, op } of renglones.sort((p, q) => q.chica - p.chica)) {
      const X = fila.map((q) => (q.x0 + q.x1) / 2), mx = X.reduce((p, q) => p + q, 0) / X.length, extra = (o) => o.nota + (renglones.length > 1 && o.f.n === comun ? 0.036 : 0);
      const poner = ({ a, f }, aj = []) => {
        // una medida para todo el renglón, y el apoyo de las letras sobre una recta
        const u = mediana(a.map((z) => z.H / (z.g[3] - z.g[1]))), ancha = mediana(a.map((z) => z.W / (z.g[2] - z.g[0]))), Y = fila.map((q, i) => (q.y0 + q.y1) / 2 + (u * (a[i].g[1] + a[i].g[3])) / 2), my = mediana(Y), pend = mediana(X.flatMap((x, i) => X.slice(i + 1).map((x2, j) => (Y[i + 1 + j] - Y[i]) / (x2 - x)))), corr = mediana(Y.map((y, i) => y - my - pend * (X[i] - mx))), tuerce = Math.abs(pend) < 0.002 ? 0 : pend;
        return fila.map((q, i) => { const g = a[i].g, cx = (g[0] + g[2]) / 2, cy = (g[1] + g[3]) / 2, [dx, es, sesgo] = aj[i] || [0, 1, 0], pos = (x, y) => { const px = X[i] + dx + (x - cx) * ancha * es + sesgo * (y - cy) * u; return [px, my + corr + tuerce * (px - mx) - y * u]; }; return { px: q.px, ids: q.ids, lazos: tramos(g[4], pos), fuente: f.n, letra: a[i].q, renglon: fila, calce: a.reduce((t, z) => t + z.p, 0) / a.length }; });
      };
      // cuánto calza cada letra puesta con la de la foto (1 = idénticas)
      const calce = (P) => P.map((t, i) => calza(t, i)), calza = (t, i) => {
        const q = fila[i], x0 = Math.max(0, q.x0 - 6), y0 = Math.max(0, q.y0 - 6), W = Math.min(w, q.x1 + 7) - x0, H = Math.min(h, q.y1 + 7) - y0, c = lienzo(W, H), g = ctx(c); g.fillStyle = "#000"; g.fillRect(0, 0, W, H); g.fillStyle = "#fff"; g.beginPath();
        for (const l of t.lazos) { l.forEach((s, j) => { const p = s.l || s.c; if (!j) g.moveTo(p[0][0] + 0.5 - x0, p[0][1] + 0.5 - y0); if (s.l) g.lineTo(p[1][0] + 0.5 - x0, p[1][1] + 0.5 - y0); else g.bezierCurveTo(...p.slice(1).flatMap((z) => [z[0] + 0.5 - x0, z[1] + 0.5 - y0])); }); g.closePath(); } g.fill();
        const D = g.getImageData(0, 0, W, H).data; let a = 0, b = 0; for (let j = 0; j < W * H; j++) { const k = (((j / W) | 0) + y0) * w + (j % W) + x0, u = D[j * 4] > 127, v = m0[k] && q.ids.includes(F.lab[k]); if (u && v) a++; if (u || v) b++; } return a / (b || 1);
      };
      // la foto nunca queda perfectamente de frente: cada letra se acomoda un poco (corrida, ancho, inclinación) hasta calzar mejor
      const acomodar = (o) => {
        const aj = fila.map(() => [0, 1, 0]), max = calce(poner(o)); for (const [d, e, q] of [[2, 0.03, 0.03], [1, 0.015, 0.015], [0.5, 0.008, 0.008]]) for (let v = 0; v < 2; v++) for (const paso of [[d, 0, 0], [-d, 0, 0], [0, e, 0], [0, -e, 0], [0, 0, q], [0, 0, -q]]) {
          const prueba = aj.map((x) => x.map((z, c) => z + paso[c])), T = poner(o, prueba); fila.forEach((_, i) => { if (Math.abs(prueba[i][0]) > 6 || Math.abs(prueba[i][1] - 1) > 0.09 || Math.abs(prueba[i][2]) > 0.09) return; const c = calza(T[i], i); if (c > max[i]) { max[i] = c; aj[i] = prueba[i]; } }); }
        return { T: poner(o, aj), c: max };
      };
      let P = null, info;
      if (chica) { const orden = op.slice().sort((p, q) => extra(q) - extra(p)), pasa = (o) => o.media >= 0.93 && o.peor >= 0.85 && o.nota >= 0.9, o = orden.find(pasa) || orden[0]; info = [o]; if (pasa(o)) { P = poner(o); if (o.media >= 0.965) segura = o.f.n; tambien = sirve ? comun : o.f.n; } }
      else { let max = 0; for (const o of op.filter((o) => (o.nota > op[0].nota - 0.03 && o.media >= 0.94) || (o.f.n === tambien && o.media >= 0.91))) { const { T, c } = acomodar(o), v = c.reduce((p, q) => p + q, 0) / c.length + (o.f.n === comun ? 0.01 : 0) + (o.f.n === tambien ? 0.02 : 0); if (v > max) { max = v; info = [o, v, Math.min(...c)]; const ya = o.f.n === segura && o.peor >= 0.93, dos = o === op[0] && o.f.n === tambien && o.peor >= 0.85; // la misma familia ya apareció en otro renglón de este letrero y las letras calzan bien una por una
        const casa = o.f.n === tambien && Math.min(...c) >= 0.82 && c.reduce((p, q) => p + q, 0) / c.length >= 0.87; P = dos || casa || (Math.min(...c) >= (ya ? 0.85 : 0.9) && v >= (ya ? 0.9 : 0.93)) ? T : null; } } }
      if (P) { const sep = fila.slice(1).map((q, i) => q.x0 - fila[i].x1), m0s = mediana(sep), alto = mediana(fila.map((q) => q.alto)); res.textos = [...(res.textos || []), { texto: P.map((t, i) => (i && sep[i - 1] > m0s + alto * 0.4 ? " " : "") + t.letra).join(""), fuente: P[0].fuente, y: fila[0].y0 }]; }
      if (info && globalThis.__notas) (Imagen.ultimas ??= []).push([info[0].f.n, info[0].f.p, info[0].nota, info[0].media, info[0].peor, info[1], info[2], info[0].a.map((z) => z.q).join(""), !!P]);
      if (P) res.push(...P);
    }
    return res;
  }
  // Letras sueltas (las de las bolas de una molécula): son muy chicas para calcarlas, así que se busca qué letra es cada una y se dibuja con la fuente.
  // Las que son iguales salen del mismo tamaño. Si alguna no se reconoce bien, no se cambia ninguna.
  async function letrasSueltas(m, w, h, familia) {
    const F = componentes(m, w, h, 1), K = F.tam.map(() => ({ x0: w, y0: h, x1: 0, y1: 0, px: [] })); for (let i = 0; i < w * h; i++) if (m[i]) { const q = K[F.lab[i]], x = i % w, y = (i / w) | 0; q.px.push(i); if (x < q.x0) q.x0 = x; if (y < q.y0) q.y0 = y; if (x > q.x1) q.x1 = x; if (y > q.y1) q.y1 = y; }
    const P = K.filter((q) => q.px.length > 12); if (!P.length || P.length > 24 || P.length < K.length) return null; const fuentes = await traerLetras(); if (!fuentes) return null;
    const N = 40, celdas = P.map((q) => { const v = new Uint8Array(N * N), W = q.x1 - q.x0 + 1, H = q.y1 - q.y0 + 1, id = F.lab[q.px[0]]; for (let i = 0; i < N * N; i++) { const z = (q.y0 + Math.floor((((i / N) | 0) + 0.5) / N * H)) * w + q.x0 + Math.floor(((i % N) + 0.5) / N * W); v[i] = m[z] && F.lab[z] === id ? 1 : 0; } return { v, forma: W / H }; });
    const c = lienzo(N, N), g = c.getContext("2d", { willReadFrequently: true }), nota = (f, q) => { const [x0, y0, x1, y1, d] = f.g[q], sx = N / (x1 - x0), sy = N / (y1 - y0); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = "#000"; g.fillRect(0, 0, N, N); g.fillStyle = "#fff"; g.setTransform(sx, 0, 0, -sy, -x0 * sx, y1 * sy); g.fill(new Path2D(d)); const D = g.getImageData(0, 0, N, N).data, forma = (x1 - x0) / (y1 - y0); return celdas.map((o) => { let a = 0, b = 0; for (let i = 0; i < N * N; i++) { const u = D[i * 4] > 127, v = o.v[i]; if (u && v) a++; if (u || v) b++; } return a / b - 0.35 * Math.abs(Math.log(o.forma / forma)); }); };
    let mejor = null; for (const f of fuentes) { const A = P.map(() => ({ n: -1 })); for (const q of Object.keys(f.g)) if (/[A-Z0-9]/.test(q)) nota(f, q).forEach((n, i) => { if (n > A[i].n) A[i] = { n, q }; }); const t = A.reduce((x, y) => x + y.n, 0) / A.length + (f.n === familia ? 0.05 : 0); if (!mejor || t > mejor.t) mejor = { t, A, f }; }
    if (globalThis.__notas) (Imagen.ultimas ??= []).push(["sueltas", mejor.f.n, mejor.t, mejor.A.map((o) => o.q + o.n.toFixed(2)).join(" ")]); if (mejor.A.some((o) => o.n < 0.55)) return null;
    const medio = (a) => a.sort((x, y) => x - y)[a.length >> 1]; return P.map((q, i) => { const l = mejor.A[i].q, G = mejor.f.g[l], iguales = P.filter((_, j) => mejor.A[j].q === l), H = medio(iguales.map((o) => o.y1 - o.y0 + 1)), e = H / (G[3] - G[1]), cx = (q.x0 + q.x1) / 2, cy = (q.y0 + q.y1) / 2, W = medio(iguales.map((o) => o.x1 - o.x0 + 1)) / (G[2] - G[0]); return { px: [q.px[0]], letra: l, fuente: mejor.f.n, lazos: tramos(G[4], (x, y) => [cx + (x - (G[0] + G[2]) / 2) * W, cy - (y - (G[1] + G[3]) / 2) * e]) }; });
  }
  // Letras de un letrero: el borde se vuelve a medir en la foto, letra por letra y ampliado, en vez de salir de los puntos ya redondeados.
  // `bn.detalle`: { L, claro, m0 } = luz de la foto y lo que se encontró en ella. Devuelve los contornos ampliados y el campo sin esas letras.
  function letrasFinas(bn) {
    const { w, h, m } = bn, { L, claro, m0 } = bn.detalle, n = w * h, F = componentes(m, w, h, 1), K = F.tam.map(() => [w, h, 0, 0]), igual = new Uint8Array(F.tam.length).fill(1), lazos = [], campo = Float32Array.from(bn.campo), signo = claro ? 1 : -1, medio = (a, f) => { a.sort((x, y) => x - y); return a[Math.floor(a.length * f)]; }, puestas = new Map(); for (const t of bn.detalle.letras || []) t.px.forEach((i, j) => { if (m[i]) puestas.set(F.lab[i], j ? null : t); });
    for (let i = 0; i < n; i++) if (m[i]) { const q = K[F.lab[i]], x = i % w, y = (i / w) | 0; if (x < q[0]) q[0] = x; if (y < q[1]) q[1] = y; if (x > q[2]) q[2] = x; if (y > q[3]) q[3] = y; if (!m0[i]) igual[F.lab[i]] = 0; }
    if (puestas.size) for (let i = 0; i < n; i++) if (m[i] && puestas.has(F.lab[i])) for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) { const q = i + y * w + x; if (q >= 0 && q < n && (!m[q] || F.lab[q] === F.lab[i])) campo[q] = 0; }
    F.tam.forEach((t, j) => {
      if (puestas.has(j)) { for (const segs of puestas.get(j)?.lazos || []) lazos.push({ segs, l: segs.map((s) => (s.l ? s.l[0] : s.c[0])), z: 1, x0: 0, y0: 0 }); return; }
      const c = K[j], alto = Math.max(c[3] - c[1], (c[2] - c[0]) * 0.5) + 1; if (!igual[j] || t < 12 || t > n * 0.03 || alto > h * 0.2) return;
      const B = 9, x0 = Math.max(0, c[0] - B), y0 = Math.max(0, c[1] - B), a = Math.min(w - 1, c[2] + B) - x0 + 1, b = Math.min(h - 1, c[3] + B) - y0 + 1, es = (x, y) => { const i = (y + y0) * w + x + x0; return F.lab[i] === j && m[i] ? 1 : 0; }, M = new Uint8Array(a * b); let cambio = 0;
      for (let y = 0; y < b; y++) for (let x = 0; x < a; x++) { M[y * a + x] = es(x, y); if (m0[(y + y0) * w + x + x0] && !m[(y + y0) * w + x + x0]) cambio++; } if (cambio > t * 0.02) return; // lo que ya se corrigió como figura queda como está
      const fuera = distancia((i) => !M[i], a, b, 1e6), hondo = distancia((i) => M[i] === 1, a, b, 1e6), otro = new Uint8Array(a * b); for (let y = 0; y < b; y++) for (let x = 0; x < a; x++) if (m[(y + y0) * w + x + x0] && !M[y * a + x]) otro[y * a + x] = 1;
      const dentroV = [], fueraV = [], G = new Float32Array(a * b); for (let i = 0; i < a * b; i++) { G[i] = signo * L[(((i / a) | 0) + y0) * w + (i % a) + x0]; if (M[i]) dentroV.push(G[i]); else if (!otro[i] && fuera[i] > 2.5 && fuera[i] < 7) fueraV.push(G[i]); } if (fueraV.length < 20) return;
      const tinta = medio(dentroV, 0.75), muro = medio(fueraV, 0.5); if (tinta - muro < 12) return;
      for (let i = 0; i < a * b; i++) G[i] = (G[i] - muro) / (tinta - muro);
      const bl = gauss(G, a, b, 2); for (let i = 0; i < a * b; i++) { let v = G[i] + (G[i] - bl[i]) * 0.7; if (hondo[i] > 2.5) v = Math.max(v, 0.85); if (fuera[i] > 2.5 || otro[i]) v = Math.min(v, 0.1); G[i] = Math.min(1.4, Math.max(-0.4, v)); }
      const z = Math.max(1, Math.min(5, Math.round(190 / alto))), A = (a - 1) * z + 1, H = (b - 1) * z + 1, U = new Float32Array(A * H), cub = (p, q, r2, s2, t2) => q + 0.5 * t2 * (r2 - p + t2 * (2 * p - 5 * q + 4 * r2 - s2 + t2 * (3 * (q - r2) + s2 - p))), Hx = new Float32Array(A * b), lim = (v, max) => (v < 0 ? 0 : v > max ? max : v);
      for (let y = 0; y < b; y++) for (let x = 0; x < A; x++) { const u = (x / z) | 0, f = x / z - u, g = (q) => G[y * a + lim(q, a - 1)]; Hx[y * A + x] = cub(g(u - 1), g(u), g(u + 1), g(u + 2), f); }
      for (let x = 0; x < A; x++) for (let y = 0; y < H; y++) { const u = (y / z) | 0, f = y / z - u, g = (q) => Hx[lim(q, b - 1) * A + x]; U[y * A + x] = cub(g(u - 1), g(u), g(u + 1), g(u + 2), f); }
      const S = z > 1 ? gauss(U, A, H, Math.max(1, Math.round(z * 0.4))) : U, nuevos = contornos({ w: A, h: H, campo: S }, 1).filter((l) => Math.abs(areaPoli(l)) > 5 * z * z), area = nuevos.length ? Math.abs(areaPoli(nuevos.reduce((p, q) => (Math.abs(areaPoli(q)) > Math.abs(areaPoli(p)) ? q : p)))) / (z * z) : 0; if (area < t * 0.6 || area > t * 2.2) return;
      for (const l of nuevos) lazos.push({ l, z, x0, y0 });
      for (let y = 0; y < b; y++) for (let x = 0; x < a; x++) if (fuera[y * a + x] < 3 && !otro[y * a + x]) campo[(y + y0) * w + x + x0] = 0;
    });
    return { lazos, campo };
  }
  // Regla de dibujo de un letrero: el borde se explica con la MENOR cantidad de trazos posible, rectas exactas o curvas suaves.
  // Los escalones de la foto quedan dentro de la tolerancia, así que no llegan al dibujo.
  const angulo = (a, b) => Math.acos(Math.max(-1, Math.min(1, punto2(a, b))));
  function curvaLibre(q) { // una sola curva por los extremos de q, sin tangentes impuestas
    const n = q.length, u = [0]; for (let i = 1; i < n; i++) u.push(u[i - 1] + largo(sub(q[i], q[i - 1]))); const tot = u[n - 1] || 1; let t = u.map((v) => v / tot), c = null, e = 0;
    for (let v = 0; v < 3; v++) {
      let a11 = 0, a12 = 0, a22 = 0; const x = [0, 0], y = [0, 0];
      for (let i = 1; i < n - 1; i++) { const s = t[i], r = 1 - s, b0 = r * r * r, b1 = 3 * r * r * s, b2 = 3 * r * s * s, b3 = s * s * s; a11 += b1 * b1; a12 += b1 * b2; a22 += b2 * b2; for (let k = 0; k < 2; k++) { const d = q[i][k] - b0 * q[0][k] - b3 * q[n - 1][k]; x[k] += b1 * d; y[k] += b2 * d; } }
      const det = a11 * a22 - a12 * a12; if (Math.abs(det) < 1e-9) return null;
      c = [q[0], [0, 1].map((k) => (x[k] * a22 - y[k] * a12) / det), [0, 1].map((k) => (y[k] * a11 - x[k] * a12) / det), q[n - 1]];
      if (v < 2) t = reparam(c, q, t);
    }
    let suma2 = 0; for (let i = 1; i < n - 1; i++) { const d = largo(sub(bez(c, t[i]), q[i])); suma2 += d * d; if (d > e) e = d; }
    return { c, e, s: suma2 / n };
  }
  // Círculo u óvalo: si una sola elipse explica todo el borde, se dibuja exacta (cuatro curvas).
  function ovalo(l, z, bn) {
    const n = l.length, area = Math.abs(areaPoli(l)); if (n < 12 || area < 25 * z * z) return null;
    let cx = 0, cy = 0, tot = 0, xx = 0, yy = 0, xy = 0; const pesos = l.map((p, i) => largo(sub(l[(i + 1) % n], l[(i + n - 1) % n])) / 2); l.forEach((p, i) => { cx += p[0] * pesos[i]; cy += p[1] * pesos[i]; tot += pesos[i]; }); cx /= tot; cy /= tot;
    l.forEach((p, i) => { const x = p[0] - cx, y = p[1] - cy; xx += x * x * pesos[i]; yy += y * y * pesos[i]; xy += x * y * pesos[i]; });
    let g = 0.5 * Math.atan2(2 * xy, xx - yy); const mide = () => { const c = Math.cos(g), q = Math.sin(g), U = l.map((p) => (p[0] - cx) * c + (p[1] - cy) * q), W = l.map((p) => (p[1] - cy) * c - (p[0] - cx) * q); return [U, W]; };
    let [U, W] = mide(), a = (Math.max(...U) - Math.min(...U)) / 2, b = (Math.max(...W) - Math.min(...W)) / 2; if (b < 2 * z || a > b * 4) return null;
    const f = Math.sqrt(area / (Math.PI * a * b)); a *= f; b *= f; if (Math.abs(a - b) < Math.max(0.035 * a, 0.5 * z)) { a = b = Math.sqrt(a * b); g = 0; } [U, W] = mide();
    let mal = 0, suma2 = 0; for (let i = 0; i < n; i++) { const e = Math.hypot(U[i] / a, W[i] / b), h = Math.abs(e - 1) * Math.hypot(U[i], W[i]) / (e || 1); suma2 += h * h; if (h > mal) mal = h; }
    const r = Math.sqrt(a * b); if (mal > Math.max(1.3 * z, r * 0.055) || Math.sqrt(suma2 / n) > Math.max(0.6 * z, r * 0.022)) return null;
    if (bn && z === 1) { // el óvalo entero se corre y se agranda hasta quedar sobre el borde que se ve en la foto
      const { L } = bn.detalle, { w, h } = bn, D = Array.from({ length: 48 }, (_, i) => [Math.cos((i * Math.PI) / 24), Math.sin((i * Math.PI) / 24)]), luz = (x, y) => L[Math.max(0, Math.min(h - 1, Math.floor(y))) * w + Math.max(0, Math.min(w - 1, Math.floor(x)))], p = Math.max(1.5, 1.2 / (bn.escala || 1));
      const nota = ([x, y, u, v, t]) => { const c = Math.cos(t), q = Math.sin(t), G = D.map(([m, n2]) => { const nx = (m * v * c - n2 * u * q), ny = (m * v * q + n2 * u * c), e = Math.hypot(nx, ny), X = x + u * m * c - v * n2 * q, Y = y + u * m * q + v * n2 * c; return luz(X + (nx / e) * p, Y + (ny / e) * p) - luz(X - (nx / e) * p, Y - (ny / e) * p); }); const s = G.reduce((o, e) => o + e, 0) < 0 ? -1 : 1; return G.reduce((o, e) => o + Math.max(-10, Math.min(30, e * s)), 0) / G.length; };
      const r0 = Math.sqrt(a * b), ini = [cx, cy, a, b, g], base = nota(ini); let mejor = ini, n0 = base; const prueba = (q) => { if (q[2] < r0 * 0.8 || q[3] < r0 * 0.7 || q[2] > r0 * 1.6 || q[3] > r0 * 1.6 || Math.max(q[2] / q[3], q[3] / q[2]) > 1.35) return; const v = nota(q); if (v > n0) { n0 = v; mejor = q; } };
      for (let e = 0.8; e <= 1.5; e += 0.05) for (let x = -0.5; x <= 0.5; x += 0.1) for (let y = -0.5; y <= 0.5; y += 0.1) prueba([cx + x * r0, cy + y * r0, r0 * e, r0 * e, 0]);
      for (let paso = Math.max(1, r0 * 0.06); paso > 0.3; paso /= 1.7) for (let v = 0; v < 4; v++) for (let j = 0; j < 5; j++) for (const s of [1, -1]) prueba(mejor.map((x, k) => (k === j ? x + s * (j === 4 ? paso / r0 : paso) : x)));
      if (r0 > 12 && n0 > Math.max(8, base * 1.3 + 1)) { [cx, cy, a, b, g] = mejor; if (Math.abs(a - b) < 0.035 * a) a = b = Math.sqrt(a * b); }
    }
    const K = 0.5522847498, c = Math.cos(g), q = Math.sin(g), en = (u, v) => [cx + u * a * c - v * b * q, cy + u * a * q + v * b * c], S = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    return S.map((A, i) => { const B = S[(i + 1) % 4]; return { c: [en(...A), en(A[0] + K * B[0], A[1] + K * B[1]), en(B[0] + K * A[0], B[1] + K * A[1]), en(...B)] }; });
  }
  function disenar(lazo, z = 1, fino = 0) {
    const p = remuestrear(lazo, Math.max(1, z * 0.7)), n = p.length, area = Math.abs(areaPoli(lazo)); if (n < 16) return null;
    const grosor = (2 * area) / n / Math.max(1, z * 0.7), eps = fino || Math.max(0.8 * z, Math.min(2.2 * z, Math.max(Math.sqrt(area) * 0.014, 1.1 * z), grosor * 0.16));
    const grande = Math.sqrt(area) > 150 * z;
    // posibles cortes: los quiebres del borde y puntos intermedios
    let a = 0, b = 0, d0 = 0; for (let v = 0; v < 3; v++) { d0 = 0; p.forEach((q, i) => { const e = largo(sub(q, p[a])); if (e > d0) { d0 = e; b = i; } }); if (v < 2) [a, b] = [b, a]; }
    const marca = new Set(), pila = [[a, b > a ? b : b + n], [b > a ? b : b + n, a + n]]; marca.add(a); marca.add(b);
    while (pila.length) { const [i, j] = pila.pop(), A = p[i % n], u = unit(sub(p[j % n], A)); let max = 0, c = -1; for (let k = i + 1; k < j; k++) { const q = sub(p[k % n], A), e = Math.abs(u[0] * q[1] - u[1] * q[0]); if (e > max) { max = e; c = k; } } if (max > eps * 0.9) { marca.add(c % n); pila.push([i, c], [c, j]); } }
    let V = [...marca].map((i) => (i - a + n) % n).sort((x, y) => x - y); V.push(n); const P = (i) => p[(i + a) % n];
    const paso = Math.max(12 * z, n / 40), W = []; V.forEach((v, i) => { W.push(v); if (i + 1 < V.length) { const k = Math.floor((V[i + 1] - v) / paso); for (let t = 1; t <= k; t++) W.push(Math.round(v + ((V[i + 1] - v) * t) / (k + 1))); } }); V = W; const m = V.length; if (m > 150) return null;
    const tramo = (i, j) => { const k = Math.max(1, Math.floor((j - i) / 36)), q = []; for (let t = i; t < j; t += k) q.push(P(t)); q.push(P(j)); return q; };
    // cuánto dobla de verdad el borde en cada corte: solo hay esquina donde dobla de golpe; en lo demás los trazos se empalman sin quiebre
    const brazo2 = Math.max(4, Math.round((6 * z) / Math.max(1, z * 0.7))), rumbo = [], giro = V.map((v, iv) => { const lado = (s) => { const q = []; for (let t = 1; t <= brazo2; t++) q.push(P((v + s * t + n) % n)); const f = ajusteRecta(q), u = sub(q[q.length - 1], q[0]); return punto2(f.d, u) < 0 ? por(f.d, -1) : f.d; }; const u = lado(-1), y = lado(1); rumbo[iv] = unit(sub(y, u)); return Math.PI - angulo(u, y); });
    // todos los trazos posibles entre dos cortes
    const sale = Array.from({ length: m }, () => []), entra = Array.from({ length: m }, () => []);
    for (let i = 0; i < m - 1; i++) for (let j = i + 1, malas = 0; j < m && malas < 5; j++) {
      const L = V[j] - V[i], q = tramo(V[i], V[j]); if (i === 0 && j === m - 1) break; let hubo = false;
      const c = Math.floor(q.length * 0.08), f = ajusteRecta(q.slice(c, q.length - c)), dir = punto2(f.d, sub(q[q.length - 1], q[0])) < 0 ? por(f.d, -1) : f.d; let e = 0, s = 0; for (const x of q) { const v = Math.abs(f.d[0] * (x[1] - f.p[1]) - f.d[1] * (x[0] - f.p[0])); s += v * v; if (v > e) e = v; }
      const poner = (o) => { hubo = true; sale[i].push(o); entra[j].push(o); };
      if (e < eps * 1.15 && q.length > 2) poner({ i, j, recta: { p: f.p, d: dir }, t1: dir, t2: dir, costo: 1 + (0.5 * s) / q.length / (eps * eps) });
      if (q.length > 5 && L > 5 * z) { const k = curvaLibre(q); if (k && k.e < eps * (grande ? 0.85 : 0.7)) { const t1 = unit(sub(k.c[1], k.c[0])), t2 = unit(sub(k.c[3], k.c[2])), vuelta = angulo(t1, unit(sub(k.c[2], k.c[1]))) + angulo(unit(sub(k.c[2], k.c[1])), t2), brazo = largo(sub(k.c[1], k.c[0])) + largo(sub(k.c[3], k.c[2])); if (vuelta < 3.4 && brazo < 3 * L) poner({ i, j, q, t1, t2, costo: 1.7 + ((grande ? 2 : 4) * k.s) / (eps * eps) + (L < 14 * z ? 0.5 : 0) }); } }
      malas = hubo ? 0 : malas + 1;
    }
    const union = (x, y) => { const g = angulo(x.t2, y.t1); if (x.recta && y.recta) return g < 0.12 ? 2.5 : g < 0.45 ? 1 : giro[y.i] < 0.5 ? 1.2 : 0.1; const duro = giro[y.i] > 0.85; return duro ? (g < 0.35 ? 0.3 : 0.2) : g < 0.3 ? 0.1 * g : 0.6 + 2.5 * g; };
    for (let i = 0; i < m; i++) for (const o of sale[i]) { if (!i) { o.t = o.costo; continue; } o.t = Infinity; for (const x of entra[i]) { const t = x.t + union(x, o) + o.costo; if (t < o.t) { o.t = t; o.de = x; } } }
    let fin = null; for (const o of entra[m - 1]) if (!fin || o.t < fin.t) fin = o; if (!fin || !isFinite(fin.t)) return null;
    let R = []; for (let o = fin; o; o = o.de) R.unshift({ ...o }); if (R.length < 2) return null;
    if (Math.sqrt(area) < 90 * z && R.reduce((t, o) => t + (o.recta ? V[o.j] - V[o.i] : 0), 0) < n * 0.3) return null; // letra chica y redonda: se sigue su curva
    // un redondeo diminuto entre dos rectas es la borrosidad de la foto: ahí va la esquina
    R = R.filter((o, i) => { if (o.recta) { const x = R[(i + R.length - 1) % R.length], y = R[(i + 1) % R.length], g = (u, v) => u[0] * v[1] - u[1] * v[0]; return !(R.length > 4 && x !== y && x.recta && y.recta && (V[o.j] - V[o.i]) * Math.max(1, z * 0.7) < 6 * eps && g(x.recta.d, o.recta.d) * g(o.recta.d, y.recta.d) > 0 && angulo(x.recta.d, y.recta.d) > 0.6 && angulo(x.recta.d, y.recta.d) < 2.6); } const x = R[(i + R.length - 1) % R.length], y = R[(i + 1) % R.length]; return !(x !== y && x.recta && y.recta && V[o.j] - V[o.i] < Math.max(5 * eps, 5 * z) / Math.max(1, z * 0.7) && angulo(x.recta.d, y.recta.d) > 0.35); });
    R.forEach((o) => { if (o.recta) o.L = V[o.j] - V[o.i]; }); paralelas(R.filter((o) => o.recta).map((o) => Object.assign(o.recta, { L: o.L })), true);
    // vértices: cruce exacto entre rectas; entre curva y recta, sobre la recta
    const k = R.length, N = R.map((o, i) => {
      const y = R[(i + 1) % k], q = P(V[o.j]), en = (r, w) => suma(r.p, por(r.d, punto2(sub(w, r.p), r.d))); // punto donde termina el trazo i
      if (o.recta && y.recta) { const x = cruce(o.recta, y.recta), med = por(suma(q, P(V[y.i])), 0.5); return x && largo(sub(x, med)) < eps * 9 ? x : en(o.recta, med); }
      return o.recta ? en(o.recta, q) : y.recta ? en(y.recta, P(V[y.i])) : q;
    });
    const segs = R.map((o, i) => {
      const A = N[(i + k - 1) % k], B = N[i]; if (o.recta) return { l: [A, B] };
      const x = R[(i + k - 1) % k], y = R[(i + 1) % k], q = o.q.slice(); q[0] = A; q[q.length - 1] = B; let t1 = o.t1, t2 = o.t2;
      const suave = (i, g) => g < 0.5 || (g < 1.1 && giro[i] < 0.85); if (suave(o.i, angulo(x.recta ? x.recta.d : x.t2, t1))) t1 = x.recta ? x.recta.d : rumbo[o.i]; if (suave(o.j, angulo(y.recta ? y.recta.d : y.t1, t2))) t2 = y.recta ? y.recta.d : rumbo[o.j === m - 1 ? 0 : o.j]; // la curva entra y sale sin quiebre
      const s = []; ajustar(q, t1, por(t2, -1), (eps * 1.6) ** 2, s); return s.map((c) => ({ c }));
    }).flat();
    const pol = []; for (const s of segs) { if (s.l) pol.push(s.l[0]); else for (let i = 0; i < 10; i++) pol.push(bez(s.c, i / 10)); }
    return Math.abs(Math.abs(areaPoli(pol)) - area) < Math.max(area * 0.06, n * eps * 0.35) ? segs : null;
  }
  // Lados casi paralelos de una misma figura se ponen paralelos al más largo, y casi derechos, derechos.
  function paralelas(F, estricto) {
    const G = F.slice().sort((a, b) => b.L - a.L), hechas = [];
    for (const f of G) {
      let d = f.d; const o = hechas.find((h) => Math.abs(punto2(h.d, d)) > (!estricto && f.L < G[0].L * 0.35 ? 0.985 : 0.9982)); if (o) d = punto2(o.d, d) < 0 ? por(o.d, -1) : o.d; else if (Math.abs(d[1]) < 0.022) d = [Math.sign(d[0]), 0]; else if (Math.abs(d[0]) < 0.022) d = [0, Math.sign(d[1])];
      // punta corta de una barra larga: si casi es perpendicular, lo es
      if (!estricto && !o && f.L < G[0].L * 0.12 && Math.abs(punto2(d, G[0].d)) < 0.27) { const v = [-G[0].d[1], G[0].d[0]]; d = punto2(v, f.d) < 0 ? por(v, -1) : v; }
      f.d = d; hechas.push(f);
    }
  }
  // Barras, guiones y letras de palo seco (N, E, T, L): si pocas rectas explican todo el borde, se dibujan con esas rectas y esquinas exactas.
  function poligono(l, z = 1) {
    const fiel = poligonoCon(l, z, 0) || poligonoCon(l, z, 0.02) || poligonoCon(l, z, 0.03); if (fiel && fiel.length < 5) return fiel;
    const limpio = poligonoCon(l, z, 0, true) || poligonoCon(l, z, 0.02, true); return limpio && (!fiel || limpio.length < fiel.length) ? limpio : fiel;
  }
  function poligonoCon(l, z, floja, escalon) { // `escalon`: un resalte corto en un lado o en un cruce es un resto de sombra; se sigue la recta
    const lejos = (p, A, B) => { const e = sub(B, A), t = Math.max(0, Math.min(1, punto2(sub(p, A), e) / (punto2(e, e) || 1))); return largo(sub(p, suma(A, por(e, t)))); };
    // barra o guion: larga y de grosor parejo
    { const f = ajusteRecta(l), u = l.map((p) => punto2(sub(p, f.p), f.d)), v = l.map((p) => f.d[0] * (p[1] - f.p[1]) - f.d[1] * (p[0] - f.p[0])), a = Math.min(...u), b = Math.max(...u), area = Math.abs(areaPoli(l)), alto = area / (b - a);
      if (b - a > alto * 2.5 && area > 20 * z * z) {
        const med = (x) => x.sort((p, q) => p - q)[x.length >> 1], dentro2 = l.map((_, i) => i).filter((i) => u[i] > a + (b - a) * 0.1 && u[i] < b - (b - a) * 0.1), T = dentro2.filter((i) => v[i] > 0).map((i) => v[i]), B = dentro2.filter((i) => v[i] <= 0).map((i) => v[i]);
        if (T.length > 4 && B.length > 4) { const t = med(T), q = med(B), g = t - q, tol = Math.max(1.3 * z, g * 0.13), mal = dentro2.filter((i) => Math.abs(v[i] - (v[i] > 0 ? t : q)) > tol).length;
          const fijo = Math.abs(f.d[1]) < 0.012 ? [Math.sign(f.d[0]) || 1, 0] : Math.abs(f.d[0]) < 0.012 ? [0, Math.sign(f.d[1]) || 1] : f.d, en = (x, y) => [f.p[0] + fijo[0] * x - fijo[1] * y, f.p[1] + fijo[1] * x + fijo[0] * y], P = [en(a, q), en(b, q), en(b, t), en(a, t)];
          if (mal < dentro2.length * 0.06 && Math.abs((b - a) * g - area) < area * 0.1 && P.every((p) => l.some((q) => largo(sub(p, q)) < Math.max(2.6 * z, g * (b - a < g * 5 ? 0.2 : 0.45))))) return P.map((p, i) => ({ l: [p, P[(i + 1) % 4]] })); } } }
    const n = l.length, area = Math.abs(areaPoli(l)), eps = Math.min(Math.max(1.9 * z, Math.sqrt(area) * floja), Math.sqrt(area) * 0.053); if (n < 12 || area < 60 * z * z) return null;
    let a = 0, b = 0, d = 0; for (let v = 0; v < 3; v++) { d = 0; l.forEach((p, i) => { const e = largo(sub(p, l[a])); if (e > d) { d = e; b = i; } }); if (v < 2) [a, b] = [b, a]; } if (a > b) [a, b] = [b, a];
    const van = new Set([a, b]), pila = [[a, b], [b, a + n]];
    while (pila.length) { const [i, j] = pila.pop(), p = l[i % n], u = unit(sub(l[j % n], p)); let max = 0, c = -1; for (let k = i + 1; k < j; k++) { const q = sub(l[k % n], p), e = Math.abs(u[0] * q[1] - u[1] * q[0]); if (e > max) { max = e; c = k; } } if (max > eps) { van.add(c % n); if (van.size > (escalon ? 44 : 24)) return null; pila.push([i, c], [c, j]); } }
    let V = [...van].sort((x, y) => x - y);
    // una punta redondeada por la foto deja dos esquinas juntas: el tramo corto entre dos largos se descarta y las rectas se cruzan
    const lados = () => V.map((i, k) => { const j = V[(k + 1) % V.length] + (k + 1 === V.length ? n : 0); return { i, j, L: largo(sub(l[j % n], l[i])) }; });
    let E = lados().filter((e) => e.L > eps * (escalon ? 6 : 3.2)); if (E.length < 3 || E.length > 18) return null;
    const R = E.map(({ i, j, L: L2 }) => { const c = Math.floor((j - i) * 0.16), q = []; for (let k = i + c; k <= j - c; k++) q.push(l[k % n]); if (q.length < 3) return null; const f = ajusteRecta(q), u = unit(sub(l[j % n], l[i])); return { p: f.p, d: punto2(f.d, u) < 0 ? por(f.d, -1) : f.d, L: L2 }; }); if (R.some((x) => !x)) return null;
    // si dos lados seguidos son la misma recta, es uno solo
    const J = []; for (const f of R) { const u = J[J.length - 1]; if (u && punto2(u.d, f.d) > 0.985) { if (f.L > u.L) J[J.length - 1] = { ...f, L: f.L + u.L }; else u.L += f.L; continue; } J.push(f); } if (J.length > 1 && punto2(J[0].d, J[J.length - 1].d) > 0.985) J.pop();
    // chaflán: tramo corto que dobla dos veces hacia el mismo lado; es una esquina que la foto redondeó
    const vira = (p, q) => Math.atan2(p.d[0] * q.d[1] - p.d[1] * q.d[0], punto2(p.d, q.d));
    for (let i = 0; i < J.length && J.length > 4; i++) { const p = J[(i + J.length - 1) % J.length], q = J[(i + 1) % J.length], a1 = vira(p, J[i]), b1 = vira(J[i], q); if (J[i].L < eps * (J.length === 5 ? 9 : 7) && a1 * b1 > 0 && Math.abs(a1 + b1) > (J.length === 5 ? 0.6 : 0.9) && Math.abs(a1 + b1) < 2.5 && p.L > J[i].L * 1.5 && q.L > J[i].L * 1.5) { J.splice(i, 1); i--; } } if (J.length < 3) return null;
    // dos tramos cortos casi en línea son un mismo lado que la foto quebró
    for (let i = 0; i < J.length && J.length > 7; i++) { const k = (i + 1) % J.length, p = J[i], q = J[k]; if (p.L < eps * 9 && q.L < eps * 9 && Math.abs(vira(p, q)) < 0.3) { J[i] = { p: por(suma(por(p.p, p.L), por(q.p, q.L)), 1 / (p.L + q.L)), d: unit(suma(por(p.d, p.L), por(q.d, q.L))), L: p.L + q.L }; J.splice(k, 1); i--; } }
    if (J.length > 12) return null;
    paralelas(J); const giros = J.map((f, i) => Math.acos(Math.max(-1, Math.min(1, punto2(f.d, J[(i + 1) % J.length].d))))); if (giros.some((g, i) => g < 0.22 || g > 2.98 || (J.length > 6 && g < 0.7 && giros[(i + 1) % J.length] < 0.7) || (J.length > 6 && g < 1.25 && giros[(i + 1) % J.length] < 1.25 && vira(J[i], J[(i + 1) % J.length]) * vira(J[(i + 1) % J.length], J[(i + 2) % J.length]) > 0))) return null; // varios giros suaves seguidos son una curva
    const P = J.map((f, i) => cruce(J[(i + J.length - 1) % J.length], f)); if (P.some((p) => !p)) return null;
    // casi horizontal o vertical (menos de 1°) queda exacta
    for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], e = sub(q, p); if (Math.abs(e[1]) < Math.abs(e[0]) * 0.012) p[1] = q[1] = (p[1] + q[1]) / 2; else if (Math.abs(e[0]) < Math.abs(e[1]) * 0.012) p[0] = q[0] = (p[0] + q[0]) / 2; }
    // todo el borde medido tiene que quedar cerca, y las esquinas nuevas también
    let fuera = 0; for (const p of l) { let m = Infinity; for (let i = 0; i < P.length; i++) m = Math.min(m, lejos(p, P[i], P[(i + 1) % P.length])); if (m > eps * (escalon ? 7 : 2.3)) return null; if (m > eps * 1.5) fuera++; } if (escalon && fuera > n * 0.08) return null;
    let lejanas = 0; for (let i = 0; i < P.length; i++) { let m = Infinity; for (const q of l) m = Math.min(m, largo(sub(P[i], q))); const g = giros[(i + P.length - 1) % P.length]; if (m > eps * (g > 2.5 ? 12 : escalon ? 7 : 4.5)) return null; if (g < 1.9 && m > eps * 2.4) lejanas++; } if (lejanas > (escalon && P.length > 7 ? 2 : 0)) return null; // una punta muy aguda siempre llega redondeada; una esquina recta que no está en el borde es una curva
    return Math.abs(Math.abs(areaPoli(P)) - area) < area * 0.09 ? P.map((p, i) => ({ l: [p, P[(i + 1) % P.length]] })) : null;
  }
  // `op.recta`: esquinas ya conocidas (un cristal, una base): sale ese polígono exacto, sin volver a dibujar su borde.
  async function vectorizar(bn, op) {
    const listos = (!op.recta && bn.detalle?.trazos) || []; if (listos.length) { // los dibujos ya diseñados salen tal cual; el resto se traza
      const { lleno } = bn.detalle, D = distancia((i) => !lleno[i], bn.w, bn.h, 1e6), toca = componentes(bn.m, bn.w, bn.h, 1), van = new Set(); for (let i = 0; i < bn.m.length; i++) if (bn.m[i] && lleno[i]) van.add(toca.lab[i]); const c = Float32Array.from(bn.campo); for (let i = 0; i < c.length; i++) if (D[i] < 3 && !(bn.m[i] && !van.has(toca.lab[i]))) c[i] = 0; else if (bn.m[i] && van.has(toca.lab[i])) c[i] = 0; bn = { ...bn, campo: c }; }
    const finas = bn.detalle && !op.recta ? letrasFinas(bn) : null, crudos = op.recta ? [op.recta] : contornos(finas ? { ...bn, campo: finas.campo } : bn, op.suave ?? 1);
    await espera();
    const minArea = Math.max(3, (bn.w * bn.h) * 1e-6);
    const lazos = crudos.filter((l) => Math.abs(areaPoli(l)) >= minArea);
    if (!lazos.length && !finas?.lazos.length && !listos.length) throw new Error("No encontré formas en la imagen. Prueba otro umbral o invertir.");
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    if (op.marco) [x0, y0, x1, y1] = op.marco; // piezas del mismo diseño: misma escala y mismo origen
    else for (const l of [...lazos, ...listos.map((o) => o.l), ...(finas ? finas.lazos.map((q) => q.l.map(([x, y]) => [q.x0 + x / q.z, q.y0 + y / q.z])) : [])]) for (const [x, y] of l) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
    const mm = op.anchoMM / (x1 - x0), enPx = op.marco ? null : { x0, y0, mm }; // mm por píxel de trabajo
    op = { ...op, ventana: op.ventana || Math.max(4, Math.round(Math.max(bn.w, bn.h) * 0.0035)) };
    const formas = [];
    for (const o of [...lazos, ...listos, ...(finas ? finas.lazos : [])]) {
      const l = o.l || o, z = o.z || 1, dx = o.x0 || 0, dy = o.y0 || 0;
      const exacta = bn.detalle && !o.segs && !op.recta ? ovalo(l, z, bn) || poligono(l, z) : null, trazo = bn.detalle && !o.segs && !op.recta && !exacta ? disenar(l, z) : null, liso = trazo && bn.detalle.alisar && z === 1 ? sinEscalon(trazo, bn.detalle.alisar) : trazo, segs = o.segs || exacta || liso ? o.segs || exacta || liso : o.l ? trazar(l, { ...op, ventana: Math.max(4, Math.round(1.6 * z)), tolRecta: 0.4 + 0.3 * z, tolerancia: 0.4 + 0.25 * z, punta: 1.5 }) : op.recta ? l.map((p, i) => ({ l: [p, l[(i + 1) % l.length]] })) : trazar(l, op); if (!segs) continue;
      // a mm, con origen arriba a la izquierda del diseño
      const aMM = (q) => [(q[0] / z + dx - x0) * mm, (q[1] / z + dy - y0) * mm];
      const s2 = segs.map((s) => (s.l ? { l: s.l.map(aMM) } : { c: s.c.map(aMM) }));
      // polígono fino para área, anidado y largo
      const poli = [];
      let L = 0;
      for (const s of s2) {
        if (s.l) { poli.push(s.l[0]); L += largo(sub(s.l[1], s.l[0])); continue; }
        let prev = s.c[0];
        for (let i = 0; i < 16; i++) { const q = bez(s.c, i / 16); poli.push(q); if (i) L += largo(sub(q, prev)); prev = q; }
        L += largo(sub(s.c[3], prev));
      }
      formas.push({ segs: s2, poli, largoMM: L, area: areaPoli(poli) });
    }
    await espera();
    // anidado: cuántas formas contienen a cada una (par = pieza/tinta, impar = hueco)
    const caja = (p) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of p) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; };
    formas.forEach((f) => (f.caja = caja(f.poli)));
    for (const f of formas) {
      f.nivel = 0; const pt = f.poli[0];
      for (const g of formas) if (g !== f && Math.abs(g.area) > Math.abs(f.area) && pt[0] >= g.caja[0] && pt[0] <= g.caja[2] && pt[1] >= g.caja[1] && pt[1] <= g.caja[3] && dentro(pt, g.poli)) f.nivel++;
    }
    const anchoMM = op.anchoMM, altoMM = (y1 - y0) * mm;
    const ext = formas.filter((f) => f.nivel === 0), huecos = formas.filter((f) => f.nivel % 2 === 1), islas = formas.filter((f) => f.nivel > 0 && f.nivel % 2 === 0);
    const tintaMM2 = formas.reduce((s, f) => s + (f.nivel % 2 ? -1 : 1) * Math.abs(f.area), 0);
    const sumL = (a) => a.reduce((s, f) => s + f.largoMM, 0);
    // grabado relleno: recorrido del cabezal línea por línea (de la primera a la última tinta de cada pasada)
    const intervalo = op.intervaloMM ?? 0.1, sobre = op.sobrecarreraMM ?? 2;
    const pxMM = 1 / (anchoMM / bn.w * (bn.w / (x1 - x0)));
    const filas = Math.max(1, Math.round(altoMM / intervalo));
    let rasterMM = 0;
    for (let r = 0; r < filas; r++) {
      const y = Math.min(bn.h - 1, Math.max(0, Math.round(y0 + (r + 0.5) * intervalo * pxMM)));
      let a = -1, b = -1; const f = y * bn.w;
      for (let x = 0; x < bn.w; x++) if (bn.m[f + x]) { if (a < 0) a = x; b = x; }
      if (a >= 0) rasterMM += (b - a + 1) / pxMM + 2 * sobre;
    }
    // traslados del cabezal entre figuras (vecino más cercano)
    const inicios = formas.map((f) => f.poli[0]);
    let recorrido = 0; if (inicios.length > 1) {
      const libre = inicios.slice(1); let act = inicios[0];
      while (libre.length) { let mi = 0, md = Infinity; libre.forEach((q, i) => { const d = largo(sub(q, act)); if (d < md) { md = d; mi = i; } }); recorrido += md; act = libre.splice(mi, 1)[0]; }
    }
    const detalleMin = formas.filter((f) => Math.abs(f.area) < 1 || (f.caja[2] - f.caja[0]) < 1 || (f.caja[3] - f.caja[1]) < 1).length;
    const nodos = formas.reduce((s, f) => s + f.segs.length, 0), rectas = formas.reduce((s, f) => s + f.segs.filter((x) => x.l).length, 0);
    return {
      formas, enPx, anchoMM, altoMM, tintaMM2, cajaMM2: anchoMM * altoMM,
      exterior: { n: ext.length, largoMM: sumL(ext) }, huecos: { n: huecos.length, largoMM: sumL(huecos) }, islas: { n: islas.length, largoMM: sumL(islas) },
      largoTotalMM: sumL(formas), rasterMM, intervaloMM: intervalo, recorridoMM: recorrido, detalleMin, nodos, rectas,
      piezas: ext.map((f) => ({ ancho: (f.caja[2] - f.caja[0]) / 10, alto: (f.caja[3] - f.caja[1]) / 10 })),
    };
  }

  /* ---------- piezas separadas por color ---------- */
  const NOMBRES = [["Negro", 25, 25, 25], ["Blanco", 250, 250, 250], ["Gris", 140, 140, 140], ["Rojo", 215, 25, 30], ["Verde", 60, 150, 70], ["Verde", 100, 135, 100], ["Verde oscuro", 25, 80, 50], ["Azul", 25, 60, 170], ["Azul oscuro", 25, 40, 80], ["Celeste", 110, 190, 235], ["Amarillo", 250, 215, 40], ["Naranja", 240, 140, 40], ["Rosado", 250, 130, 200], ["Fucsia", 225, 10, 110], ["Morado", 110, 50, 150], ["Café", 115, 75, 45], ["Crema", 235, 215, 180], ["Turquesa", 30, 190, 180]];
  const nombreColor = (c) => NOMBRES.reduce((a, b) => (tonal(c, b.slice(1)) < tonal(c, a.slice(1)) ? b : a))[0];
  // diferencia entre dos colores: pesa más el tono que el brillo (una textura o una sombra leve no hacen otra pieza)
  function tonal(a, b) {
    const L = 0.299 * (a[0] - b[0]) + 0.587 * (a[1] - b[1]) + 0.114 * (a[2] - b[2]);
    return Math.hypot(0.7 * L, 1.3 * ((a[2] - b[2]) * 0.564 - L * 0.564), 1.3 * ((a[0] - b[0]) * 0.713 - L * 0.713));
  }
  // Reparte la tinta de un color en grupos separados (un nombre y un año del mismo color son dos piezas).
  // Las letras de una palabra quedan juntas, y también los puntos y tildes con su letra.
  function agrupar(cajas, puntos) {
    const g = cajas.map((_, i) => i), de = (i) => (g[i] === i ? i : (g[i] = de(g[i])));
    const alto = (c) => c[3] - c[1], lado = (c) => Math.max(c[2] - c[0], c[3] - c[1]);
    const sep = (i, j) => { let t = Infinity; for (const a of puntos[i]) for (const b of puntos[j]) { const d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2; if (d < t) t = d; } return Math.sqrt(t); }; // distancia real entre las formas, no entre sus cajas
    for (let i = 0; i < cajas.length; i++) for (let j = 0; j < i; j++) {
      const a = cajas[i], b = cajas[j], c = Math.min(alto(a), alto(b)), fila = Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > c * 0.5;
      if (Math.max(a[0] - b[2], b[0] - a[2], a[1] - b[3], b[1] - a[3]) <= c * 0.6 && sep(i, j) <= c * (fila ? 0.6 : 0.2)) g[de(i)] = de(j);
    }
    const van = cajas.map((_, i) => cajas.filter((_, j) => de(j) === de(i)).length);
    cajas.forEach((a, i) => { // un punto o una tilde sueltos van con lo más cercano
      if (van[i] > 2) return; let mejor = -1, cerca = Infinity;
      cajas.forEach((b, j) => { if (de(j) === de(i) || lado(a) > lado(b) * 0.35) return; const t = sep(i, j); if (t < cerca && t <= Math.max(lado(a) * 1.5, alto(b) * 0.15)) { cerca = t; mejor = j; } });
      if (mejor >= 0) g[de(i)] = de(mejor);
    });
    const r = new Map(); cajas.forEach((_, i) => { const q = de(i); r.set(q, [...(r.get(q) || []), i]); });
    return [...r.values()];
  }
  function grupos(m, w, h) {
    const cc = componentes(m, w, h, 1), n = w * h, C = cc.tam.map(() => [w, h, 0, 0]);
    for (let i = 0; i < n; i++) if (m[i]) { const c = C[cc.lab[i]], x = i % w, y = (i / w) | 0; if (x < c[0]) c[0] = x; if (y < c[1]) c[1] = y; if (x > c[2]) c[2] = x; if (y > c[3]) c[3] = y; }
    const vivos = [...C.keys()].filter((q) => cc.tam[q] > Math.max(20, n * 0.00002)), orillas = vivos.map(() => []), cual = new Int32Array(C.length).fill(-1); vivos.forEach((q, j) => { cual[q] = j; });
    if (vivos.length > 60) return [m];
    for (let i = w; i < n - w; i++) if (m[i] && (!m[i - 1] || !m[i + 1] || !m[i - w] || !m[i + w]) && cual[cc.lab[i]] >= 0) orillas[cual[cc.lab[i]]].push([i % w, (i / w) | 0]);
    const G = agrupar(vivos.map((q) => C[q]), orillas.map((o) => o.filter((_, k) => !(k % Math.ceil(o.length / 250)))));
    if (G.length < 2 || G.length > 6) return [m];
    const de = new Int16Array(C.length).fill(-1); G.forEach((ids, j) => ids.forEach((q) => { de[vivos[q]] = j; }));
    return G.map((_, j) => { const r = new Uint8Array(n); for (let i = 0; i < n; i++) if (m[i] && de[cc.lab[i]] === j) r[i] = 1; return r; });
  }
  // Lo que tapa la pieza de encima sigue la misma figura que se ve al lado (hojas, ondas, dientes), no una curva cualquiera.
  // 1) si la pieza es simétrica, se copia del otro lado; 2) si es redonda, se repite el tramo visible que mejor calza en los dos extremos;
  // 3) se funde con lo visible para que no quede escalón. `s`: forma ya completada con suavidad; `duda`: 1 = tapado. Devuelve la forma nueva.
  async function seguirFigura(s, duda, w, h) {
    const n = w * h, e = Math.max(1, Math.max(w, h) / 560), W = Math.ceil(w / e), H = Math.ceil(h / e), N = W * H;
    const f1 = distancia((i) => !s[i], w, h, 1e6), f0 = distancia((i) => s[i] === 1, w, h, 1e6), F = new Float32Array(N), sabe = new Uint8Array(N); // F: distancia al borde, + adentro
    const tope = Math.max(W, H) * 0.05;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = Math.min(h - 1, Math.round(y * e)) * w + Math.min(w - 1, Math.round(x * e)), j = y * W + x; sabe[j] = duda[i] ? 0 : 1; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = Math.min(h - 1, Math.round(y * e)) * w + Math.min(w - 1, Math.round(x * e)), j = y * W + x, a = Math.max(f0[i], f1[i]); F[j] = Math.max(-tope, Math.min(tope, (s[i] ? a - 0.5 : 0.5 - a) / e)); }
    const G = F.slice(), libre = new Uint8Array(N), de = new Int16Array(N); // de: de dónde sale cada punto (0 = nada, 1 = simetría, 2… = tramo repetido)
    await espera();
    // eje vertical de simetría
    let x0 = W, x1 = 0; for (let j = 0; j < N; j++) if (F[j] > 0 && sabe[j]) { const x = j % W; if (x < x0) x0 = x; if (x > x1) x1 = x; }
    let eje = null, mejor = 0; const medio2 = x0 + x1;
    for (let q = Math.round(medio2 - W * 0.12); q <= medio2 + W * 0.12; q++) { // q = 2·eje
      let y = 0, o = 0; for (let j = 0; j < N; j += 3) { if (!sabe[j]) continue; const x = j % W, m = q - x; if (m < 0 || m >= W) { if (F[j] > 0) o++; continue; } const k = j - x + m; if (!sabe[k]) continue; const a = F[j] > 0, b = F[k] > 0; if (a && b) y++; if (a || b) o++; }
      if (o && y / o > mejor) { mejor = y / o; eje = q; }
    }
    if (mejor < 0.93) eje = null;
    const par = (j) => { const x = j % W, m = eje - x; return m < 0 || m >= W ? -1 : j - x + m; };
    const K = sabe.slice();
    if (eje !== null) for (let j = 0; j < N; j++) if (!sabe[j]) { const k = par(j); if (k >= 0 && sabe[k]) { G[j] = F[k]; de[j] = 1; K[j] = 1; } }
    await espera();
    // contornos redondos: el de afuera y los huecos grandes
    const forma = new Uint8Array(N); for (let j = 0; j < N; j++) forma[j] = G[j] > 0 ? 1 : 0;
    const vac = componentes(forma, W, H, 0), lleno = componentes(forma, W, H, 1), mayor = lleno.tam.indexOf(Math.max(...lleno.tam));
    const borde = new Map(); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const j = y * W + x; if (!forma[j] || lleno.lab[j] !== mayor) continue; for (const k of [j - 1, j + 1, j - W, j + W]) if (!forma[k]) { const c = vac.toca[vac.lab[k]] ? -1 : vac.lab[k]; if (c >= 0 && vac.tam[c] < N * 0.02) continue; if (!borde.has(c)) borde.set(c, []); borde.get(c).push([x, y, K[j] && K[k] ? 1 : 0]); break; } }
    let tramo = 2; const C = 720, R = 72, B = 0.3, uno = (a) => ((a % C) + C) % C;
    for (const [cual, todos] of borde) {
      let P = todos.filter((p) => p[2]); if (P.length < 60) continue;
      let c = null; // círculo que mejor calza; las partes que se salen (el aro para colgar) no cuentan
      for (let v = 0; v < 12; v++) {
        let a = [0, 0, 0, 0, 0, 0, 0, 0, 0]; for (const [x, y] of P) { const z = x * x + y * y; a[0] += x * x; a[1] += x * y; a[2] += x; a[3] += y * y; a[4] += y; a[5]++; a[6] += x * z; a[7] += y * z; a[8] += z; }
        const det = (m) => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]), M = [a[0], a[1], a[2], a[1], a[3], a[4], a[2], a[4], a[5]], T = [a[6], a[7], a[8]], D = det(M);
        if (Math.abs(D) < 1e-6) break;
        const sol = [0, 1, 2].map((q) => det(M.map((z, k) => (k % 3 === q ? T[(k / 3) | 0] : z))) / D), cx = sol[0] / 2, cy = sol[1] / 2; c = { x: cx, y: cy, r: Math.sqrt(Math.max(1, sol[2] + cx * cx + cy * cy)) };
        P = todos.filter((p) => p[2] && Math.abs(Math.hypot(p[0] - cx, p[1] - cy) / c.r - 1) < 0.14);
        if (P.length < 60) { c = null; break; }
      }
      if (!c || P.length < todos.filter((p) => p[2]).length * 0.6) continue;
      if (eje !== null) c.x = eje / 2;
      // desenrollado: columnas = ángulo, filas = radio
      const pol = new Float32Array(C * R), ver = new Uint8Array(C * R), est = new Uint8Array(C); // est: 1 visible, 0 tapada, 2 otra cosa
      for (let t = 0; t < C; t++) {
        const co = Math.sin(t / C * 2 * Math.PI), si = -Math.cos(t / C * 2 * Math.PI); let mal = 0, cruza = false, oculto = false, antes = 1, a = null; // t = 0 arriba
        for (let r = 0; r < R; r++) { const q = c.r * (1 - B + 2 * B * r / (R - 1)), X = c.x + co * q, Y = c.y + si * q, x = Math.round(X), y = Math.round(Y), k = t * R + r; if (X < 0 || Y < 0 || X >= W - 1 || Y >= H - 1) { pol[k] = -tope; ver[k] = 1; continue; } const j = y * W + x, p0 = (Y | 0) * W + (X | 0), fx = X - (X | 0), fy = Y - (Y | 0); pol[k] = (G[p0] * (1 - fx) + G[p0 + 1] * fx) * (1 - fy) + (G[p0 + W] * (1 - fx) + G[p0 + W + 1] * fx) * fy; ver[k] = K[j]; const cerca = Math.abs(r / (R - 1) - 0.5) < 0.3; if (!K[j] && cerca) mal++; if (a !== null && a !== (G[j] > 0) && cerca) { cruza = true; if (!K[j] || !antes) oculto = true; } a = G[j] > 0; antes = K[j]; }
        est[t] = oculto || (!cruza && mal > 1) ? 0 : cruza ? 1 : 2; // manda el borde: lo que tapa el centro de la pieza no importa
      }
      // un pedacito que asoma entre dos letras no alcanza para saber la figura: se toma como tapado
      const olvidar = (t, u) => {
        for (let v = t; v < u; v++) { est[uno(v)] = 0; for (let q = 0; q < R; q++) ver[uno(v) * R + q] = 0; }
        for (let j = 0; j < N; j++) { const x = j % W - c.x, y = ((j / W) | 0) - c.y, ro = Math.hypot(x, y) / c.r; if ((cual === -1 && ro < 1 - B * 0.6) || ro > 1 + B * 0.6) continue; let v = Math.atan2(x, -y) / (2 * Math.PI) * C; if (v < t - 0.5) v += C; if (v < t - 0.5 || v > u - 0.5) continue; K[j] = 0; if (sabe[j]) { sabe[j] = 0; libre[j] = 1; } de[j] = 0; if (ro < 1 - B) G[j] = -tope; }
      };
      // manchas metidas en el hueco (restos de color entre las letras) no son la orilla de la pieza
      if (cual !== -1) {
        const mete = new Uint8Array(C); let cuantas = 0;
        for (let j = 0; j < N; j++) if (G[j] > 0) { const x = j % W - c.x, y = ((j / W) | 0) - c.y; if (Math.hypot(x, y) > c.r * 0.84) continue; let v = Math.atan2(x, -y) / (2 * Math.PI) * C; if (v < 0) v += C; for (let q = -5; q <= 5; q++) mete[uno(Math.round(v) + q)] = 1; }
        for (let t = 0; t < C; t++) cuantas += mete[t];
        if (cuantas && cuantas < C * 0.5) for (let t = 0; t < C; t++) if (mete[t] && !mete[uno(t - 1)]) { let u = t; while (mete[uno(u)] && u < t + C) u++; olvidar(t, u); }
      }
      for (let t = 0; t < C; t++) if (est[t] !== 0 && est[uno(t - 1)] === 0) {
        let u = t; while (u < t + C && est[uno(u)] !== 0) u++; if (u - t >= 26) continue;
        let sale = false; for (let v = t; v < u; v++) if (est[uno(v)] === 2 || (cual === -1 && [0.72, 0.8, 0.88, 0.96].some((q) => pol[uno(v) * R + Math.round(q * (R - 1))] > 0))) sale = true; if (sale) continue; // el aro para colgar y otras partes que salen del círculo no se tocan
        olvidar(t, u);
      }
      const buenas = est.reduce((a, b) => a + (b === 1), 0); if (buenas < C * 0.2 || buenas === C) continue;
      const lado = (t) => (eje === null ? 0 : uno(t) < C / 2 ? 1 : 2), ctx2 = 22, paso = R - 1;
      // cuánto difiere la columna t (lo que se ve) de la columna q corrida d filas
      const dif = (t, q, d) => { let z = 0, k = 0; for (let r = 10; r < R - 10; r += 2) { if (!ver[uno(t) * R + r]) continue; const v = pol[uno(t) * R + r] - pol[uno(q) * R + Math.max(0, Math.min(paso, r + d))]; z += v * v; k++; } return [z, k]; };
      const extremo = (t0, sg, giro) => { let m = null; for (let d = -7; d <= 7; d++) { let z = 0, k = 0; for (let g = 1; g <= ctx2; g++) { const t = t0 + sg * g; if (est[uno(t)] !== 1 || est[uno(t + giro)] !== 1 || lado(t) !== lado(t0)) continue; const v = dif(t, t + giro, d); z += v[0]; k += v[1]; } if (k > 150) { const v = z / k + d * d * 0.02; if (!m || v < m.v) m = { v, d }; } } return m; };
      const pone = [];
      const llena = (a, b, izq, der, prof) => { // columnas a…b; izq/der: si ese extremo toca algo visible
        let m = null; for (let giro = 1; giro < C; giro++) {
          let ok = true; for (let t = a; t <= b && ok; t += 2) if (est[uno(t + giro)] !== 1 || lado(t + giro) !== lado(t)) ok = false; if (!ok || est[uno(b + giro)] !== 1) continue;
          const p = izq && extremo(a, -1, giro), q = der && extremo(b, 1, giro); if ((izq && !p) || (der && !q)) continue;
          let z = 0, k = 0; for (let t = a; t <= b; t += 3) { const v = dif(t, t + giro, Math.round(((p || q || { d: 0 }).d + (q || p || { d: 0 }).d) / 2)); z += v[0]; k += v[1]; }
          const v = (p ? p.v : 0) + (q ? q.v : 0) + (k ? z / k : 0) * 0.5 + Math.min(giro, C - giro) * 0.002; if (!m || v < m.v) m = { v, giro, a, b, da: (p || q || { d: 0 }).d, db: (q || p || { d: 0 }).d };
        }
        if (m) { pone.push(m); return; }
        if (izq && der) { // ningún tramo calza a la vez en los dos extremos: se prueba con uno
          for (const [i, d] of [[true, false], [false, true], [false, false]]) { const antes = pone.length; llena(a, b, i, d, 9); if (pone.length > antes) return; }
        }
        if (prof < 3 && b - a > 24) { const c2 = (a + b) >> 1; llena(a, c2, izq, false, prof + 1); llena(c2 + 1, b, false, der, prof + 1); }
        else if (prof < 9 && (izq || der)) llena(a, b, false, false, 9);
      };
      const fin = eje === null ? C : C / 2; let ini = 0; if (eje === null) while (ini < C && est[ini] === 0) ini++;
      for (let t = ini; t < ini + fin; t++) if (est[uno(t)] === 0) { let u = t; while (u + 1 < ini + fin && est[uno(u + 1)] === 0) u++; llena(t, u, est[uno(t - 1)] === 1 && lado(t - 1) === lado(t), est[uno(u + 1)] === 1 && lado(u + 1) === lado(u), 0); t = u; }
      await espera();
      for (const m of pone) {
        const id = tramo++;
        for (let j = 0; j < N; j++) {
          if (K[j]) continue; const x = j % W - c.x, y = ((j / W) | 0) - c.y, ro = Math.hypot(x, y) / c.r; if (ro < 1 - B || ro > 1 + B) continue;
          let t = Math.atan2(x, -y) / (2 * Math.PI) * C; if (t < 0) t += C; if (t < m.a - 0.5) t += C; if (t < m.a - 0.5 || t > m.b + 0.5) continue;
          const f = (t - m.a) / Math.max(1, m.b - m.a), r = Math.max(0, Math.min(paso - 0.001, (ro - 1 + B) / (2 * B) * paso + m.da + (m.db - m.da) * f)), q = t + m.giro, q0 = Math.floor(q), r0 = r | 0, fq = q - q0, fr = r - r0, v = (a, b) => pol[uno(a) * R + b];
          const val = (v(q0, r0) * (1 - fr) + v(q0, r0 + 1) * fr) * (1 - fq) + (v(q0 + 1, r0) * (1 - fr) + v(q0 + 1, r0 + 1) * fr) * fq;
          G[j] = val; de[j] = id;
          if (eje !== null) { const k = par(j); if (k >= 0 && !K[k]) { G[k] = val; de[k] = id; } }
        }
      }
    }
    if (eje === null && tramo === 2) return s;
    // fundido: se conserva la figura copiada y se corrige de a poco hasta calzar con lo visible
    const u = new Float32Array(N); for (let j = 0; j < N; j++) u[j] = sabe[j] ? F[j] : G[j];
    for (let v = 0; v < 400; v++) for (let y = 1; y < H - 1; y++) for (let j = y * W + 1; j < y * W + W - 1; j++) if (!sabe[j]) { let z = 0; for (const k of [j - 1, j + 1, j - W, j + W]) z += u[k] + (sabe[k] ? (de[j] === 1 && par(k) >= 0 ? G[j] - F[par(k)] : 0) : de[k] === de[j] ? G[j] - G[k] : 0); u[j] += 1.7 * ((z + 0.02 * G[j]) / 4.02 - u[j]); }
    await espera();
    const r = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const jj = Math.min(H - 1, Math.round(((i / w) | 0) / e)) * W + Math.min(W - 1, Math.round((i % w) / e)); if (!duda[i] && !libre[jj]) { r[i] = s[i]; continue; } const x = Math.min(W - 1.001, (i % w) / e), y = Math.min(H - 1.001, ((i / w) | 0) / e), a = x | 0, b = y | 0, fx = x - a, fy = y - b, j = b * W + a; r[i] = (u[j] * (1 - fx) + u[j + 1] * fx) * (1 - fy) + (u[j + W] * (1 - fx) + u[j + W + 1] * fx) * fy > 0 ? 1 : 0; }
    // se liman las muescas de las uniones, solo en lo que se completó
    const radio = Math.max(2, Math.round(Math.max(w, h) / 500)), borr = gauss(Float32Array.from(r), w, h, radio);
    for (let i = 0; i < n; i++) if (duda[i] || libre[Math.min(H - 1, Math.round(((i / w) | 0) / e)) * W + Math.min(W - 1, Math.round((i % w) / e))]) r[i] = borr[i] > 0.5 ? 1 : 0;
    return r;
  }
  // Acrílicos sobrepuestos: la pieza de abajo se corta entera, no con el hueco de lo que va encima.
  // Primero se unen con suavidad los bordes que sí se ven; después `seguirFigura` continúa el dibujo de la orilla.
  async function completarDebajo(piezas, w, h) {
    const n = w * h, orilla = (m) => { let t = 0; for (let i = 0; i < n; i++) if (m[i] && (!m[i - 1] || !m[i + 1] || !m[i - w] || !m[i + w])) t++; return t; };
    const caja = (m) => { let a = w, b = h, c = 0, d = 0; for (let i = 0; i < n; i++) if (m[i]) { const x = i % w, y = (i / w) | 0; if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return (c - a + 1) * (d - b + 1); };
    const P = piezas.filter((p) => !p.encerrado).map((p) => ({ p, m: p.m, caja: caja(p.m) })).sort((a, b) => b.caja - a.caja), r = Math.max(2, Math.max(w, h) / 260);
    for (let k = 0; k < P.length; k++) {
      const m = P[k].m, D = distancia((i) => !m[i], w, h, 1e6), S = new Uint8Array(n); let hay = false;
      for (const q of P.slice(k + 1)) { // ¿q va encima? toca a la de abajo en buena parte de su contorno
        const o = orilla(q.m); let toca = 0; for (let i = 0; i < n; i++) if (q.m[i] && (!q.m[i - 1] || !q.m[i + 1] || !q.m[i - w] || !q.m[i + w]) && D[i] <= r) toca++;
        if (toca > o * 0.2) { hay = true; for (let i = 0; i < n; i++) if (q.m[i]) S[i] = 1; }
      }
      if (!hay) continue;
      // un resto de color rodeado del todo por lo de encima (dentro de una letra) no dice nada de la forma de abajo
      const I = componentes(m, w, h, 1), libre = new Uint32Array(I.tam.length), tapado = new Uint32Array(I.tam.length), total = I.tam.reduce((a, b) => a + b, 0);
      for (let i = w; i < n - w; i++) if (!m[i]) for (const j of [i - 1, i + 1, i - w, i + w]) if (m[j]) (S[i] ? tapado : libre)[I.lab[j]]++;
      const resto = (i) => m[i] && I.tam[I.lab[i]] < total * 0.05 && (libre[I.lab[i]] < tapado[I.lab[i]] * 0.4 || I.tam[I.lab[i]] < total * 0.01);
      // las rayitas de sombra pegadas a la pieza de encima no son de la de abajo
      const dentro = distancia((i) => m[i] === 1, w, h, 1e6), nucleo = distancia((i) => !(m[i] && dentro[i] > r), w, h, 1e6), DS = distancia((i) => !S[i], w, h, 1e6);
      const duda = new Uint8Array(n); for (let i = 0; i < n; i++) duda[i] = S[i] || resto(i) || (DS[i] <= r * 2.5 && (m[i] ? nucleo[i] > r + 0.5 : D[i] <= 1.5)) ? 1 : 0;
      await espera();
      const e = Math.max(1, Math.max(w, h) / 420), W = Math.ceil(w / e), H = Math.ceil(h / e), u = new Float32Array(W * H), fijo = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = Math.min(h - 1, Math.round(y * e)) * w + Math.min(w - 1, Math.round(x * e)), j = y * W + x; fijo[j] = !duda[i] || !x || !y || x === W - 1 || y === H - 1 ? 1 : 0; u[j] = fijo[j] ? (!duda[i] && m[i] ? 1 : 0) : 0.5; }
      for (let v = 0; v < 500; v++) for (let y = 1; y < H - 1; y++) for (let j = y * W + 1; j < y * W + W - 1; j++) if (!fijo[j]) u[j] += 1.85 * ((u[j - 1] + u[j + 1] + u[j - W] + u[j + W]) / 4 - u[j]);
      await espera();
      let s = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        if (!duda[i]) { s[i] = m[i]; continue; }
        const x = Math.min(W - 1.001, (i % w) / e), y = Math.min(H - 1.001, ((i / w) | 0) / e), a = x | 0, b = y | 0, fx = x - a, fy = y - b, j = b * W + a;
        s[i] = (u[j] * (1 - fx) + u[j + 1] * fx) * (1 - fy) + (u[j + W] * (1 - fx) + u[j + W + 1] * fx) * fy > 0.5 ? 1 : 0;
      }
      const limpiar = () => {
        // fuera las islas inventadas y los huecos que solo eran letras de encima
        const F = componentes(s, w, h, 1), firme = new Float64Array(F.tam.length); for (let i = 0; i < n; i++) if (s[i] && !duda[i]) firme[F.lab[i]]++;
        for (let i = 0; i < n; i++) if (s[i] && firme[F.lab[i]] < Math.max(30, n * 0.0003)) s[i] = 0;
        const V = componentes(s, w, h, 0), visto = new Float64Array(V.tam.length); for (let i = 0; i < n; i++) if (!s[i] && !duda[i]) visto[V.lab[i]]++;
        for (let i = 0; i < n; i++) if (!s[i] && !V.toca[V.lab[i]] && visto[V.lab[i]] < n * 0.0004) s[i] = 1;
      };
      limpiar(); await espera(); s = await seguirFigura(s, duda, w, h); limpiar();
      P[k].p.m = s; P[k].p.completada = true;
    }
    piezas.forEach((p) => { p.area = p.m.reduce((a, b) => a + b, 0); });
  }
  // Devuelve una pieza por color: { nombre, color, bn, encerrado }. `encerrado`: color del fondo rodeado por el dibujo
  // (puede ser una pieza blanca encima o solo un hueco: lo decide la persona).
  async function separarColores(src, op = {}) {
    const k = Math.min(3, 1600 / Math.max(src.width, src.height)) /* una imagen chica se agranda: así no se pierden perforaciones ni salen escalones */, w = Math.round(src.width * k), h = Math.round(src.height * k), n = w * h;
    const c = lienzo(w, h), g = ctx(c); g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, px = (i) => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]];
    let vacio = null; // 1 = transparente en el archivo del cliente
    if (src.alfa) { const ca = lienzo(w, h), ga = ctx(ca); ga.drawImage(src.alfa, 0, 0, w, h); const a = ga.getImageData(0, 0, w, h).data; vacio = new Uint8Array(n); for (let i = 0; i < n; i++) vacio[i] = a[i * 4 + 3] < 128 ? 1 : 0; }
    const liso = (i) => { const x = i % w; if (x < 2 || x > w - 3 || i < 2 * w || i >= n - 2 * w) return false; for (const j of [2, 2 * w]) for (let q = 0; q < 3; q++) if (Math.abs(d[(i + j) * 4 + q] - d[(i - j) * 4 + q]) > 24) return false; return true; };
    const cubos = new Map(), borde = new Map(), suma = (M, i) => { const [r, v, a] = px(i), q = ((r >> 4) << 8) | ((v >> 4) << 4) | (a >> 4), x = M.get(q) || [0, 0, 0, 0]; x[0]++; x[1] += r; x[2] += v; x[3] += a; M.set(q, x); };
    let lisos = 0; for (let i = 0; i < n; i++) if (!(vacio && vacio[i]) && liso(i)) { suma(cubos, i); lisos++; }
    for (let x = 0; x < w; x++) { suma(borde, x); suma(borde, n - 1 - x); } for (let y = 0; y < h; y++) { suma(borde, y * w); suma(borde, y * w + w - 1); }
    const medio = (x) => [x[1] / x[0], x[2] / x[0], x[3] / x[0]], orden = (M) => [...M.values()].sort((a, b) => b[0] - a[0]);
    const papel = vacio ? [255, 255, 255] : medio(orden(borde)[0]), centros = [{ c: vacio ? [-999, -999, -999] : papel, n: 0 }]; // sin papel, ningún color es «fondo»
    for (const x of orden(cubos)) { const m = medio(x), t = centros.find((q) => tonal(q.c, m) < 34); if (t) t.n += x[0]; else centros.push({ c: m, n: x[0] }); }
    const usados = [centros[0], ...centros.slice(1).filter((q) => q.n > lisos * 0.0025).sort((a, b) => b.n - a.n).slice(0, 9)];
    await espera();
    const lab = new Int16Array(n), memo = new Map();
    for (let i = 0; i < n; i++) { const p = px(i), q = ((p[0] >> 2) << 12) | ((p[1] >> 2) << 6) | (p[2] >> 2); let v = memo.get(q); if (v === undefined) { v = vacio && usados.length > 1 ? 1 : 0; usados.forEach((u, j) => { if (tonal(u.c, p) < tonal(usados[v].c, p)) v = j; }); memo.set(q, v); } lab[i] = vacio && vacio[i] ? 0 : v; }
    // el borde suavizado entre dos colores parece un tercer color: todo lo que no tiene cuerpo se reparte entre sus vecinos
    const cuerpo = Math.max(1.5, Math.max(w, h) / 600), ok = new Uint8Array(n);
    for (let j = 0; j < usados.length; j++) {
      const m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = lab[i] === j ? 1 : 0;
      const D = distancia((i) => m[i] === 1, w, h, 1e6), cc = componentes(m, w, h, 1), max = new Float32Array(cc.tam.length);
      for (let i = 0; i < n; i++) if (m[i] && D[i] > max[cc.lab[i]]) max[cc.lab[i]] = D[i];
      const minimo = Math.max(12, n * 0.00002);
      const N = distancia((i) => !(m[i] && D[i] > cuerpo), w, h, 1e6);
      for (let i = 0; i < n; i++) if (m[i] && max[cc.lab[i]] > cuerpo && cc.tam[cc.lab[i]] > minimo && N[i] <= cuerpo * 1.8) ok[i] = 1;
      if (j % 3 === 2) await espera();
    }
    let cola = []; for (let i = 0; i < n; i++) if (ok[i]) cola.push(i);
    while (cola.length) { const sig = []; for (const i of cola) { const x = i % w; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !ok[j]) { ok[j] = 1; lab[j] = lab[i]; sig.push(j); } } cola = sig; }
    const piezas = [], hacer = (es, color, encerrado) => {
      const m = new Uint8Array(n); let t = 0; for (let i = 0; i < n; i++) if (es(i)) { m[i] = 1; t++; }
      if (t > Math.max(60, n * 0.0004)) piezas.push({ color, encerrado, area: t, m });
    };
    for (let j = 1; j < usados.length; j++) hacer((i) => lab[i] === j, usados[j].c.map(Math.round), false);
    const fondo = new Uint8Array(n); for (let i = 0; i < n; i++) fondo[i] = lab[i] === 0 ? 1 : 0;
    const cf = componentes(fondo, w, h, 1); if (!vacio) hacer((i) => fondo[i] && !cf.toca[cf.lab[i]], papel.map(Math.round), true);
    piezas.sort((a, b) => a.encerrado - b.encerrado || b.area - a.area);
    // en una foto con texturas los colores no son piezas una encima de otra: ahí no se completa nada
    let resto = 0, cuantos = 0; for (let i = 0; i < n; i += 7) if (lab[i]) { resto += tonal(usados[lab[i]].c, px(i)); cuantos++; }
    if (op.sobrepuestas && piezas.length <= 10 && resto / (cuantos || 1) < 9) { await completarDebajo(piezas, w, h); piezas.splice(0, piezas.length, ...piezas.flatMap((p) => (p.encerrado || p.completada ? [p] : grupos(p.m, w, h).map((m) => ({ ...p, m }))))); }
    return { piezas, w, h, sobrepuestas: piezas.filter((p) => p.completada).length };
  }
  // Un solo vector con las piezas elegidas (para medir, dibujar y descargar); `capas` guarda cada una.
  function juntar(capas) {
    const v = capas.map((c) => c.vector), S = (f) => v.reduce((s, x) => s + f(x), 0), parte = (q) => ({ n: S((x) => x[q].n), largoMM: S((x) => x[q].largoMM) });
    return { ...v[0], capas, formas: v.flatMap((x) => x.formas), tintaMM2: S((x) => x.tintaMM2), exterior: parte("exterior"), huecos: parte("huecos"), islas: parte("islas"),
      largoTotalMM: S((x) => x.largoTotalMM), rasterMM: S((x) => x.rasterMM), recorridoMM: S((x) => x.recorridoMM), detalleMin: S((x) => x.detalleMin), nodos: S((x) => x.nodos), rectas: S((x) => x.rectas), piezas: v.flatMap((x) => x.piezas) };
  }
  // Deja solo las piezas elegidas: el ancho real que se escribió pasa a ser el de esas piezas, no el de toda la foto.
  function elegir(capas, anchoMM) {
    const F = capas.flatMap((c) => c.vector.formas), a = Math.min(...F.map((f) => f.caja[0])), b = Math.max(...F.map((f) => f.caja[2])), t = Math.min(...F.map((f) => f.caja[1])), z = Math.max(...F.map((f) => f.caja[3]));
    const k = anchoMM / (b - a), P = (q) => [(q[0] - a) * k, (q[1] - t) * k], E = (x) => ({ n: x.n, largoMM: x.largoMM * k });
    return juntar(capas.map((c) => {
      const v = c.vector, formas = v.formas.map((f) => ({ ...f, segs: f.segs.map((s) => (s.l ? { l: s.l.map(P) } : { c: s.c.map(P) })), poli: f.poli.map(P), largoMM: f.largoMM * k, area: f.area * k * k, caja: [...P(f.caja), ...P(f.caja.slice(2))] }));
      return { ...c, vector: { ...v, formas, anchoMM, altoMM: (z - t) * k, cajaMM2: anchoMM * (z - t) * k, tintaMM2: v.tintaMM2 * k * k, exterior: E(v.exterior), huecos: E(v.huecos), islas: E(v.islas), largoTotalMM: v.largoTotalMM * k, rasterMM: v.rasterMM * k * k, recorridoMM: v.recorridoMM * k,
        detalleMin: formas.filter((f) => Math.abs(f.area) < 1 || f.caja[2] - f.caja[0] < 1 || f.caja[3] - f.caja[1] < 1).length, piezas: v.piezas.map((p) => ({ ancho: p.ancho * k, alto: p.alto * k })),
        mmPorPxFoto: v.mmPorPxFoto * k, origenFoto: [v.origenFoto[0] + a / v.mmPorPxFoto, v.origenFoto[1] + t / v.mmPorPxFoto] } };
    }));
  }
  function ponerNombres(piezas, foto, w) {
    const h = piezas[0].m.length / w;
    piezas = piezas.filter((p) => !p.nombre); // las que ya traen nombre (cristal, base, grabado) quedan como están
    for (const p of piezas) p.bn = { m: p.m, campo: gauss(Float32Array.from(p.m), w, h, 1), w, h, escala: foto.width / w };
    const veces = {}; piezas.forEach((p) => { const q = nombreColor(p.color); veces[q] = (veces[q] || 0) + 1; p.nombre = (veces[q] > 1 ? `${q} ${veces[q]}` : q) + (p.encerrado ? " de adentro" : ""); });
  }
  // Vectoriza cada pieza por separado, todas en la misma posición. Cada una: { m, color } y, si ya los tiene, bn y nombre.
  async function enPiezas(piezas, foto, w, h, op, detalle) {
    ponerNombres(piezas, foto, w); if (detalle) for (const p of piezas) if (p.detalle || (!p.exacta && !p.texto)) p.bn.detalle = p.detalle || detalle;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of piezas) for (let i = 0; i < w * h; i++) if (p.bn.m[i]) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
    const marco = [x0, y0, x1 + 1, y1 + 1], capas = [];
    for (const p of piezas) { try { capas.push({ nombre: p.nombre, color: p.color, encerrado: p.encerrado, completada: !!p.completada, ...(p.exacta ? { adelante: true } : {}), ...(p.grabar ? { grabar: true } : {}), vector: await vectorizar(p.bn, { ...op, marco, recta: p.recta }) }); } catch { /* quedó sin formas después de limpiar */ } await espera(); }
    if (!capas.length) throw new Error("No encontré colores distintos del fondo.");
    const e = foto.width / w, colocar = (v) => { v.mmPorPxFoto = op.anchoMM / ((marco[2] - marco[0]) * e); v.origenFoto = [x0 * e, y0 * e]; };
    capas.forEach((c) => colocar(c.vector));
    const vistas = capas.filter((c) => !c.encerrado);
    return { capas, vector: elegir(vistas.length ? vistas : capas, op.anchoMM) };
  }
  async function procesarPiezas(foto, op) {
    const mej = op.mejorada ? { lienzo: op.mejorada, dpi: op.dpi } : await mejorar(foto, op.anchoMM);
    const { piezas, w, h } = await separarColores(foto, { sobrepuestas: true, ...op });
    return { mejorada: mej.lienzo, dpi: mej.dpi, ...(await enPiezas(piezas, foto, w, h, op)), chica: Math.max(foto.width, foto.height) < 800 };
  }

  /* ---------- zonas de un mismo material ---------- */
  // Parte la foto en zonas separadas por bordes nítidos. Un brillo suave dentro de una hoja de metal no la parte; un canto o una luz de atrás, sí.
  async function zonas(foto, lado = 1400) {
    const k = Math.min(3, lado / Math.max(foto.width, foto.height)), w = Math.round(foto.width * k), h = Math.round(foto.height * k), n = w * h, c = lienzo(w, h), g = ctx(c); g.imageSmoothingQuality = "high"; g.drawImage(foto, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, V = [0, 1, 2].map(() => new Float32Array(n)), lin = new Float32Array(256).map((_, i) => { const v = i / 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; }), f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 0.1379);
    for (let i = 0; i < n; i++) { const r = lin[d[i * 4]], v = lin[d[i * 4 + 1]], a = lin[d[i * 4 + 2]], X = f((0.4124 * r + 0.3576 * v + 0.1805 * a) / 0.9505), Y = f(0.2126 * r + 0.7152 * v + 0.0722 * a), Z = f((0.0193 * r + 0.1192 * v + 0.9505 * a) / 1.089); V[0][i] = 116 * Y - 16; V[1][i] = 500 * (X - Y); V[2][i] = 200 * (Y - Z); }
    const L = V.map((v) => gauss(gauss(v, w, h, 1), w, h, 1)), G = new Float32Array(n); await espera();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * w + x, a = y ? -w : 0, b = y < h - 1 ? w : 0, l = x ? -1 : 0, r = x < w - 1 ? 1 : 0; let t = 0; for (const q of L) { const gx = q[o + a + r] - q[o + a + l] + 2 * (q[o + r] - q[o + l]) + q[o + b + r] - q[o + b + l], gy = q[o + b + l] - q[o + a + l] + 2 * (q[o + b] - q[o + a]) + q[o + b + r] - q[o + a + r]; t += gx * gx + gy * gy; } G[o] = Math.sqrt(t) / 8; }
    // cada punto cae hacia su vecino más parejo: los que llegan al mismo pozo son la misma zona
    const cae = new Int32Array(n); for (let i = 0; i < n; i++) { const x = i % w; let m = i, v = G[i]; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w, x ? i - w - 1 : -1, x < w - 1 ? i - w + 1 : -1, x ? i + w - 1 : -1, x < w - 1 ? i + w + 1 : -1]) if (j >= 0 && j < n && (G[j] < v || (G[j] === v && j < m))) { v = G[j]; m = j; } cae[i] = m; }
    const lab = new Int32Array(n).fill(-1); let N = 0; const pila = []; for (let i = 0; i < n; i++) { let j = i; pila.length = 0; while (lab[j] < 0 && cae[j] !== j) { pila.push(j); j = cae[j]; } if (lab[j] < 0) lab[j] = N++; for (const q of pila) lab[q] = lab[j]; }
    await espera();
    const area = new Float64Array(N), color = [0, 1, 2].map(() => new Float64Array(N)), ady = Array.from({ length: N }, () => new Map());
    for (let i = 0; i < n; i++) { area[lab[i]]++; for (let q = 0; q < 3; q++) color[q][lab[i]] += L[q][i]; }
    for (let z = 0; z < N; z++) for (let q = 0; q < 3; q++) color[q][z] /= area[z];
    const toca = (a, b, v) => { let e = ady[a].get(b); if (!e) { e = [0, 0]; ady[a].set(b, e); ady[b].set(a, e); } e[0] += v; e[1]++; };
    for (let i = 0; i < n; i++) { if (i % w < w - 1 && lab[i] !== lab[i + 1]) toca(lab[i], lab[i + 1], Math.max(G[i], G[i + 1])); if (i + w < n && lab[i] !== lab[i + w]) toca(lab[i], lab[i + w], Math.max(G[i], G[i + w])); }
    // se juntan de a dos, empezando por las que menos se distinguen
    const H = [], sube = (e) => { let i = H.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (H[p][0] <= H[i][0]) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } }, saca = () => { const r = H[0], u = H.pop(); if (H.length) { H[0] = u; let i = 0; for (;;) { let m = i; for (const j of [2 * i + 1, 2 * i + 2]) if (j < H.length && H[j][0] < H[m][0]) m = j; if (m === i) break; [H[m], H[i]] = [H[i], H[m]]; i = m; } } return r; };
    const ver = new Int32Array(N), de = new Int32Array(N).map((_, i) => i), viva = new Uint8Array(N).fill(1);
    const costo = (a, b) => { const e = ady[a].get(b); return (e[0] / e[1] + Math.hypot(color[1][a] - color[1][b], color[2][a] - color[2][b]) * 0.175) * (0.55 + 0.45 * Math.min(1, Math.min(area[a], area[b]) / 600)); };
    for (let a = 0; a < N; a++) for (const b of ady[a].keys()) if (a < b) sube([costo(a, b), a, b, 0, 0]);
    let vez = 0;
    while (H.length) {
      let [v, a, b, va, vb] = saca(); if (v > 2.2) break; if (!viva[a] || !viva[b] || ver[a] !== va || ver[b] !== vb) continue;
      if (ady[a].size < ady[b].size) [a, b] = [b, a];
      for (let q = 0; q < 3; q++) color[q][a] = (color[q][a] * area[a] + color[q][b] * area[b]) / (area[a] + area[b]); area[a] += area[b]; viva[b] = 0; de[b] = a; ver[a]++;
      for (const [q, e] of ady[b]) { ady[q].delete(b); if (q === a) continue; const o = ady[a].get(q); if (o) { o[0] += e[0]; o[1] += e[1]; } else { ady[a].set(q, e); ady[q].set(a, e); } }
      for (const q of ady[a].keys()) sube([costo(a, q), a, q, ver[a], ver[q]]);
      if (++vez % 4000 === 0) await espera();
    }
    const raiz = (z) => { while (de[z] !== z) z = de[z]; return z; }, nuevo = new Map(); for (let i = 0; i < n; i++) { const z = raiz(lab[i]); if (!nuevo.has(z)) nuevo.set(z, nuevo.size); lab[i] = nuevo.get(z); }
    const Z = [...nuevo.keys()].map((z) => ({ area: area[z], color: [0, 1, 2].map((q) => color[q][z]), ady: new Map([...ady[z]].map(([q, e]) => [nuevo.get(q), e])), orilla: 0, caja: [w, h, 0, 0] }));
    for (let i = 0; i < n; i++) { const z = Z[lab[i]], x = i % w, y = (i / w) | 0; if (!x || !y || x === w - 1 || y === h - 1) z.orilla++; const q = z.caja; if (x < q[0]) q[0] = x; if (y < q[1]) q[1] = y; if (x > q[2]) q[2] = x; if (y > q[3]) q[3] = y; }
    return { lab, zonas: Z, w, h, k, G, L, lienzo: c };
  }

  /* ---------- letras en un muro o en una foto ---------- */
  // Recorre los puntos de un círculo agrandado en `mas`; `cb(índice, distancia al centro)`.
  let anchoCirculo = 0, altoCirculo = 0;
  function circulo(b, mas, cb) { const R = b.r + mas; for (let y = Math.max(0, Math.floor(b.y - R)); y <= Math.min(altoCirculo - 1, b.y + R); y++) for (let x = Math.max(0, Math.floor(b.x - R)); x <= Math.min(anchoCirculo - 1, b.x + R); x++) { const t = Math.hypot(x - b.x, y - b.y); if (t <= R) cb(y * anchoCirculo + x, t); } }
  // Bolas y puntos redondos: donde muchos bordes apuntan al mismo centro. No cuenta una letra O.
  function bolas(z, s, m, w, h, raro) {
    anchoCirculo = w; altoCirculo = h; const { G, L } = z, n = w * h, e = Math.max(2, Math.round(Math.max(w, h) / 550)), W = Math.ceil(w / e), H = Math.ceil(h / e), M = Math.max(w, h), r0 = M * 0.014, r1 = M * 0.075, paso = Math.max(1, e * 1.2), pts = [];
    for (let y = 2; y < h - 2; y += 2) for (let x = 2; x < w - 2; x += 2) { const i = y * w + x; if (G[i] < 3) continue; let gx = 0, gy = 0, t = 0; for (const q of L) { const a = q[i + 1] - q[i - 1], b = q[i + w] - q[i - w], v = a * a + b * b; if (v > t) { t = v; gx = a; gy = b; } } t = Math.sqrt(t); if (t > 0) pts.push([x, y, gx / t, gy / t]); }
    const cand = []; for (let r = r0; r <= r1; r += paso) { const acc = new Float32Array(W * H); for (const [x, y, a, b] of pts) for (const g of [r, -r]) { const X = Math.round((x + a * g) / e), Y = Math.round((y + b * g) / e); if (X > 0 && Y > 0 && X < W - 1 && Y < H - 1) acc[Y * W + X]++; } const q = gauss(acc, W, H, 1), pide = (2 * Math.PI * r) / 90; for (let i = W + 1; i < W * H - W - 1; i++) if (q[i] > pide && q[i] >= q[i - 1] && q[i] >= q[i + 1] && q[i] >= q[i - W] && q[i] >= q[i + W]) cand.push({ x: (i % W) * e, y: ((i / W) | 0) * e, r }); }
    // se afina cada candidato y se mide cuánto de su contorno es borde de verdad
    const nota = (x, y, r) => { let a = 0, t = 0; for (let v = 0; v < 72; v++) { const c = Math.cos((v * Math.PI) / 36), q = Math.sin((v * Math.PI) / 36), X = Math.round(x + c * r), Y = Math.round(y + q * r); if (X < 2 || Y < 2 || X >= w - 2 || Y >= h - 2) continue; const i = Y * w + X; let gx = 0, gy = 0, u = 0; for (const f of L) { const g1 = f[i + 1] - f[i - 1], g2 = f[i + w] - f[i - w], k = g1 * g1 + g2 * g2; if (k > u) { u = k; gx = g1; gy = g2; } } u = Math.sqrt(u) || 1; if (G[i] > 1.6 && Math.abs(gx * c + gy * q) / u > 0.86) { a++; t += Math.min(12, G[i]); } } return [a / 72, t / 72]; };
    const buenos = [], afinar = (c) => { let m2 = nota(c.x, c.y, c.r); if (m2[0] < 0.3) return m2; for (let d = e * 1.5; d >= 0.5; d /= 2) for (let hubo = true; hubo;) { hubo = false; for (const [a, b, g] of [[d, 0, 0], [-d, 0, 0], [0, d, 0], [0, -d, 0], [0, 0, d], [0, 0, -d]]) { const v = nota(c.x + a, c.y + b, c.r + g); if (v[0] + v[1] * 0.04 > m2[0] + m2[1] * 0.04 + 1e-6) { m2 = v; c.x += a; c.y += b; c.r += g; hubo = true; } } } return m2; }; for (const c of cand) { const m2 = afinar(c); if (m2[0] >= 0.5 && c.r >= r0 && c.r <= r1 * 1.1) buenos.push({ ...c, nota: m2[0] + m2[1] * 0.03, firme: m2[0] }); }
    buenos.sort((a, b) => b.nota * Math.sqrt(b.r) - a.nota * Math.sqrt(a.r)); const quedan = [];
    for (const b of buenos) {
      if (b.firme < 0.7) continue;
      if (quedan.some((q) => Math.hypot(q.x - b.x, q.y - b.y) < Math.max(q.r, b.r) * 0.85)) continue;
      let t = 0, k = 0, fuera = 0, kf = 0; const tinte = []; circulo(b, b.r * 0.35, (i, d) => { if (d > b.r * 1.15) { kf++; fuera += m[i]; } if (d <= b.r) { k++; t += m[i]; if (!(i % 3)) tinte.push(raro(i)); } }); const f = t / k; tinte.sort((x, y) => x - y);
      if (f > (b.firme > 0.9 ? 0.88 : 0.93) && fuera < kf * 0.25) quedan.push({ ...b, lleno: true }); else if (f < 0.8 && tinte[tinte.length >> 1] > 4) quedan.push({ ...b, lleno: false }); // el hueco de una letra tiene el color del muro; una bola no
    }
    // una bola sola dentro de una foto suele ser otra cosa (un ojal, un foco): se piden al menos tres
    const dentro = quedan.filter((b) => { let c = 0, k = 0; circulo(b, b.r * 0.5, (i, d) => { if (d > b.r * 1.1) { k++; c += s[i]; } }); return b.lleno || c > k * 0.25; });
const llenas = dentro.filter((b) => b.lleno), junto = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r < Math.max(a.r, b.r) * 1.2;
    let grupo = []; for (const b of dentro) if (!b.lleno) { const g = [b]; for (const a of g) for (const c of dentro) if (!c.lleno && !g.includes(c) && junto(a, c)) g.push(c); if (g.length > grupo.length) grupo = g; }
    if (grupo.length < 3) grupo = []; // ya hay una molécula: se completan las bolas del mismo tamaño que se ven peor
    if (grupo.length) {
      const libre = (x, y, r) => grupo.every((a) => Math.hypot(a.x - x, a.y - y) > (a.r + r) * 0.95), radios = [...new Set(grupo.map((b) => Math.round(b.r)))];
      for (let v = 0; v < 4; v++) { let m2 = null; for (const a of grupo) for (const r of radios) for (let y = a.y - (a.r + r) * 1.7; y <= a.y + (a.r + r) * 1.7; y += e * 1.5) for (let x = a.x - (a.r + r) * 1.7; x <= a.x + (a.r + r) * 1.7; x += e * 1.5) { if (x < r || y < r || x > w - r || y > h - r || !libre(x, y, r) || raro(Math.round(y) * w + Math.round(x)) < 4) continue; const q = nota(x, y, r); if (q[0] > 0.3 && (!m2 || q[0] > m2.q)) m2 = { x, y, r, q: q[0] }; }
        if (!m2) break; const q = afinar(m2); if (q[0] < 0.62 || !libre(m2.x, m2.y, m2.r)) break; grupo.push({ x: m2.x, y: m2.y, r: m2.r, lleno: false, nota: q[0] }); }
    }
    if (llenas.length >= 3) for (const b of [...buenos].sort((x, y) => y.nota - x.nota)) if (llenas.some((a) => Math.abs(a.r - b.r) < a.r * 0.15 && Math.hypot(a.x - b.x, a.y - b.y) < a.r * 9) && llenas.every((a) => Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r)) { let t = 0, k = 0, fuera = 0, kf = 0; circulo(b, b.r * 0.35, (i, d) => { if (d <= b.r) { k++; t += m[i]; } else if (d > b.r * 1.15) { kf++; fuera += m[i]; } }); if (t > k * 0.75 && fuera < kf * 0.25) llenas.push({ ...b, lleno: true }); }
    // en una fila de bolas iguales, la que salió de otro tamaño se vuelve a buscar con el de sus compañeras
    if (llenas.length >= 4) for (const b of llenas) { const o = llenas.filter((a) => a !== b).map((a) => a.r).sort((x, y) => x - y), r = o[o.length >> 1]; if (o[o.length - 1] > o[0] * 1.2 || Math.abs(b.r / r - 1) < 0.1 || Math.abs(b.r / r - 1) > 0.35) continue; let m2 = null; const g = b.r * 0.45; for (let y = b.y - g; y <= b.y + g; y++) for (let x = b.x - g; x <= b.x + g; x++) { const q = nota(x, y, r), v = q[0] + q[1] * 0.04; if (!m2 || v > m2.v) m2 = { x, y, v, q: q[0] }; } if (m2 && m2.q > 0.55) Object.assign(b, { x: m2.x, y: m2.y, r }); }
    return [...(llenas.length >= 3 ? llenas : []), ...grupo];
  }
  // Deja limpio lo que el metal ensucia: sin rayitas del canto junto a una figura grande, sin rajaduras pegadas a su borde y con el borde parejo.
  // Las puntas y los calados con cuerpo no se tocan. `ajeno`: puntos que ya son de otra pieza.
  // Una letra (tiene otra de su mismo alto en el mismo renglón) conserva sus esquinas y sus calados.
  function pulir(p, w, h, hondo, ajeno = () => false) {
    const figura = (F) => { const K = F.tam.map(() => [w, h, 0, 0]); for (let i = 0; i < w * h; i++) if (p[i]) { const q = K[F.lab[i]], x = i % w, y = (i / w) | 0; if (x < q[0]) q[0] = x; if (y < q[1]) q[1] = y; if (x > q[2]) q[2] = x; if (y > q[3]) q[3] = y; } return F.tam.map((t, j) => { const a = K[j], al = a[3] - a[1] + 1; return t > w * h * 0.004 && !K.some((b, i) => i !== j && F.tam[i] > t * 0.2 && Math.abs(b[1] - a[1]) < al * 0.1 && Math.abs(b[3] - a[3]) < al * 0.1); }); };
    const n = w * h, F = componentes(p, w, h, 1), grande = figura(F), E = distancia((i) => p[i] === 1, w, h, 1e6), max = new Float32Array(F.tam.length); if (!grande.some(Boolean)) return;
    for (let i = 0; i < n; i++) if (p[i] && E[i] > max[F.lab[i]]) max[F.lab[i]] = E[i];
    const D = distancia((i) => !(p[i] && grande[F.lab[i]]), w, h, 1e6), cerca = F.tam.map(() => 1e6); for (let i = 0; i < n; i++) if (p[i] && !grande[F.lab[i]] && D[i] < cerca[F.lab[i]]) cerca[F.lab[i]] = D[i];
    for (let i = 0; i < n; i++) if (p[i] && !grande[F.lab[i]] && max[F.lab[i]] < hondo * 2.6 && cerca[F.lab[i]] < hondo * 3) p[i] = 0;
    // huecos: fuera los chicos y los que corren pegados al borde de afuera
    const H = componentes(p, w, h, 0), Q = H.tam.map(() => [0, 0]), A = distancia((i) => !(!p[i] && H.toca[H.lab[i]]), w, h, 1e6), de = new Int32Array(H.tam.length).fill(-1); for (let i = w; i < n - w; i++) if (!p[i] && !H.toca[H.lab[i]]) { const q = Q[H.lab[i]]; q[0] += A[i]; for (const j of [i - 1, i + 1, i - w, i + w]) if (p[j]) de[H.lab[i]] = F.lab[j]; }
    for (let i = 0; i < n; i++) if (!p[i] && !H.toca[H.lab[i]] && grande[de[H.lab[i]]] && (H.tam[H.lab[i]] < n * 0.00012 || (H.tam[H.lab[i]] < n * 0.0015 && Q[H.lab[i]][0] / H.tam[H.lab[i]] < hondo * 4.5))) p[i] = 1;
    // rajaduras del canto: una ranura angosta que deja una tirita suelta a un lado se cierra; una nervadura, con cuerpo a los dos lados, queda
    for (let v = 0; v < 2; v++) { const G = componentes(p, w, h, 1), gr = figura(G), en = (i) => p[i] === 1 && gr[G.lab[i]], N = distancia((i) => !en(i), w, h, 1e6), M = distancia((i) => N[i] <= hondo * 1.9, w, h, 1e6), I = distancia(en, w, h, 1e6), Y = distancia((i) => I[i] <= hondo * 1.9, w, h, 1e6), ran = new Uint8Array(n); for (let i = 0; i < n; i++) if (!p[i] && M[i] > hondo * 1.8 && !ajeno(i)) ran[i] = 1;
      const X = componentes(ran, w, h, 1), roza = X.tam.map(() => [0, 0, -1]); for (let i = w; i < n - w; i++) if (ran[i]) for (const j of [i - 1, i + 1, i - w, i + w]) if (en(j)) { const q = roza[X.lab[i]]; q[0]++; if (Y[j] > hondo * 2.2) q[1]++; if (q[2] < 0) q[2] = G.lab[j]; else if (q[2] !== G.lab[j]) q[1] = -1e6; /* no junta dos figuras */ } let hubo = false; for (let i = 0; i < n; i++) if (ran[i] && roza[X.lab[i]][1] > roza[X.lab[i]][0] * 0.25) { p[i] = 1; hubo = true; } if (!hubo) break; }
    // borde parejo: se acepta cada retoque solo si es poco profundo (una punta se perdería entera, así que queda)
    for (const s of [hondo * 1.5, hondo * 2.5]) { const su = gauss(Float32Array.from(p), w, h, Math.round(s)), dif = new Uint8Array(n), G = componentes(p, w, h, 1), gr = figura(G), N = distancia((i) => !(p[i] && gr[G.lab[i]]), w, h, 1e6); for (let i = 0; i < n; i++) { const v = su[i] > 0.5 ? 1 : 0; if (v !== p[i] && (p[i] ? gr[G.lab[i]] : N[i] < hondo * 2 && !ajeno(i))) dif[i] = 1; }
      const X = componentes(dif, w, h, 1), a = distancia((i) => su[i] > 0.5, w, h, 1e6), b = distancia((i) => su[i] <= 0.5, w, h, 1e6), hon = new Float32Array(X.tam.length); for (let i = 0; i < n; i++) if (dif[i]) hon[X.lab[i]] = Math.max(hon[X.lab[i]], p[i] ? b[i] : a[i]); for (let i = 0; i < n; i++) if (dif[i] && hon[X.lab[i]] < s * 0.75) p[i] = p[i] ? 0 : 1; }
  }
  // Bolitas y puntos que se tocan: se separan por el cuello y cada uno se dibuja como óvalo exacto. Una letra no pasa: no es un óvalo.
  function redondas(p, w, h, hondo) {
    const n = w * h, F = componentes(p, w, h, 1), E = distancia((i) => p[i] === 1, w, h, 1e6), porF = F.tam.map(() => []); for (let i = 0; i < n; i++) if (p[i] && F.tam[F.lab[i]] < n * 0.02 && F.tam[F.lab[i]] > n * 0.0008) porF[F.lab[i]].push(i);
    for (const P of porF) { if (!P.length) continue; const O = P.slice().sort((a, b) => E[b] - E[a]), C = []; for (const i of O) { if (E[i] < hondo * 2) break; const x = i % w, y = (i / w) | 0; if (C.every((c) => Math.hypot(c.x - x, c.y - y) > c.r + E[i] * 0.75)) C.push({ x, y, r: E[i], m: [0, 0, 0, 0, 0, 0] }); }
      if (!C.length || C.length > 6) continue; const rm = Math.max(...C.map((c) => c.r)), motas = new Set(C.filter((c) => c.r < rm * 0.5)); const suyo = new Map(); for (const i of P) { const x = i % w, y = (i / w) | 0; let k = 0, t = 1e9; C.forEach((c, j) => { const d = Math.hypot(c.x - x, c.y - y) / c.r; if (d < t) { t = d; k = j; } }); suyo.set(i, k); const m = C[k].m; m[0]++; m[1] += x; m[2] += y; m[3] += x * x; m[4] += y * y; m[5] += x * y; }
      const ov = C.map(({ m }) => { const x = m[1] / m[0], y = m[2] / m[0], a = m[3] / m[0] - x * x, b = m[4] / m[0] - y * y, c = m[5] / m[0] - x * y, d = a * b - c * c; return { x, y, es: (X, Y) => ((X - x) ** 2 * b + (Y - y) ** 2 * a - 2 * (X - x) * (Y - y) * c) / d, lado: Math.sqrt((a + b - Math.hypot(a - b, 2 * c)) / (a + b + Math.hypot(a - b, 2 * c))), area: 4 * Math.PI * Math.sqrt(d), m }; });
      let bien = 0; for (const i of P) { const k = suyo.get(i); if (ov[k].es(i % w, (i / w) | 0) <= 4) bien++; } if (bien < P.length * 0.93 || ov.some((o, j) => !motas.has(C[j]) && (o.lado < 0.6 || Math.abs(o.area - o.m[0]) > o.m[0] * 0.12))) continue;
      for (const i of P) p[i] = 0; const aire = C.length > 1 ? 1 - hondo * 0.5 / Math.min(...C.map((c) => c.r)) : 1; for (const [j, o] of ov.entries()) { if (motas.has(C[j])) continue; const R = Math.ceil(Math.sqrt(o.area) * 1.2); for (let y = Math.max(0, Math.round(o.y) - R); y <= Math.min(h - 1, o.y + R); y++) for (let x = Math.max(0, Math.round(o.x) - R); x <= Math.min(w - 1, o.x + R); x++) if (o.es(x, y) <= 4 * aire * aire) { if (ov.every((q) => q === o || q.es(x, y) / 4 > o.es(x, y) / 4 + 0.12)) p[y * w + x] = 1; } } }
  }
  // Lo que haría un diseñador al calcar: figuras enteras aunque tengan brillos, sin manchas sueltas, y cada color como pieza aparte.
  // `m`: lo encontrado por contraste (1 = letra o figura). Devuelve la forma corregida y, si hay varios colores, las piezas.
  async function calcar(foto, m, w, h, claro) {
    const n = w * h, z = await zonas(foto, Math.max(w, h)); if (z.w !== w || z.h !== h) return { m };
    const { lab, zonas: Z, L } = z, cubre = new Float64Array(Z.length); for (let i = 0; i < n; i++) if (m[i]) cubre[lab[i]]++;
    // color del muro según cuánta luz recibe: se mide en el anillo que rodea a las figuras
    const D = distancia((i) => !m[i], w, h, 1e6), cajon = Array.from({ length: 14 }, () => [[], []]), muroL = []; const e1 = Math.max(3, w / 400), e2 = Math.max(w, h) / 45;
    for (let i = 0; i < n; i += 3) if (!m[i] && D[i] > e1 && D[i] < e2 && Z[lab[i]].color[0] < 99) { const q = Math.min(13, Math.max(0, (L[0][i] / 7.5) | 0)); cajon[q][0].push(L[1][i]); cajon[q][1].push(L[2][i]); muroL.push(L[0][i]); }
    if (muroL.length < 100) return { m };
    const mediana = (a) => { a.sort((x, y) => x - y); return a[a.length >> 1]; }, luz = mediana(muroL);
    // una figura que el contraste no vio no puede contar como muro: es más oscura, está encerrada y tiene otro color
    const vistos = [[], []]; for (const c of cajon) { for (const v of c[0]) vistos[0].push(v); for (const v of c[1]) vistos[1].push(v); }
    const medio = vistos.map(mediana), ajena = Z.map((q) => !q.orilla && q.area > n * 0.008 && q.area < n * 0.4 && q.color[0] < luz - 8 && Math.hypot(q.color[1] - medio[0], q.color[2] - medio[1]) > 8);
    if (ajena.some((v) => v)) { for (const c of cajon) c[0].length = c[1].length = 0; for (let i = 0; i < n; i += 3) if (!m[i] && D[i] > e1 && D[i] < e2 && Z[lab[i]].color[0] < 99 && !ajena[lab[i]]) { const q = Math.min(13, Math.max(0, (L[0][i] / 7.5) | 0)); cajon[q][0].push(L[1][i]); cajon[q][1].push(L[2][i]); } }
    const tonos = cajon.map((c, i) => (c[0].length > muroL.length * 0.03 ? [i * 7.5 + 3.75, mediana(c[0]), mediana(c[1])] : null)).filter(Boolean);
    const tono = (l) => { let a = tonos[0], b = tonos[tonos.length - 1]; if (l <= a[0]) return a; if (l >= b[0]) return b; for (let i = 1; i < tonos.length; i++) if (l <= tonos[i][0]) { const p = tonos[i - 1], q = tonos[i], f = (l - p[0]) / (q[0] - p[0]); return [l, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f]; } return b; };
    const otroColor = (c) => { const t = tono(c[0]); return Math.hypot(c[1] - t[1], c[2] - t[2]); };
    const lejos = (c) => Math.min(...tonos.map((t) => Math.hypot(c[1] - t[1], c[2] - t[2]))); // un resplandor cálido sigue siendo muro
    const borde = (q) => { let a = 0, b = 0; for (const [, e] of q.ady) { a += e[0]; b += e[1]; } return [a / (b || 1), b]; };
    const cercaDe = new Float32Array(Z.length).fill(1e6); for (let i = 0; i < n; i++) if (D[i] < cercaDe[lab[i]]) cercaDe[lab[i]] = D[i];
    // lo más oscuro que el muro no puede ser resplandor: basta con que su color sea otro
    const va = Z.map((q, i) => { if (q.orilla || q.area > n * 0.4) return 0; const c = cubre[i] / q.area; if (c > 0.5) return 1; if (q.area < n * 0.0012) return 0; if (q.area < n * 0.0015 || lejos(q.color) < (q.color[0] - luz < -8 ? 2.5 : 5.5) || borde(q)[0] < 2.5 || cercaDe[i] > e1 * 2.5) return 0; if (otroColor(q.color) > (q.color[0] - luz < -8 && q.area > n * 0.008 ? 7 : 10)) return 2; const f = q.color[0] - luz; return lejos(q.color) >= 5.5 && q.area > n * 0.003 && (claro ? f > 5 : f < -5) && borde(q)[0] > 2.8 && c > 0.02 ? 2 : 0; });
    const nuevas = va.some((v) => v === 2);
    // los pedazos chicos (un brillo, un reflejo) que quedan rodeados por una figura grande son de esa figura
    for (let v = 0; v < 3; v++) Z.forEach((q, i) => { if (va[i] || q.orilla || q.area > n * 0.004) return; let a = 0, b = 0, t = 0; for (const [j, e] of q.ady) { b += e[1]; if (va[j] && Z[j].area > n * 0.0012 && e[1] > a) { a = e[1]; t = e[0]; } } if (a > b * 0.5 && (t / a < 3 || cubre[i] > q.area * 0.3)) va[i] = 3; });
    // un degradado (de azul a gris) pasa por un tono igual al del muro: la zona del medio, unida sin borde a dos zonas de la figura, es de la figura
    const puentes = []; Z.forEach((q, i) => { if (va[i] || q.orilla || q.area > n * 0.004 || q.area < n * 0.0003) return; const u = [...q.ady].filter(([j, e]) => va[j] && Z[j].area > n * 0.0012 && e[1] > e1 * 5 && e[0] / e[1] < 1.6); if (u.length < 2 || u.reduce((t, [, e]) => t + e[1], 0) < borde(q)[1] * 0.35) return; puentes.push([i, u.map(([j]) => j)]); }); for (const [i] of puentes) va[i] = 3;
    const s = Uint8Array.from(m); for (const [i, u] of puentes) { const t = new Set([i, ...u]); for (let j = 0; j < n; j++) if (t.has(lab[j])) s[j] = 1; } if (nuevas) for (let i = 0; i < n; i++) if (va[lab[i]] >= 2 || (va[lab[i]] === 1 && Z[lab[i]].area > n * 0.0012 && cubre[lab[i]] > Z[lab[i]].area * 0.8)) s[i] = 1;
    // un resplandor pegado al canto de una figura grande no es parte de ella
    if (nuevas) { const F = componentes(m, w, h, 1), sobra = Z.map((q, i) => !va[i] && q.area > n * 0.0004 && cubre[i] < q.area * 0.5 && lejos(q.color) < 6); for (let i = 0; i < n; i++) if (s[i] && sobra[lab[i]] && F.lab[i] >= 0 && F.tam[F.lab[i]] > n * 0.01) s[i] = 0; }
    // fuera las manchas sueltas: chicas, lejos de todo y sin una letra a su lado en el mismo renglón
    const cc = componentes(s, w, h, 1), K = cc.tam.map(() => [w, h, 0, 0]); for (let i = 0; i < n; i++) if (s[i]) { const q = K[cc.lab[i]], x = i % w, y = (i / w) | 0; if (x < q[0]) q[0] = x; if (y < q[1]) q[1] = y; if (x > q[2]) q[2] = x; if (y > q[3]) q[3] = y; }
    const grande = K.map((q) => Math.max(q[2] - q[0], q[3] - q[1]) + 1), mayor = Math.max(...grande), firmes = K.map((_, i) => grande[i] > mayor * 0.12), sep = (a, b) => Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));
    for (let hubo = true; hubo;) { hubo = false; K.forEach((q, i) => { if (firmes[i]) return; const alto = q[3] - q[1] + 1; if (K.some((o, j) => { if (!firmes[j]) return false; const g = sep(q, o), fila = Math.min(q[3], o[3]) - Math.max(q[1], o[1]), ho = o[3] - o[1] + 1; return g < grande[i] * 1.2 + e1 * 2 || (fila > Math.min(alto, ho) * 0.5 && Math.max(alto, ho) < Math.min(alto, ho) * 2.2 && g < Math.max(alto, ho) * 4); })) { firmes[i] = true; hubo = true; } }); }
    for (let i = 0; i < n; i++) if (s[i] && !firmes[cc.lab[i]]) s[i] = 0;
    // bolas y puntos: el círculo se dibuja exacto
    const raroEn = (i) => lejos([0, L[1][i], L[2][i]]), B = bolas(z, s, m, w, h, raroEn), hondo = 3 * Math.max(1, Math.round(w / 800));
    // colores: zonas grandes primero; las chicas y las letras toman el color que más se les parece
    const difiere = (a, b) => Math.hypot((a[0] - b[0]) * 0.35, a[1] - b[1], a[2] - b[2]), clases = [], aporta = Z.map((q, i) => [q, i]).filter(([q, i]) => va[i] && q.area > n * 0.0012).sort((a, b) => b[0].area - a[0].area);
    for (const [q] of aporta) { let c = clases.find((k) => difiere(k.color, q.color) < 15); if (!c) { c = { color: q.color.slice(), area: 0 }; clases.push(c); } for (let v = 0; v < 3; v++) c.color[v] = (c.color[v] * c.area + q.color[v] * q.area) / (c.area + q.area); c.area += q.area; }
    const varias = clases.filter((c) => c.area > n * 0.004), croma = (c) => Math.hypot(c.color[1], c.color[2]);
    const distintas = varias.some((a) => varias.some((b) => Math.hypot(a.color[1] - b.color[1], a.color[2] - b.color[2]) > 22 && Math.max(croma(a), croma(b)) > 18)), sueltas = B.filter((b) => !b.lleno);
    const bolitas = (p) => { const van = B.filter((b) => b.lleno && p[Math.round(b.y) * w + Math.round(b.x)]); for (const b of van) circulo(b, hondo * 1.3, (i, t) => { p[i] = t <= b.r ? 1 : 0; }); for (const b of van) circulo(b, 0, (i) => { p[i] = 1; }); }; // cada una se separa apenas de lo que la rodea
    for (const b of B) if (b.lleno) s[Math.round(b.y) * w + Math.round(b.x)] = 1; bolitas(s);
    if (!distintas && !sueltas.length) { if (nuevas) { pulir(s, w, h, hondo); bolitas(s); redondas(s, w, h, hondo); } return { m: s, bolas: B.filter((b) => b.lleno) }; }
    const clase = Z.map((q) => { let m2 = 0; varias.forEach((c, j) => { if (difiere(c.color, q.color) < difiere(varias[m2].color, q.color)) m2 = j; }); return m2; });
    for (const [i, u] of puentes) { const t = u.filter((j) => croma({ color: Z[j].color }) > 18).sort((a, b) => Z[b].area - Z[a].area)[0]; if (t !== undefined) for (const j of [i, ...u]) if (croma({ color: Z[j].color }) < 18) clase[j] = clase[t]; } // todo el degradado es una sola pieza, del color que tiene
    const P = varias.map(() => new Uint8Array(n)), J = componentes(s, w, h, 1), votos = J.tam.map(() => new Float64Array(varias.length)); for (let i = 0; i < n; i++) if (s[i]) votos[J.lab[i]][clase[lab[i]]]++;
    for (let i = 0; i < n; i++) if (s[i]) { const j = J.lab[i], v = votos[j], g2 = v.indexOf(Math.max(...v)), q = Z[lab[i]]; P[q.area > n * 0.0012 && va[lab[i]] ? clase[lab[i]] : J.tam[j] < n * 0.02 && v[g2] > J.tam[j] * 0.7 ? g2 : clase[lab[i]]][i] = 1; }
    // un canto o un reflejo no hacen pieza: cada color se queda con sus partes con cuerpo y el resto va con su vecino
    const dueno = new Int16Array(n).fill(-1); P.forEach((p, j) => { const E = distancia((i) => p[i] === 1, w, h, 1e6), q = componentes(p, w, h, 1), max = new Float32Array(q.tam.length); for (let i = 0; i < n; i++) if (p[i] && E[i] > max[q.lab[i]]) max[q.lab[i]] = E[i]; const N = distancia((i) => !(p[i] && E[i] > hondo), w, h, 1e6); for (let i = 0; i < n; i++) if (p[i] && (max[q.lab[i]] > hondo ? N[i] <= hondo * 1.6 : J.tam[J.lab[i]] < n * 0.003 && q.tam[q.lab[i]] > J.tam[J.lab[i]] * 0.3)) dueno[i] = j; });
    const gris = varias.map((c) => croma(c) < 12), color2 = J.tam.map(() => 0); for (let i = 0; i < n; i++) if (s[i] && dueno[i] >= 0 && !gris[dueno[i]]) color2[J.lab[i]]++;
    varias.forEach((_, j) => { if (!gris[j]) return; const p = new Uint8Array(n); for (let i = 0; i < n; i++) p[i] = dueno[i] === j ? 1 : 0; const q = componentes(p, w, h, 1); for (let i = 0; i < n; i++) if (p[i] && q.tam[q.lab[i]] < n * 0.0035 && color2[J.lab[i]] > J.tam[J.lab[i]] * 0.4) dueno[i] = -1; });
    varias.forEach((_, j) => { const p = new Uint8Array(n); for (let i = 0; i < n; i++) p[i] = dueno[i] === j ? 1 : 0; const q = componentes(p, w, h, 1); for (let i = 0; i < n; i++) if (p[i] && q.tam[q.lab[i]] < n * 0.0006 && J.tam[J.lab[i]] > q.tam[q.lab[i]] * 4) dueno[i] = -1; });
    // En una figura con degradado, cada cara es su zona grande: el canto (otro tono, contra el muro) queda afuera y las puntas que se confundían con el muro vuelven a entrar.
    const unidas = [];
    for (const [i0, u] of puentes) {
      const ab = (a, b) => Math.hypot(Z[a].color[1] - Z[b].color[1], Z[a].color[2] - Z[b].color[2]), cr = (j) => croma({ color: Z[j].color }), chica = (j) => !Z[j].orilla && Z[j].area < n * 0.0012, tinta = u.filter((j) => cr(j) > 18).sort((a, b) => Z[b].area - Z[a].area)[0], cinta = u.filter((j) => cr(j) < 18).sort((a, b) => Z[b].area - Z[a].area)[0]; if (tinta === undefined || cinta === undefined) continue;
      const otra = [...Z[cinta].ady].filter(([j, e]) => va[j] && !u.includes(j) && j !== i0 && Z[j].area > n * 0.004 && ab(j, cinta) < 6 && e[1] > e1 * 5).sort((a, b) => b[1][1] - a[1][1])[0]?.[0]; if (otra === undefined) continue;
      const cj = clase[otra], ct = clase[tinta], tono2 = (j) => Math.atan2(Z[j].color[2], Z[j].color[1]), giro = (a, b) => { const d = Math.abs(tono2(a) - tono2(b)); return Math.min(d, 2 * Math.PI - d); };
      const pone2 = new Map([[otra, cj], [tinta, ct], [cinta, ct], [i0, ct]]); const cintas = new Set(); let cola2 = [otra, tinta, cinta, i0];
      while (cola2.length) { const sig = []; for (const a of cola2) { const c = pone2.get(a); if (c === -1 && a !== otra) { for (const [b, e] of Z[a].ady) if (!pone2.has(b) && chica(b) && va[b] && e[1] > 3 && cr(b) < 24 && ab(b, a) < 9 && ab(b, otra) > 7 && ab(b, cinta) > 7) { pone2.set(b, -1); sig.push(b); } continue; } for (const [b, e] of Z[a].ady) { if (pone2.has(b) || !chica(b) || e[1] <= 3) continue; const suya = [...Z[b].ady].filter(([, f]) => f[1] > 8).sort((p, q) => p[1][0] / p[1][1] - q[1][0] / q[1][1])[0]?.[0]; let v = null; if ((suya === cinta || cintas.has(suya)) && ab(b, cinta) < 16) { v = ct; cintas.add(b); } else if (c === cj) v = ab(b, otra) < 5.5 && e[0] / e[1] < 6 ? cj : va[b] && ab(b, otra) > 7 && Z[b].color[2] > Z[otra].color[2] ? -1 : null; else if (a !== cinta && a !== i0 && va[b]) v = cr(b) < cr(tinta) * 0.75 && giro(b, tinta) > 0.17 ? -1 : ct; if (v !== null) { pone2.set(b, v); sig.push(b); } } } cola2 = sig; }
      // La punta de color que sube afinándose al lado de la otra: son pedacitos casi sin color, pero siguen a la pieza de color y no a la clara.
      for (let cambio = true; cambio; ) { cambio = false; for (let b = 0; b < Z.length; b++) { if (pone2.has(b) || clase[b] === ct || !va[b] || !chica(b) || Z[b].color[2] > Z[cinta].color[2] + 6) continue; const E = [...Z[b].ady].filter(([j, e]) => e[1] >= 6 && va[j]), de = (es) => Math.min(99, ...E.filter(([j]) => es(j)).map(([, e]) => e[0] / e[1])), color = de((j) => (pone2.has(j) ? pone2.get(j) === ct : clase[j] === ct && Z[j].area > 0)), clara = de((j) => pone2.get(j) === cj); if (color < 8 && color < clara) { pone2.set(b, ct); cambio = true; } } }
      // Un pedazo del canto que se pegó a la cara por tener casi su color: si se parece más al canto de al lado que a la cara, es canto.
      for (let cambio = true; cambio; ) { cambio = false; for (const [b, v] of pone2) { if (v !== ct || !chica(b)) continue; const E = [...Z[b].ady].filter(([j, e]) => e[1] >= 8 && pone2.has(j)).map(([j, e]) => [pone2.get(j), e[0] / e[1]]), de = (x) => Math.min(99, ...E.filter((q) => q[0] === x).map((q) => q[1])); if (de(-1) < de(ct)) { pone2.set(b, -1); cambio = true; } } }
      unidas.push([cj, ct]);
      for (let i = 0; i < n; i++) { const v = pone2.get(lab[i]); if (v === undefined) continue; dueno[i] = v; s[i] = v < 0 ? 0 : 1; }
    }
    let cola = []; for (let i = 0; i < n; i++) if (dueno[i] >= 0) cola.push(i); while (cola.length) { const sig = []; for (const i of cola) for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < n && s[j] && dueno[j] < 0) { dueno[j] = dueno[i]; sig.push(j); } cola = sig; }
    const rgb = (es) => { const c = ctx(z.lienzo).getImageData(0, 0, w, h).data, t = [0, 0, 0]; let k = 0; for (let i = 0; i < n; i += 5) if (es(i)) { k++; for (let v = 0; v < 3; v++) t[v] += c[i * 4 + v]; } return t.map((v) => Math.round(v / (k || 1))); };
    let piezas = varias.map((_, j) => { const p = new Uint8Array(n); for (let i = 0; i < n; i++) p[i] = dueno[i] === j ? 1 : 0; return { m: p, encerrado: false, lab: varias[j].color, unida: unidas.find((u) => u.includes(j)) }; });
    if (sueltas.length) { // la molécula va encima: sale aparte, con sus barras, y lo de abajo se completa
      const mol = new Uint8Array(n), tapa = new Uint8Array(n), rm = Math.min(...sueltas.map((b) => b.r)); for (const b of sueltas) { circulo(b, 0, (i) => { mol[i] = 1; }); circulo(b, hondo * 0.7, (i) => { tapa[i] = 1; }); }
      for (const a of sueltas) for (const b of sueltas) { const d = Math.hypot(a.x - b.x, a.y - b.y), hueco = d - a.r - b.r; if (a === b || a.r < b.r || hueco > rm * 1.4) continue; const ux = (b.x - a.x) / d, uy = (b.y - a.y) / d, g2 = rm * 0.19; for (let y = Math.floor(Math.min(a.y, b.y) - rm); y <= Math.max(a.y, b.y) + rm; y++) for (let x = Math.floor(Math.min(a.x, b.x) - rm); x <= Math.max(a.x, b.x) + rm; x++) { if (x < 0 || y < 0 || x >= w || y >= h) continue; const u = (x - a.x) * ux + (y - a.y) * uy, v = Math.abs((x - a.x) * uy - (y - a.y) * ux); if (u < 0 || u > d) continue; if (v <= g2) mol[y * w + x] = 1; if (v <= g2 * 1.5) tapa[y * w + x] = 1; } }
      const marcas = new Uint8Array(n); for (const b of sueltas) { const R = Math.ceil(b.r), T = 2 * R + 1, bx = Math.round(b.x) - R, by = Math.round(b.y) - R, t = new Float32Array(T * T); let sm = 0, k = 0; circulo(b, 0, (i) => { sm += L[0][i]; k++; }); t.fill(sm / k); circulo(b, -1, (i) => { t[(((i / w) | 0) - by) * T + (i % w) - bx] = L[0][i]; }); const f = gauss(t, T, T, Math.max(2, Math.round(b.r * 0.22))); circulo(b, -b.r * 0.35, (i) => { if (L[0][i] < f[(((i / w) | 0) - by) * T + (i % w) - bx] - 8) marcas[i] = 1; }); }
      const sombra = new Uint8Array(n); piezas.forEach((p, j) => { if (!gris[j]) return; const q = componentes(p.m, w, h, 1), cerca2 = new Set(); for (const b of sueltas) circulo(b, hondo * 2.5, (i) => { if (p.m[i]) cerca2.add(q.lab[i]); }); for (let i = 0; i < n; i++) if (p.m[i] && cerca2.has(q.lab[i]) && q.tam[q.lab[i]] < n * 0.02) { p.m[i] = 0; sombra[i] = 1; } }); // la sombra de las bolas no es una pieza: es de lo que tiene abajo
      for (const p of piezas) { const antes = p.m.reduce((a, b) => a + b, 0); for (let i = 0; i < n; i++) if (tapa[i]) p.m[i] = 0; p.antes = antes; }
      piezas = piezas.filter((p) => p.m.reduce((a, b) => a + b, 0) > n * 0.0008);
      const abajo = piezas.map((p) => { let t = 0; const E = distancia((i) => !p.m[i], w, h, 1e6); for (let i = 0; i < n; i++) if (tapa[i] && E[i] <= hondo * 1.5) t++; return croma({ color: p.lab }) > 18 ? t * 3 : t; }), cual = abajo.indexOf(Math.max(...abajo));
      if (cual >= 0) { const q = componentes(sombra, w, h, 1), E = distancia((i) => !piezas[cual].m[i], w, h, 1e6), van = new Set(); for (let i = 0; i < n; i++) if (sombra[i] && E[i] <= hondo) van.add(q.lab[i]); for (let i = 0; i < n; i++) if (sombra[i] && !mol[i] && van.has(q.lab[i])) { piezas[cual].m[i] = 1; tapa[i] = 0; } }
      if (cual >= 0) { const o = piezas[cual].m, u = componentes(o, w, h, 1); await completarDebajo([piezas[cual], { m: tapa, encerrado: false }], w, h); for (let i = 0; i < n; i++) if (o[i] && u.tam[u.lab[i]] < n * 0.002) piezas[cual].m[i] = 1; for (let i = 0; i < n; i++) if (piezas[cual].m[i] && piezas.some((p, j) => j !== cual && p.m[i])) piezas[cual].m[i] = 0; }
      if (cual >= 0) { // el canto que pasa por detrás de una bola sigue de largo, sin mordidas
        const o = piezas[cual].m, gr = rm * 1.1, A1 = distancia((i) => !o[i], w, h, 1e6), A2 = distancia((i) => A1[i] <= gr, w, h, 1e6); for (const b of sueltas) circulo(b, rm * 0.75, (i, t) => { if (!o[i] && A2[i] > gr && (t <= b.r || raroEn(i) > 4) && !piezas.some((p, j) => j !== cual && p.m[i])) o[i] = 1; });
        const su = gauss(Float32Array.from(o), w, h, Math.round(hondo * 1.6)); for (const b of sueltas) circulo(b, rm * 0.95, (i) => { if (!piezas.some((p, j) => j !== cual && p.m[i])) o[i] = su[i] > 0.5 ? 1 : 0; });
      }
      piezas.forEach((p, j) => { const q = componentes(p.m, w, h, 1), sobra = new Set(); for (const b of sueltas) circulo(b, rm * 0.5, (i) => { if (p.m[i] && q.tam[q.lab[i]] < n * 0.0006) sobra.add(q.lab[i]); }); if (sobra.size) for (let i = 0; i < n; i++) if (p.m[i] && sobra.has(q.lab[i])) p.m[i] = 0; });
      const nm = componentes(marcas, w, h, 1), centro = nm.tam.map(() => [0, 0]); for (let i = 0; i < n; i++) if (marcas[i]) { centro[nm.lab[i]][0] += i % w; centro[nm.lab[i]][1] += (i / w) | 0; }
      const queda = nm.tam.map((t, j) => t > n * 0.00006 && sueltas.some((b) => Math.hypot(centro[j][0] / t - b.x, centro[j][1] / t - b.y) < b.r * 0.27)); for (let i = 0; i < n; i++) if (marcas[i] && !queda[nm.lab[i]]) marcas[i] = 0;
      piezas.push({ m: mol, encerrado: false, exacta: true }); if (marcas.some((v) => v)) piezas.push({ m: marcas, encerrado: false, texto: true });
      for (let i = 0; i < n; i++) if (mol[i]) s[i] = 1;
    }
    piezas = piezas.filter((p) => { p.area = p.m.reduce((a, b) => a + b, 0); return p.area > n * 0.0003; });
    for (const p of piezas) p.color = rgb((i) => p.m[i]);
    for (const u of unidas) { const [a, b] = u.map((_, q) => piezas.filter((p) => p.unida === u)[q]); if (!a || !b) continue; try { const r = carasUnidas(a.m, b.m, w, h, Math.max(w, h) / 891); if (r) { a.trazos = [r[0]]; b.trazos = [r[1]]; [a.lleno, b.lleno] = r.lleno; for (const p of [a, b]) { const F = componentes(p.m, w, h, 1), v = new Uint8Array(F.tam.length); for (let i = 0; i < n; i++) if (p.m[i] && p.lleno[i]) v[F.lab[i]] = 1; for (let i = 0; i < n; i++) if (p.m[i] && !v[F.lab[i]] && F.tam[F.lab[i]] < n * 0.0012) p.m[i] = 0; } } } catch { /* se dibujan por separado */ } }
    for (const p of piezas) if (!p.texto && !p.exacta && !p.trazos) { pulir(p.m, w, h, hondo, (i) => piezas.some((q) => q !== p && !q.exacta && !q.texto && q.m[i])); bolitas(p.m); }
    return { m: s, piezas: piezas.length > 1 ? piezas : null, bolas: B.filter((b) => b.lleno), degradado: puentes.length > 0 };
  }

  // Saca solo las letras y figuras, sin el muro. No usa un único umbral para toda la foto: cada figura toma el suyo,
  // el que deja su contorno sobre el cambio de luz más nítido (sirve con luz de atrás, sombras y muros disparejos).
  // Letras corpóreas: en la foto se ve la cara y también el canto (el costado). El logo es solo la cara.
  // El canto es una tira de otro tono pegada al borde de una cara de color parejo; ahí se corta.
  function soloCara(m, campo, C, L, w, h, k) {
    const n = w * h, F = componentes(m, w, h, 1), E = distancia((i) => m[i] === 1, w, h, 1e6), q = F.tam.length, hondo = new Float32Array(q), D = new Float32Array(n), T = new Float32Array(q), medio = (a, f) => { a.sort((x, y) => x - y); return a[Math.floor(a.length * f)]; };
    for (let i = 0; i < n; i++) if (m[i] && E[i] > hondo[F.lab[i]]) hondo[F.lab[i]] = E[i];
    const V = F.tam.map(() => [[], [], []]); for (let i = 0; i < n; i++) if (m[i]) { const j = F.lab[i]; if (F.tam[j] > n * 0.0006 && hondo[j] > 3.5 * k && E[i] > hondo[j] * 0.45) for (let v = 0; v < 3; v++) V[j][v].push(C[v][i]); }
    const cara = V.map((v) => (v[0].length > 20 ? v.map((x) => medio(x, 0.5)) : null)), lejosDe = (i, c) => Math.hypot(C[0][i] - c[0], C[1][i] - c[1], C[2][i] - c[2]), dentroD = F.tam.map(() => []), pareja = F.tam.map(() => []), afuera = F.tam.map(() => []);
    // la luz cambia de a poco sobre la cara: se compara con el tono de la cara en ese lugar, no con uno solo para toda la letra
    const es = Float32Array.from({ length: n }, (_, i) => (m[i] && cara[F.lab[i]] && E[i] > hondo[F.lab[i]] * 0.5 && lejosDe(i, cara[F.lab[i]]) < 45 ? 1 : 0)), radio = Math.round(16 * k), peso = gauss(es, w, h, radio), tono = C.map((c) => gauss(Float32Array.from(c, (v, i) => v * es[i]), w, h, radio));
    for (let i = 0; i < n; i++) if (m[i] && cara[F.lab[i]]) { const j = F.lab[i], p = peso[i] > 0.004 ? [0, 1, 2].map((v) => tono[v][i] / peso[i]) : cara[j]; D[i] = lejosDe(i, p); if (E[i] > hondo[j] * 0.5) { dentroD[j].push(D[i]); pareja[j].push(lejosDe(i, cara[j])); } }
    const paso = Math.round(5 * k); for (let y = paso; y < h - paso; y += 2) for (let x = paso; x < w - paso; x += 2) { const i = y * w + x; if (m[i]) continue; for (const o of [i - paso, i + paso, i - paso * w, i + paso * w]) if (m[o] && cara[F.lab[o]]) { afuera[F.lab[o]].push(lejosDe(i, cara[F.lab[o]])); break; } }
    for (let j = 0; j < q; j++) if (cara[j] && dentroD[j].length && afuera[j].length > 10) { const ruido = medio(dentroD[j], 0.68), brillo = medio(pareja[j], 0.72), muro = medio(afuera[j], 0.5); /* metal con reflejos: no hay una cara pareja que seguir */ if (ruido < 16 && brillo < 20 && muro > 60) T[j] = Math.max(20, Math.min(ruido * 1.5 + 10, muro * 0.25)); }
    // El canto es la misma cara corrida hacia un lado: se mide cuánto entra el otro tono por cada costado, y por todo el letrero tiene que ser el mismo costado.
    const tope = Math.round(16 * k), mide = (paso1, largo1, otros, paso2) => { const A = F.tam.map(() => [[], []]); for (let o = 0; o < otros; o++) for (let sent = 0; sent < 2; sent++) for (let t = 1; t < largo1 - 1; t++) { const v = sent ? -paso1 : paso1, i = o * paso2 + (sent ? largo1 - 1 - t : t) * paso1; if (!m[i] || m[i - v]) continue; const f = F.lab[i]; if (!T[f]) continue; let c = 0, e = i; while (c < tope && m[e] && D[e] > T[f]) { c++; e += v; } if (c < tope && m[e]) A[f][sent].push(c); } return A.map((v) => (v[0].length > 8 && v[1].length > 8 ? medio(v[0], 0.5) - medio(v[1], 0.5) : null)); };
    const H = mide(1, w, h, w), Q = mide(w, h, w, 1), comun = (M) => { const v = M.filter((x) => x != null); if (v.length < 3) return 0; for (const s of [1, -1]) { const g = v.filter((x) => x * s > 1.6 * k); if (g.length >= v.length * 0.6) return medio(g, 0.5); } return 0; }, dx = comun(H), dy = comun(Q); if (!dx && !dy) return null;
    const propio = (x, c) => (!c || x == null || x / c < 0.4 ? 0 : c * Math.max(0.7, Math.min(1.3, x / c))), corre = F.tam.map((_, j) => [propio(H[j], dx), propio(Q[j], dy)]), antes = Float32Array.from(campo), L2 = Float32Array.from(L), muroDe = F.tam.map(() => []);
    for (let i = 0; i < n; i += 3) if (!m[i]) for (const o of [i - paso, i + paso, i - paso * w, i + paso * w]) if (o >= 0 && o < n && F.lab[o] >= 0) { muroDe[F.lab[o]].push(L[i]); break; } const muroL = muroDe.map((a) => (a.length ? medio(a, 0.5) : null));
    const valor = (x, y) => { x = Math.max(0, Math.min(w - 1.001, x)); y = Math.max(0, Math.min(h - 1.001, y)); const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, i = b * w + a; return (antes[i] * (1 - u) + antes[i + 1] * u) * (1 - v) + (antes[i + w] * (1 - u) + antes[i + w + 1] * u) * v; };
    // la cara son los puntos que siguen dentro de la figura al correrlos todo el ancho del canto: los bordes conservan su forma exacta
    const tapado = new Int32Array(n), dentroL = (z, Y) => { let a = 0, b = 0; for (let i = 0; i < n; i += 7) if (z[i]) { a += Y[i]; b++; } return a / (b || 1); };
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; let f = -1; for (const o of [i, i - 1, i + 1, i - w, i + w]) if (F.lab[o] >= 0) { f = F.lab[o]; break; } if (f < 0 || !T[f]) continue; const [a, b] = corre[f], q = Math.ceil(Math.hypot(a, b)); if (!q) continue;
      let v = antes[i]; for (let t = 1; t <= q; t++) v = Math.min(v, valor(x - (a * t) / q, y - (b * t) / q)); campo[i] = v; if (m[i] && v < 0.5) { m[i] = 0; if (muroL[f] != null) { L2[i] = muroL[f]; tapado[i] = f + 1; } } }
    // Entre el canto y el muro queda una línea a medio tono: también es canto. Si no se quita, parece el borde de la letra (pasaba por dentro de la U).
    const r3 = Math.ceil(3 * k), D2 = distancia((i) => !tapado[i], w, h, 1e6), oscura = dentroL(m, L) < medio(muroL.filter((x) => x != null), 0.5);
    for (let y = r3; y < h - r3; y++) for (let x = r3; x < w - r3; x++) { const i = y * w + x; if (m[i] || tapado[i] || D2[i] > r3 + 1) continue; let f = -1; for (let q = 1; q <= r3 && f < 0; q++) for (const o of [i - q, i + q, i - q * w, i + q * w]) if (tapado[o]) { f = tapado[o] - 1; break; } if (f >= 0) L2[i] = oscura ? Math.max(L2[i], muroL[f]) : Math.min(L2[i], muroL[f]); }
    return { L: L2 };
  }
  // Mejora de la imagen antes de dibujar: en un metal o acrílico brillante la luz engaña (reflejos, canto iluminado, sombra), pero el
  // material se reconoce por lo intenso de su color frente al muro. Se quitan los reflejos anchos (son de la cara) y las franjas
  // angostas muy claras o muy oscuras (son el canto o una ranura). Cada dibujo grande queda como una silueta limpia.
  function extremo(a, w, h, r, signo) { // el valor más bajo (signo 1) o más alto (-1) dentro de un disco
    const o = new Float32Array(w * h).fill(Infinity), t = new Float32Array(w), cola = new Int32Array(w);
    for (let dy = 0; dy <= r; dy++) { const u = Math.floor(Math.sqrt(r * r - dy * dy)); for (let y = 0; y < h; y++) {
      let ini = 0, fin = 0; const f = y * w; for (let x = 0, e = 0; x < w; x++) { while (e < w && e <= x + u) { const v = a[f + e] * signo; while (fin > ini && a[f + cola[fin - 1]] * signo >= v) fin--; cola[fin++] = e++; } while (cola[ini] < x - u) ini++; t[x] = a[f + cola[ini]] * signo; }
      for (const y2 of dy ? [y - dy, y + dy] : [y]) if (y2 >= 0 && y2 < h) { const g = y2 * w; for (let x = 0; x < w; x++) if (t[x] < o[g + x]) o[g + x] = t[x]; }
    } }
    for (let i = 0; i < o.length; i++) o[i] *= signo; return o;
  }
  function limpiarDibujos(m, campo, C, L, w, h, k, letras, detalle, otras, fijo) { // `otras`: figuras de otro color, que no se tocan; `fijo`: donde la silueta ya está decidida
    const n = w * h, F = componentes(m, w, h, 1), q = F.tam.length, E = distancia((i) => m[i] === 1, w, h, 1e6), hondo = new Float32Array(q), K = F.tam.map(() => [w, h, 0, 0]);
    for (let i = 0; i < n; i++) if (m[i]) { const j = F.lab[i], x = i % w, y = (i / w) | 0, c = K[j]; if (E[i] > hondo[j]) hondo[j] = E[i]; if (x < c[0]) c[0] = x; if (y < c[1]) c[1] = y; if (x > c[2]) c[2] = x; if (y > c[3]) c[3] = y; }
    const medio = (a, f = 0.5) => { a.sort((x, y) => x - y); return a[Math.floor(a.length * f)]; }, S = new Float32Array(n); for (let i = 0; i < n; i++) { const a = Math.max(C[0][i], C[1][i], C[2][i]); S[i] = (a - Math.min(C[0][i], C[1][i], C[2][i])) / (a + 1); }
    let hechas = 0; const limpia = new Uint8Array(n);
    for (let j = 0; j < q; j++) {
      if (F.tam[j] < n * 0.004) continue; const [a0, b0, a1, b1] = K[j]; if (hondo[j] < 10 * k || Math.max(a1 - a0, b1 - b0) < Math.max(w, h) * 0.2) continue; // letras y rayas tienen su propio dibujo
      const redonda = F.tam[j] / ((a1 - a0 + 1) * (b1 - b0 + 1)); if (Math.abs(redonda - Math.PI / 4) < 0.03 && Math.abs((a1 - a0) / (b1 - b0) - 1) < 0.25) continue; // las bolas tienen su propio dibujo
      if (letras.some((o) => o.x < a1 && o.x > a0 && o.y < b1 && o.y > b0)) continue;
      const pad = Math.round(14 * k), x0 = Math.max(0, a0 - pad), y0 = Math.max(0, b0 - pad), W = Math.min(w, a1 + pad + 1) - x0, H = Math.min(h, b1 + pad + 1) - y0, N = W * H, de = (i) => (((i / W) | 0) + y0) * w + (i % W) + x0;
      const mia = Uint8Array.from({ length: N }, (_, i) => (F.lab[de(i)] === j ? 1 : 0)), ajena = Uint8Array.from({ length: N }, (_, i) => (!mia[i] && (m[de(i)] || (otras && otras(de(i)))) ? 1 : 0)), lejos = distancia((i) => !mia[i], W, H, 1e6);
      const cara = [], muro = []; for (let i = 0; i < N; i += 3) { const o = de(i); if (mia[i] && E[o] > hondo[j] * 0.35) cara.push(S[o]); else if (!mia[i] && !ajena[i] && lejos[i] > 7 * k && lejos[i] < 14 * k) muro.push(S[o]); } if (cara.length < 50 || muro.length < 50) continue;
      const sc = medio(cara, 0.6), sm = medio(muro); if (sc - sm < 0.14) continue;
      const luz = Float32Array.from({ length: N }, (_, i) => L[de(i)]), r = Math.max(3, Math.round(9 * k)), ab = extremo(extremo(luz, W, H, r, 1), W, H, r, -1), ce = extremo(extremo(luz, W, H, r, -1), W, H, r, 1);
      const media = (g) => { const v = []; for (let i = 0; i < N; i += 2) if (lejos[i] < 8 * k && !ajena[i]) v.push(g(i)); return Math.max(22, medio(v, 0.99) * 0.42); };
      const claras = media((i) => luz[i] - ab[i]), oscuras = media((i) => ce[i] - luz[i]), tonos = []; for (let i = 0; i < N; i += 3) if (mia[i] && E[de(i)] > hondo[j] * 0.3) tonos.push(luz[i]); const negro = medio(tonos, 0.02) - 6; if (medio(tonos) < 50) continue; // en negro el color no dice nada
      const s0 = (i) => (S[de(i)] - sm) / (sc - sm), franja = Uint8Array.from({ length: N }, (_, i) => (luz[i] - ab[i] > claras || (ce[i] - luz[i] > oscuras && luz[i] < negro) ? 1 : 0));
      // de lo seguro a lo dudoso: se marca lo que sin duda es cara y lo que sin duda es muro o canto, y el límite cae solo en el cambio más nítido entre los dos
      const sana = (i) => s0(i) > 0.62 && !franja[i] && !ajena[i] && lejos[i] < 6 * k, previa = distancia(sana, W, H, 1e6), base = medio(tonos), hz = Float32Array.from(previa, (v) => (v > 8 * k ? 1 : 0)), rt = Math.round(7 * k), pz = gauss(hz, W, H, rt), tz = gauss(Float32Array.from(hz, (v, i) => v * luz[i]), W, H, rt);
      // entre la cara y un resplandor, el canto se ve como un escalón más claro que la cara de al lado
      const canto = (i) => previa[i] > 0 && previa[i] < 11 * k && luz[i] > (pz[i] > 0.03 ? tz[i] / pz[i] : base) * 1.18 + 12;
      const marca = new Int8Array(N), pila = [], firme = distancia((i) => sana(i) && !canto(i), W, H, 1e6);
      for (let i = 0; i < N; i++) { const x = i % W, y = (i / W) | 0; if (firme[i] > 2.2 * k) marca[i] = 1; else if (ajena[i] || lejos[i] > 9 * k || x === 0 || y === 0 || x === W - 1 || y === H - 1) { marca[i] = -1; pila.push(i); } }
      while (pila.length) { const i = pila.pop(); for (const o of [i - 1, i + 1, i - W, i + W]) if (o >= 0 && o < N && !marca[o] && !ajena[o] && s0(o) < 0.3) { marca[o] = -1; pila.push(o); } }
      // una ranura puede empezar iluminada y terminar en sombra: la punta oscura que sigue a una franja clara también es ranura
      const rc = Math.max(2, Math.round(5 * k)), ce2 = extremo(extremo(luz, W, H, rc, -1), W, H, rc, 1), cola = Uint8Array.from({ length: N }, (_, i) => (!franja[i] && marca[i] >= 0 && ce2[i] - luz[i] > 11 && mia[i] && E[de(i)] > 9 * k ? 1 : 0)), O = componentes(cola, W, H, 1), cerca = distancia((i) => !franja[i], W, H, 1e6), pega = new Float32Array(O.tam.length); for (let i = 0; i < N; i++) if (cola[i] && cerca[i] < 5 * k) pega[O.lab[i]]++;
      for (let i = 0; i < N; i++) if (cola[i]) { const l = O.lab[i]; if (O.tam[l] > 40 * k * k && pega[l] > 0 && pega[l] < O.tam[l] * 0.5) franja[i] = 1; }
      const R = componentes(franja, W, H, 1); for (let i = 0; i < N; i++) if (franja[i] && R.tam[R.lab[i]] > 60 * k * k) marca[i] = -1;
      if (fijo) for (let i = 0; i < N; i++) if (fijo(de(i))) marca[i] = mia[i] ? 1 : -1;
      const cubos = Array.from({ length: 256 }, () => []), nivel = new Uint8Array(N); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x, a = de(i); nivel[i] = Math.min(255, 1.6 * Math.hypot(luz[i + 1] - luz[i - 1], luz[i + W] - luz[i - W]) + (110 / (sc - sm)) * Math.hypot(S[a + 1] - S[a - 1], S[a + w] - S[a - w])); }
      const visto = Uint8Array.from(marca, (v) => (v ? 1 : 0)); for (let i = 0; i < N; i++) if (marca[i]) cubos[0].push(i);
      for (let c = 0; c < 256;) { const cubo = cubos[c]; let ini = 0; while (ini < cubo.length) { const i = cubo[ini++], x = i % W; for (const o of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (o >= 0 && o < N && !visto[o]) { visto[o] = 1; marca[o] = marca[i]; cubos[Math.max(c, nivel[o])].push(o); } } cubos[c] = []; c++; }
      const f = Float32Array.from(marca), p = Uint8Array.from(f, (v) => (v > 0 ? 1 : 0)), Y = componentes(p, W, H, 1), P = distancia((i) => p[i] === 1, W, H, 1e6), gr = new Float32Array(Y.tam.length); for (let i = 0; i < N; i++) if (p[i] && P[i] > gr[Y.lab[i]]) gr[Y.lab[i]] = P[i];
      let area = 0; for (let i = 0; i < N; i++) if (p[i] && gr[Y.lab[i]] < 5 * k) f[i] = -1; else if (p[i]) area++; let cambia = 0; for (let i = 0; i < N; i++) if ((f[i] > 0) !== !!mia[i]) cambia++; if (area < F.tam[j] * 0.6 || area > F.tam[j] * 1.3 || (fijo && cambia > area * 0.1)) continue;
      const su = gauss(f, W, H, Math.max(1, Math.round(1.2 * k)));
      for (let i = 0; i < N; i++) if (!ajena[i] && (mia[i] || su[i] > -0.98)) { const o = de(i), v = 0.5 + su[i] / 2; if (campo) campo[o] = v; m[o] = v > 0.5 ? 1 : 0; limpia[o] = 1; } hechas++;
    }
    if (hechas) detalle.limpia = limpia; return hechas;
  }
  // Dibuja las siluetas limpias como lo haría un diseñador: puntas filosas, rectas donde hay rectas y la menor cantidad de curvas
  // suaves entre punta y punta. Si la figura es pareja (una corona, un escudo), se dibuja una mitad y la otra es su reflejo.
  function trazoDisenado(q, t1, t2, tol) { // q: puntos de un tramo sin esquinas
    const A = q[0], B = q[q.length - 1], u = unit(sub(B, A)); let e = 0; for (const x of q) e = Math.max(e, Math.abs(u[0] * (x[1] - A[1]) - u[1] * (x[0] - A[0])));
    const d = largo(sub(B, A)); if (e < Math.max(tol * 0.55, Math.min(tol * 1.5, d * 0.09, d < 24 * tol ? 1e9 : 0)) || q.length < 4) return [{ l: [A, B] }];
    tol = Math.max(tol, Math.min(tol * 1.75, d * 0.013)); // en un tramo largo pesa más que la curva sea una sola
    const o = []; ajustar(q, t1, por(t2, -1), tol * tol, o); return o.map((c) => ({ c }));
  }
  const alisar = (p, r) => { const o = p.map((x) => x.slice()); for (let v = 0; v < 3; v++) { const a = o.map((x) => x.slice()); for (let i = 1; i < p.length - 1; i++) { const g = Math.min(r, i, p.length - 1 - i); let x = 0, y = 0; for (let t = -g; t <= g; t++) { x += a[i + t][0]; y += a[i + t][1]; } o[i] = [x / (2 * g + 1), y / (2 * g + 1)]; } } return o; };
  // rumbo con que un tramo llega a su extremo, y dónde termina de verdad (la foto redondea las puntas)
  const salida = (p, fin, n) => { const q = fin ? p.slice(-n) : p.slice(0, n).reverse(), f = ajusteRecta(q), d = punto2(f.d, sub(q[q.length - 1], q[0])) < 0 ? por(f.d, -1) : f.d; return { p: q[q.length - 1], d }; };
  function vertice(a, b, c, tope) { // a y b: salidas de dos tramos vecinos; c: esquina medida
    const den = a.d[0] * b.d[1] - a.d[1] * b.d[0]; if (Math.abs(den) < 0.12) return c; const w = sub(b.p, a.p), t = (w[0] * b.d[1] - w[1] * b.d[0]) / den, v = (w[0] * a.d[1] - w[1] * a.d[0]) / den, x = suma(a.p, por(a.d, t));
    return t > -tope * 0.3 && v > -tope * 0.3 && largo(sub(x, c)) < tope ? x : c;
  }
  function puntasDe(p, k, cerrado) {
    const n = p.length, A = Math.round(9 * k), giro = (A) => p.map((_, i) => { if (!cerrado && (i < A || i > n - 1 - A)) return 0; const a = p[(i - A + n) % n], b = p[(i + A) % n]; return angulo(unit(sub(p[i], a)), unit(sub(b, p[i]))); }), G = giro(A), C = giro(Math.round(4.5 * k)), E = [];
    for (let i = 0; i < n; i++) if (G[i] > 0.72) { let m = true; for (let t = -A; t <= A && m; t++) { const o = (i + t + n) % n; if (cerrado || (i + t >= 0 && i + t < n)) if (G[o] > G[i] || (G[o] === G[i] && t < 0)) m = false; } let dobla = 0; for (let t = -A; t <= A; t++) dobla = Math.max(dobla, C[(i + t + n) % n]); if (m && dobla > (cerrado && G[i] > 1.5 ? 0.3 : G[i] > 1.2 ? 0.46 : cerrado ? 0.51 : 0.6)) E.push(i); } // una curva cerrada dobla de a poco; una punta, de golpe
    for (let i = 0; i < E.length && E.length > (cerrado ? 3 : 1); i++) { const j = (i + 1) % E.length; if (!j && !cerrado) break; const d = (E[j] - E[i] + n) % n; if (d > 14 * k) continue; const q = (i2) => { const a = p[(i2 - A + n) % n], b = p[(i2 + A) % n], u = sub(p[i2], a), v = sub(b, p[i2]); return Math.atan2(u[0] * v[1] - u[1] * v[0], punto2(u, v)); }, g = q(E[i]), h = q(E[j]); if (g * h > 0 && Math.abs(g + h) < 2.4) { E[i] = (E[i] + (d >> 1)) % n; E.splice(j, 1); i--; } } // chaflán corto: es una sola esquina
    E.sort((a, b) => a - b); return E.filter((e, i) => { const d = i + 1 < E.length ? E[i + 1] - e : cerrado && E.length > 1 ? E[0] + n - e : n; return d > 5 * k; });
  }
  const intentar = (f) => { try { return f(); } catch { return null; } }; // si una figura rara no se deja diseñar, se traza como siempre
  function dibujar(lazo, k) {
    const p = remuestrear(lazo, 1), n = p.length, tol = 1.7 * k, r = Math.round(6 * k), E = puntasDe(p, k, true); if (n < 60 * k) return null;
    if (E.length === 1) { let d = 0, b = 0; p.forEach((x, i) => { const e = largo(sub(x, p[E[0]])); if (e > d) { d = e; b = i; } }); E.push(b); E.sort((x, y) => x - y); }
    const tramos = []; if (!E.length) { let b = 0, d = 0; p.forEach((x, i) => { const e = largo(sub(x, p[0])); if (e > d) { d = e; b = i; } }); const q = [...p, ...p, ...p].map((x) => x), z = alisar(q, Math.round(3 * k)), s = (i, j) => z.slice(i + n, j + n + 1), t = (i) => unit(sub(z[i + n + 4], z[i + n - 4])); return [...trazoDisenado(s(0, b), t(0), t(b), tol), ...trazoDisenado(s(b, n), t(b), t(0), tol)]; }
    E.forEach((a, i) => { const b = E[(i + 1) % E.length] + (i + 1 === E.length ? n : 0), g = Math.min(r, Math.floor((b - a) / 4)), q = []; for (let t = a + g; t <= b - g; t++) q.push(p[t % n]); tramos.push(alisar(q, Math.round(Math.min(7, 3 + q.length / (90 * k)) * k))); });
    const ex = (q) => Math.max(3, Math.min(Math.round(12 * k), q.length >> 1)), V = E.map((e, i) => { const x = tramos[(i + E.length - 1) % E.length], y = tramos[i], u = salida(x, true, ex(x)), v = salida(y, false, ex(y)); return vertice(u, v, p[e], (punto2(u.d, v.d) > 0.5 ? 16 : 11) * k); }); // a una punta aguda la foto le come más
    return tramos.map((q, i) => { const s = [V[i], ...q, V[(i + 1) % V.length]]; return trazoDisenado(s, unit(sub(s[Math.min(4, s.length - 1)], s[0])), unit(sub(s[s.length - 1], s[Math.max(0, s.length - 5)])), tol); }).flat();
  }
  const arco = (b, a0, a1) => { const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 1.58)), d = (a1 - a0) / n, h = (4 / 3) * Math.tan(d / 4), o = []; for (let i = 0; i < n; i++) { const u = a0 + d * i, v = u + d, e = (t) => [b.x + b.r * Math.cos(t), b.y + b.r * Math.sin(t)]; o.push({ c: [e(u), [b.x + b.r * (Math.cos(u) - h * Math.sin(u)), b.y + b.r * (Math.sin(u) + h * Math.cos(u))], [b.x + b.r * (Math.cos(v) + h * Math.sin(v)), b.y + b.r * (Math.sin(v) - h * Math.cos(v))], e(v)] }); } return o; };
  const alReves = (S) => S.slice().reverse().map((x) => (x.l ? { l: [x.l[1], x.l[0]] } : { c: x.c.slice().reverse() }));
  // eje de una figura pareja: x' = reflejo a través de una recta casi vertical, con la leve inclinación que deja la foto
  // `B`: bolas medidas por separado; cada una tiene que caer sobre su pareja.
  function ejeDe(M, w, h, B) {
    let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let i = 0; i < w * h; i++) if (M[i]) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } if (x1 - x0 < 40) return null;
    const yc = (y0 + y1) / 2, e = Math.max(1, Math.round(Math.max(x1 - x0, y1 - y0) / 220)), P = []; for (let y = y0; y <= y1; y += e) for (let x = x0; x <= x1; x += e) if (M[y * w + x]) P.push([x, y]);
    const alto = Math.max(1, y1 - y0), refl = ([c, t, s, v], x, y) => { const u = x - c - s * (y - yc); return [x - 2 * u, y - 2 * u * (t + (v * (y - yc)) / alto)]; }; // `v`: una foto no del todo de frente inclina distinto arriba que abajo
    const nota = (e2) => { let a = 0; for (const [x, y] of P) { const [X, Y] = refl(e2, x, y).map(Math.round); if (X >= 0 && Y >= 0 && X < w && Y < h && M[Y * w + X]) a++; } let mal = 0; if (B.length) { for (const q of B) { const [X, Y] = refl(e2, q.x, q.y); mal += Math.min(1, ...B.map((o) => Math.hypot(o.x - X, o.y - Y) / o.r)); } mal /= B.length; } return a / (2 * P.length - a) - 0.25 * mal; };
    let mejor = [(x0 + x1) / 2, 0, 0, 0], v = nota(mejor); for (let c = -0.06; c <= 0.06; c += 0.01) for (let t = -0.06; t <= 0.061; t += 0.02) { const q = [(x0 + x1) / 2 + c * (x1 - x0), t, 0, 0], z = nota(q); if (z > v) { v = z; mejor = q; } }
    for (let g = 1; g > 0.04; g /= 1.6) for (let r = 0; r < 3; r++) for (const d of [[4, 0, 0, 0], [0, 0.012, 0, 0], [0, 0, 0.012, 0], [0, 0, 0, 0.02]]) for (const z of [1, -1]) { const q = mejor.map((a, i) => a + d[i] * g * z), b = nota(q); if (b > v) { v = b; mejor = q; } }
    // las bolas se ven enteras y sin canto: ellas dicen dónde está el eje; la silueta (que de un lado incluye el canto) solo desempata
    if (B.length >= 4) { const fina = (e2) => { let mal = 0; for (const q of B) { const [X, Y] = refl(e2, q.x, q.y); mal += Math.min(1, ...B.map((o) => Math.hypot(o.x - X, o.y - Y) / o.r)) ** 2; } return -mal / B.length - 0.02 * (Math.abs(e2[3]) + Math.abs(e2[2])); }; let e2 = mejor, z = fina(e2); for (let g = 1; g > 0.02; g /= 1.5) for (let r = 0; r < 8; r++) for (const d of [[4, 0, 0, 0], [0, 0.012, 0, 0], [0, 0, 0.012, 0], [0, 0, 0, 0.02]]) for (const u of [1, -1]) { const q = e2.map((a, i) => a + d[i] * g * u), b = fina(q); if (b > z) { z = b; e2 = q; } } mejor = e2; v = Math.max(v, nota(e2)); }
    const [c, t, s] = mejor; return { c, t, inclina: (y) => t + (mejor[3] * (y - yc)) / alto, v: mejor[3], s, yc, nota: v, u: ([x, y]) => x - c - s * (y - yc), de: ([x, y]) => refl(mejor, x, y) };
  }
  // Asienta un tramo sobre el borde que se ve en la foto, a la vez en los dos lados de la figura. Un lado puede mostrar el canto
  // (el volumen) y confundir; el otro lado enseña la cara sola, y como las dos mitades son iguales, gana el borde que sirve a ambas.
  // `ini` y `fin`: bola en la que termina, o null si termina en el eje. `lum(x, y)`: luz de la foto; `sale`: 1 si el lado de afuera es el izquierdo del recorrido.
  function asentar(segs, ini, fin, eje, k, lum, sale, suelto, cinta) {
    const N = [segs[0].l ? segs[0].l[0] : segs[0].c[0]], A = []; for (const x of segs) { const c = x.c || [x.l[0], suma(x.l[0], por(sub(x.l[1], x.l[0]), 1 / 3)), suma(x.l[0], por(sub(x.l[1], x.l[0]), 2 / 3)), x.l[1]]; N.push(c[3]); A.push({ a: sub(c[1], c[0]), b: sub(c[2], c[3]) }); }
    const m = A.length, suave = N.map((_, i) => i > 0 && i < m && angulo(unit(A[i - 1].b), por(unit(A[i].a), -1)) < 0.3), S = { N, A }, copia = (s) => ({ N: s.N.map((x) => x.slice()), A: s.A.map((x) => ({ a: x.a.slice(), b: x.b.slice() })) });
    const gira = (v, g) => [v[0] * Math.cos(g) - v[1] * Math.sin(g), v[0] * Math.sin(g) + v[1] * Math.cos(g)], enBola = (q, x) => suma([q.x, q.y], por(unit(sub(x, [q.x, q.y])), q.r)), enEje = (x) => { const y = eje.de(x); return [(x[0] + y[0]) / 2, (x[1] + y[1]) / 2]; };
    const ata = (s) => { for (const [i, q] of [[0, ini], [m, fin]]) { s.N[i] = q ? enBola(q, s.N[i]) : enEje(s.N[i]); if (!q) { const t = unit([1, eje.inclina(s.N[i][1])]); if (!i) s.A[0].a = por(t, punto2(s.A[0].a, t)); else s.A[m - 1].b = por(t, punto2(s.A[m - 1].b, t)); } } if (cinta) { const q = por(sub(s.N[2], s.N[1]), 1 / 3); s.A[1] = { a: q, b: por(q, -1) };
      for (const [i, d, h] of [[0, "a", "b"], [2, "b", "a"]]) { const X = d === "a" ? s.N[0] : s.N[3], Y = d === "a" ? s.N[1] : s.N[2], c = sub(Y, X), l = largo(c); let t = unit([1, eje.inclina(X[1])]); if (punto2(t, c) < 0) t = por(t, -1); const f = Math.atan2(t[0] * c[1] - t[1] * c[0], punto2(t, c)), L = Math.abs(f) < 0.01 ? l / 3 : ((4 / 3) * Math.tan(Math.abs(f) / 2) * l) / (2 * Math.sin(Math.abs(f))); s.A[i] = { ...s.A[i], [d]: por(t, L), [h]: por(gira(t, 2 * f), -L) }; } } /* los bordes largos de una cinta son arcos limpios */ return s; };
    const borde = (P, n) => { const f = lum(P[0] + n[0] * 1.6 * k, P[1] + n[1] * 1.6 * k) - lum(P[0] - n[0] * 1.6 * k, P[1] - n[1] * 1.6 * k); let otro = 0, ant = lum(P[0] - n[0] * 2.5 * k, P[1] - n[1] * 2.5 * k); for (let d = 4.5; d < 13; d += 2) { const v = lum(P[0] - n[0] * d * k, P[1] - n[1] * d * k); if (ant - v > otro) otro = ant - v; ant = v; } return Math.max(-0.4, Math.min(1, f / 34)) - 0.7 * Math.min(1, Math.max(0, otro - 5) / 22); }; // caer afuera de la cara cuesta más que quedarse un pelo adentro; si más adentro hay otro borde, lo de acá es el canto y no la cara
    const cubica = (s, i) => [s.N[i], suma(s.N[i], s.A[i].a), suma(s.N[i + 1], s.A[i].b), s.N[i + 1]];
    const una = (s, i) => { const c = cubica(s, i), d = largo(sub(c[3], c[0])); if (d < 2 * k) return -1e3; const M = Math.max(10, Math.min(70, Math.round(d / (2.5 * k)))); let t = 0, ant = c[0], antR = eje.de(c[0]); for (let v = 1; v <= M; v++) { const P = bez(c, v / M), R = eje.de(P), u = unit(sub(P, ant)), z = unit(sub(R, antR)), me = [(P[0] + ant[0]) / 2, (P[1] + ant[1]) / 2], mr = [(R[0] + antR[0]) / 2, (R[1] + antR[1]) / 2]; t += (borde(me, [u[1] * sale, -u[0] * sale]) + borde(mr, [-z[1] * sale, z[0] * sale]) - 0.7) * largo(sub(P, ant)); ant = P; antR = R; }
      const la = largo(s.A[i].a), lb = largo(s.A[i].b);
      if (cinta && i === 1) { const u = unit(sub(s.N[2], s.N[1])); for (const v of [s.A[0].b, s.A[2].a]) t -= Math.max(0, Math.abs(punto2(u, unit(v))) - 0.4) * 160 * k; } // la punta de una cinta es un corte recto, casi a escuadra
      for (const [q, x, v] of [[i ? null : ini, s.N[0], s.A[i].a], [i === m - 1 ? fin : null, s.N[m], s.A[i].b]]) if (q) t -= Math.max(0, 0.62 - punto2(unit(v), unit(sub(x, [q.x, q.y])))) * 150 * k; // una punta entra a su bola de frente, no de refilón
      return t / k - (la + lb > d * 1.15 ? ((la + lb) / d - 1.15) * 200 : 0) - (Math.min(la, lb) < d * 0.12 ? 25 : 0); };
    let act = ata(S), val = act.A.map((_, i) => una(act, i)); const prueba = (f, cuales) => { const s = ata(f(copia(act))), v = val.slice(); let dif = 0; for (const i of cuales) if (i >= 0 && i < m) { v[i] = una(s, i); dif += v[i] - val[i]; } if (dif > 0.05) { act = s; val = v; return true; } return false; };
    const afinar = (desde) => { for (let g = desde; g > 0.25 * k; g /= 1.7) for (let r = 0; r < 6; r++) { let hubo = false;
      for (let i = 0; i <= m; i++) { for (const [x, y] of [[g, 0], [-g, 0], [0, g], [0, -g]]) if (prueba((s) => { s.N[i] = suma(s.N[i], [x, y]); return s; }, [i - 1, i])) hubo = true;
        for (const a of [g / (14 * k), -g / (14 * k)]) if (suave[i]) { if (prueba((s) => { s.A[i - 1].b = gira(s.A[i - 1].b, a); s.A[i].a = gira(s.A[i].a, a); return s; }, [i - 1, i])) hubo = true; } else { if (i < m && prueba((s) => { s.A[i].a = gira(s.A[i].a, a); return s; }, [i])) hubo = true; if (i && prueba((s) => { s.A[i - 1].b = gira(s.A[i - 1].b, a); return s; }, [i - 1])) hubo = true; } }
      for (let i = 0; i < m; i++) for (const q of ["a", "b"]) for (const f of [1 + g / (18 * k), 1 / (1 + g / (18 * k))]) if (prueba((s) => { s.A[i][q] = por(s.A[i][q], f); return s; }, [i])) hubo = true;
      for (let i = 0; i < m; i++) if (!(suave[i] && suave[i + 1])) for (const a of [0.24, 0.12, 0.05, -0.05, -0.12, -0.24]) if (prueba((s) => { if (!suave[i]) s.A[i].a = gira(s.A[i].a, a); if (!suave[i + 1]) s.A[i].b = gira(s.A[i].b, -a); return s; }, [i])) hubo = true; // arquear el tramo entero: un costado casi recto puede tener una curva leve
      if (!hubo) break; } };
    afinar(suelto * k);
    // un tramo puede quedar trabado en el borde de al lado: se prueban saltos (siempre los mismos) y se queda solo lo que asienta mejor
    if (!cinta) { let z = 7; const az = () => ((z = (z * 16807) % 2147483647) / 2147483647) * 2 - 1; for (const paso of [6, 3]) { let hubo = false; for (let i = 0; i < m; i++) if (!(suave[i] && suave[i + 1])) for (let t = 0; t < 260; t++) { const d = [az(), az(), az(), az()].map((x) => x * paso * k), g = [az(), az()].map((x) => x * 0.07 * paso), f = [az(), az()].map((x) => 1 + x * 0.05 * paso); if (prueba((s) => { s.N[i] = suma(s.N[i], [d[0], d[1]]); s.N[i + 1] = suma(s.N[i + 1], [d[2], d[3]]); if (!suave[i]) s.A[i].a = por(gira(s.A[i].a, g[0]), f[0]); if (!suave[i + 1]) s.A[i].b = por(gira(s.A[i].b, g[1]), f[1]); return s; }, [i - 1, i, i + 1])) hubo = true; } if (hubo) afinar(2 * k); } }
    const sal = act.A.map((_, i) => { const c = cubica(act, i), u = unit(sub(c[3], c[0])), e = (x) => Math.abs(u[0] * (x[1] - c[0][1]) - u[1] * (x[0] - c[0][0])); return Math.max(e(c[1]), e(c[2])) < 0.8 * k ? { l: [c[0], c[3]] } : { c }; }); sal.nota = val.reduce((a, b) => a + b, 0) * k / act.A.reduce((a, _, i) => a + largo(sub(act.N[i + 1], act.N[i])), 0) / 2 + 0.35; return sal;
  }
  // Mitad y reflejo. `P`: contorno de la figura ya emparejada; `B`: bolas que rematan sus puntas.
  function mitadYReflejo(P, eje, B, k, lum, suelto, cinta) {
    const p = remuestrear(P, 1), n = p.length, U = p.map(eje.u), cr = []; for (let i = 0; i < n; i++) if (U[i] <= 0 !== U[(i + 1) % n] <= 0) cr.push(i); if (cr.length !== 2) return null;
    let [a, b] = cr; if (U[(a + 3) % n] < 0) [a, b] = [b, a + n]; else b += b < a ? n : 0; const alEje = (x) => { const y = eje.de(x); return [(x[0] + y[0]) / 2, (x[1] + y[1]) / 2]; }; let H = []; for (let i = a + 1; i <= b; i++) H.push(p[i % n]); if (H.length < 30) return null; H[0] = alEje(H[0]); H[H.length - 1] = alEje(H[H.length - 1]);
    const tol = (lum ? 2.6 : 1.7) * k, nx = (x) => unit([1, eje.inclina(x[1])]), r = Math.round(6 * k), en = (x) => B.find((q) => Math.hypot(x[0] - q.x, x[1] - q.y) < q.r + 9 * k), trozos = []; let act = null;
    if (cinta) { // una cinta (alargada, dos bordes largos y dos puntas cortas): cuatro esquinas y nada más
      const u = (x) => Math.abs(eje.u(x)), z = H[0][1] < H[H.length - 1][1] ? 1 : -1, lejos2 = (f) => H.reduce((a, x) => (f(x) > f(a) ? x : a)), E1 = lejos2((x) => u(x) - 0.8 * z * x[1]), E2 = lejos2((x) => u(x) + 0.8 * z * x[1]), A = H[0], Z = H[H.length - 1], an = Math.max(u(E1), u(E2)), al = largo(sub(A, Z)); if (an * 2 < al * 3.5 || largo(sub(E1, E2)) < al * 0.4) return null;
      const lado = (a, b) => { const d = largo(sub(b, a)), t = por(nx(a), Math.sign(sub(b, a)[0]) * d * 0.36); return [a, suma(a, t), suma(b, por(sub(suma(a, por(t, 1.4)), b), 0.36 * d / largo(sub(suma(a, por(t, 1.4)), b)))), b]; }, x = asentar([{ c: lado(A, E1) }, { l: [E1, E2] }, { c: lado(Z, E2).reverse() }], null, null, eje, k, lum, areaPoli(p) > 0 ? -1 : 1, suelto, true), cie = (q) => (q.l ? { l: q.l.map(eje.de) } : { c: q.c.map(eje.de) }), todo = [...x, ...alReves(x).map(cie)]; todo.nota = x.nota;
      const O = remuestrear(aPuntos(todo), 2 * k); return P.filter((q, i) => i % 5 === 0 && O.some((o) => Math.hypot(o[0] - q[0], o[1] - q[1]) < 14 * k)).length > P.length / 5 * 0.93 ? todo : null;
    }
    H.forEach((x) => { const q = en(x); if (q) { if (!act || act.b !== q) { act = { b: q }; trozos.push(act); } } else { if (!act || act.b) { act = { q: [] }; trozos.push(act); } act.q.push(x); } });
    const T = trozos.filter((t) => t.b || t.q.length > 8), S = []; if (!T.some((t) => t.q)) return null;
    const topa = (s, q) => { const w = sub(s.p, [q.x, q.y]), m = punto2(w, s.d), D = m * m - punto2(w, w) + q.r * q.r; return D < 0 ? (lum ? suma([q.x, q.y], por(unit(sub(s.p, [q.x, q.y])), q.r)) : null) : suma(s.p, por(s.d, -m - Math.sqrt(D))); }; // donde la punta entra en su bola
    let mal = false; const partes = T.map((t, i) => {
      if (t.b) return t; const E = puntasDe(t.q, k, false), cortes = [0, ...E, t.q.length - 1], z = []; for (let j = 0; j + 1 < cortes.length; j++) { const c0 = cortes[j], c1 = cortes[j + 1], g = Math.min(r, Math.floor((c1 - c0) / 4)); z.push(alisar(t.q.slice(c0 + (j ? g : 0), c1 + 1 - (j + 2 < cortes.length ? g : 0)), Math.round(3 * k))); }
      const ex = (q) => Math.max(3, Math.min(Math.round(12 * k), q.length >> 1)), V = [T[i - 1]?.b ? topa(salida(z[0], false, ex(z[0])), T[i - 1].b) : t.q[0]]; for (let j = 1; j < z.length; j++) V.push(vertice(salida(z[j - 1], true, ex(z[j - 1])), salida(z[j], false, ex(z[j])), t.q[cortes[j]], 11 * k)); const ult = z[z.length - 1]; V.push(T[i + 1]?.b ? topa(salida(ult, true, ex(ult)), T[i + 1].b) : t.q[t.q.length - 1]); if (V.some((v) => !v)) { mal = true; return t; }
      const segs = z.map((q, j) => { const s = [V[j], ...q, V[j + 1]].filter((x, y, o) => !y || largo(sub(x, o[y - 1])) > 0.05); return trazoDisenado(s, !i && !j ? nx(V[0]) : unit(sub(s[Math.min(4, s.length - 1)], s[0])), i === T.length - 1 && j === z.length - 1 ? por(nx(V[j + 1]), -1) : unit(sub(s[s.length - 1], s[Math.max(0, s.length - 5)])), tol); }).flat(); return { segs, ini: V[0], fin: V[V.length - 1] };
    }); if (mal) return null;
    let nota = 0; if (lum) { const sale = areaPoli(p) > 0 ? -1 : 1; let c = 0; partes.forEach((t, i) => { if (!t.segs) return; t.segs = asentar(t.segs, partes[i - 1]?.b, partes[i + 1]?.b, eje, k, lum, sale, suelto); nota += t.segs.nota; c++; const u = t.segs[0], v = t.segs[t.segs.length - 1]; t.ini = (u.l || u.c)[0]; t.fin = v.l ? v.l[1] : v.c[3]; }); nota /= c; }
    partes.forEach((t, i) => { if (t.segs) { S.push(...t.segs); return; } const q = t.b, ang = (x) => Math.atan2(x[1] - q.y, x[0] - q.x), x = partes[i - 1], y = partes[i + 1];
      if (x && y) { const a0 = ang(x.fin); let d = ang(y.ini) - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; if (Math.abs(d) < Math.PI) d += d > 0 ? -2 * Math.PI : 2 * Math.PI; S.push(...arco(q, a0, a0 + d)); return; }
      const o = x ? ang(x.fin) : ang(y.ini), eje2 = x ? 1 : -1, cima = Math.atan2(-1, 0) + (Math.sin(o) < 0 ? Math.PI : 0); let d = cima - o; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; S.push(...(eje2 > 0 ? arco(q, o, o + d) : arco(q, o + d, o))); });
    const cierra = (x) => (x.l ? { l: x.l.map(eje.de) } : { c: x.c.map(eje.de) }); const todo = [...S, ...alReves(S).map(cierra)]; todo.nota = nota; return todo;
  }
  // cuánto dobla en total un contorno: una curva limpia dobla lo justo; un bulto o una muesca suman de ida y de vuelta
  const vueltas = (S) => { const p = remuestrear(aPuntos(S), 3), n = p.length; let t = 0; for (let i = 0; i < n; i++) { const a = sub(p[(i + 1) % n], p[i]), b = sub(p[(i + 2) % n], p[(i + 1) % n]), g = Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], punto2(a, b))); t += g > 0.35 ? g + 0.6 : g; } return t + S.length * 0.1; };
  // Separación pareja: donde dos bordes corren juntos (dos hojas vecinas, una nervadura) la luz los muestra más lejos o más cerca,
  // pero en el diseño la separación es una sola, o se afina de a poco si es una nervadura. `Ls`: contornos de puntos.
  function emparejar(Ls, k) {
    const P = Ls.map((l) => remuestrear(l, 1)), N = P.map((p) => p.map((_, i) => { const n = p.length, r = Math.round(4 * k), a = p[(i - r + n) % n], b = p[(i + r) % n], u = unit(sub(b, a)); return [u[1], -u[0]]; })), G = new Map(), e = Math.max(4, 6 * k), tope = 26 * k, cl = (x, y) => Math.floor(x / e) * 1e5 + Math.floor(y / e);
    P.forEach((p, f) => p.forEach((q, i) => { const c = cl(q[0], q[1]); if (!G.has(c)) G.set(c, []); G.get(c).push([f, i]); }));
    const mueve = P.map((p) => p.map(() => [0, 0])), dobla = P.map((p, f) => { const n = p.length, r = Math.round(9 * k); return (i, lado) => { for (let t = 0; t <= 22 * k; t++) { const j = (i + lado * t + 4 * n) % n; if (punto2(N[f][(j - r + n) % n], N[f][(j + r) % n]) < 0.55) return true; } return false; }; }); // ¿termina en una esquina, aunque la foto la redondee?
    P.forEach((p, f) => { const n = p.length, V = p.map((q, i) => { let m = null; const R2 = Math.ceil(tope / e), X = Math.floor(q[0] / e), Y = Math.floor(q[1] / e); for (let x = X - R2; x <= X + R2; x++) for (let y = Y - R2; y <= Y + R2; y++) for (const [g, j] of G.get(x * 1e5 + y) || []) { if (g === f) { const a = Math.abs(i - j); if (Math.min(a, n - a) < 45 * k) continue; } if (punto2(N[f][i], N[g][j]) > -0.75) continue; const d = largo(sub(P[g][j], q)); if (d > 1 && d < tope && (!m || d < m.d) && Math.abs(punto2(unit(sub(P[g][j], q)), N[f][i])) > 0.8) m = { g, j, d }; } return m; });
      let ini = V.findIndex((v, i) => !v && V[(i + 1) % n]); if (ini < 0) return; const T = []; let act = null; for (let t = 1; t <= n; t++) { const i = (ini + t) % n, v = V[i]; if (!v) { act = null; continue; } if (!act || act.g !== v.g) { act = { g: v.g, I: [] }; T.push(act); } act.I.push(i); }
      for (const { g, I } of T) { const m = I.length; if (m < 45 * k) continue; const d = I.map((i) => V[i].d), o = d.slice().sort((a, b) => a - b), med = o[m >> 1], pareja = g !== f && o[Math.floor(m * 0.9)] - o[Math.floor(m * 0.1)] < med * 0.75; let a = med, b = 0; if (!pareja) { const r = ajusteDe(d); a = r[0]; b = r[1]; }
        const C = I.map((i) => { const q = P[g][V[i].j]; return [(p[i][0] + q[0]) / 2, (p[i][1] + q[1]) / 2]; }), D = alisar(C, Math.round(Math.min(26 * k, m / 5))); // la línea del medio, sin ondas
        const c0 = pareja && dobla[f](I[0], -1) ? 5 * k : 18 * k, c1 = pareja && dobla[f](I[m - 1], 1) ? 5 * k : 18 * k; I.forEach((i, s) => { const meta = Math.max(1.5, a + b * s), q = P[g][V[i].j], x = Math.max(-5 * k, Math.min(5 * k, (V[i].d - meta) / 2)), suave = Math.min(1, s / c0, (m - 1 - s) / c1); mueve[f][i] = por(suma(por(unit(sub(q, p[i])), x), sub(D[s], C[s])), suave); }); } });
    return P.map((p, f) => { const n = p.length, r = Math.round(5 * k); return p.map((q, i) => { let x = 0, y = 0; for (let t = -r; t <= r; t++) { const v = mueve[f][(i + t + n) % n]; x += v[0]; y += v[1]; } return [q[0] + x / (2 * r + 1), q[1] + y / (2 * r + 1)]; }); });
  }
  const ajusteDe = (d) => { const n = d.length, mx = (n - 1) / 2, my = d.reduce((a, b) => a + b, 0) / n; let xy = 0, xx = 0; d.forEach((v, i) => { xy += (i - mx) * (v - my); xx += (i - mx) ** 2; }); const b = xy / (xx || 1); return [my - b * mx, b]; };
  // La figura que tiene una cinta al lado (el cuerpo de una corona) copia su curva: entre las dos queda una franja del mismo ancho.
  function franjaPareja(T, C, k) {
    const m = T.segs.length >> 1, S = T.segs.slice(0, m), c = C.segs.slice(0, C.segs.length >> 1), op = []; for (const de of [0, 1]) for (const ce of [0, 1]) { const s = de ? S[m - 1] : S[0], q = ce ? c[c.length - 1] : c[0], fs = de ? (s.l || s.c).slice().reverse() : s.l || s.c, fq = ce ? (q.l || q.c).slice().reverse() : q.l || q.c; op.push({ de, fs, fq, d: largo(sub(fs[0], fq[0])) }); }
    const o = op.sort((a, b) => a.d - b.d)[0]; if (o.d > 45 * k || o.fq.length !== 4 || m < 3) return; const v = sub(o.fs[0], o.fq[0]), Q = o.fq.map((x) => suma(x, v)), K = o.fs[o.fs.length - 1], ve = o.de ? S[m - 2] : S[1], z = ve.l || ve.c, t = o.de ? unit(sub(z[z.length - 1], z[z.length - 2])) : unit(sub(z[0], z[1]));
    let mejor = null; for (let u = 0.7; u <= 1.3; u += 0.002) { const x = bez(Q, u), e = Math.abs((x[0] - K[0]) * t[1] - (x[1] - K[1]) * t[0]); if (!mejor || e < mejor.e) mejor = { u, e, x }; } if (mejor.e > 2 * k || largo(sub(mejor.x, K)) > 16 * k) return;
    const u = mejor.u, me = (a, b) => suma(por(a, 1 - u), por(b, u)), a1 = me(Q[0], Q[1]), a2 = me(Q[1], Q[2]), a3 = me(Q[2], Q[3]), b1 = me(a1, a2), b2 = me(a2, a3), nuevo = [Q[0], a1, b1, me(b1, b2)], X = nuevo[3], dx = sub(X, K);
    const pone = (r, fin) => { const y = (r.l || r.c).slice(), n = y.length; if (fin) { y[n - 1] = X; if (n === 4) y[2] = suma(y[2], dx); } else { y[0] = X; if (n === 4) y[1] = suma(y[1], dx); } return r.l ? { l: y } : { c: y }; };
    if (o.de) { S[m - 1] = { c: nuevo.reverse() }; S[m - 2] = pone(S[m - 2], true); } else { S[0] = { c: nuevo }; S[1] = pone(S[1], false); }
    T.segs = [...S, ...alReves(S).map((x) => (x.l ? { l: x.l.map(T.eje.de) } : { c: x.c.map(T.eje.de) }))]; T.l = aPuntos(T.segs);
  }
  // Acomoda un dibujo ya diseñado (letra o figura) al borde que se ve en la foto. No vuelve a trazar: mueve juntos los nodos y las
  // manijas que ya tiene, así una recta sigue siendo una recta y una curva suave sigue siendo suave.
  // `lazos`: contornos cerrados de tramos { l } o { c }. `mira(x, y, nx, ny)`: { d, p } = a cuánto está el borde por la normal, y cuánto se le cree.
  // `op`: { k, tope: lo más que se puede correr un punto, firme: cuánto cuesta deformar, derecho: cuánto cuesta girar una recta }
  function alBorde(lazos, mira, { k, tope, firme, derecho, otros, suelto, tinta, parte, fiel }) {
    const P0 = (otros || lazos).map((x) => ({ x, p: aPuntos(x) })), dentroDe = (q, p) => { let d = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > q[1] !== p[j][1] > q[1] && q[0] < ((p[j][0] - p[i][0]) * (q[1] - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) d = !d; return d; };
    const acomoda = (S0, hueco, partes, fiel = 0, rigido = 1) => {
      const m = S0.length; if (m < 2) return S0; let S = S0.map((x) => (x.l ? { l: x.l.map((q) => q.slice()) } : { c: x.c.map((q) => q.slice()) }));
      const fin = (x) => (x.l ? x.l[1] : x.c[3]), ini = (x) => (x.l || x.c)[0], sale = areaPoli(aPuntos(S)) > 0 === !hueco ? -1 : 1, V = 6 * m, dir = (x, alFinal) => { if (x.l) return unit(sub(x.l[1], x.l[0])); const a = alFinal ? sub(x.c[3], x.c[2]) : sub(x.c[1], x.c[0]); return largo(a) > 0.05 ? unit(a) : unit(sub(x.c[3], x.c[0])); };
      const suave = S.map((x, i) => punto2(dir(S[(i + m - 1) % m], true), dir(x, false)) > 0.985); // nodo i: donde empieza el tramo i
      // las bolas siguen siendo círculos exactos: sus arcos no se mueven
      const centro = S.map((x) => { if (!x.c) return null; const t0 = unit(sub(x.c[1], x.c[0])), t1 = unit(sub(x.c[3], x.c[2])), g = Math.atan2(t0[0] * t1[1] - t0[1] * t1[0], punto2(t0, t1)), cu = largo(sub(x.c[3], x.c[0])); if (Math.abs(g) < 0.05) return null; const r = cu / 2 / Math.sin(g / 2), o = [x.c[0][0] - t0[1] * r, x.c[0][1] + t0[0] * r]; return [0.25, 0.5, 0.75, 1].every((u) => Math.abs(largo(sub(bez(x.c, u), o)) - Math.abs(r)) < 0.02 * Math.abs(r)) ? { o, r, g: Math.abs(g) } : null; });
      const bola = S.map((_, i) => { const a = centro[i]; if (!a) return false; let g = a.g; for (const paso of [1, -1]) for (let t = 1; t < m; t++) { const b = centro[(i + paso * t + m) % m]; if (!b || largo(sub(a.o, b.o)) > 0.08 * Math.abs(a.r)) break; g += b.g; } return g > 3; });
      if (bola.every(Boolean)) return S0;
      const mano = (h, h0) => { const l = largo(h0); return l > 0.05 && punto2(h, h0) < 0.45 * l * l ? por(h0, 0.45) : h; }; // una manija no se da vuelta: haría un rulo
      for (let vuelta = 0; vuelta < 5; vuelta++) {
        // incógnitas: corrida del nodo i (0,1), de su manija de salida (2,3) y de la manija que llega al nodo i+1 (4,5), estas dos respecto de su nodo
        const M = new Float64Array(V * V), B = new Float64Array(V), pone = (F, v, w) => { for (const [i, a] of F) { B[i] += w * a * v; for (const [j, b] of F) M[i * V + j] += w * a * b; } };
        for (let i = 0; i < m; i++) if (bola[i]) for (const v of [6 * i, 6 * i + 1, 6 * i + 2, 6 * i + 3, 6 * i + 4, 6 * i + 5, 6 * ((i + 1) % m), 6 * ((i + 1) % m) + 1]) pone([[v, 1]], 0, 1e6);
        for (let i = 0; i < m; i++) {
          const x = S[i], j = (i + 1) % m, A = ini(x), Z = fin(x), d = Math.max(1, largo(sub(Z, A))), c = x.c || [A, suma(A, por(sub(Z, A), 1 / 3)), suma(A, por(sub(Z, A), 2 / 3)), Z], n = Math.max(3, Math.min(60, Math.round(d / (1.5 * k)))), D = [];
          for (let t = 0; t < n; t++) { const u = (t + 0.5) / n, P = bez(c, u), T = unit(sub(bez(c, Math.min(1, u + 0.02)), bez(c, Math.max(0, u - 0.02)))), N = [T[1] * sale, -T[0] * sale], o = mira(P[0], P[1], N[0], N[1]); D.push({ u, N, o, P }); }
          const v = D.filter((q) => q.o).map((q) => q.o.d).sort((a, b) => a - b), med = v.length ? v[v.length >> 1] : 0;
          for (const { u, N, P: a0, o: o1 } of D) { const o = o1 || { d: tinta && !tinta(a0[0] - 1.5 * k * N[0], a0[1] - 1.5 * k * N[1]) ? -2.5 * k : 0, p: suelto ? 0 : 0.25 }, r = o1 ? (o.d - med) / (2.2 * k) : 0, w = (o.p * (d / n)) / (1 + r * r) ** 2, a = 1 - u, b0 = a * a * a, b1 = 3 * a * a * u, b2 = 3 * a * u * u, b3 = u * u * u, F = []; for (const e of [0, 1]) { if (x.l) F.push([6 * i + e, a * N[e]], [6 * j + e, u * N[e]]); else F.push([6 * i + e, (b0 + b1) * N[e]], [6 * i + 2 + e, b1 * N[e]], [6 * i + 4 + e, b2 * N[e]], [6 * j + e, (b2 + b3) * N[e]]); } pone(F, o.d, w); }
          for (const e of [0, 1]) { pone([[6 * i + e, 1]], 0, 0.06 * firme * rigido * k);
            // en una letra conocida, si un arco se agranda sus manijas se agrandan con él: conserva su redondez
            const D1 = Z[e] - A[e], q = firme > 2 && x.c && Math.abs(D1) > 0.5 ? [(x.c[1][e] - A[e]) / D1, (x.c[2][e] - Z[e]) / D1].map((r) => Math.max(-1, Math.min(1, r))) : [0, 0];
            [2, 4].forEach((v, t) => pone(q[t] ? [[6 * i + v + e, 1], [6 * j + e, -q[t]], [6 * i + e, q[t]]] : [[6 * i + v + e, 1]], 0, (x.l ? 1 : 0.12 * firme * rigido) * k)); }
          if (x.c && d < 25 * k) { const T = unit(sub(Z, A)); pone([[6 * j, T[0]], [6 * j + 1, T[1]], [6 * i, -T[0]], [6 * i + 1, -T[1]]], 0, 20 * k); } // un tramo corto no se encoge hasta doblarse
          if (x.c) for (const [v, fi] of [[6 * i + 2, false], [6 * i + 4, true]]) { const T = dir(x, fi); pone([[v, T[0]], [v + 1, T[1]]], 0, 1.2 * firme * rigido * k); } // una manija que se acorta hace un pico
          if (x.l) { const T = unit(sub(Z, A)), N = [-T[1], T[0]]; pone([[6 * j, N[0]], [6 * j + 1, N[1]], [6 * i, -N[0]], [6 * i + 1, -N[1]]], 0, derecho * k); pone([[6 * j, T[0]], [6 * j + 1, T[1]], [6 * i, -T[0]], [6 * i + 1, -T[1]]], 0, 0.02 * firme * rigido * k); }
          if (suave[i]) { // las dos puntas que se juntan sin quiebre giran lo mismo
            const y = S[(i + m - 1) % m], T = dir(x, false), N = [-T[1], T[0]], F = [], q = (i + m - 1) % m; if (x.l) for (const e of [0, 1]) F.push([6 * j + e, N[e] / d], [6 * i + e, -N[e] / d]); else { const h = Math.max(1, largo(sub(x.c[1], x.c[0]))); for (const e of [0, 1]) F.push([6 * i + 2 + e, N[e] / h]); }
            if (y.l) { const g = Math.max(1, largo(sub(y.l[1], y.l[0]))); for (const e of [0, 1]) F.push([6 * i + e, -N[e] / g], [6 * q + e, N[e] / g]); } else { const h = Math.max(1, largo(sub(y.c[2], y.c[3]))); for (const e of [0, 1]) F.push([6 * q + 4 + e, N[e] / h]); }
            pone(F, 0, 4e4 * k); }
        }
        // Cholesky
        for (let i = 0; i < V; i++) M[i * V + i] += 1e-6; for (let i = 0; i < V; i++) for (let j = 0; j <= i; j++) { let z = M[i * V + j]; for (let q = 0; q < j; q++) z -= M[i * V + q] * M[j * V + q]; if (i === j) { if (!(z > 0)) return S0; M[i * V + i] = Math.sqrt(z); } else M[i * V + j] = z / M[j * V + j]; }
        for (let i = 0; i < V; i++) { let z = B[i]; for (let q = 0; q < i; q++) z -= M[i * V + q] * B[q]; B[i] = z / M[i * V + i]; } for (let i = V - 1; i >= 0; i--) { let z = B[i]; for (let q = i + 1; q < V; q++) z -= M[q * V + i] * B[q]; B[i] = z / M[i * V + i]; }
        const nodo = S.map((x, i) => { const p = suma(ini(x), [B[6 * i], B[6 * i + 1]]), o = ini(S0[i]), r = sub(p, o), g = largo(r); return g > tope ? suma(o, por(r, tope / g)) : p; });
        S = S.map((x, i) => { const j = (i + 1) % m, A = nodo[i], Z = nodo[j]; return x.l ? { l: [A, Z] } : { c: [A, suma(A, mano(suma(sub(x.c[1], x.c[0]), [B[6 * i + 2], B[6 * i + 3]]), sub(S0[i].c[1], S0[i].c[0]))), suma(Z, mano(suma(sub(x.c[2], x.c[3]), [B[6 * i + 4], B[6 * i + 5]]), sub(S0[i].c[2], S0[i].c[3]))), Z] }; });
      }
      // en un empalme suave, las dos manijas quedan exactamente en línea
      S.forEach((x, i) => { if (!suave[i]) return; const y = S[(i + m - 1) % m], a = dir(y, true), b = dir(x, false), T = x.l ? b : y.l ? a : unit(suma(a, b)); if (x.c) x.c[1] = suma(x.c[0], por(T, largo(sub(x.c[1], x.c[0])))); if (y.c) y.c[2] = sub(y.c[3], por(T, largo(sub(y.c[2], y.c[3])))); });
      const forma = (cs) => formaDe(cs, k);
      if (fiel) { // una letra conocida no puede salir con una arruga que su dibujo no tiene: ese tramo se deja más firme
        const mala = S.map((x, i) => { const v0 = sub(fin(S0[i]), ini(S0[i])); if (punto2(sub(fin(x), ini(x)), v0) < 0.4 * punto2(v0, v0)) return true; const y = S[(i + m - 1) % m], x0 = S0[i], y0 = S0[(i + m - 1) % m]; if (!suave[i] || !x.c || !y.c) return false; const a = forma([y0.c, x0.c]), b = forma([y.c, x.c]); return b.ondas > a.ondas || b.salto > a.salto * 1.35 + 0.05; });
        if (mala.some(Boolean)) return fiel > 1 ? acomoda(S0, hueco, partes, fiel - 1, rigido * 5) : S0;
      }
      if (!partes) return S;
      // una curva larga que con sus dos manijas no alcanza a seguir el borde se parte en dos, sin quiebre, y se vuelve a acomodar
      // Solo si al partirla no aparecen ondas ni quiebres: un borde mal iluminado no puede arrugar una curva limpia.
      const falta = (x) => { const n = Math.round(largo(sub(x.c[3], x.c[0])) / (1.5 * k)); if (n < 20) return 0; const r = Array.from({ length: n }, (_, t) => { const u = (t + 0.5) / n, P = bez(x.c, u), T = unit(sub(bez(x.c, Math.min(1, u + 0.02)), bez(x.c, Math.max(0, u - 0.02)))), o = mira(P[0], P[1], T[1] * sale, -T[0] * sale); return o ? o.d : null; }), g = Math.max(8, Math.round(n * 0.2)); let peor = 0; for (let t = 0; t + g <= n; t++) { const v = r.slice(t, t + g).filter((d) => d !== null).sort((a, b) => a - b); if (v.length > g * 0.7) peor = Math.max(peor, Math.abs(v[v.length >> 1])); } return peor; };
      for (let i = 0; i < m; i++) {
        const x = S[i]; if (!x.c || bola[i]) continue; const antes = falta(x); if (antes < 0.9 * k) continue;
        const me = (a, b) => por(suma(a, b), 0.5), [a, b, c, d] = x.c, ab = me(a, b), bc = me(b, c), cd = me(c, d), p = me(ab, bc), q = me(bc, cd), o = me(p, q), otra = acomoda([...S.slice(0, i), { c: [a, ab, p, o] }, { c: [o, q, cd, d] }, ...S.slice(i + 1)], hueco, 0);
        if (otra.length !== m + 1) continue; const vecina = (Z, a, n) => { const l = []; for (let t = -1; t <= n; t++) { const y = Z[(a + t + Z.length) % Z.length]; if (y.c) l.push([t, y.c]); } return l; };
        const f0 = forma([x.c]), f1 = forma([otra[i].c, otra[i + 1].c]), limpia = vecina(S, i, 1).filter(([t]) => t).every(([t, c]) => { const v = otra[(i + (t < 0 ? -1 : 2) + m + 1) % (m + 1)].c, g0 = forma([c]), g1 = forma([v]); return g1.ondas <= g0.ondas && g1.salto < g0.salto * 1.25 + 0.015; });
        const en = (t) => otra[t < i ? t : t + 1], junta = S.every((x, q) => { const a = (q + m - 1) % m; if (!suave[q] || !x.c || !S[a].c) return true; const u0 = forma([S[a].c, x.c]), u1 = forma([a === i ? otra[i + 1].c : en(a).c, q === i ? otra[i].c : en(q).c]); return u1.ondas <= u0.ondas && u1.salto < u0.salto * 1.25 + 0.015; }); // ninguna unión del contorno queda peor
        if (junta && f1.ondas <= f0.ondas && f1.salto < f0.salto * 1.25 + 0.015 && limpia && Math.max(falta(otra[i]), falta(otra[i + 1])) < antes * 0.8) return acomoda(otra, hueco, partes - 1);
      }
      return S;
    };
    return lazos.map((S0) => (S0.length < 2 ? S0 : acomoda(S0, P0.filter((o) => o.x !== S0 && dentroDe((S0[0].l || S0[0].c)[0], o.p)).length % 2, parte || 0, fiel || 0)));
  }
  // Puntos parejos a lo largo de una curva abierta (remuestrear cierra el contorno y aquí metería la cuerda).
  const alPaso = (l, paso) => { const o = [l[0]]; let r = 0; for (let i = 1; i < l.length; i++) { const d = largo(sub(l[i], l[i - 1])); if (!d) continue; let t = paso - r; while (t <= d) { o.push(suma(l[i - 1], por(sub(l[i], l[i - 1]), t / d))); t += paso; } r = d - (t - paso); } return o; };
  // Las letras de un renglón conservan su dibujo de fuente. Solo se ajusta, igual para todas, cuánto más gruesas o finas son sus partes
  // paradas y acostadas; y cada una se corre o se estira entera. Ningún punto se mueve por su cuenta: así no hay arrugas ni brazos distintos.
  function ajustarRenglon(T, mira, k, esc) {
    const G = T.map((t) => { const P = t.lazos.flatMap(aPuntos), X = P.map((p) => p[0]), Y = P.map((p) => p[1]), a = Math.min(...X), b = Math.max(...X), c = Math.min(...Y), d = Math.max(...Y); return { x: (a + b) / 2, y: (c + d) / 2, W: Math.max(1, b - a), H: Math.max(1, d - c) }; });
    if (Math.max(...G.map((g) => g.H)) * esc < 45) return; // en un texto chico la foto no da para corregir la fuente: queda tal cual
    const orig = T.map((t) => t.lazos), N = 2 + 7 * T.length, val = new Float64Array(N), lados = orig.map((lazos) => lazos.map((S) => { const p = aPuntos(S), dentro = lazos.filter((o) => o !== S).filter((o) => { const q = aPuntos(o), r = p[0]; let d = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i][1] > r[1] !== q[j][1] > r[1] && r[0] < ((q[j][0] - q[i][0]) * (r[1] - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) d = !d; return d; }).length % 2; return areaPoli(p) > 0 === !dentro ? -1 : 1; }));
    // E, F y H: la barra del medio va más arriba o más abajo según el diseño; sube o baja entera
    const palo = orig.map((lazos) => lazos.every((S) => S.every((x) => { if (!x.l) return false; const d = sub(x.l[1], x.l[0]); return Math.min(Math.abs(d[0]), Math.abs(d[1])) < 0.02 * largo(d); }))), barra = (l, y) => palo[l] && Math.abs(y - G[l].y) < 0.28 * G[l].H;
    // al = [grosor parado, grosor acostado]; por letra: corrida x, corrida y, ancho, alto, inclinación, y cuánto se aparta su grosor del de las demás (igual en todos sus brazos), barra del medio
    const mover = (l, q, S) => { const g = G[l], v = 2 + 7 * l, sale = lados[l][q], m = S.length, fin = (x) => (x.l ? x.l[1] : x.c[3]), ini = (x) => (x.l || x.c)[0], dir = (x, f) => { if (x.l) return unit(sub(x.l[1], x.l[0])); const a = f ? sub(x.c[3], x.c[2]) : sub(x.c[1], x.c[0]); return largo(a) > 0.05 ? unit(a) : unit(sub(x.c[3], x.c[0])); }, nor = (t) => [t[1] * sale, -t[0] * sale], peso = (n) => (val[0] + val[v + 5]) * n[0] * n[0] + val[1] * n[1] * n[1];
      const afin = ([x, y]) => [x + val[v] + (val[v + 2] * (x - g.x)) / g.W + (val[v + 4] * (y - g.y)) / g.H, y + val[v + 1] + (barra(l, y) ? val[v + 6] : 0) + (val[v + 3] * (y - g.y)) / g.H];
      const nodos = S.map((x, i) => { const a = nor(dir(S[(i + m - 1) % m], true)), b = nor(dir(x, false)), sa = peso(a), sb = peso(b), D = a[0] * b[1] - a[1] * b[0]; const d = Math.abs(D) < 0.25 ? ((n) => suma(por(n, peso(n)), por([-n[1], n[0]], 2 * (val[1] - val[0] - val[v + 5]) * n[0] * n[1])))(unit(suma(a, b))) : [(sa * b[1] - sb * a[1]) / D, (a[0] * sb - b[0] * sa) / D]; return suma(ini(x), d); });
      return S.map((x, i) => { const A = nodos[i], Z = nodos[(i + 1) % m]; if (x.l) return { l: [afin(A), afin(Z)] }; const V0 = sub(fin(x), ini(x)), V1 = sub(Z, A), f = largo(V1) / Math.max(0.01, largo(V0)), ma = (h) => { const u = unit(h), a = punto2(V0, u); return Math.abs(a) > 0.3 * largo(V0) ? Math.max(0.5 * f, Math.min(2 * f, punto2(V1, u) / a)) : f; }, h1 = sub(x.c[1], x.c[0]), h2 = sub(x.c[2], x.c[3]); return { c: [A, suma(A, por(h1, ma(h1))), suma(Z, por(h2, ma(h2))), Z].map(afin) }; }); };
    for (let vuelta = 0; vuelta < 12; vuelta++) {
      const M = new Float64Array(N * N), B = new Float64Array(N), pone = (F, d, p) => { for (const [i, a] of F) { B[i] += p * a * d; for (const [j, b] of F) M[i * N + j] += p * a * b; } };
      orig.forEach((lazos, l) => lazos.forEach((S0, q) => { const g = G[l], v = 2 + 7 * l, sale = lados[l][q]; for (const x of mover(l, q, S0)) { const c = x.c || [x.l[0], suma(x.l[0], por(sub(x.l[1], x.l[0]), 1 / 3)), suma(x.l[0], por(sub(x.l[1], x.l[0]), 2 / 3)), x.l[1]], d = largo(sub(c[3], c[0])), n = Math.max(2, Math.round(d / (2 * k))); for (let t = 0; t < n; t++) { const u = (t + 0.5) / n, P = bez(c, u), T1 = unit(sub(bez(c, Math.min(1, u + 0.02)), bez(c, Math.max(0, u - 0.02)))), nx = T1[1] * sale, ny = -T1[0] * sale, o = mira(P[0], P[1], nx, ny); if (!o) continue; const p = ((o.p * d) / n) / (1 + (o.d / ((vuelta < 6 ? 6 : 3) * k)) ** 2) ** 2; pone([[0, nx * nx], [1, ny * ny], [v, nx], [v + 1, ny], [v + 2, (nx * (P[0] - g.x)) / g.W], [v + 3, (ny * (P[1] - g.y)) / g.H], [v + 4, (nx * (P[1] - g.y)) / g.H], [v + 5, nx * nx], [v + 6, barra(l, P[1]) ? ny : 0]], o.d, p); } } }));
      for (let i = 0; i < N; i++) { const p = i < 2 ? 1 : [1, 1, 4, 90, 12, 8, 3][(i - 2) % 7]; M[i * N + i] += p; B[i] -= p * val[i]; }
      for (let i = 0; i < N; i++) for (let j = 0; j <= i; j++) { let z = M[i * N + j]; for (let q = 0; q < j; q++) z -= M[i * N + q] * M[j * N + q]; if (i === j) { if (!(z > 0)) return; M[i * N + i] = Math.sqrt(z); } else M[i * N + j] = z / M[j * N + j]; }
      for (let i = 0; i < N; i++) { let z = B[i]; for (let q = 0; q < i; q++) z -= M[i * N + q] * B[q]; B[i] = z / M[i * N + i]; } for (let i = N - 1; i >= 0; i--) { let z = B[i]; for (let q = i + 1; q < N; q++) z -= M[q * N + i] * B[q]; B[i] = z / M[i * N + i]; }
      for (let i = 0; i < N; i++) val[i] = Math.max(-7 * k, Math.min(7 * k, val[i] + B[i]));
    }
    T.forEach((t, l) => { t.lazos = orig[l].map((S, q) => mover(l, q, S)); });
  }
  // Cuántas veces cambia de lado una curva y cuál es su quiebre más brusco.
  const formaDe = (cs, k) => { const p = alPaso(cs.flatMap((c) => Array.from({ length: 60 }, (_, t) => bez(c, t / 59))), 4 * k), G = []; for (let t = 1; t < p.length - 1; t++) { const a = unit(sub(p[t], p[t - 1])), b = unit(sub(p[t + 1], p[t])); G.push(Math.atan2(a[0] * b[1] - a[1] * b[0], punto2(a, b))); } let ondas = 0, s = 0, ac = 0; for (const g of G) { if (ac && Math.sign(g) !== Math.sign(ac)) ac = 0; ac += g; if (Math.abs(ac) > 0.03 && Math.sign(ac) !== s) { if (s) ondas++; s = Math.sign(ac); } } let salto = 0; for (let t = 1; t < G.length; t++) salto = Math.max(salto, Math.abs(G[t] - G[t - 1])); return { ondas, salto }; };
  // Una ola pequeña entre dos curvas seguidas es un reflejo, no diseño: si una sola curva pasa a menos de `tol` de las dos, queda esa.
  function sinOlas(S, k, tol) {
    const lado = (c) => { const g = (a, b, d) => { const u = sub(b, a), v = sub(d, b); return u[0] * v[1] - u[1] * v[0]; }; const s = []; for (let t = 1; t < 24; t++) { const z = g(bez(c, (t - 1) / 24), bez(c, t / 24), bez(c, (t + 1) / 24)); if (Math.abs(z) > 1e-4 * k * k) s.push(Math.sign(z)); } return s; };
    for (let i = 0; i < S.length && S.length > 3; i++) {
      const j = (i + 1) % S.length, a = S[i].c, b = S[j].c; if (!a || !b || punto2(unit(sub(a[3], a[2])), unit(sub(b[1], b[0]))) < 0.985) continue;
      const olas = [...lado(a), ...lado(b)].reduce((n, z, t, l) => n + (t && z !== l[t - 1] ? 1 : 0), 0), corta = Math.min(largo(sub(a[3], a[0])), largo(sub(b[3], b[0]))) < 25 * k; if (olas < 2 && !(olas && corta)) continue;
      const dirDe = (y, fin) => (y.l ? unit(sub(y.l[1], y.l[0])) : fin ? unit(sub(y.c[3], y.c[2])) : unit(sub(y.c[1], y.c[0]))), quiebra0 = punto2(dirDe(S[(i + S.length - 1) % S.length], true), dirDe(S[i], false)) < 0.985, quiebra1 = punto2(dirDe(S[j], true), dirDe(S[(j + 1) % S.length], false)) < 0.985;
      const p = alPaso([a, b].flatMap((c) => Array.from({ length: 80 }, (_, t) => bez(c, t / 79))), k), P = [a[0], ...p.filter((q) => largo(sub(q, a[0])) > k && largo(sub(q, b[3])) > k), b[3]]; let mejor = null, menos = tol;
      const lejos = P.length > 8 ? [quiebra0 && unit(sub(P[Math.min(P.length - 1, Math.round(P.length * 0.25))], a[0])), quiebra1 && unit(sub(P[Math.round(P.length * 0.75)], b[3]))] : [];
      for (const T0 of [unit(sub(a[1], a[0])), lejos[0]]) for (const T1 of [unit(sub(b[2], b[3])), lejos[1]]) { if (!T0 || !T1) continue; let L = 0; const U = P.map((q, t) => (L += t ? largo(sub(q, P[t - 1])) : 0)).map((q) => q / L); let c = null;
      for (let v = 0; v < 12; v++) { let aa = 0, ab = 0, bb = 0, xa = 0, xb = 0; P.forEach((q, t) => { const u = U[t], w = 1 - u, b1 = 3 * w * w * u, b2 = 3 * w * u * u, f = suma(por(a[0], w * w * w + b1), por(b[3], b2 + u * u * u)), r = sub(q, f), A = por(T0, b1), B = por(T1, b2); aa += punto2(A, A); ab += punto2(A, B); bb += punto2(B, B); xa += punto2(A, r); xb += punto2(B, r); }); const D = aa * bb - ab * ab; if (Math.abs(D) < 1e-9) break; const g = (xa * bb - xb * ab) / D, h = (aa * xb - ab * xa) / D; if (g < 0.05 * L || h < 0.05 * L) { c = null; break; } c = [a[0], suma(a[0], por(T0, g)), suma(b[3], por(T1, h)), b[3]]; P.forEach((q, t) => { let me = Infinity, mu = U[t]; for (let e = -8; e <= 8; e++) { const u = Math.min(1, Math.max(0, U[t] + e * 0.005)), d = largo(sub(bez(c, u), q)); if (d < me) { me = d; mu = u; } } if (t && t < P.length - 1) U[t] = mu; }); }
      if (!c) continue; const e = Math.max(...P.map((q, t) => largo(sub(bez(c, U[t]), q)))); if (e < menos) { menos = e; mejor = c; } }
      if (!mejor) continue; S = S.slice(); S[i] = { c: mejor }; S.splice(j, 1); i = -1;
    }
    return S;
  }
  // Corta un tramo en `u` (0 a 1): las dos partes siguen exactamente el mismo dibujo.
  function partir(x, u) {
    if (x.l) { const q = suma(por(x.l[0], 1 - u), por(x.l[1], u)); return [{ l: [x.l[0], q] }, { l: [q, x.l[1]] }]; }
    const m = (a, b) => suma(por(a, 1 - u), por(b, u)), [a, b, c, d] = x.c, ab = m(a, b), bc = m(b, c), cd = m(c, d), e = m(ab, bc), f = m(bc, cd), g = m(e, f); return [{ c: [a, ab, e, g] }, { c: [g, f, cd, d] }];
  }
  const puntoEn = (x, u) => (x.l ? suma(por(x.l[0], 1 - u), por(x.l[1], u)) : bez(x.c, u));
  // Una punta que la foto dejó roma: un tramo corto entre dos largos que vienen a juntarse. Los largos siguen su camino hasta encontrarse.
  function puntasFinas(S, k) {
    const ini = (x) => (x.l || x.c)[0], fin = (x) => (x.l ? x.l[1] : x.c[3]), curva = (x) => x.c || [x.l[0], suma(x.l[0], por(sub(x.l[1], x.l[0]), 1 / 3)), suma(x.l[0], por(sub(x.l[1], x.l[0]), 2 / 3)), x.l[1]];
    for (let i = 0; i < S.length && S.length > 4; i++) {
      // el tramo romo puede ser uno o dos pedazos seguidos
      for (const cuantos of [2, 1]) {
        const m = S.length, a = (i + m - 1) % m, z = (i + cuantos - 1) % m, b = (i + cuantos) % m; if (a === b) continue; const A = ini(S[i]), B = fin(S[z]), L = largo(sub(B, A)), mide = (x) => largo(sub(fin(x), ini(x))); if (L < 0.4 * k || L > 13 * k || mide(S[a]) < 3 * L || mide(S[b]) < 3 * L) continue;
        const ca = curva(S[a]), cb = curva(S[b]), ta = unit(sub(ca[3], bez(ca, 0.85))), tb = unit(sub(cb[0], bez(cb, 0.15))), abre = Math.PI - angulo(ta, por(tb, -1)); if (abre > 1.5 || abre < 0.05) continue;
        const d = ta[0] * tb[1] - ta[1] * tb[0], r = sub(B, A), u = (r[0] * tb[1] - r[1] * tb[0]) / d, v = (r[0] * ta[1] - r[1] * ta[0]) / d; if (u < 0 || v < 0 || u > 16 * k || v > 16 * k) continue;
        const Q = suma(A, por(ta, u)), T = []; S.forEach((x, q) => { const e = (q - i + m) % m; if (!e) T.push({ l: [A, Q] }, { l: [Q, B], fina: true }); else if (e >= cuantos) T.push(x); }); S = T; i++; break;
      }
    }
    return S;
  }
  // Quita el temblor de un borde medido en la foto sin tocar sus esquinas ni sus puntas.
  function sinTemblor(l, k) {
    const p = remuestrear(l, 1), n = p.length, b = Math.round(9 * k), s = 4 * k, R = Math.round(2.5 * s), en = (i) => p[((i % n) + n) % n], G = Array.from({ length: 2 * R + 1 }, (_, t) => Math.exp(-((t - R) ** 2) / (2 * s * s)));
    const dobla = p.map((q, i) => angulo(unit(sub(q, en(i - b))), unit(sub(en(i + b), q)))), libre = p.map((_, i) => { let d = R; for (let t = 0; t <= R; t++) if (dobla[(i + t) % n] > 1.15 || dobla[(i - t + n) % n] > 1.15) { d = t; break; } return d; });
    return p.map((q, i) => { const r = Math.max(0, libre[i] - b * 0.5) | 0; if (r < 2) return q; let x = 0, y = 0, c = 0; for (let t = -r; t <= r; t++) { const g = G[t + R], e = en(i + t); x += e[0] * g; y += e[1] * g; c += g; } return [x / c, y / c]; });
  }
  // Dos caras de una misma figura, una pegada a la otra (la llama: cinta clara y cinta de color). El borde de afuera se dibuja una sola vez, como una
  // figura entera, y la línea que las divide también: es la MISMA para las dos, sin huecos ni cruces.
  function carasUnidas(ma, mb, w, h, k) {
    const n = w * h, mayor = (m) => { const F = componentes(m, w, h, 1), t = F.tam.indexOf(Math.max(...F.tam)), r = new Uint8Array(n); let todo = 0; F.tam.forEach((x) => (todo += x)); for (let i = 0; i < n; i++) if (m[i] && F.lab[i] === t) r[i] = 1; const H = componentes(r, w, h, 0); for (let i = 0; i < n; i++) if (!r[i] && !H.toca[H.lab[i]] && H.tam[H.lab[i]] < n * 0.002) r[i] = 1; return F.tam[t] > todo * 0.6 ? r : null; };
    const A = mayor(ma), B = mayor(mb); if (!A || !B) return null;
    const U = new Uint8Array(n), da = distancia((i) => !A[i], w, h, 1e6), db = distancia((i) => !B[i], w, h, 1e6); for (let i = 0; i < n; i++) U[i] = A[i] || B[i] || (da[i] <= 1.5 && db[i] <= 1.5) ? 1 : 0;
    const borde = (m) => contornos({ w, h, campo: gauss(Float32Array.from(m), w, h, 1) }, 1).sort((x, y) => Math.abs(areaPoli(y)) - Math.abs(areaPoli(x)))[0], lu = sinTemblor(borde(U), k); let S = disenar(lu, 1, 1.15 * k); if (!S) return null; S = puntasFinas(sinOlas(sinEscalon(S, k), k, 2 * k), k);
    // la línea que divide: el borde de A que queda adentro de la figura entera
    const D = distancia((i) => U[i] === 1, w, h, 1e6), la = remuestrear(borde(A), 1), m = la.length, dentroU = la.map((q) => D[Math.max(0, Math.min(h - 1, Math.round(q[1]))) * w + Math.max(0, Math.min(w - 1, Math.round(q[0])))] > 2.2 * k); let mejor = null;
    for (let i = 0; i < m; i++) if (dentroU[i] && !dentroU[(i + m - 1) % m]) { let j = i, falta = 0, ult = i; while (j - i < m && falta < 8 * k) { if (dentroU[j % m]) { falta = 0; ult = j; } else falta++; j++; } if (!mejor || ult - i > mejor[1] - mejor[0]) mejor = [i, ult]; } if (!mejor || mejor[1] - mejor[0] < 40 * k) return null;
    const q0 = Array.from({ length: mejor[1] - mejor[0] + 1 }, (_, t) => la[(mejor[0] + t) % m]), van = Math.round(5 * k), q = q0.map((_, t) => { let x = 0, y = 0, c = 0; for (let e = -Math.min(van, t, q0.length - 1 - t); e <= Math.min(van, t, q0.length - 1 - t); e++) { x += q0[t + e][0]; y += q0[t + e][1]; c++; } return [x / c, y / c]; });
    // cada punta de la línea sigue derecho hasta el borde de afuera
    const pol = S.flatMap((x, i) => Array.from({ length: 40 }, (_, t) => ({ i, u: t / 40, p: puntoEn(x, t / 40) }))), hasta = (P, d) => { let r = null; pol.forEach((e, t) => { const f = pol[(t + 1) % pol.length], v = sub(f.p, e.p), g = d[0] * v[1] - d[1] * v[0]; if (Math.abs(g) < 1e-9) return; const o = sub(e.p, P), a = (o[0] * v[1] - o[1] * v[0]) / g, b = (o[0] * d[1] - o[1] * d[0]) / g; if (a > -1 && a < 30 * k && b >= 0 && b <= 1 && (!r || a < r.a)) r = { a, i: e.i, u: e.u + b / 40, p: suma(P, por(d, a)) }; }); return r; }, lejos = Math.min(Math.round(14 * k), q.length >> 2), z = q.length - 1;
    const e0 = hasta(q[0], unit(sub(q[0], q[lejos]))), e1 = hasta(q[z], unit(sub(q[z], q[z - lejos]))); if (!e0 || !e1) return null;
    const linea = [e0.p, ...q.slice(1, -1), e1.p], C = []; ajustar(linea, unit(sub(linea[lejos], linea[0])), unit(sub(linea[z - lejos], linea[z])), (1.7 * k) ** 2, C); let div = C.map((c) => ({ c }));
    // el borde de afuera, de un punto al otro
    const camino = (x, y) => { const r = []; if (x.i === y.i && y.u > x.u) { const t = partir(S[x.i], x.u)[1]; return [partir(t, (y.u - x.u) / (1 - x.u))[0]]; } r.push(partir(S[x.i], x.u)[1]); for (let i = (x.i + 1) % S.length; i !== y.i; i = (i + 1) % S.length) r.push(S[i]); r.push(partir(S[y.i], y.u)[0]); return r; }, vuelta = (X) => X.slice().reverse().map((x) => (x.l ? { l: [x.l[1], x.l[0]] } : { c: x.c.slice().reverse() })), pega = (X) => X.filter((x) => largo(sub(puntoEn(x, 0), puntoEn(x, 1))) > 0.05);
    const uno = pega([...camino(e1, e0), ...div]), otro = pega([...camino(e0, e1), ...vuelta(div)]), pts = [uno, otro].map(aPuntos), sirve = (P, M) => { let a = 0, b = 0; for (let i = 0; i < n; i++) if (M[i]) b++; const X = new Uint8Array(n); rellenar(P, w, h, (i) => { X[i] = 1; }); for (let i = 0; i < n; i++) if (X[i] && M[i]) a++; let c = 0; for (let i = 0; i < n; i++) if (X[i]) c++; return a / (b + c - a); };
    const ra = sirve(pts[0], A), sale = (P, X) => ({ segs: X, l: P }), rA = ra > 0.5 ? [sale(pts[0], uno), sale(pts[1], otro)] : [sale(pts[1], otro), sale(pts[0], uno)]; if (globalThis.__notas) (Imagen.ultimas ??= []).push(["unidas", ra, S.length, C.length]);
    return Math.min(sirve(rA[0].l, A), sirve(rA[1].l, B)) > 0.85 ? Object.assign(rA, { lleno: [A, B] }) : null;
  }
  // Un tramo muy corto entre dos largos que dobla para un lado y para el otro no es dibujo: es una mancha de la foto. Si los largos siguen la
  // misma dirección, se unen en uno solo; si no, la punta queda en el primero y el segundo sale derecho desde ahí. Los cortes de esquina (que doblan siempre igual) no se tocan.
  function sinEscalon(S, k) {
    const ini = (x) => (x.l || x.c)[0], fin = (x) => (x.l ? x.l[1] : x.c[3]), mide = (x) => largo(sub(fin(x), ini(x))), curva = (x) => x.c || [x.l[0], suma(x.l[0], por(sub(x.l[1], x.l[0]), 1 / 3)), suma(x.l[0], por(sub(x.l[1], x.l[0]), 2 / 3)), x.l[1]];
    const hacia = (x, f) => { const c = curva(x), d = f ? sub(c[3], c[2]) : sub(c[1], c[0]); return unit(largo(d) > 0.05 ? d : sub(c[3], c[0])); }, gira = (a, b) => Math.atan2(a[0] * b[1] - a[1] * b[0], punto2(a, b));
    for (let i = 0; i < S.length && S.length > 3; i++) {
      const m = S.length, a = (i + m - 1) % m, b = (i + 1) % m, x = S[i], L = mide(x); if (L < 0.5 * k || L > 22 * k || mide(S[a]) < 4 * L) continue; const corto = mide(S[b]) < 4 * L;
      const c = curva(x), D = [hacia(S[a], true), hacia(x, false), ...Array.from({ length: 7 }, (_, t) => unit(sub(bez(c, (t + 1.5) / 9), bez(c, (t + 0.5) / 9)))), hacia(x, true), hacia(S[b], false)]; let mas = 0, menos = 0; for (let t = 1; t < D.length; t++) { const g = gira(D[t - 1], D[t]); if (g > 0) mas += g; else menos -= g; }
      if (Math.min(mas, menos) < 0.15) continue;
      const T0 = D[0], T1 = D[D.length - 1], A = ini(x), Z = fin(x), entre = Math.abs(gira(T0, T1)); let q, T;
      if (corto && !(entre > 1.8 && largo(sub(puntoEn(S[(b + 1) % m], 1), A)) > 4 * L)) continue;
      if (entre < 0.6) { q = por(suma(A, Z), 0.5); T = unit(suma(T0, T1)); }
      else { // en una punta los dos largos quedan como están: el segundo sale derecho desde la punta y se le une un poco más allá
        const b2 = corto && largo(sub(fin(S[b]), A)) < 2.2 * L ? (b + 1) % m : b, cb = curva(S[b2]); let u = 0.02; while (u < 0.4 && largo(sub(bez(cb, u), A)) < 2 * L) u += 0.02; if (u >= 0.4) continue;
        const P = bez(cb, u), p01 = suma(por(cb[0], 1 - u), por(cb[1], u)), p12 = suma(por(cb[1], 1 - u), por(cb[2], u)), p23 = suma(por(cb[2], 1 - u), por(cb[3], u)), e = suma(por(p12, 1 - u), por(p23, u)), d = suma(por(p01, 1 - u), por(p12, u)), H = largo(sub(P, A)) / 3;
        S = S.slice(); S[i] = { c: [A, suma(A, por(unit(sub(P, A)), H)), sub(P, por(unit(sub(e, d)), H)), P] }; S[b2] = { c: [P, e, p23, cb[3]] }; if (b2 !== b) S.splice(b, 1); continue;
      }
      const pa = curva(S[a]), pb = curva(S[b]); S = S.slice();
      S[a] = { c: [pa[0], pa[1], sub(q, por(T, largo(sub(pa[3], pa[2])))), q] }; S[b] = { c: [q, suma(q, por(T, largo(sub(pb[1], pb[0])))), pb[2], pb[3]] };
      S.splice(i, 1); i = -1;
    }
    return S;
  }
  // Busca el borde en la luz de la foto: el salto más fuerte y más cercano, con el lado de adentro del color de la cara. `signo`: 1 si la cara es más oscura que lo de afuera.
  const miraBorde = (L, w, h, k, signo, R, s, ambos) => { const en = (x, y) => { const X = Math.min(w - 1.01, Math.max(0, x)), Y = Math.min(h - 1.01, Math.max(0, y)), i = X | 0, j = Y | 0, u = X - i, t = Y - j, z = j * w + i; return (L[z] * (1 - u) + L[z + 1] * u) * (1 - t) + (L[z + w] * (1 - u) + L[z + w + 1] * u) * t; };
    return (x, y, nx, ny) => { const e = 0.5 * k, G = [], M = Math.round(R / e); for (let t = -M; t <= M; t++) G.push(signo * (en(x + nx * (t + 1) * e, y + ny * (t + 1) * e) - en(x + nx * (t - 1) * e, y + ny * (t - 1) * e))); let b = -1, v = 0; for (let t = 1; t < G.length - 1; t++) if (G[t] > 5 && G[t] >= G[t - 1] && G[t] >= G[t + 1]) { const d = (t - M) * e, q = Math.min(G[t], 40) * Math.exp(-((d / (s * k)) ** 2)); if (q > v) { v = q; b = t; } } if (ambos) { let bo = -1, vo = 0; for (let t = 1; t < G.length - 1; t++) if (G[t] < -12 && G[t] <= G[t - 1] && G[t] <= G[t + 1]) { const d = (t - M) * e, q = Math.min(-G[t], 40) * Math.exp(-((d / (s * k)) ** 2)); if (q > vo) { vo = q; bo = t; } } if (vo > v * 1.3 && !G.slice(0, bo).some((g) => g > 5)) b = bo; } /* una ranura en sombra: afuera es más oscuro que la cara */ if (b < 0) return null; const a = G[b - 1], c = G[b + 1], o = a - 2 * G[b] + c; return { d: (b - M + (o ? (0.5 * (a - c)) / o : 0)) * e, p: Math.min(1, Math.abs(G[b]) / 20) }; }; };
  // De qué lado se le ve el canto a una figura corpórea: ahí hay dos bordes seguidos, el de la cara y el del canto. Vector hacia ese lado, o null.
  function ladoCanto(l, L, w, h, k) {
    const p = remuestrear(l, 2 * k), n = p.length, sale = areaPoli(l) > 0 ? -1 : 1, en = (x, y) => L[Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))]; let X = 0, Y = 0, t = 0;
    for (let i = 0; i < n; i++) { const T = unit(sub(p[(i + 3) % n], p[(i + n - 3) % n])), N = [T[1] * sale, -T[0] * sale], G = []; for (let d = -3; d <= 15; d++) G.push(en(p[i][0] + N[0] * (d + 1) * k, p[i][1] + N[1] * (d + 1) * k) - en(p[i][0] + N[0] * (d - 1) * k, p[i][1] + N[1] * (d - 1) * k)); const picos = G.map((g, j) => (j && j < G.length - 1 && g > 14 && g >= G[j - 1] && g > G[j + 1] ? j : -1)).filter((j) => j >= 0); if (picos.length > 1 && picos[picos.length - 1] - picos[0] >= 4) { X += N[0]; Y += N[1]; t++; } }
    const f = Math.hypot(X, Y); return t > n * 0.08 && f > t * 0.45 ? [X / f, Y / f] : null;
  }
  // Del lado contrario al canto no hay nada que esconda la cara: su borde es donde empieza lo de afuera, aunque el filo redondeado aclare antes.
  const miraFuera = (L, w, h, k) => { const en = (x, y) => { const X = Math.min(w - 1.01, Math.max(0, x)), Y = Math.min(h - 1.01, Math.max(0, y)), i = X | 0, j = Y | 0, u = X - i, t = Y - j, z = j * w + i; return (L[z] * (1 - u) + L[z + 1] * u) * (1 - t) + (L[z + w] * (1 - u) + L[z + w + 1] * u) * t; };
    return (x, y, nx, ny) => { const G = []; for (let d = -4; d <= 7; d += 0.5) G.push(en(x + nx * d * k, y + ny * d * k)); const a = Math.min(...G.slice(0, 8)), b = Math.max(...G); if (b - a < 25) return null; const v = a + (b - a) * 0.75, i = G.findIndex((g, j) => j && g >= v && G[j - 1] < v); return i < 1 ? null : { d: (-4 + (i - 1 + (v - G[i - 1]) / (G[i] - G[i - 1])) * 0.5) * k, p: 1 }; }; };
  const aPuntos = (S) => S.flatMap((x) => (x.l ? [x.l[0]] : Array.from({ length: 16 }, (_, i) => bez(x.c, i / 16))));
  function rellenar(P, w, h, cb) { // puntos de la imagen dentro de un contorno
    let y0 = Infinity, y1 = -Infinity; for (const q of P) { if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; } for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(h - 1, y1); y++) { const X = [], Y = y + 0.5; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; if (a[1] > Y !== b[1] > Y) X.push(a[0] + ((Y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])); } X.sort((a, b) => a - b); for (let i = 0; i + 1 < X.length; i += 2) for (let x = Math.max(0, Math.ceil(X[i] - 0.5)); x < Math.min(w, X[i + 1] - 0.5); x++) cb(y * w + x); }
  }
  // Devuelve los trazos exactos de los dibujos limpios y deja la silueta `m` igual a ellos.
  function dibujosExactos(m, w, h, k, limpia, bolas2, L) {
    const n = w * h, F = componentes(m, w, h, 1), toca = new Set(), B = (bolas2 || []).filter((b) => m[Math.round(b.y) * w + Math.round(b.x)]).map((b) => ({ x: b.x + 0.5, y: b.y + 0.5, r: b.r })); for (let i = 0; i < n; i++) if (m[i] && limpia[i]) toca.add(F.lab[i]);
    for (const j of [...toca]) if (F.tam[j] < n * 0.002) toca.delete(j); if (!toca.size) return null;
    const deBola = new Set(B.map((b) => F.lab[Math.floor(b.y) * w + Math.floor(b.x)])), todo = new Uint8Array(n); for (let i = 0; i < n; i++) if (m[i] && (toca.has(F.lab[i]) || deBola.has(F.lab[i]))) todo[i] = 1; for (const b of B) { anchoCirculo = w; altoCirculo = h; circulo({ ...b, x: b.x - 0.5, y: b.y - 0.5 }, 0, (i) => { todo[i] = 1; }); }
    const lazosDe = (g) => contornos({ m: null, campo: gauss(g, w, h, 1), w, h, umbral: 128 }, 1).filter((l) => Math.abs(areaPoli(l)) > 30 * k * k), trazos = [];
      // cada bola y su pareja: mismo tamaño, sobre el borde que se ve en la foto en las dos
      const luz = (x, y) => L[Math.max(0, Math.min(h - 1, Math.floor(y))) * w + Math.max(0, Math.min(w - 1, Math.floor(x)))], nota = (x, y, r) => { let s = 0; for (let i = 0; i < 48; i++) { const c = Math.cos((i * Math.PI) / 24), q = Math.sin((i * Math.PI) / 24), d = luz(x + c * (r + 1.5 * k), y + q * (r + 1.5 * k)) - luz(x + c * (r - 1.5 * k), y + q * (r - 1.5 * k)); s += Math.max(-10, Math.min(45, d)); } return s; }, pares = [];
    const afinada = (ini, val, fijoX) => { let mejor = ini, v = val(ini); const prueba = (q) => { const z = val(q); if (z > v) { v = z; mejor = q; } };
      for (let dr = -0.2; dr <= 0.1; dr += 0.04) for (let dx = -5; dx <= 5; dx += 1.25) for (let dy = -5; dy <= 5; dy += 1.25) if (!(fijoX && dx)) prueba([ini[0] + dx * k, ini[1] + dy * k, ini[2] * (1 + dr)]);
      for (let g = k; g > 0.15; g /= 2) for (let r = 0; r < 3; r++) for (const d of [[g, 0, 0], [0, g, 0], [0, 0, g]]) for (const z of [1, -1]) if (!(fijoX && d[0])) prueba(mejor.map((a, i) => a + d[i] * z)); return mejor; };
    for (const b of B) { const r0 = b.r, [x, y, r] = afinada([b.x, b.y, b.r], ([x, y, r]) => (Math.abs(r / r0 - 1) > 0.28 ? -1e9 : nota(x, y, r))); Object.assign(b, { x, y, r }); }
    const lum = (x, y) => { const X = Math.max(0, Math.min(w - 2, x - 0.5)), Y = Math.max(0, Math.min(h - 2, y - 0.5)), a = X | 0, b = Y | 0, u = X - a, v = Y - b, i = b * w + a; return (L[i] * (1 - u) + L[i + 1] * u) * (1 - v) + (L[i + w] * (1 - u) + L[i + w + 1] * u) * v; };
    const cuerpo = Uint8Array.from(m, (v, i) => (v && toca.has(F.lab[i]) && !deBola.has(F.lab[i]) ? 1 : 0)), eje = ejeDe(cuerpo, w, h, B);
    if (eje && eje.nota > (B.length > 2 && B.every((b) => { const [X, Y] = eje.de([b.x, b.y]); return B.some((q) => Math.hypot(q.x - X, q.y - Y) < b.r * 0.6); }) ? 0.8 : 0.86)) { // con las bolas cada una sobre su pareja no hay duda de que es pareja
      for (const b of B) { if (eje.u([b.x, b.y]) < -b.r * 0.5) continue; const [X, Y] = eje.de([b.x, b.y]), centro = Math.abs(eje.u([b.x, b.y])) < b.r * 0.5, o = centro ? null : B.find((q) => Math.hypot(q.x - X, q.y - Y) < b.r); if (!centro && !o) continue;
        const ini = centro ? [b.x - eje.u([b.x, b.y]), b.y, b.r] : [b.x, b.y, Math.min(b.r, o.r)], val = ([x, y, r]) => { if (Math.abs(r / ini[2] - 1) > 0.28) return -1e9; const [x2, y2] = eje.de([x, y]); return centro ? nota(x, y, r) * 2 : nota(x, y, r) + nota(x2, y2, r); }, mejor = afinada(ini, val, centro);
        const c = { x: mejor[0], y: mejor[1], r: mejor[2] }; pares.push(c); if (!centro) { const [x2, y2] = eje.de([c.x, c.y]); pares.push({ x: x2, y: y2, r: c.r }); } }
      for (const j of toca) { if (deBola.has(j)) continue; const g = new Float32Array(n), dentroD = distancia((i) => F.lab[i] === j, w, h, 1e6), fueraD = distancia((i) => F.lab[i] !== j, w, h, 1e6), D = (i) => (F.lab[i] === j ? dentroD[i] - 0.5 : 0.5 - fueraD[i]);
        // la silueta y su reflejo se promedian; donde a un lado le falta un pedazo (un reflejo de luz), manda el lado entero
        const entera = lazosDe(Float32Array.from(dentroD, (v) => (v ? 1 : 0))).length === 1; const juntar = ([desde, ancho, corto, cierra]) => { g.fill(0); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (fueraD[i] > 30 * k && dentroD[i] === 0) { const [X, Y] = eje.de([x, y]).map(Math.round); if (X < 0 || Y < 0 || X >= w || Y >= h || F.lab[Y * w + X] !== j) continue; } const [X, Y] = eje.de([x + 0.5, y + 0.5]).map(Math.floor), a = D(i), b = X < 0 || Y < 0 || X >= w || Y >= h ? a : D(Y * w + X), dif = Math.abs(a - b), falta = Math.max(0, Math.min(1, (dif - desde * k) / (ancho * k))), v = corto ? (dif < 14 * k ? Math.min(a, b) : Math.max(a, b)) : (a + b) / 2 + (falta * dif) / 2; g[i] = Math.max(0, Math.min(1, 0.5 + v / 3)); } if (corto && mios.length) { const r = 3.5 * k, A = distancia((i) => g[i] >= 0.5, w, h, 1e6), Z = distancia((i) => A[i] <= r, w, h, 1e6); for (let i = 0; i < n; i++) if (g[i] >= 0.5 && Z[i] > r + 0.5) g[i] = 0; } // fuera las cuñas finas que deja el canto junto a una bola
          if (cierra) { const r = cierra * k, A = distancia((i) => g[i] < 0.5, w, h, 1e6), Z = distancia((i) => A[i] <= r, w, h, 1e6); for (let i = 0; i < n; i++) if (g[i] < 0.5 && Z[i] > r) g[i] = 1; } const l = lazosDe(g).sort((x, y) => Math.abs(areaPoli(y)) - Math.abs(areaPoli(x))); return l.length > 1 && entera && Math.abs(areaPoli(l[1])) > Math.abs(areaPoli(l[0])) * 0.03 ? null : l[0]; };
        const mios = pares.filter((b) => { const x = Math.floor(b.x), y = Math.floor(b.y); return x >= 0 && y >= 0 && x < w && y < h && fueraD[y * w + x] < b.r + 7 * k; }), suPar = pares.filter((b) => { const [X, Y] = eje.de([b.x, b.y]); return !mios.includes(b) && mios.some((q) => Math.hypot(q.x - X, q.y - Y) < b.r * 0.3); });
        // hay más de una manera de juntar los dos lados: queda la que da el dibujo más simple y suave
        let S = null, menos = Infinity, cinta = false; for (const como of [[7, 0.01], [6, 12], [4, 5], [0, 1, true], ...(mios.length ? [] : [[0, 1, true, 16], [7, 0.01, false, 16], [7, 0.01, false, 16, true], [0, 1, true, 16, true]])]) { const P = juntar(como), una = (e2) => P && intentar(() => mitadYReflejo(P, e2, [...mios, ...suPar], k, lum, como[4] ? 10 : como[2] && !como[3] ? 2.5 : 5, como[4])), x = como[4] ? [-6, -4, -2, 0, 2, 4, 6].map((d) => una({ ...eje, c: eje.c + d * k, u: ([X, Y]) => eje.u([X, Y]) - d * k, de: ([X, Y]) => { const r = eje.de([X - d * k, Y]); return [r[0] + d * k, r[1]]; } })).filter(Boolean).sort((a, b) => b.nota - a.nota)[0] : una(eje); if (!x || Math.abs(areaPoli(aPuntos(x))) < F.tam[j] * (como[2] || como[4] ? 0.82 : 0.95)) continue; const v = vueltas(x) - (como[4] ? 60 : 25) * x.nota - (como[2] && !como[3] ? 8 : 0); if (v < menos) { menos = v; S = x; cinta = !!como[4]; } } if (!S) continue; mios.push(...suPar); // si una bola toca la figura, su pareja también
        trazos.push({ segs: S, l: aPuntos(S), eje, cinta, de: [j, ...mios.map((b) => F.lab[Math.floor(b.y) * w + Math.floor(b.x)])] }); }
    }
    for (const C of trazos.filter((t) => t.cinta)) for (const T of trazos.filter((t) => t.eje && !t.cinta)) intentar(() => franjaPareja(T, C, k));
    const hechas = new Set(trazos.flatMap((t) => t.de)), sueltos = []; for (const j of toca) if (!hechas.has(j) && !deBola.has(j)) for (const l of lazosDe(Float32Array.from({ length: n }, (_, i) => (F.lab[i] === j ? 1 : 0)))) sueltos.push({ j, l });
    const juntos = sueltos.length ? intentar(() => emparejar(sueltos.map((o) => o.l), k)) : null; if (juntos) sueltos.forEach((o, i) => { o.l = juntos[i]; });
    for (const j of toca) if (!hechas.has(j) && !deBola.has(j)) { const suyos = sueltos.filter((o) => o.j === j).map((o) => o.l).map((l) => intentar(() => dibujar(l, k))); if (suyos.length && suyos.every((S) => S?.length)) { for (const S of suyos) trazos.push({ segs: S, l: aPuntos(S), de: [j] }); hechas.add(j); } } // todos sus bordes o ninguno: un calado sin su silueta borraría la figura
    for (const b of B) { const j = F.lab[Math.floor(b.y) * w + Math.floor(b.x)]; if (!hechas.has(j) && F.tam[j] < 1.35 * Math.PI * b.r * b.r) { const S = arco(b, 0, 2 * Math.PI); trazos.push({ segs: S, l: aPuntos(S), de: [j] }); hechas.add(j); } } // una bola suelta también se dibuja exacta
    // ninguna figura puede perderse al redibujarla: si lo dibujado no la cubre, se queda como estaba
    const cubre = new Uint8Array(n); for (const t of trazos) rellenar(t.l, w, h, (i) => { cubre[i] ^= 1; }); const cubierta = new Uint32Array(F.tam.length); for (let i = 0; i < n; i++) if (cubre[i] && m[i]) cubierta[F.lab[i]]++;
    for (const j of [...hechas]) if (F.tam[j] > n * 0.0008 && cubierta[j] < F.tam[j] * 0.75) for (const t of trazos.filter((t) => t.de.includes(j))) { trazos.splice(trazos.indexOf(t), 1); for (const o of t.de) hechas.delete(o); }
    { const mira = miraBorde(L, w, h, k, 1, 5 * k, 3), doble = miraBorde(L, w, h, k, 1, 5 * k, 3, true); const otros = trazos.map((t) => t.segs), antes = Uint8Array.from(m); const lejos = miraBorde(L, w, h, k, 1, 16 * k, 9), medio = miraBorde(L, w, h, k, 1, 13 * k, 5); for (const t of trazos) { if (t.eje) t.segs = intentar(() => alBorde([t.segs], t.cinta ? lejos : medio, { k, tope: 24 * k, firme: 0.3, derecho: 0.02, otros, suelto: true })[0]) || t.segs; const lado = t.eje && !t.cinta ? ladoCanto(aPuntos(t.segs), L, w, h, k) : null, fuera = lado && miraFuera(L, w, h, k); t.segs = intentar(() => alBorde([t.segs], lado ? (x, y, a, b) => (a * lado[0] + b * lado[1] < -0.3 ? fuera : mira)(x, y, a, b) : t.eje ? mira : doble, { k, tope: 7 * k, firme: 1, derecho: t.eje ? 0.1 : 3, parte: t.eje ? 0 : 4, otros, tinta: t.eje ? null : (x, y) => antes[Math.round(y) * w + Math.round(x)] })[0]) || t.segs; if (!t.eje) t.segs = intentar(() => sinOlas(sinEscalon(t.segs, k), k, 2.4 * k)) || t.segs; t.l = aPuntos(t.segs); } }
    if (!trazos.length) return null; for (let i = 0; i < n; i++) if (m[i] && hechas.has(F.lab[i])) m[i] = 0; const lleno = new Uint8Array(n); for (const t of trazos) rellenar(t.l, w, h, (i) => { lleno[i] ^= 1; }); for (let i = 0; i < n; i++) if (lleno[i]) m[i] = 1;
    return { trazos, lleno };
  }
  // La imagen ya mejorada: cada figura con el color de su cara, sin reflejos, canto ni sombra, sobre un muro parejo.
  function imagenLimpia(vectores, m, C, w, h, k, escala) {
    const n = w * h, D = distancia((i) => !m[i], w, h, 1e6), medio = (a) => { a.sort((x, y) => x - y); return a[a.length >> 1] || 0; }, muro = [[], [], []]; for (let i = 0; i < n; i += 3) if (!m[i] && D[i] > 12 * k && D[i] < 60 * k) for (let v = 0; v < 3; v++) muro[v].push(C[v][i]);
    const rgb = (V) => `rgb(${V.map((a) => Math.round(medio(a))).join(",")})`, fondo = rgb(muro), c = lienzo(w, h), g = ctx(c); g.fillStyle = fondo; g.fillRect(0, 0, w, h);
    for (const v of vectores) for (const f of v.formas.slice().sort((a, b) => a.nivel - b.nivel)) { const P = f.poli.map(([x, y]) => [(x / v.mmPorPxFoto + v.origenFoto[0]) / escala, (y / v.mmPorPxFoto + v.origenFoto[1]) / escala]), V = [[], [], []]; if (f.nivel % 2 === 0) rellenar(P, w, h, (i) => { if (m[i] && i % 2) for (let q = 0; q < 3; q++) V[q].push(C[q][i]); }); g.fillStyle = f.nivel % 2 ? fondo : rgb(V); g.beginPath(); P.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](x, y)); g.closePath(); g.fill(); }
    return c;
  }
  // Termina de poner de frente: en una foto ya enderezada, las letras de un mismo renglón tienen que medir igual y pisar la misma línea.
  // Si se achican o se inclinan hacia un lado, la foto sigue un poco de costado y se corrige con eso. Devuelve la foto corregida o null.
  async function nivelar(foto) {
    let r; try { r = await procesarLetrero(foto, { soloMascara: true, mejorada: foto, lado: 1100 }); } catch { return null; }
    const { m, w, h, k } = r, F = componentes(m, w, h, 1), K = F.tam.map(() => [w, h, 0, 0]); for (let i = 0; i < w * h; i++) if (m[i]) { const q = K[F.lab[i]], x = i % w, y = (i / w) | 0; if (x < q[0]) q[0] = x; if (y < q[1]) q[1] = y; if (x > q[2]) q[2] = x; if (y > q[3]) q[3] = y; }
    const T = K.map((q, i) => ({ x: (q[0] + q[2]) / 2, a: q[1], b: q[3] + 1, al: q[3] - q[1] + 1, an: q[2] - q[0] + 1, i })).filter((q) => q.al > h * 0.025 && q.an > q.al * 0.12 && q.an < q.al * 2.2).sort((a, b) => a.x - b.x), usadas = new Set(), D = [];
    for (const o of [...T].sort((a, b) => b.al - a.al)) { if (usadas.has(o.i)) continue; const fila = T.filter((q) => !usadas.has(q.i) && q.al > o.al * 0.86 && q.al < o.al * 1.16 && Math.abs(q.a + q.b - o.a - o.b) < o.al * 0.36); if (fila.length < 3) continue; for (const q of fila) usadas.add(q.i);
      const ancho = fila[fila.length - 1].x - fila[0].x; if (ancho < w * 0.3) continue;
      for (const lado of ["a", "b"]) { const S = []; for (let i = 0; i < fila.length; i++) for (let j = i + 1; j < fila.length; j++) if (fila[j].x - fila[i].x > ancho * 0.3) S.push((fila[j][lado] - fila[i][lado]) / (fila[j].x - fila[i].x)); S.sort((a, b) => a - b); if (!S.length) continue; const s = S[S.length >> 1], c = fila.map((q) => q[lado] - s * (q.x - w / 2)).sort((a, b) => a - b), y = c[c.length >> 1]; if (fila.filter((q) => Math.abs(q[lado] - s * (q.x - w / 2) - y) < Math.max(1.6, o.al * 0.025)).length < fila.length * 0.7) continue; D.push({ y, s, p: ancho * Math.sqrt(o.al) }); } }
    if (D.length < 2) return null; const P = D.reduce((a, d) => a + d.p, 0), my = D.reduce((a, d) => a + d.p * d.y, 0) / P, ms = D.reduce((a, d) => a + d.p * d.s, 0) / P, vy = D.reduce((a, d) => a + d.p * (d.y - my) ** 2, 0) / P, be = D.reduce((a, d) => a + d.p * (d.y - my) * (d.s - ms), 0) / P / (vy + (h * 0.03) ** 2), al = ms - be * my;
    if (Math.max(...D.map((d) => Math.abs(al + be * d.y))) < 0.008 || Math.abs(be) * w > 0.25 || Math.abs(ms) > 0.09) return null; // ya está de frente, o las letras no lo dicen con claridad
    const vuelve = (X, Y) => { const U = X - w / 2, u = U / (1 - be * U), y = Y * (1 + be * u) + al * u; return [(u + w / 2) / k, y / k]; };
    const c = enderezar(foto, [vuelve(0, 0), vuelve(w, 0), vuelve(w, h), vuelve(0, h)], w / h), g = ctx(c), I = g.getImageData(0, 0, c.width, c.height), d = I.data, W = c.width, H = c.height, copia = (i, j) => { for (let v = 0; v < 4; v++) d[i * 4 + v] = d[j * 4 + v]; }, hay = (i) => { const [x, y] = vuelve((((i % W) + 0.5) * w) / W, ((((i / W) | 0) + 0.5) * h) / H); return x > 1 && y > 1 && x < foto.width - 1 && y < foto.height - 1; };
    // la cuña que queda sin foto en el borde sigue con el color del muro de al lado
    for (const [A, B, en] of [[W, H, (a, b) => b * W + a], [H, W, (a, b) => a * W + b]]) for (let a = 0; a < A; a++) { let u = 0, v = B - 1; while (u < B && !hay(en(a, u))) u++; if (u === B) continue; while (!hay(en(a, v))) v--; if (u) u = Math.min(v, u + 2); if (v < B - 1) v = Math.max(u, v - 2); for (let b = 0; b < u; b++) copia(en(a, b), en(a, u)); for (let b = v + 1; b < B; b++) copia(en(a, b), en(a, v)); }
    g.putImageData(I, 0, 0); return { lienzo: c, renglones: D };
  }

  async function procesarLetrero(foto, op) {
    const mej = op.mejorada ? { lienzo: op.mejorada, dpi: op.dpi } : await mejorar(foto, op.anchoMM);
    const k = Math.min(3, (op.lado || 1600) / Math.max(foto.width, foto.height)), w = Math.round(foto.width * k), h = Math.round(foto.height * k), n = w * h, c = lienzo(w, h), g = ctx(c); g.imageSmoothingQuality = "high"; g.drawImage(foto, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, C = [0, 1, 2].map((q) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = d[i * 4 + q]; return gauss(a, w, h, Math.max(1, Math.round(0.6 * k))); }), L = new Float32Array(n), A = new Float32Array(n);
    for (let i = 0; i < n; i++) L[i] = 0.3 * C[0][i] + 0.59 * C[1][i] + 0.11 * C[2][i];
    let maxA = 1; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; let a = 0; for (const q of C) a = Math.max(a, Math.hypot(q[i + 1] - q[i - 1], q[i + w] - q[i - w])); A[i] = a; if (a > maxA) maxA = a; }
    const cuantil = (a, f) => { const z = Float32Array.from({ length: 4000 }, (_, i) => a[Math.floor((i * a.length) / 4000)]).sort(); return z[Math.floor(f * 3999)]; };
    if (cuantil(L, 0.5) < 45) for (let i = 0; i < n; i++) L[i] = Math.max(C[0][i], C[1][i], C[2][i]); // foto oscura con luces de color: el azul casi no pesa en la luminancia
    const piso = Math.max(4, cuantil(A, 0.75) * 1.3), lo = cuantil(L, 0.005), hi = cuantil(L, 0.995), pasos = 30;
    const mirar = async (claro) => {
      const nodos = [];
      for (let v = 1; v < pasos; v++) {
        const t = lo + ((hi - lo) * v) / pasos, m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = (claro ? L[i] > t : L[i] < t) ? 1 : 0;
        const cc = componentes(m, w, h, 1), q = cc.tam.length, per = new Uint32Array(q), firme = new Uint32Array(q), suma = new Float64Array(q), uno = new Int32Array(q).fill(-1);
        for (let i = w; i < n - w; i++) if (m[i]) { const l = cc.lab[i]; if (uno[l] < 0) uno[l] = i; if (!m[i - 1] || !m[i + 1] || !m[i - w] || !m[i + w]) { per[l]++; const a = A[i]; suma[l] += Math.min(a, 90); if (a > piso) firme[l]++; } }
        for (let l = 0; l < q; l++) if (!cc.toca[l] && cc.tam[l] > n * 0.00004 && cc.tam[l] < n * 0.45 && firme[l] > per[l] * 0.55) nodos.push({ t, l, v, area: cc.tam[l], firme: firme[l] / per[l], nota: (suma[l] / per[l]) * (firme[l] / per[l]) ** 2, i: uno[l], per: per[l] });
        if (v % 6 === 0) await espera();
      }
      // de cada figura queda su mejor contorno
      nodos.sort((a, b) => b.nota - a.nota); const duenio = new Int32Array(n).fill(-1), van = [], pila = new Int32Array(n), marca = new Int32Array(n);
      nodos.forEach((o, id) => {
        const es = (j) => (claro ? L[j] > o.t : L[j] < o.t), choca = new Set(); let p = 0, k2 = 0; pila[p++] = o.i; marca[o.i] = id + 1;
        while (k2 < p) { const j = pila[k2++]; if (duenio[j] >= 0) { choca.add(duenio[j]); if (van[duenio[j]].area * 1.5 > o.area) return; } for (const z of [j - 1, j + 1, j - w, j + w]) if (z >= 0 && z < n && marca[z] !== id + 1 && es(z)) { marca[z] = id + 1; pila[p++] = z; } }
        // una figura grande le gana a sus manchas de adentro (sombras, brillos), pero no a las letras que juntaría
        const V = [...choca].map((q) => van[q]), a = V.reduce((x, q) => x + q.area, 0); if (V.length && (a * 1.8 > o.area || o.area < n * 0.02 || o.firme < 0.75 || V.some((q) => o.nota < q.nota * 0.6))) return;
        for (const q of choca) van[q] = { ...van[q], fuera: true };
        for (let z = 0; z < p; z++) duenio[pila[z]] = van.length; van.push(o);
      });
      for (const o of van) if (o.fuera) o.nota = o.per = 0;
      const peso = van.reduce((a, o) => a + o.per, 0), media = van.reduce((a, o) => a + o.nota * o.per, 0) / (peso || 1), quedan = van.map((o) => o.nota > media * 0.4);
      return { van, duenio, quedan, media, total: van.reduce((a, o, i) => a + (quedan[i] ? o.nota * o.per : 0), 0) };
    };
    const N = op.claro == null || !op.claro ? await mirar(false) : null, B = op.claro == null || op.claro ? await mirar(true) : null, claro = !N || (B && B.total > N.total), M = claro ? B : N;
    if (!M.van.length) throw new Error("No se distinguieron letras ni figuras en esta foto.");
    const cerca = new Int32Array(M.duenio); for (let v = 0; v < 3; v++) { const z = Int32Array.from(cerca); for (let i = w; i < n - w; i++) if (cerca[i] < 0) for (const j of [i - 1, i + 1, i - w, i + w]) if (cerca[j] >= 0) { z[i] = cerca[j]; break; } cerca.set(z); }
    const campo = new Float32Array(n), m = new Uint8Array(n); for (let i = 0; i < n; i++) if (cerca[i] >= 0 && M.quedan[cerca[i]]) { const o = M.van[cerca[i]]; campo[i] = Math.min(1, Math.max(0, 0.5 + ((claro ? L[i] - o.t : o.t - L[i]) / 24))); }
    for (let i = 0; i < n; i++) m[i] = campo[i] > 0.5 ? 1 : 0;
    // brillos y motas dentro de una letra no son huecos: un hueco de verdad tiene el borde nítido
    const H = componentes(m, w, h, 0), pe = new Uint32Array(H.tam.length), fi = new Uint32Array(H.tam.length); for (let i = w; i < n - w; i++) if (!m[i] && (m[i - 1] || m[i + 1] || m[i - w] || m[i + w])) { pe[H.lab[i]]++; if (A[i] > piso) fi[H.lab[i]]++; }
    for (let i = 0; i < n; i++) if (!m[i] && !H.toca[H.lab[i]] && (H.tam[H.lab[i]] < n * 0.00004 || fi[H.lab[i]] < pe[H.lab[i]] * 0.6)) { m[i] = 1; campo[i] = 1; }
    if (op.soloMascara) return { m, w, h, k };
    const cara = soloCara(m, campo, C, L, w, h, k), detalle = { L: cara ? cara.L : L, claro, m0: Uint8Array.from(m) }; detalle.letras = op.fuente === false ? [] : await reconocerLetras(detalle, w, h, foto.width / w); if (detalle.letras.length) { const mira = miraBorde(detalle.L, w, h, k, claro ? -1 : 1, 5 * k, 3); for (const r of new Set(detalle.letras.map((t) => t.renglon))) intentar(() => ajustarRenglon(detalle.letras.filter((t) => t.renglon === r), mira, k, foto.width / w)); } const calco = await calcar(foto, m, w, h, claro); for (let i = 0; i < n; i++) if (calco.m[i] !== m[i]) { m[i] = calco.m[i]; campo[i] = m[i]; }
const encima = calco.piezas?.some((p) => p.exacta) ? distancia((i) => !calco.piezas.some((p) => p.exacta && p.m[i]), w, h, 1e6) : null, pulirDibujos = (g, otras, det) => { if (!limpiarDibujos(g, g === m ? campo : null, C, L, w, h, k, detalle.letras, det, otras, encima && ((i) => encima[i] < 8 * k))) return; const e = dibujosExactos(g, w, h, k, det.limpia, calco.bolas, L); if (e) { det.trazos = e.trazos; det.lleno = e.lleno; } if (g === m) for (let i = 0; i < n; i++) if (det.limpia[i] || e?.lleno[i]) campo[i] = m[i]; };
    for (const p of calco.piezas || []) if (p.texto) { const letras = await letrasSueltas(p.m, w, h, detalle.letras[0]?.fuente); if (letras) p.detalle = { L: detalle.L, claro, m0: p.m, letras }; }
    if (calco.piezas) { for (const p of calco.piezas) if (p.trazos) p.detalle = { ...detalle, trazos: p.trazos, lleno: p.lleno, limpia: p.lleno }; else if (!p.exacta && !p.texto) { p.detalle = { ...detalle, ...(calco.degradado ? { alisar: k } : {}) }; pulirDibujos(p.m, (i) => calco.piezas.some((o) => o !== p && o.m[i]), p.detalle); } const con = calco.piezas.filter((p) => p.detalle?.trazos); if (con.length) { detalle.trazos = con.flatMap((p) => p.detalle.trazos); detalle.lleno = new Uint8Array(n); for (const p of con) for (let i = 0; i < n; i++) if (p.detalle.lleno[i]) detalle.lleno[i] = 1; for (let i = 0; i < n; i++) { let v = 0; for (const p of calco.piezas) if (p.m[i]) { v = 1; break; } if (con.some((p) => p.detalle.lleno[i])) v = 1; else if (con.some((p) => p.detalle.limpia[i])) v = calco.piezas.some((p) => p.m[i]) ? 1 : 0; else v = m[i]; if (m[i] !== v) { m[i] = v; campo[i] = v; } } } } else pulirDibujos(m, null, detalle);
    const Q = M.van.filter((_, i) => M.quedan[i]), firme = Q.reduce((a, o) => a + o.firme * o.per, 0) / Q.reduce((a, o) => a + o.per, 0);
    const bn = { m, campo: gauss(campo, w, h, 1), w, h, umbral: 128, invertida: claro, tenues: 0, colores: 0, dudoso: 1 - firme, zonas: [], escala: foto.width / w, detalle }, v = await vectorizar(bn, op); ubicar(v, bn, foto, op);
    const capas = calco.piezas ? await enPiezas(calco.piezas, foto, w, h, op, detalle) : {};
    return { mejorada: mej.lienzo, ...(detalle.trazos ? { limpia: imagenLimpia(capas.capas ? capas.capas.map((q) => q.vector) : [v], m, C, w, h, k, foto.width / w) } : {}), dpi: mej.dpi, bn, vector: v, foto: false, letras: (detalle.letras.textos || []).sort((a, b) => a.y - b.y).map(({ texto, fuente }) => ({ texto, fuente })), firme, claro, dudoso: firme < 0.8, chica: Math.max(foto.width, foto.height) < 800, ...capas };
  }

  /* ---------- placa transparente: cristal, vidrio, acrílico grabado ---------- */
  // Un cristal no tiene color propio: lo que se ve es su canto, una raya fina y recta aunque esté casi borrada, más el fondo que está detrás.
  // Busca el polígono cerrado que mejor siguen esas rayas alrededor del grabado. Devuelve sus vértices o null.
  function canto(L, w, h, cx, cy) {
    const n = w * h, B = gauss(L, w, h, 1), nor = new Float32Array(n).fill(9), F = new Float32Array(n);
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x, a = B[i + 1] + B[i - 1] - 2 * B[i], b = B[i + w] + B[i - w] - 2 * B[i], c = (B[i + w + 1] + B[i - w - 1] - B[i + w - 1] - B[i - w + 1]) / 4, t = Math.hypot(a - b, 2 * c), s = a + b; F[i] = (Math.abs(s) + t) / 2; nor[i] = 0.5 * Math.atan2(2 * c, a - b) + (s < 0 ? Math.PI / 2 : 0); }
    const P = []; for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) { const i = y * w + x; if (F[i] < 0.9) continue; const j = Math.round(Math.sin(nor[i])) * w + Math.round(Math.cos(nor[i])); if (F[i] >= F[i + j] && F[i] > F[i - j]) P.push(i); }
    // votan por rectas (ángulo de la normal vista desde el centro, distancia al centro)
    const A = 360, D = Math.ceil(Math.hypot(w, h)), V = new Float32Array(A * D), en = new Uint8Array(n).fill(255); for (const i of P) { let a = nor[i]; a -= Math.PI * Math.floor(a / Math.PI); en[i] = Math.min(179, (a * 180) / Math.PI); }
    for (const i of P) { const x = (i % w) - cx, y = ((i / w) | 0) - cy; for (let e = -3; e <= 3; e++) { let a = (en[i] + e + 360) % 360, d = x * Math.cos((a * Math.PI) / 180) + y * Math.sin((a * Math.PI) / 180); if (d < 0) { d = -d; a = (a + 180) % 360; } const q = Math.round(d); V[a * D + q] += 1; if (q) V[a * D + q - 1] += 0.5; V[a * D + q + 1] += 0.5; } }
    const picos = []; for (let a = 0; a < A; a++) for (let d = Math.round(Math.min(w, h) * 0.12); d < D - 1; d++) { const v = V[a * D + d]; if (v < Math.min(w, h) * 0.1) continue; let ok = true; for (let e = -3; ok && e <= 3; e++) for (let f = -6; f <= 6; f++) { const q = d + f; if (q >= 0 && q < D && (e || f) && (V[((a + e + A) % A) * D + q] > v || (V[((a + e + A) % A) * D + q] === v && (e < 0 || (!e && f < 0))))) { ok = false; break; } } if (ok) picos.push([v, a, d]); }
    picos.sort((a, b) => b[0] - a[0]);
    const R = picos.slice(0, 110).map(([, a0, d0]) => {
      let m = { t: -1 }; for (let a = a0 - 1.5; a <= a0 + 1.5; a += 0.25) { const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180); for (let d = d0 - 2; d <= d0 + 2; d += 1) { let t = 0; for (let u = -D; u < D; u += 2) { const x = Math.round(cx + c * d - s * u), y = Math.round(cy + s * d + c * u); if (x > 1 && y > 1 && x < w - 2 && y < h - 2 && en[y * w + x] < 255) { const e = Math.abs(((en[y * w + x] - a + 450) % 180) - 90); if (e < 12) t++; } } if (t > m.t) m = { t, a, c, s, d }; } }
      const S = new Float32Array(2 * D + 1); for (let u = -D; u < D; u++) { const x = Math.round(cx + m.c * m.d - m.s * u), y = Math.round(cy + m.s * m.d + m.c * u); let v = 0; if (x > 1 && y > 1 && x < w - 2 && y < h - 2) { const jx = Math.round(m.c), jy = Math.round(m.s); for (const q of [0, 1, -1]) { const i = (y + q * jy) * w + x + q * jx, e = en[i]; if (e < 255 && Math.abs(((e - m.a + 450) % 180) - 90) < 14) { v = 1; break; } } } S[u + D + 1] = S[u + D] + v; }
      return { ...m, a: (m.a + 360) % 360, S };
    }).sort((a, b) => a.a - b.a);
    const N = R.length, corte = (p, q) => { const e = p.c * q.s - p.s * q.c; return [(p.d * q.s - q.d * p.s) / e, (p.c * q.d - q.c * p.d) / e]; }, U = Array.from({ length: N }, () => new Array(N).fill(null));
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const g = (R[j].a - R[i].a + 360) % 360; if (g < 12 || g > 125) continue; const [x, y] = corte(R[i], R[j]); if (x + cx < 0 || y + cy < 0 || x + cx > w || y + cy > h) continue; U[i][j] = { x, y, i: -x * R[i].s + y * R[i].c, j: -x * R[j].s + y * R[j].c }; }
    // lado de la recta j entre las rectas i y k: suma lo que se ve del canto y resta lo que no
    const minimo = Math.min(w, h) * 0.12, lado = (i, j, k) => { const a = U[i][j].j, b = U[j][k].i, l = b - a; if (l < minimo) return -1e9; const S = R[j].S, v = S[Math.round(b) + D] - S[Math.round(a) + D]; return v < l * 0.42 ? -1e9 : v - (l - v) * 0.9; };
    const sig = U.map((f) => f.map((v, j) => (v ? j : -1)).filter((j) => j >= 0)); let mejor = { t: 0 };
    for (let i0 = 0; i0 < N; i0++) for (const j0 of sig[i0]) { // cierra en (i0, j0); la normal avanza siempre, así que basta con recorrer en orden
      const rel = (j) => (R[j].a - R[i0].a + 360) % 360; if (rel(j0) <= 0 || R[i0].a > 120) continue;
      let capa = new Map([[i0 * N + j0, { t: 0, de: null, j: j0 }]]);
      for (let paso = 0; paso < 8 && capa.size; paso++) { const nueva = new Map(); for (const [key, e] of capa) { const i = (key / N) | 0, j = key % N; for (const k of sig[j]) { if (k === i0) { const a = lado(i, j, i0), b = a > -1e8 ? lado(j, i0, j0) : a; if (b > -1e8 && e.t + a + b > mejor.t) mejor = { t: e.t + a + b, fin: e, i0 }; continue; } if (rel(k) <= rel(j)) continue; const a = lado(i, j, k); if (a < -1e8) continue; const q = j * N + k, t = e.t + a; if (!(nueva.get(q)?.t >= t)) nueva.set(q, { t, de: e, j: k }); } } capa = nueva; }
    }
    if (!mejor.fin) return null; const ruta = [mejor.i0]; { const t = []; for (let e = mejor.fin; e; e = e.de) t.push(e.j); ruta.push(...t.reverse()); }
    return { puntos: ruta.map((r, q) => { const v = U[r][ruta[(q + 1) % ruta.length]]; return [v.x + cx, v.y + cy]; }), t: mejor.t, en };
  }
  // Separa la placa en sus piezas: el borde (rectas), la base y lo grabado. `null` si en la foto no hay una placa transparente.
  async function cristal(foto) {
    const k0 = Math.min(1, 1000 / Math.max(foto.width, foto.height)), W0 = Math.round(foto.width * k0), H0 = Math.round(foto.height * k0), leer = (im, w, h, f) => { const c = lienzo(w, h), g = ctx(c); g.imageSmoothingQuality = "high"; if (f) f(g); g.drawImage(im, 0, 0, foto.width, foto.height); g.setTransform(1, 0, 0, 1, 0, 0); return g.getImageData(0, 0, w, h).data; };
    const luz = (d) => { const L = new Float32Array(d.length / 4); for (let i = 0; i < L.length; i++) L[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]; return L; };
    const r = canto(luz(leer(foto, W0, H0, (g) => g.scale(k0, k0))), W0, H0, W0 / 2, H0 / 2); if (!r || r.puntos.length < 5) return null;
    const P = r.puntos, per = P.reduce((s, p, i) => s + Math.hypot(p[0] - P[(i + 1) % P.length][0], p[1] - P[(i + 1) % P.length][1]), 0), area = Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - p[1] * q[0]; }, 0)) / 2;
    if (r.t < per * 0.55 || area < W0 * H0 * 0.15) return null;
    // una placa es pareja: cada esquina tiene su par al otro lado. Con los pares se corrige lo que quedó inclinado
    const N = P.length; let eje = null; for (let s = 0; s < N; s++) { const A = [], B = []; for (let i = 0; i < N; i++) { const p = P[i], q = P[(s - i + 2 * N) % N]; A.push([(p[1] + q[1]) / 2, (p[0] + q[0]) / 2]); B.push(Math.abs(p[1] - q[1])); }
      const my = A.reduce((a, p) => a + p[0], 0) / N, mx = A.reduce((a, p) => a + p[1], 0) / N, b = A.reduce((a, p) => a + (p[0] - my) * (p[1] - mx), 0) / (A.reduce((a, p) => a + (p[0] - my) ** 2, 0) || 1), e = Math.max(...A.map((p) => Math.abs(p[1] - mx - b * (p[0] - my))), ...B); if (Math.abs(b) < 0.2 && (!eje || e < eje.e)) eje = { e, b, mx, my, s }; }
    if (!eje || eje.e > Math.max(W0, H0) * 0.03) return null;
    const recto = P.map(([x, y]) => [x - eje.b * (y - eje.my), y]), parejo = recto.map((p, i) => { const q = recto[(eje.s - i + 2 * N) % N]; return [eje.mx + (p[0] - q[0]) / 2, (p[1] + q[1]) / 2]; });
    await espera();
    const K = Math.min(3, 2600 / Math.max(foto.width, foto.height)), k = K / k0, w = Math.round(foto.width * K), h = Math.round(foto.height * K), n = w * h, pol = parejo.map(([x, y]) => [x * k, y * k]), cx = eje.mx * k, pie = Math.max(...pol.map((p) => p[1])), u = Math.max(w, h) / 1700;
    const dentro = (puntos, W, H, margen = 0) => { const m = new Uint8Array(W * H), M = puntos.reduce((s, p) => [s[0] + p[0] / puntos.length, s[1] + p[1] / puntos.length], [0, 0]), L = puntos.map((p, i) => { const q = puntos[(i + 1) % puntos.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), a = (q[1] - p[1]) / l, b = (p[0] - q[0]) / l, z = a * p[0] + b * p[1], s = a * M[0] + b * M[1] > z ? 1 : -1; return [a * s, b * s, z * s + margen]; }); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (L.every(([a, b, z]) => a * (x + 0.5) + b * (y + 0.5) > z)) m[y * W + x] = 1; return m; };
    // la base: su canto de atrás cruza por detrás del cristal y sigue a los dos lados
    let base = null; { const { en } = r, x0 = Math.min(...P.map((p) => p[0])), x1 = Math.max(...P.map((p) => p[0])), yp = Math.max(...P.map((p) => p[1])), hay = (x, y, a) => { x = Math.round(x); for (let q = -1; q <= 1; q++) { const Y = Math.round(y) + q; if (x < 2 || Y < 2 || x > W0 - 3 || Y > H0 - 3) return 0; const e = en[Y * W0 + x]; if (e < 255 && Math.abs(((e - a + 450) % 180) - 90) < 14) return 1; } return 0; };
      const lado = (y) => { const X = []; P.forEach((p, i) => { const q = P[(i + 1) % N]; if (p[1] > y !== q[1] > y) X.push(p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1])); }); return [Math.min(...X), Math.max(...X)]; };
      for (let y = Math.round(yp - (yp - Math.min(...P.map((p) => p[1]))) * 0.3); y < yp - 3; y++) for (let t = -0.05; t <= 0.05; t += 0.01) { const [a, b] = lado(y), f = (x, s) => { let v = 0, m = 0, fin = x; for (let q = 3; ; q++) { const X = x + s * q; if (X < 2 || X > W0 - 3) break; v += hay(X, y + t * (X - W0 / 2), 90 + (Math.atan(t) * 180) / Math.PI) ? 1 : -1.5; if (v > m) { m = v; fin = X; } if (v < m - 14) break; } return [m, fin]; }, [va, xa] = f(a, -1), [vb, xb] = f(b, 1); if (Math.min(va, vb) > (x1 - x0) * 0.05 && (!base || va + vb > base.v)) base = { v: va + vb, a: xa, b: xb, y, t }; }
      if (base) { // los costados siguen hacia adelante: el ancho se mide a la altura del pie, donde está parado el cristal
        const baja = (X, s) => { let m = { v: 0, x: X }; const Y = base.y + base.t * (X - W0 / 2); for (let g = -20; g <= 50; g++) { const c = s * Math.tan((g * Math.PI) / 180); let v = 0; for (let q = 4; q < H0 * 0.12; q++) v += hay(X + c * q, Y + q, (Math.atan2(-c, 1) * 180) / Math.PI + 360) ? 1 : -0.5; if (v > m.v) m = { v, x: X + c * (yp - Y) }; } return m.x; };
        base = { ancho: (baja(base.b, 1) - baja(base.a, -1)) * k, raya: (x) => (base.y + base.t * ((x + eje.b * (base.y * k - eje.my * k)) / k - W0 / 2)) * k, y: base.y, t: base.t }; } }
    // lo grabado: blanco parejo sobre lo que se ve detrás; lo que está detrás, borroso, no
    const d = leer(foto, w, h, (g) => g.setTransform(K, 0, -eje.b * K, K, eje.b * eje.my * k, 0)), S0 = new Float32Array(n); for (let i = 0; i < n; i++) S0[i] = Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    const S = gauss(S0, w, h, Math.max(1, Math.round(u * 0.8))), pasa = (X, R, mayor) => { // mínimo o máximo en un cuadrado de lado 2R+1
      const fila = (A, O, ini, paso, N) => { const q = new Int32Array(N); let a = 0, b = 0; for (let t = 0; t < N + R; t++) { if (t < N) { const v = A[ini + t * paso]; while (b > a && (mayor ? A[ini + q[b - 1] * paso] <= v : A[ini + q[b - 1] * paso] >= v)) b--; q[b++] = t; } const c = t - R; if (c >= 0) { while (q[a] < c - R) a++; O[ini + c * paso] = A[ini + q[a] * paso]; } } };
      const Y = new Float32Array(n), Z = new Float32Array(n); for (let y = 0; y < h; y++) fila(X, Y, y * w, 1, w); for (let x = 0; x < w; x++) fila(Y, Z, x, w, h); return Z; };
    const R = Math.round(14 * u), fondo = gauss(pasa(pasa(S, R, false), R, true), w, h, Math.round(4 * u)), adentro = dentro(pol, w, h, 9 * u), campo = new Float32Array(n), m = new Uint8Array(n); await espera();
    const ancha = new Uint8Array(n), tono = 190, r2 = Math.round(8 * u); for (let i = 0; i < n; i++) ancha[i] = S[i] > tono ? 1 : 0;
    const pares = new Uint8Array(n), detras = new Float32Array(n), copia = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!adentro[i]) continue; const fino = 0.5 + ((S[i] - fondo[i]) - Math.max(18, 0.5 * (225 - fondo[i]))) / 60; let par = 0; const X = Math.round(2 * cx - x); if (ancha[i]) for (let b = -r2; b <= r2 && !par; b += 2) for (let a = -r2; a <= r2; a += 2) if (X + a >= 0 && X + a < w && y + b >= 0 && y + b < h && ancha[(y + b) * w + X + a]) { par = 1; break; } campo[i] = Math.min(1, Math.max(0, fino, par ? 0.5 + (S[i] - tono) / 60 : 0)); pares[i] = par; if (ancha[i] && !par && fondo[i] > 150) detras[i] = 1; }
    // detrás del cristal hay algo claro (un papel, un libro): ahí solo cuenta el blanco pleno del grabado
    const Z = pasa(detras, Math.round(10 * u), true); { for (let i = 0; i < n; i++) if (Z[i] && !pares[i]) campo[i] = Math.min(campo[i], Math.max(0, 0.5 + (S[i] - 226) / 40)); }
    // una raya que pasa por delante de eso sigue derecha y con el mismo grosor que se ve en la parte limpia, hasta la misma distancia del centro
    { const alto = Math.round(12 * u), T = []; for (let x = Math.round(cx * 0.2); x < w; x++) for (let y = 1, a = -1; y < h; y++) { const p = campo[y * w + x] > 0.5; if (p && a < 0) a = y; if (!p && a >= 0) { if (y - a < alto && y - a > 2 * u) T.push([x, (a + y - 1) / 2, y - a]); a = -1; } }
      const V = []; for (const [x, y, g] of T) { let v = V.find((q) => q.x >= x - 2 && q.x < x && Math.abs(q.y - y) < 2.5 * u && Math.abs(q.g - g) < 5 * u); if (!v) V.push((v = { a: x, p: [] })); v.x = x; v.y = y; v.g = g; v.p.push([x, y, g]); for (let q = V.length - 1; q >= 0; q--) if (V[q].x < x - 2 && V[q].x - V[q].a < w * 0.12) V.splice(q, 1); }
      for (const v of V) { if (v.x - v.a < w * 0.12) continue; const N = v.p.length, mx = v.p.reduce((s, p) => s + p[0], 0) / N, my = v.p.reduce((s, p) => s + p[1], 0) / N, b = v.p.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / v.p.reduce((s, p) => s + (p[0] - mx) ** 2, 0), g = v.p.map((p) => p[2]).sort((a, b) => a - b)[N >> 1] / 2;
        if (Math.abs(b) > 0.06) continue; for (const s of [-1, 1]) { const de = s < 0 ? v.a : v.x, hasta = Math.round(2 * cx - (s < 0 ? v.x : v.a)); if ((hasta - de) * s < w * 0.03) continue; let tapada = 0; for (let x = de; x !== hasta; x += s) if (x > 0 && x < w && Z[Math.round(my + b * (x - mx)) * w + x]) tapada++; if (tapada < Math.abs(hasta - de) * 0.3) continue;
          for (let x = de; x > 0 && x < w - 1; x += s) { const y0 = my + b * (x - mx), afuera = (x - hasta) * s > 0; if (afuera && !Z[Math.round(y0) * w + x]) break; for (let y = Math.round(y0 - 13 * u); y <= y0 + 16 * u; y++) if (Z[y * w + x] || Math.abs(y - y0) < g + 2) campo[y * w + x] = afuera ? 0 : Math.min(1, Math.max(0, g + 0.5 - Math.abs(y - y0))); } } } }
    // adornos de los costados: iguales a los dos lados. Se toma el lado limpio (el que no se junta con otra cosa) y se copia al otro
    { for (let i = 0; i < n; i++) m[i] = campo[i] > 0.5 ? 1 : 0; const F = componentes(m, w, h, 1), N2 = F.tam.length, pr = new Float64Array(N2), a = new Float64Array(N2).fill(1e9), b = new Float64Array(N2).fill(-1), sy = new Float64Array(N2).fill(1e9), sz = new Float64Array(N2); for (let i = 0; i < n; i++) if (m[i]) { const q = F.lab[i], x = i % w, y = (i / w) | 0; pr[q] += pares[i]; if (y < sy[q]) sy[q] = y; sz[q] = y; if (x < a[q]) a[q] = x; if (x > b[q]) b[q] = x; }
      const suma = [0, 0], es = (q, s) => sz[q] - sy[q] > (pie - Math.min(...pol.map((p) => p[1]))) * 0.12 && pr[q] > F.tam[q] * 0.2 && (s ? a[q] > cx + w * 0.12 : b[q] < cx - w * 0.12); for (let q = 0; q < N2; q++) for (const s of [0, 1]) if (es(q, s)) suma[s] += F.tam[q];
      if (Math.max(...suma) > n * 0.002) { const menor = suma[1] < suma[0] ? 1 : 0, s = suma[menor] > suma[1 - menor] * 0.5 ? menor : 1 - menor, bueno = Uint8Array.from({ length: N2 }, (_, q) => (es(q, s) ? 1 : 0)), aire = Math.round(14 * u); for (let y = 0; y < h; y++) { let x0 = -1; for (let x = s ? Math.ceil(cx) : Math.floor(cx); x >= 0 && x < w; x += s ? 1 : -1) { const i = y * w + x; if (m[i] && bueno[F.lab[i]]) { x0 = x; break; } } if (x0 < 0) continue; for (let x = x0 - (s ? aire : -aire); x >= 0 && x < w; x += s ? 1 : -1) { const X = Math.round(2 * cx - x); if (X >= 0 && X < w) { const c = y * w + x; campo[y * w + X] = m[c] && !bueno[F.lab[c]] ? 0 : campo[c]; copia[y * w + X] = 1; } } } } }
    if (base) for (let x = 0; x < w; x++) { const Y = Math.round(base.raya(x)), z = Math.round(9 * u); let a = 0, b = 0; for (let y = Y - z; y <= Y + z; y++) if (campo[y * w + x] > 0.5) { a++; b = y; } if (a && a <= 7 * u && b < Y + z) for (let y = Y - z; y <= Y + z; y++) campo[y * w + x] = 0; }
    for (let i = 0; i < n; i++) m[i] = campo[i] > 0.5 ? 1 : 0;
    // fuera lo que no es grabado: motas sueltas, el canto de la base y lo borroso de atrás (lo grabado tiene el borde nítido)
    const F = componentes(m, w, h, 1), caja = F.tam.map(() => [w, h, 0, 0]), nit = new Float32Array(F.tam.length), bor = new Float32Array(F.tam.length); for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; if (!m[i]) continue; const q = F.lab[i], c = caja[q]; if (x < c[0]) c[0] = x; if (y < c[1]) c[1] = y; if (x > c[2]) c[2] = x; if (y > c[3]) c[3] = y; if (copia[i]) nit[q] = 1e9; else if (!m[i - 1] || !m[i + 1] || !m[i - w] || !m[i + w]) { bor[q]++; nit[q] += Math.hypot(S[i + 1] - S[i - 1], S[i + w] - S[i - w]) / 2 / Math.max(20, 235 - fondo[i]); } }
    const par = (c, q) => { const a = 2 * cx - c[2], b = 2 * cx - c[0], z = 30 * u; return (Math.abs(a - c[0]) < z && Math.abs(b - c[2]) < z) || caja.some((o, i) => i !== q && Math.abs(o[0] - a) < z && Math.abs(o[2] - b) < z && Math.abs(o[1] + o[3] - c[1] - c[3]) < z * 2); }; // una raya suelta va centrada o tiene su pareja al otro lado
    const junto = pasa(Float32Array.from(copia, (v, i) => (v && m[i] ? 1 : 0)), Math.round(30 * u), true), pega = new Uint8Array(F.tam.length); for (let i = 0; i < n; i++) if (m[i] && junto[i]) pega[F.lab[i]] = 1;
    const queda = F.tam.map((t, q) => { const c = caja[q], a = c[2] - c[0] + 1, b = c[3] - c[1] + 1; if (t < 14 * u * u || c[3] > pie - 25 * u || nit[q] / Math.max(1, bor[q]) < 0.13 / u) return false; if (pega[q] && nit[q] < 1e8 && (b > 3 * a || Math.max(a, b) < 14 * u)) return false; if (base && b < 14 * u && Math.abs((c[1] + c[3]) / 2 - base.raya((c[0] + c[2]) / 2)) < 16 * u && (a > 2 * b || a < 9 * u)) return false; if (a > b * 7 && b < 20 * u && a > 25 * u && !par(c, q) && c[0] < cx - w * 0.1 && c[1] > (pie * 0.3)) return false; if (Math.max(a, b) < 14 * u) { const z = Math.round(12 * u); let otro = false; for (let y = Math.max(0, c[1] - z); y <= Math.min(h - 1, c[3] + z) && !otro; y++) for (let x = Math.max(0, c[0] - z); x <= Math.min(w - 1, c[2] + z); x++) if (m[y * w + x] && F.lab[y * w + x] !== q) { otro = true; break; } return otro; } return true; });
    for (let i = 0; i < n; i++) if (m[i] && !queda[F.lab[i]]) { m[i] = 0; campo[i] = 0; }
    // la base va dibujada aparte, debajo del cristal
    const fondoBase = base ? base.ancho * 0.4 : 0, sep = base ? Math.round(40 * u) : 0, H = Math.max(h, Math.ceil(pie + sep + fondoBase + 4)), ancho = Math.max(w, Math.ceil(cx + (base ? base.ancho / 2 : 0) + 4)), corr = Math.max(0, Math.ceil((base ? base.ancho / 2 : 0) - cx + 4)), T = ancho + corr, mover = ([x, y]) => [x + corr, y];
    const pieza = (nombre, color, M, C, recta) => ({ recta, nombre, color, m: M, bn: { m: M, campo: C || gauss(Float32Array.from(M), T, H, 1), w: T, h: H, umbral: 128, invertida: false, tenues: 0, colores: 0, dudoso: 0, zonas: [], escala: 1 / K } });
    const gm = new Uint8Array(T * H), gc = new Float32Array(T * H); for (let y = 0; y < h; y++) { gm.set(m.subarray(y * w, y * w + w), y * T + corr); gc.set(campo.subarray(y * w, y * w + w), y * T + corr); }
    const piezas = [pieza("Borde del cristal", [70, 150, 200], dentro(pol.map(mover), T, H), null, pol.map(mover))]; if (base) { const q = [[cx - base.ancho / 2, pie + sep], [cx + base.ancho / 2, pie + sep], [cx + base.ancho / 2, pie + sep + fondoBase], [cx - base.ancho / 2, pie + sep + fondoBase]].map(mover); piezas.push(pieza("Base", [130, 130, 135], dentro(q, T, H), null, q)); }
    if (m.some((v) => v)) piezas.push({ ...pieza("Grabado", [40, 40, 45], gm, gc), grabar: true });
    return { piezas, w: T, h: H, corr, K, inclina: { b: eje.b, y: eje.my / k0 } };
  }

  async function procesarPlaca(foto, op) {
    const placa = await cristal(foto); if (!placa) return null;
    const mej = op.mejorada ? { lienzo: op.mejorada, dpi: op.dpi } : await mejorar(foto, op.anchoMM), r = await enPiezas(placa.piezas, { width: placa.w / placa.K }, placa.w, placa.h, { ...op, punta: 1 });
    for (const v of [r.vector, ...r.capas.map((c) => c.vector)]) { v.origenFoto = [v.origenFoto[0] - placa.corr / placa.K, v.origenFoto[1]]; v.inclina = placa.inclina; }
    return { mejorada: mej.lienzo, dpi: mej.dpi, ...r, placa: placa.piezas.some((p) => p.nombre === "Base") ? "base" : "sola", foto: false, dudoso: false, chica: Math.max(foto.width, foto.height) < 800 };
  }

  // Lomo de cada línea clara, afinado a un punto y engordado parejo. Devuelve un campo de 0 a 1.
  function lomos(V, w, h, k) {
    const n = w * h, s = Math.max(1, Math.round(k)), B = gauss(V, w, h, s), q = new Float32Array(n), d = Math.max(1, s - 1);
    for (let y = d; y < h - d; y++) for (let x = d; x < w - d; x++) { const i = y * w + x, a = B[i + d] + B[i - d] - 2 * B[i], b = B[i + d * w] + B[i - d * w] - 2 * B[i], c = (B[i + d * w + d] + B[i - d * w - d] - B[i + d * w - d] - B[i - d * w + d]) / 4; q[i] = Math.max(0, (Math.hypot(a - b, 2 * c) - a - b) / 2); }
    const loc = gauss(q.map((v) => v * v), w, h, Math.round(12 * k)); for (let i = 0; i < n; i++) q[i] /= Math.sqrt(loc[i]) + 0.5;
    const m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = q[i] > 0.75 ? 1 : 0; const F = componentes(m, w, h, 1), alto = new Float32Array(F.tam.length); for (let i = 0; i < n; i++) if (m[i] && q[i] > alto[F.lab[i]]) alto[F.lab[i]] = q[i]; for (let i = 0; i < n; i++) if (m[i] && (alto[F.lab[i]] < 1.7 || F.tam[F.lab[i]] < 18 * k * k)) m[i] = 0;
    afinarLinea(m, w, h);
    // fuera los pelitos: puntas de menos de dos grosores que salen de un cruce
    const vec = (i) => { let c = 0; for (const j of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) if (m[j]) c++; return c; }, tope = Math.round(3.2 * k); for (let i = w + 1; i < n - w - 1; i++) if (m[i] && vec(i) === 1) { const ruta = [i]; let a = i, cruce = false; while (ruta.length <= tope) { const sig = [a - 1, a + 1, a - w, a + w, a - w - 1, a - w + 1, a + w - 1, a + w + 1].filter((j) => m[j] && !ruta.includes(j)); if (sig.length !== 1) { cruce = sig.length > 1; break; } a = sig[0]; if (vec(a) > 2) { cruce = true; break; } ruta.push(a); } if (cruce && ruta.length <= tope) for (const j of ruta) m[j] = 0; }
    const D = distancia((i) => !m[i], w, h, 1e6), g = 0.95 * k, f = new Float32Array(n); for (let i = 0; i < n; i++) f[i] = Math.min(1, Math.max(0, g + 0.5 - D[i])); return gauss(gauss(f, w, h, 1), w, h, Math.max(1, Math.round(0.4 * k)));
  }
  // Adelgaza una mancha hasta su línea del medio (Zhang-Suen).
  function afinarLinea(m, w, h) {
    let L = []; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (m[y * w + x]) L.push(y * w + x); for (let x = 0; x < w; x++) m[x] = m[(h - 1) * w + x] = 0; for (let y = 0; y < h; y++) m[y * w] = m[y * w + w - 1] = 0;
    for (let hubo = true; hubo;) { hubo = false; for (const v of [0, 1]) { const fuera = []; for (const i of L) { const P = [m[i - w], m[i - w + 1], m[i + 1], m[i + w + 1], m[i + w], m[i + w - 1], m[i - 1], m[i - w - 1]]; let b = 0, a = 0; for (let j = 0; j < 8; j++) { b += P[j]; if (!P[j] && P[(j + 1) % 8]) a++; } if (b < 2 || b > 6 || a !== 1) continue; if (v ? P[0] && P[6] && (P[2] || P[4]) : P[2] && P[4] && (P[0] || P[6])) continue; fuera.push(i); } if (fuera.length) { hubo = true; for (const i of fuera) m[i] = 0; L = L.filter((i) => m[i]); } } }
  }

  /* ---------- dibujo de líneas claras: acrílico grabado, luz de canto ---------- */
  // Cada punto se compara con su alrededor, no con toda la foto: la línea grabada sale aunque la luz cambie de color o de fuerza.
  async function procesarTrazos(foto, op) {
    const mej = op.mejorada ? { lienzo: op.mejorada, dpi: op.dpi } : await mejorar(foto, op.anchoMM);
    const k = Math.min(3, 1800 / Math.max(foto.width, foto.height)), w = Math.round(foto.width * k), h = Math.round(foto.height * k), n = w * h, c = lienzo(w, h), g = ctx(c); g.imageSmoothingQuality = "high"; g.drawImage(foto, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, V = new Float32Array(n); for (let i = 0; i < n; i++) V[i] = Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    const fino = gauss(V, w, h, Math.max(1, Math.round(0.45 * k))), R = Math.max(3, Math.round(Math.max(w, h) * (op.trazo || 0.0045))), medio = gauss(V, w, h, R), T = new Float32Array(n); await espera();
    for (let i = 0; i < n; i++) T[i] = fino[i] - medio[i]; const fuerza = gauss(T.map((v) => v * v), w, h, R * 4), z = Float32Array.from({ length: 4000 }, (_, i) => fuerza[Math.floor((i * n) / 4000)]).sort(), piso = Math.max(3, Math.sqrt(z[3600]) * 0.3);
    const campo = new Float32Array(n), m = new Uint8Array(n); for (let i = 0; i < n; i++) { const e = T[i] / Math.max(piso, Math.sqrt(fuerza[i])); campo[i] = Math.min(1, Math.max(0, 0.5 + (e - (op.corte || 0.45)) * 0.7)); }
    const suave = gauss(campo, w, h, 1); for (let i = 0; i < n; i++) m[i] = suave[i] > 0.5 ? 1 : 0;
    // en una foto chica las líneas grabadas miden 2 o 3 puntos: se sigue el lomo de cada una y se dibuja con un solo grosor
    if (!op.trazo && foto.width * foto.height < 250000) { const f = lomos(V, w, h, k); for (let i = 0; i < n; i++) { suave[i] = f[i]; m[i] = f[i] > 0.5 ? 1 : 0; } }
    // quedan los trazos largos; fuera motas y ruido
    const F = componentes(m, w, h, 1), caja = F.tam.map(() => [w, h, 0, 0]), luz = new Float32Array(F.tam.length); for (let i = 0; i < n; i++) if (m[i]) { const q = caja[F.lab[i]], x = i % w, y = (i / w) | 0; if (x < q[0]) q[0] = x; if (y < q[1]) q[1] = y; if (x > q[2]) q[2] = x; if (y > q[3]) q[3] = y; if (T[i] > luz[F.lab[i]]) luz[F.lab[i]] = T[i]; }
    // una raya recta que llega a la orilla de la foto es el canto de la mesa o del estante, no parte del dibujo; tampoco sus pedazos en la misma línea
    const rayaDe = caja.map((q) => { const a = q[2] - q[0] + 1, b = q[3] - q[1] + 1; return a > b * 9 && a > w * 0.05 ? "h" : b > a * 9 && b > h * 0.05 ? "v" : ""; }), mx = w * 0.015, my = h * 0.015, canto = caja.map((q, j) => (rayaDe[j] === "h" && (q[0] < mx || q[2] > w - mx)) || (rayaDe[j] === "v" && (q[1] < my || q[3] > h - my)));
    for (let v = 0; v < 3; v++) caja.forEach((q, j) => { if (!canto[j] && rayaDe[j] && caja.some((o, i) => canto[i] && rayaDe[i] === rayaDe[j] && (rayaDe[j] === "h" ? Math.abs(q[1] + q[3] - o[1] - o[3]) / 2 < h * 0.06 && Math.max(q[0] - o[2], o[0] - q[2]) < w * 0.08 : Math.abs(q[0] + q[2] - o[0] - o[2]) / 2 < w * 0.06 && Math.max(q[1] - o[3], o[1] - q[3]) < h * 0.08))) canto[j] = true; });
    const vale = caja.map((q, j) => !canto[j] && Math.max(q[2] - q[0], q[3] - q[1]) > Math.max(w, h) * 0.02 && luz[j] > piso * 2.2), H = componentes(m, w, h, 0);
    for (let i = 0; i < n; i++) if (m[i] ? !vale[F.lab[i]] : false) { m[i] = 0; suave[i] = 0; } else if (!m[i] && H.tam[H.lab[i]] < 3 * k * k) { m[i] = 1; suave[i] = 1; }
    const bn = { m, campo: suave, w, h, umbral: 128, invertida: true, tenues: 0, colores: 0, dudoso: 0, zonas: [], escala: foto.width / w }, v = await vectorizar(bn, op); ubicar(v, bn, foto, op);
    return { mejorada: mej.lienzo, dpi: mej.dpi, bn, vector: v, foto: false, dudoso: false, chica: Math.max(foto.width, foto.height) < 800 };
  }

  /* ---------- tocar lo que se quiere ---------- */
  // La persona toca el material de la pieza (una letra, la madera) y sale solo eso, sin el muro ni la luz de atrás.
  // `toques`: [{x, y, fuera}] en píxeles de la foto; `fuera` marca algo que NO va. El límite se pone donde el borde es más nítido.
  async function procesarToques(foto, op) {
    const mej = op.mejorada ? { lienzo: op.mejorada, dpi: op.dpi } : await mejorar(foto, op.anchoMM);
    const k = Math.min(3, 1800 / Math.max(foto.width, foto.height)), w = Math.round(foto.width * k), h = Math.round(foto.height * k), n = w * h, c = lienzo(w, h), g = ctx(c); g.imageSmoothingQuality = "high"; g.drawImage(foto, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, C = [0, 1, 2].map(() => new Float32Array(n));
    for (let i = 0; i < n; i++) { const r = d[i * 4], v = d[i * 4 + 1], a = d[i * 4 + 2], Y = 0.299 * r + 0.587 * v + 0.114 * a; C[0][i] = Y * 0.8; C[1][i] = (a - Y) * 0.75; C[2][i] = (r - Y) * 0.95; }
    const s = Math.max(1, Math.round(0.6 * k)), B = C.map((x) => gauss(x, w, h, s)); await espera();
    const R = Math.max(2, Math.round(Math.max(w, h) / 260)), tono = (t) => { const X = Math.round(t.x * k), Y = Math.round(t.y * k), v = [[], [], []]; for (let y = Math.max(0, Y - R); y <= Math.min(h - 1, Y + R); y++) for (let x = Math.max(0, X - R); x <= Math.min(w - 1, X + R); x++) for (let q = 0; q < 3; q++) v[q].push(B[q][y * w + x]); return v.map((z) => z.sort((a, b) => a - b)[z.length >> 1]); };
    const si = op.toques.filter((t) => !t.fuera).map(tono), no = op.toques.filter((t) => t.fuera).map(tono), D = new Float32Array(n), cerca = (T, i) => { let m = 1e9; for (const t of T) { const e = Math.hypot(B[0][i] - t[0], B[1][i] - t[1], B[2][i] - t[2]); if (e < m) m = e; } return m; };
    if (!si.length) throw new Error("Toca primero la pieza que quieres.");
    // el muro que rodea la foto cuenta como «no va», salvo que se parezca a lo tocado
    for (const [x, y] of [[0.02, 0.05], [0.25, 0.03], [0.5, 0.03], [0.75, 0.03], [0.98, 0.05], [0.02, 0.5], [0.98, 0.5], [0.02, 0.95], [0.25, 0.97], [0.5, 0.97], [0.75, 0.97], [0.98, 0.95]]) { const t = tono({ x: (x * w) / k, y: (y * h) / k }); if (si.every((q) => Math.hypot(q[0] - t[0], q[1] - t[1], q[2] - t[2]) > 22)) no.push(t); }
    const E = new Float32Array(n); for (let i = 0; i < n; i++) { D[i] = cerca(si, i); E[i] = no.length ? cerca(no, i) : 1e9; }
    // límite: el que deja el contorno sobre el cambio de color más fuerte, sin partir el material tocado
    const F = new Float32Array(n); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; F[i] = Math.hypot(D[i + 1] - D[i - 1], D[i + w] - D[i - w]); }
    const suma = new Float64Array(140), cant = new Float64Array(140); for (let i = w; i < n - w; i++) for (const j of [i + 1, i + w]) { let a = D[i], b = D[j]; if (a > b) [a, b] = [b, a]; for (let t = Math.ceil(a); t < b && t < 140; t++) { suma[t] += F[i]; cant[t]++; } }
    let tope = op.tolerancia || 0; if (!tope) { let m = 0; for (let t = no.length ? 24 : 10; t < 90; t++) { let a = 0, b = 0; for (let q = t - 2; q <= t + 2; q++) { a += suma[q]; b += cant[q]; } const v = b > 50 ? (a / b) * Math.sqrt(1 - t / 160) : 0; if (v > m) { m = v; tope = t; } } }
    const crudo = new Float32Array(n), blando = Math.max(6, tope * 0.5); for (let i = 0; i < n; i++) crudo[i] = Math.min(1, Math.max(0, 0.5 + Math.min(tope - D[i], (E[i] - D[i]) / 2) / (2 * blando)));
    const campo = gauss(crudo, w, h, 1), m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = campo[i] > 0.5 ? 1 : 0;
    // solo lo que se tocó y lo que se le parece en tamaño; ni motas de pared ni brillos dentro de la pieza
    const cc = componentes(m, w, h, 1), tocadas = new Set(); for (const t of op.toques) if (!t.fuera) { const X = Math.round(t.x * k), Y = Math.round(t.y * k); for (let y = Math.max(0, Y - R); y <= Math.min(h - 1, Y + R); y++) for (let x = Math.max(0, X - R); x <= Math.min(w - 1, X + R); x++) if (m[y * w + x]) tocadas.add(cc.lab[y * w + x]); }
    const menor = Math.min(...[...tocadas].map((q) => cc.tam[q]).filter((v) => v > n * 0.0002), n), minimo = op.soloTocado ? Infinity : Math.max(n * 0.00012, menor * 0.02), H = componentes(m, w, h, 0), hueco = Math.max(6, (1.1 * k) ** 2 * 3), hondo = new Float32Array(H.tam.length); { const P = distancia((i) => !m[i], w, h, 1e6); for (let i = 0; i < n; i++) if (!m[i] && P[i] > hondo[H.lab[i]]) hondo[H.lab[i]] = P[i]; }
    for (let i = 0; i < n; i++) { if (m[i] ? !tocadas.has(cc.lab[i]) && (cc.tam[cc.lab[i]] < minimo || (cc.toca[cc.lab[i]] && !op.bordes)) : false) { m[i] = 0; campo[i] = 0; } else if (!m[i] && !H.toca[H.lab[i]] && (H.tam[H.lab[i]] < hueco || hondo[H.lab[i]] < 1.7 * k)) { m[i] = 1; campo[i] = 1; } }
    if (!m.some((v) => v)) throw new Error("No se distinguió la pieza. Toca otra parte de su color.");
    const bn = { m, campo, w, h, umbral: tope, invertida: false, tenues: 0, colores: 0, dudoso: 0, zonas: [], escala: foto.width / w }, v = await vectorizar(bn, op); ubicar(v, bn, foto, op);
    return { mejorada: mej.lienzo, dpi: mej.dpi, bn, vector: v, foto: false, dudoso: false, tolerancia: tope, chica: Math.max(foto.width, foto.height) < 800 };
  }

  /* ---------- solo el borde ---------- */
  // El contorno de la pieza entera, sin importar sus colores: todo lo que no es el fondo que llega al borde de la imagen.
  // Quedan como huecos las zonas grandes de adentro que tienen exactamente el color del fondo.
  async function procesarBorde(foto, op) {
    const mej = op.mejorada ? { lienzo: op.mejorada, dpi: op.dpi } : await mejorar(foto, op.anchoMM);
    const k = Math.min(1, 1600 / Math.max(foto.width, foto.height)), w = Math.round(foto.width * k), h = Math.round(foto.height * k), n = w * h;
    const c = lienzo(w, h), g = ctx(c); g.imageSmoothingQuality = "high"; g.drawImage(foto, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, orilla = [];
    for (let x = 0; x < w; x++) orilla.push(x, n - 1 - x); for (let y = 0; y < h; y++) orilla.push(y * w, y * w + w - 1);
    const med = (q) => orilla.map((i) => d[i * 4 + q]).sort((a, b) => a - b)[orilla.length >> 1], f = [med(0), med(1), med(2)];
    const dist = new Float32Array(n); for (let i = 0; i < n; i++) dist[i] = Math.hypot(d[i * 4] - f[0], d[i * 4 + 1] - f[1], d[i * 4 + 2] - f[2]);
    const O = orilla.map((i) => dist[i]).sort((a, b) => a - b), parejo = O.filter((v) => v < 40).length / O.length, tope = Math.min(45, Math.max(16, O[Math.floor(O.length * 0.7)] * 2.5));
    const B = gauss(dist, w, h, 1), m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = B[i] > tope ? 1 : 0;
    // Quedan solo los huecos de verdad (una ranura, un ojal): ni rayitas, ni brillos, ni el blanco entre un contorno y su dibujo.
    const chico = Math.max(20, n * 0.0004), H = componentes(m, w, h, 0), F = componentes(m, w, h, 1), hondo = new Float32Array(H.tam.length), D = distancia((i) => !m[i], w, h);
    const afuera = new Uint8Array(F.tam.length), conDibujo = new Uint8Array(H.tam.length), vecinos = (i, cb) => { const x = i % w; if (x) cb(i - 1); if (x < w - 1) cb(i + 1); if (i >= w) cb(i - w); if (i < n - w) cb(i + w); };
    for (let i = 0; i < n; i++) { if (!m[i]) { hondo[H.lab[i]] = Math.max(hondo[H.lab[i]], D[i]); continue; } const x = i % w; if (!x || x === w - 1 || i < w || i >= n - w) afuera[F.lab[i]] = 1; else vecinos(i, (q) => { if (!m[q] && H.toca[H.lab[q]]) afuera[F.lab[i]] = 1; }); }
    for (let i = 0; i < n; i++) if (m[i] && !afuera[F.lab[i]] && F.tam[F.lab[i]] >= chico) vecinos(i, (q) => { if (!m[q]) conDibujo[H.lab[q]] = 1; });
    for (let i = 0; i < n; i++) { const q = H.lab[i]; if (q >= 0 && !H.toca[q] && (op.rellenar || H.tam[q] < chico || conDibujo[q] || hondo[q] < Math.max(w, h) * 0.008)) m[i] = 1; }
    const cc = componentes(m, w, h, 1), mayor = cc.tam.reduce((a, b) => Math.max(a, b), 0);
    for (let i = 0; i < n; i++) if (m[i] && cc.tam[cc.lab[i]] < Math.max(chico, mayor * 0.003)) m[i] = 0;
    const campo = gauss(Float32Array.from(m), w, h, 1), bn = { m, campo, w, h, umbral: 128, invertida: false, tenues: 0, colores: 0, dudoso: 0, zonas: [], escala: foto.width / w };
    const v = await vectorizar(bn, op); ubicar(v, bn, foto, op);
    return { mejorada: mej.lienzo, dpi: mej.dpi, bn, vector: v, foto: parejo < 0.85, dudoso: false, chica: Math.max(foto.width, foto.height) < 800 };
  }

  /* ---------- salidas ---------- */
  const f3 = (v) => (Math.round(v * 1000) / 1000).toString();
  function dTrazado(f) {
    let d = `M${f3(f.segs[0].l ? f.segs[0].l[0][0] : f.segs[0].c[0][0])} ${f3(f.segs[0].l ? f.segs[0].l[0][1] : f.segs[0].c[0][1])}`;
    for (const s of f.segs) d += s.l ? `L${f3(s.l[1][0])} ${f3(s.l[1][1])}` : `C${f3(s.c[1][0])} ${f3(s.c[1][1])} ${f3(s.c[2][0])} ${f3(s.c[2][1])} ${f3(s.c[3][0])} ${f3(s.c[3][1])}`;
    return d + "Z";
  }
  // En el dibujo completo, lo que pasa por detrás de una pieza de adelante no se ve: ese tramo del contorno no se dibuja.
  // La pieza suelta (su propio archivo) sigue entera. Devuelve el trazado de cada figura de `v`, abierto donde queda tapado.
  function aLaVista(v) {
    const C = v.capas || [], delante = (i) => C.slice(i + 1).filter((c) => c.adelante).flatMap((c) => c.vector.formas.filter((f) => f.nivel % 2 === 0));
    const adentro = ([x, y], p) => { let d = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) d = !d; return d; };
    return C.map((c, i) => { const T = delante(i); return c.vector.formas.map((f) => {
      const cerca = T.filter((t) => t.caja[0] < f.caja[2] && t.caja[2] > f.caja[0] && t.caja[1] < f.caja[3] && t.caja[3] > f.caja[1]); if (!cerca.length) return dTrazado(f);
      const tapa = (x, u) => { const q = puntoEn(x, u); return cerca.some((t) => adentro(q, t.poli)); }, partes = []; let corta = false;
      for (const x of f.segs) { let a = 0, antes = tapa(x, 0); const N = 40; for (let n = 1; n <= N; n++) { const ahora = tapa(x, n / N); if (ahora !== antes) { let p = (n - 1) / N, q = n / N; for (let e = 0; e < 18; e++) { const z = (p + q) / 2; if (tapa(x, z) === antes) p = z; else q = z; } if (!antes) partes.push([tramo(x, a, q), true]); else corta = true; a = q; antes = ahora; } } if (!antes) partes.push([tramo(x, a, 1), false]); else { corta = true; if (partes.length) partes[partes.length - 1][1] = true; } }
      if (!corta) return dTrazado(f); let d = "", seguido = false;
      for (const [x, fin] of partes) { const t = dTrazado({ segs: [x] }).slice(0, -1); d += seguido ? t.replace(/^M[^LC]*/, "") : t; seguido = !fin; } return d;
    }); });
  }
  const tramo = (x, a, b) => { const y = a > 0 ? partir(x, a)[1] : x; return b < 1 ? partir(y, (b - a) / (1 - a))[0] : y; };
  // modo "relleno": logo negro (K100, #111111) · modo "corte": líneas rojas 0,1 mm (convención de taller)
  function svg(v, modo = "relleno") {
    const W = f3(v.anchoMM), H = f3(v.altoMM);
    const cab = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">\n`;
    const hex = (c) => "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("");
    if (v.capas && modo === "relleno") return cab + v.capas.map((c) => `<g id="${c.nombre.replace(/ /g, "_")}"><path d="${c.vector.formas.map(dTrazado).join("")}" fill="${hex(c.color)}" fill-rule="evenodd"/></g>`).join("\n") + "\n</svg>\n";
    if (modo === "lineas") { const g = f3(Math.max(v.anchoMM, v.altoMM) / 500), t = (V, c, linea) => { const d = V.formas.map(dTrazado).join(""), pinta = `fill="${c}" fill-opacity="${v.capas ? 0.35 : 0.1}" fill-rule="evenodd"`, borde = `stroke="#111111" stroke-width="${g}"`; return !linea || linea === d ? `<path d="${d}" ${pinta} ${borde}/>` : `<path d="${d}" ${pinta}/><path d="${linea}" fill="none" ${borde}/>`; }, L = v.capas && aLaVista(v); return cab + (v.capas ? v.capas.map((c, i) => t(c.vector, hex(c.color), L[i].join(""))) : [t(v, "#111111")]).join("\n") + "\n</svg>\n"; }
    if (modo === "corte") return cab + (v.capas ? aLaVista(v).flat().filter(Boolean) : v.formas.map(dTrazado)).map((d) => `<path d="${d}" fill="none" stroke="#FF0000" stroke-width="0.1"/>`).join("\n") + "\n</svg>\n";
    return cab + `<path d="${v.formas.map(dTrazado).join("")}" fill="#111111" fill-rule="evenodd"/>\n</svg>\n`;
  }
  // DXF R12 en mm, escala 1:1, capa CORTE, polilíneas cerradas (lo abre RDWorks y LightBurn)
  function dxf(v) {
    const L = ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "4", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"];
    // piezas separadas: cada una en su capa y al lado de la anterior, para que no queden encimadas en la máquina
    let corre = 0; const partes = (v.capas || [{ vector: v }]).map((c) => {
      let dx = 0; if (v.capas) { const a = Math.min(...c.vector.formas.map((f) => f.caja[0])), b = Math.max(...c.vector.formas.map((f) => f.caja[2])); dx = corre - a; corre += b - a + 10; }
      return { formas: c.vector.formas, dx, capa: c.nombre ? c.nombre.toUpperCase().normalize("NFD").replace(/[^A-Z0-9 ]/g, "").replace(/ /g, "_") : "CORTE" };
    });
    for (const { formas, dx, capa } of partes) for (const f of formas) {
      L.push("0", "POLYLINE", "8", capa, "66", "1", "70", "1");
      const pts = []; for (const s of f.segs) { if (s.l) pts.push(s.l[0]); else for (let i = 0; i < 24; i++) pts.push(bez(s.c, i / 24)); }
      for (const [x, y] of pts) L.push("0", "VERTEX", "8", capa, "10", f3(x + dx), "20", f3(v.altoMM - y));
      L.push("0", "SEQEND");
    }
    L.push("0", "ENDSEC", "0", "EOF");
    return L.join("\n");
  }
  /* ---------- un archivo por pieza ---------- */
  // Figuras sueltas de un mismo vector (dos lámparas en una foto): cada una con sus huecos. Vacío si es una sola o si son letras sueltas.
  function figuras(v, lineas) {
    const F = v.formas, afuera = F.filter((f) => f.nivel === 0); if (v.capas || afuera.length < 2 || afuera.length > 400) return [];
    let G; const borde = Math.max(v.anchoMM, v.altoMM);
    const pts = afuera.map((f) => { const s = Math.ceil(f.poli.length / 60); return f.poli.filter((_, i) => !(i % s)); });
    if (lineas) { // dibujo de líneas: los trazos cercanos son de la misma figura
      const g = afuera.map((_, i) => i), de = (i) => (g[i] === i ? i : (g[i] = de(g[i]))), tope = borde * 0.02;
      for (let i = 0; i < g.length; i++) for (let j = 0; j < i; j++) { const a = afuera[i].caja, b = afuera[j].caja; if (de(i) !== de(j) && Math.max(a[0] - b[2], b[0] - a[2], a[1] - b[3], b[1] - a[3]) < tope && pts[i].some((p) => pts[j].some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < tope))) g[de(i)] = de(j); }
      const M = new Map(); g.forEach((_, i) => M.set(de(i), [...(M.get(de(i)) || []), i])); G = [...M.values()];
    } else { if (afuera.length > 60) return []; G = agrupar(afuera.map((f) => f.caja), pts); }
    const caja = (ids) => ids.map((i) => afuera[i].caja).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
    G = G.map((ids) => ({ ids, c: caja(ids) })); const mayor = Math.max(...G.map((q) => (q.c[2] - q.c[0]) * (q.c[3] - q.c[1])));
    const chicas = G.filter((q) => (q.c[2] - q.c[0]) * (q.c[3] - q.c[1]) < mayor * 0.04); G = G.filter((q) => !chicas.includes(q));
    if (G.length < 2 || G.length > 12) return [];
    const cx = (c) => [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2]; for (const q of chicas) { const a = cx(q.c); let m = G[0], t = Infinity; for (const o of G) { const b = cx(o.c), e = Math.hypot(a[0] - b[0], a[1] - b[1]); if (e < t) { t = e; m = o; } } m.ids.push(...q.ids); }
    G.sort((a, b) => a.c[0] - b.c[0]);
    const dentro = (a, b) => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3], area = (c) => (c[2] - c[0]) * (c[3] - c[1]);
    const papa = F.map((f) => { if (f.nivel === 0) return f; let m = null; for (const o of afuera) if (dentro(f.caja, o.caja) && (!m || area(o.caja) < area(m.caja))) m = o; return m; });
    return G.map((q, i) => {
      const S = new Set(q.ids.map((j) => afuera[j])), formas = F.filter((_, j) => S.has(papa[j])), tinta = Math.abs(formas.reduce((a, f) => a + (f.nivel % 2 ? -1 : 1) * Math.abs(f.area), 0)), parte = (cual) => { const z = formas.filter(cual); return { n: z.length, largoMM: z.reduce((a, f) => a + f.largoMM, 0) }; }, r = v.tintaMM2 ? tinta / v.tintaMM2 : 0;
      const vector = { ...v, formas, tintaMM2: tinta, exterior: parte((f) => f.nivel === 0), huecos: parte((f) => f.nivel % 2 === 1), islas: parte((f) => f.nivel > 0 && f.nivel % 2 === 0), largoTotalMM: formas.reduce((a, f) => a + f.largoMM, 0), rasterMM: v.rasterMM * r, recorridoMM: v.recorridoMM * r };
      return { nombre: `Figura ${i + 1}`, color: [17, 17, 17], encerrado: false, vector };
    });
  }
  const archivoDe = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "") || "pieza";
  // SVG y DXF de cada pieza a su medida real, en un solo ZIP. `piezas`: capas del vector o figuras sueltas.
  function archivosPorPieza(piezas, base) {
    const usados = {};
    return zip(piezas.flatMap((c, i) => {
      const a = Math.min(...c.vector.formas.map((f) => f.caja[0])), b = Math.max(...c.vector.formas.map((f) => f.caja[2])), v = { ...elegir([c], b - a), capas: undefined }, q = archivoDe(c.nombre); usados[q] = (usados[q] || 0) + 1;
      const n = `${base}_${String(i + 1).padStart(2, "0")}_${q}${usados[q] > 1 ? "_" + usados[q] : ""}`; return [[`${n}.svg`, svg(v, "corte")], [`${n}.dxf`, dxf(v)]];
    }));
  }
  function zip(lista) { // sin comprimir: lo abre cualquier equipo
    const tabla = Array.from({ length: 256 }, (_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? (i >>> 1) ^ 0xedb88320 : i >>> 1; return i >>> 0; }), enc = new TextEncoder(), partes = [], indice = []; let pos = 0;
    const cab = (firma, campos) => { const b = new DataView(new ArrayBuffer(4 + campos.reduce((a, c) => a + c[1], 0))); b.setUint32(0, firma, true); let p = 4; for (const [v, t] of campos) { t === 2 ? b.setUint16(p, v, true) : b.setUint32(p, v, true); p += t; } return new Uint8Array(b.buffer); };
    const h = new Date(), hora = (h.getHours() << 11) | (h.getMinutes() << 5) | (h.getSeconds() >> 1), dia = ((h.getFullYear() - 1980) << 9) | ((h.getMonth() + 1) << 5) | h.getDate();
    for (const [nombre, texto] of lista) {
      const n = enc.encode(nombre), d = enc.encode(texto); let c = 0xffffffff; for (const x of d) c = tabla[(c ^ x) & 255] ^ (c >>> 8); c = (c ^ 0xffffffff) >>> 0;
      const comun = [[20, 2], [0x800, 2], [0, 2], [hora, 2], [dia, 2], [c, 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]];
      partes.push(cab(0x04034b50, comun), n, d); indice.push(cab(0x02014b50, [[20, 2], ...comun, [0, 2], [0, 2], [0, 2], [0, 4], [pos, 4]]), n); pos += 30 + n.length + d.length;
    }
    const largoI = indice.reduce((a, x) => a + x.length, 0);
    return new Blob([...partes, ...indice, cab(0x06054b50, [[0, 2], [0, 2], [lista.length, 2], [lista.length, 2], [largoI, 4], [pos, 4], [0, 2]])], { type: "application/zip" });
  }
  // Superpone el contorno del vector sobre la foto (para comparar, como en las previas del taller)
  // `zonas`: lugares donde el contorno es dudoso, para rodearlos en naranja.
  function superponer(foto, v, max = 1000, zonas = []) {
    const k = Math.min(1, max / Math.max(foto.width, foto.height));
    const c = lienzo(foto.width * k, foto.height * k), g = ctx(c);
    g.globalAlpha = 0.55; g.drawImage(foto, 0, 0, c.width, c.height); g.globalAlpha = 1;
    // el vector ocupa la caja de tinta de la foto: se escala por ancho
    const s = v.escalaVista || 1;
    g.strokeStyle = "#ff1a1a"; g.lineWidth = 1.6;
    g.beginPath();
    for (const f of v.formas) {
      const inc = v.inclina || v.capas?.[0].vector.inclina, P = (q) => { const x = q[0] / v.mmPorPxFoto + v.origenFoto[0], y = q[1] / v.mmPorPxFoto + v.origenFoto[1]; return [(x + (inc ? inc.b * (y - inc.y) : 0)) * k * s, y * k * s]; }; // `inclina`: lo que se enderezó al medir la placa
      const a = P(f.segs[0].l ? f.segs[0].l[0] : f.segs[0].c[0]); g.moveTo(a[0], a[1]);
      for (const sg of f.segs) { if (sg.l) { const b = P(sg.l[1]); g.lineTo(b[0], b[1]); } else { const c1 = P(sg.c[1]), c2 = P(sg.c[2]), c3 = P(sg.c[3]); g.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], c3[0], c3[1]); } }
      g.closePath();
    }
    g.stroke();
    g.strokeStyle = "#ff9500"; g.lineWidth = 3;
    for (const [x, y] of zonas) { g.beginPath(); g.arc(x * c.width, y * c.height, Math.max(c.width, c.height) / 30, 0, 7); g.stroke(); }
    return c;
  }
  // PNG con 300 dpi grabados en el archivo (chunk pHYs), para imprenta
  async function png300(c, dpi = 300) {
    const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
    const buf = new Uint8Array(await blob.arrayBuffer());
    const ppm = Math.round(dpi / 0.0254), datos = new Uint8Array(21);
    const dv = new DataView(datos.buffer);
    dv.setUint32(0, 9); datos.set([112, 72, 89, 115], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); datos[16] = 1;
    let crc = -1; for (let i = 4; i < 17; i++) { crc ^= datos[i]; for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1)); }
    dv.setUint32(17, (crc ^ -1) >>> 0);
    const out = new Uint8Array(buf.length + 21); out.set(buf.subarray(0, 33)); out.set(datos, 33); out.set(buf.subarray(33), 54);
    return new Blob([out], { type: "image/png" });
  }

  // Todo junto: de la foto (ya enderezada si hizo falta) a vector medido.
  // datos para dibujar el vector sobre la foto original
  function ubicar(v, bn, foto, op) {
    if (v.enPx) { const e = foto.width / bn.w; v.mmPorPxFoto = v.enPx.mm / e; v.origenFoto = [(v.enPx.x0 + 0.5) * e, (v.enPx.y0 + 0.5) * e]; delete v.enPx; return; } // el lugar sale del dibujo mismo, no de la mancha
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity;
    for (let i = 0; i < bn.w * bn.h; i++) if (bn.m[i]) { const x = i % bn.w, y = (i / bn.w) | 0; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; }
    const escFoto = foto.width / bn.w;
    v.mmPorPxFoto = op.anchoMM / ((x1 - x0 + 1) * escFoto); v.origenFoto = [x0 * escFoto, y0 * escFoto];
  }
  async function procesar(foto, op) {
    const mej = op.mejorada ? { lienzo: op.mejorada, dpi: op.dpi } : await mejorar(foto, op.anchoMM);
    const bn = await blancoNegro(mej.lienzo, op);
    const v = await vectorizar(bn, op);
    ubicar(v, bn, foto, op);
    return { mejorada: mej.lienzo, dpi: mej.dpi, bn, vector: v, foto: op.umbral == null && esFoto(bn, v), dudoso: op.umbral == null && bn.dudoso >= 0.1 && bn.zonas.length >= 8, chica: Math.max(foto.width, foto.height) < 800 };
  }

  // Un solo lugar decide cómo se vectoriza cada clase de trabajo (celular y CRM). `limpia`: imagen ya redibujada por ChatGPT.
  // En una foto con muro, «logo» pasa solo a la forma que saca las letras del muro; el resultado dice en `modo` cuál usó.
  async function hacer(imagen, modo, op, limpia) {
    if (modo === "borde") return { ...(await procesarBorde(imagen, op)), modo };
    if (modo === "colores") return { ...(await procesarPiezas(imagen, op)), modo };
    // sin haber elegido el diseño, una foto entera mete la pared, los muebles y las plantas: se avisa y no se cotiza
    if (!limpia && !op.deFrente && (modo === "lineas" || modo === "letrero")) { const r = await procesar(imagen, op); if (problema(r, false) === "foto") return { ...r, modo }; }
    // una placa transparente se reconoce sola, aunque se haya elegido «logo»: sale el borde del cristal, la base y el grabado, cada uno aparte
    if (!limpia && op.deFrente && ["logo", "letrero", "lineas"].includes(modo)) { const p = await procesarPlaca(imagen, op); if (p) return { ...p, modo: "lineas" }; }
    if (!limpia && modo === "lineas") return { ...(await procesarTrazos(imagen, op)), modo };
    if (!limpia && modo === "tocar") return { ...(await procesarToques(imagen, op)), modo };
    if (!limpia && modo === "letrero") return { ...(await procesarLetrero(imagen, op)), modo };
    const r = await procesar(imagen, op);
    if (!limpia && op.deFrente && modo === "logo" && op.umbral == null && problema(r, op.deFrente)) { try { const l = await procesarLetrero(imagen, op); if (l.firme > 0.9 && l.vector.formas.length < (r.foto ? 400 : r.vector.formas.length)) return { ...l, modo: "letrero" }; } catch { /* no hay letras claras: queda el aviso de foto */ } }
    return { ...r, modo };
  }

  // Ubica el vector sobre OTRA versión de la imagen (la original del cliente), alineando el borde de la tinta.
  // Devuelve cuánto cambió la proporción alto/ancho (0 = igual): si no es casi cero, el diseño se deformó.
  async function ubicarSobre(foto, v, op) {
    const bn = await blancoNegro(foto, op);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < bn.w * bn.h; i++) if (bn.m[i]) { const x = i % bn.w, y = (i / bn.w) | 0; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
    if (x1 < x0) return 0;
    const esc = foto.width / bn.w;
    v.mmPorPxFoto = v.anchoMM / ((x1 - x0 + 1) * esc); v.origenFoto = [x0 * esc, y0 * esc];
    return (v.altoMM / v.anchoMM) / ((y1 - y0 + 1) / (x1 - x0 + 1)) - 1;
  }

  const PEDIDO_MODO = {
    logo: [],
    borde: ["- Interesa el contorno de la pieza completa: que se vea entera y separada del fondo blanco."],
    colores: ["- Son piezas separadas que van una encima de otra: pinta cada pieza con un color plano distinto y fuerte. Ninguna puede quedar blanca: si una es blanca, píntala de morado."],
    armado: ["- Es un producto armado: dibuja cada pieza que hay que cortar por separado, plana y de frente, una al lado de la otra sin tocarse (panel, base, soportes), con sus ranuras de encastre.", "- Piezas en negro liso; los huecos y ranuras, en blanco."],
    letrero: ["- Son letras y figuras en un muro: solo ellas, sin el muro, la luz de atrás ni el canto."],
    lineas: ["- Es un dibujo de líneas grabado: líneas negras finas y continuas sobre blanco, sin rellenar. Si hay varias figuras, una al lado de la otra sin tocarse."],
    tocar: ["- Es una pieza calada: píntala en negro liso, con todos sus huecos, ranuras y pestañas en blanco, sin el fondo."],
    esmerilado: ["- Es un diseño para vinilo esmerilado en vidrio: letras y figuras en negro, sin el vidrio ni los reflejos."],
  };
  // Lo que se le pide a ChatGPT: la observación del cliente manda; después, el oficio del taller.
  const indicaciones = (pedido, modo = "logo", reglas = []) => ["Trabaja como diseñador gráfico: vuelve a dibujar el diseño de esta imagen para vectorizarlo y cortarlo en láser. Devuélveme solo la imagen.",
    ...(pedido ? ["", `Lo que quiero de esta imagen: ${pedido}`, "Dibuja solo eso; todo lo demás de la imagen no va."] : []), "", "Reglas:",
    "- Mejora la calidad, no el diseño: mismas letras, formas, proporciones y separaciones.",
    "- Si es una foto, ponlo de frente, sin perspectiva, y deja solo la pieza o el logo: sin cinta, manos, mesa, pared, comida, plantas, sombras ni textos que no sean del diseño.",
    "- Líneas enteras y continuas: aros completos y redondos, rectas exactas, esquinas filosas y curvas suaves, aunque un brillo o una sombra las corte en la foto.",
    "- Un panel o reja calada va plano y rectangular, sin la curva ni la inclinación de la foto, con su patrón repetido igual en toda la pieza.",
    "- No cambies la tipografía por otra parecida ni inventes lo que no se ve.",
    "- Colores planos sobre fondo blanco liso, sin sombras, brillos, degradados ni texturas. Un metal va de un solo color.",
    "- No cortes nada en los bordes y no agregues marcos, textos ni adornos.",
    "- La mayor resolución posible.",
    ...PEDIDO_MODO[modo],
    ...reglas.map((r) => `- ${r}`),
].join("\n");
  // ¿Sirve para cortar? "foto" = trae fondo u objetos, "borde" = el contorno no se distingue, "" = sí.
  // `deFrente`: la persona ya marcó las 4 esquinas; una placa que llena el recuadro no es una foto sin limpiar.
  function problema(r, deFrente) {
    if (r.foto && !(deFrente && r.bn && !r.dudoso && r.bn.dudoso < 0.05)) return "foto";
    return r.dudoso ? "borde" : "";
  }

  // La observación también dice qué clase de trabajo es. null = no se nota: queda el que está elegido.
  function modoPedido(texto) {
    const t = texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (/esmeril/.test(t)) return "esmerilado";
    if (/\bcristal|\bplaca (de vidrio|transparente)|acrilico transparente|\btrofeo/.test(t)) return "lineas";
    if (/\b(solo|solamente|nomas|unicamente)\b[^.,;]*\b(borde|bordes|contorno|silueta)\b|\b(silueta|contorno exterior)\b|\bbordes? nomas\b/.test(t)) return "borde";
    if (/\b(base|encastre|ranura|soporte|armar|armado|joyero|portajoyas)\b/.test(t)) return "armado";
    if (/(por|en) (piezas?|partes?|capas?|color(es)?)\b|separad|\baparte\b|individual|independ|sobrep/.test(t)) return "colores";
    if (/lampara|lineas? finas?|grabad[oa] en (acrilico|vidrio)/.test(t)) return "lineas";
    if (/\b(pared|muro|fachada)\b/.test(t)) return "letrero";
    return null;
  }

  return { letras: "letras.json", nivelar, zonas, hacer, procesarPlaca, figuras, archivosPorPieza, abrir, marcaDelCliente, enderezar, frontal, mejorar, blancoNegro, vistaMascara, vectorizar, procesar, procesarPiezas, procesarBorde, procesarToques, procesarLetrero, procesarTrazos, elegir, ubicarSobre, svg, dxf, superponer, png300, indicaciones, modoPedido, problema };
})();
