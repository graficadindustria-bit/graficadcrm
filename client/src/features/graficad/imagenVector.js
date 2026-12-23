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
    if (p.length < 8) return null;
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
      if (x && largo(sub(x, viejo)) < 4 * (op.ventana || 6)) { A.l[1] = x; B.l[0] = x; }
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
  async function vectorizar(bn, op) {
    const crudos = contornos(bn, op.suave ?? 1);
    await espera();
    const minArea = Math.max(3, (bn.w * bn.h) * 1e-6);
    const lazos = crudos.filter((l) => Math.abs(areaPoli(l)) >= minArea);
    if (!lazos.length) throw new Error("No encontré formas en la imagen. Prueba otro umbral o invertir.");
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    if (op.marco) [x0, y0, x1, y1] = op.marco; // piezas del mismo diseño: misma escala y mismo origen
    else for (const l of lazos) for (const [x, y] of l) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
    const mm = op.anchoMM / (x1 - x0); // mm por píxel de trabajo
    op = { ...op, ventana: op.ventana || Math.max(4, Math.round(Math.max(bn.w, bn.h) * 0.0035)) };
    const formas = [];
    for (const l of lazos) {
      const segs = trazar(l, op); if (!segs) continue;
      // a mm, con origen arriba a la izquierda del diseño
      const aMM = (q) => [(q[0] - x0) * mm, (q[1] - y0) * mm];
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
      formas, anchoMM, altoMM, tintaMM2, cajaMM2: anchoMM * altoMM,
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
  // Acrílicos sobrepuestos: la pieza de abajo se corta entera, no con el hueco de lo que va encima.
  // Lo tapado se completa uniendo con suavidad los bordes que sí se ven; esa línea queda escondida debajo de la otra pieza.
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
      const s = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        if (!duda[i]) { s[i] = m[i]; continue; }
        const x = Math.min(W - 1.001, (i % w) / e), y = Math.min(H - 1.001, ((i / w) | 0) / e), a = x | 0, b = y | 0, fx = x - a, fy = y - b, j = b * W + a;
        s[i] = (u[j] * (1 - fx) + u[j + 1] * fx) * (1 - fy) + (u[j + W] * (1 - fx) + u[j + W + 1] * fx) * fy > 0.5 ? 1 : 0;
      }
      // fuera las islas inventadas y los huecos que solo eran letras de encima
      const F = componentes(s, w, h, 1), firme = new Float64Array(F.tam.length); for (let i = 0; i < n; i++) if (s[i] && !duda[i]) firme[F.lab[i]]++;
      for (let i = 0; i < n; i++) if (s[i] && firme[F.lab[i]] < Math.max(30, n * 0.0003)) s[i] = 0;
      const V = componentes(s, w, h, 0), visto = new Float64Array(V.tam.length); for (let i = 0; i < n; i++) if (!s[i] && !duda[i]) visto[V.lab[i]]++;
      for (let i = 0; i < n; i++) if (!s[i] && !V.toca[V.lab[i]] && visto[V.lab[i]] < n * 0.0004) s[i] = 1;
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
    for (const p of piezas) p.bn = { m: p.m, campo: gauss(Float32Array.from(p.m), w, h, 1), w, h, escala: src.width / w };
    const veces = {}; piezas.forEach((p) => { const q = nombreColor(p.color); veces[q] = (veces[q] || 0) + 1; p.nombre = (veces[q] > 1 ? `${q} ${veces[q]}` : q) + (p.encerrado ? " de adentro" : ""); });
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
  async function procesarPiezas(foto, op) {
    const mej = op.mejorada ? { lienzo: op.mejorada, dpi: op.dpi } : await mejorar(foto, op.anchoMM);
    const { piezas, w, h } = await separarColores(foto, { sobrepuestas: true, ...op });
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of piezas) for (let i = 0; i < w * h; i++) if (p.bn.m[i]) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
    const marco = [x0, y0, x1 + 1, y1 + 1], capas = [];
    for (const p of piezas) { try { capas.push({ nombre: p.nombre, color: p.color, encerrado: p.encerrado, completada: !!p.completada, vector: await vectorizar(p.bn, { ...op, marco }) }); } catch { /* quedó sin formas después de limpiar */ } await espera(); }
    if (!capas.length) throw new Error("No encontré colores distintos del fondo.");
    const e = foto.width / w, colocar = (v) => { v.mmPorPxFoto = op.anchoMM / ((marco[2] - marco[0]) * e); v.origenFoto = [x0 * e, y0 * e]; };
    capas.forEach((c) => colocar(c.vector));
    const vistas = capas.filter((c) => !c.encerrado);
    return { mejorada: mej.lienzo, dpi: mej.dpi, capas, vector: elegir(vistas.length ? vistas : capas, op.anchoMM), chica: Math.max(foto.width, foto.height) < 800 };
  }

  /* ---------- letras en un muro o en una foto ---------- */
  // Saca solo las letras y figuras, sin el muro. No usa un único umbral para toda la foto: cada figura toma el suyo,
  // el que deja su contorno sobre el cambio de luz más nítido (sirve con luz de atrás, sombras y muros disparejos).
  async function procesarLetrero(foto, op) {
    const mej = op.mejorada ? { lienzo: op.mejorada, dpi: op.dpi } : await mejorar(foto, op.anchoMM);
    const k = Math.min(3, 1600 / Math.max(foto.width, foto.height)), w = Math.round(foto.width * k), h = Math.round(foto.height * k), n = w * h, c = lienzo(w, h), g = ctx(c); g.imageSmoothingQuality = "high"; g.drawImage(foto, 0, 0, w, h);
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
    const Q = M.van.filter((_, i) => M.quedan[i]), firme = Q.reduce((a, o) => a + o.firme * o.per, 0) / Q.reduce((a, o) => a + o.per, 0);
    const bn = { m, campo: gauss(campo, w, h, 1), w, h, umbral: 128, invertida: claro, tenues: 0, colores: 0, dudoso: 1 - firme, zonas: [], escala: foto.width / w }, v = await vectorizar(bn, op); ubicar(v, bn, foto, op);
    return { mejorada: mej.lienzo, dpi: mej.dpi, bn, vector: v, foto: false, firme, claro, dudoso: firme < 0.8, chica: Math.max(foto.width, foto.height) < 800 };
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
    // quedan los trazos largos; fuera motas y ruido
    const F = componentes(m, w, h, 1), caja = F.tam.map(() => [w, h, 0, 0]), luz = new Float32Array(F.tam.length); for (let i = 0; i < n; i++) if (m[i]) { const q = caja[F.lab[i]], x = i % w, y = (i / w) | 0; if (x < q[0]) q[0] = x; if (y < q[1]) q[1] = y; if (x > q[2]) q[2] = x; if (y > q[3]) q[3] = y; if (T[i] > luz[F.lab[i]]) luz[F.lab[i]] = T[i]; }
    const vale = caja.map((q, j) => Math.max(q[2] - q[0], q[3] - q[1]) > Math.max(w, h) * 0.02 && luz[j] > piso * 2.2), H = componentes(m, w, h, 0);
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
  // modo "relleno": logo negro (K100, #111111) · modo "corte": líneas rojas 0,1 mm (convención de taller)
  function svg(v, modo = "relleno") {
    const W = f3(v.anchoMM), H = f3(v.altoMM);
    const cab = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">\n`;
    const hex = (c) => "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("");
    if (v.capas && modo === "relleno") return cab + v.capas.map((c) => `<g id="${c.nombre.replace(/ /g, "_")}"><path d="${c.vector.formas.map(dTrazado).join("")}" fill="${hex(c.color)}" fill-rule="evenodd"/></g>`).join("\n") + "\n</svg>\n";
    if (modo === "lineas") { const g = f3(Math.max(v.anchoMM, v.altoMM) / 500), t = (V, c) => `<path d="${V.formas.map(dTrazado).join("")}" fill="${c}" fill-opacity="${v.capas ? 0.35 : 0.1}" fill-rule="evenodd" stroke="#111111" stroke-width="${g}"/>`; return cab + (v.capas ? v.capas.map((c) => t(c.vector, hex(c.color))) : [t(v, "#111111")]).join("\n") + "\n</svg>\n"; }
    if (modo === "corte") return cab + v.formas.map((f) => `<path d="${dTrazado(f)}" fill="none" stroke="#FF0000" stroke-width="0.1"/>`).join("\n") + "\n</svg>\n";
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
      const P = (q) => [(q[0] / v.mmPorPxFoto + v.origenFoto[0]) * k * s, (q[1] / v.mmPorPxFoto + v.origenFoto[1]) * k * s];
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
    if (!limpia && modo === "lineas") return { ...(await procesarTrazos(imagen, op)), modo };
    if (!limpia && modo === "tocar") return { ...(await procesarToques(imagen, op)), modo };
    if (!limpia && modo === "letrero") return { ...(await procesarLetrero(imagen, op)), modo };
    const r = await procesar(imagen, op);
    if (!limpia && op.deFrente && modo === "logo" && op.umbral == null && problema(r, op.deFrente) === "foto") { try { const l = await procesarLetrero(imagen, op); if (l.firme > 0.9 && l.vector.formas.length < 400) return { ...l, modo: "letrero" }; } catch { /* no hay letras claras: queda el aviso de foto */ } }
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
    if (/\b(solo|solamente|nomas|unicamente)\b[^.,;]*\b(borde|bordes|contorno|silueta)\b|\b(silueta|contorno exterior)\b|\bbordes? nomas\b/.test(t)) return "borde";
    if (/\b(base|encastre|ranura|soporte|armar|armado|joyero|portajoyas)\b/.test(t)) return "armado";
    if (/(por|en) (piezas?|partes?|capas?|color(es)?)\b|separad|\baparte\b|individual|independ|sobrep/.test(t)) return "colores";
    if (/lampara|lineas? finas?|grabad[oa] en (acrilico|vidrio)/.test(t)) return "lineas";
    if (/\b(pared|muro|fachada)\b/.test(t)) return "letrero";
    return null;
  }

  return { hacer, figuras, archivosPorPieza, abrir, marcaDelCliente, enderezar, frontal, mejorar, blancoNegro, vistaMascara, vectorizar, procesar, procesarPiezas, procesarBorde, procesarToques, procesarLetrero, procesarTrazos, elegir, ubicarSobre, svg, dxf, superponer, png300, indicaciones, modoPedido, problema };
})();
