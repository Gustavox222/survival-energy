// Survival Energy · gerador das texturas desenhadas do cenário 3D (cartazes, varal, grafites, janelas, pipas, cidade).
// Roda numa página servida por um servidor local, num Edge/Chrome sem interface, e devolve {__files} (PNG em base64)
// para o script que o chamou gravar em 3d/src/. Espera encontrar em /dl/: onca.svg, wordmark.svg, stills/SITE_*.jpg
// (campanha Survival Dez) e products/*.jpg (fotos da The Game Collective); em /fonts/: Anton, Archivo e Permanent Marker.
// Troque OUT pela pasta 3d/src/ do projeto antes de rodar. Depois: blender -b -P 3d/favela.py (veja 3d/LEIA-ME.md).
(async () => {
  const OUT = 'C:/Users/gutim/AppData/Local/Temp/claude/s/611738019878/scratchpad/gen/out/';
  const files = {};
  const save = (name, c, type = 'image/png', q) => { files[OUT + name] = c.toDataURL(type, q).split(',')[1]; };
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const load = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('img ' + src)); i.src = src; });
  // seeded random
  let seed = 1337; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const rr = (a, b) => a + (b - a) * rnd();

  for (const [fam, url] of [['Anton', '/fonts/anton-latin.woff2'], ['Archivo', '/fonts/archivo-latin.woff2'], ['Marker', '/fonts/permanent-marker.woff2']]) {
    const f = new FontFace(fam, `url(${url})`); await f.load(); document.fonts.add(f);
  }
  const onca = await load('/dl/onca.svg');
  const word = await load('/dl/wordmark.svg');
  // tint an image (white shapes) to a colour
  const tinted = (img, w, h, col) => { const c = mk(w, h), g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, w, h); return c; };

  // ---------- helpers ----------
  function noise(g, w, h, amt = 18, alpha = 0.10) {
    const id = g.getImageData(0, 0, w, h), d = id.data;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] === 0) continue; const n = (rnd() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(id, 0, 0);
  }
  function sampleFabric(img, crop) {
    // median of thin strips at the crop's left and right edges and the bottom strip
    const [x0, y0, x1, y1] = crop; const c = mk(img.naturalWidth, img.naturalHeight), g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const pts = [];
    const strip = (sx, sy, sw, sh) => { const d = g.getImageData(sx, sy, sw, sh).data; for (let i = 0; i < d.length; i += 4 * 7) pts.push([d[i], d[i + 1], d[i + 2]]); };
    const w = x1 - x0, h = y1 - y0;
    strip(x0 + 4, y0 + h * 0.15, Math.max(4, w * 0.05), h * 0.7);
    strip(x1 - w * 0.05 - 4, y0 + h * 0.15, Math.max(4, w * 0.05), h * 0.7);
    pts.sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
    const m = pts[Math.floor(pts.length / 2)];
    return `rgb(${m[0]},${m[1]},${m[2]})`;
  }
  // T-shirt silhouette path in a box (x,y,w,h)
  function teePath(g, x, y, w, h, back = false) {
    const P = (u, v) => [x + u * w, y + v * h];
    g.beginPath();
    const nl = back ? 0.075 : 0.12; // neckline depth
    g.moveTo(...P(0.37, 0.045));
    g.quadraticCurveTo(...P(0.5, nl * 1.9), ...P(0.63, 0.045));
    g.lineTo(...P(0.80, 0.085));
    g.lineTo(...P(0.985, 0.30));
    g.lineTo(...P(0.865, 0.395));
    g.lineTo(...P(0.775, 0.30));
    g.lineTo(...P(0.785, 0.985));
    g.quadraticCurveTo(...P(0.5, 1.0), ...P(0.215, 0.985));
    g.lineTo(...P(0.225, 0.30));
    g.lineTo(...P(0.135, 0.395));
    g.lineTo(...P(0.015, 0.30));
    g.lineTo(...P(0.20, 0.085));
    g.closePath();
  }
  function drawTee(g, x, y, w, h, img, crop, fabric, opt = {}) {
    // 1 base silhouette
    g.save(); teePath(g, x, y, w, h, opt.back); g.fillStyle = fabric; g.fill(); g.clip();
    // 2 print crop, feathered, in body rect
    const bx = x + w * 0.205, by = y + h * (opt.back ? 0.09 : 0.125), bw = w * 0.59;
    const [cx0, cy0, cx1, cy1] = crop; const cw = cx1 - cx0, ch = cy1 - cy0;
    const bh = bw * ch / cw;
    const tmp = mk(Math.round(bw), Math.round(bh)), tg = tmp.getContext('2d');
    tg.drawImage(img, cx0, cy0, cw, ch, 0, 0, tmp.width, tmp.height);
    if (opt.skin) { // knock out skin-toned pixels (arms) in the outer 32% of each side
      const id = tg.getImageData(0, 0, tmp.width, tmp.height), d = id.data, W = tmp.width;
      const fc = (fabric.match(/d+/g) || []).map(Number);
      for (let p = 0; p < d.length; p += 4) {
        const x = (p / 4) % W; const u = x / W; if (u > 0.32 && u < 0.68) continue;
        const r = d[p], g2 = d[p + 1], b = d[p + 2], mx = Math.max(r, g2, b), mn = Math.min(r, g2, b);
        const sat = mx ? (mx - mn) / mx : 0;
        const skinish = r > g2 && g2 >= b * 0.85 && r - b > 22 && sat > 0.14 && sat < 0.75 && mx > 28;
        const far = fc.length === 3 ? Math.abs(r - fc[0]) + Math.abs(g2 - fc[1]) + Math.abs(b - fc[2]) > 70 : true;
        if (skinish && far) d[p + 3] = 0;
      }
      tg.putImageData(id, 0, 0);
    }
    // feather: left/right/bottom/top edges
    tg.globalCompositeOperation = 'destination-in';
    const fx = tmp.width * 0.13, fy = tmp.height * 0.07;
    let gr = tg.createLinearGradient(0, 0, tmp.width, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(fx / tmp.width, '#000'); gr.addColorStop(1 - fx / tmp.width, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    tg.fillStyle = gr; tg.fillRect(0, 0, tmp.width, tmp.height);
    gr = tg.createLinearGradient(0, 0, 0, tmp.height);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(fy / tmp.height, '#000'); gr.addColorStop(1 - fy / tmp.height, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    tg.fillStyle = gr; tg.fillRect(0, 0, tmp.width, tmp.height);
    g.drawImage(tmp, bx, by, bw, Math.min(bh, h * 0.9));
    // 3 shading: folds and sleeve darkening
    g.globalCompositeOperation = 'multiply';
    let sh = g.createLinearGradient(x, 0, x + w, 0);
    sh.addColorStop(0, 'rgba(0,0,0,.30)'); sh.addColorStop(0.22, 'rgba(0,0,0,.05)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)'); sh.addColorStop(0.78, 'rgba(0,0,0,.05)'); sh.addColorStop(1, 'rgba(0,0,0,.30)');
    g.fillStyle = sh; g.fillRect(x, y, w, h);
    for (let i = 0; i < 5; i++) { // soft vertical folds
      const fx2 = x + w * rr(0.28, 0.72), fw = w * rr(0.02, 0.05);
      const fg = g.createLinearGradient(fx2 - fw, 0, fx2 + fw, 0);
      fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(0.5, 'rgba(0,0,0,.10)'); fg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = fg; g.fillRect(fx2 - fw, y + h * rr(0.3, 0.5), fw * 2, h * 0.6);
    }
    g.globalCompositeOperation = 'source-over';
    // collar rib + hems
    g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = w * 0.018;
    g.beginPath(); const P = (u, v) => [x + u * w, y + v * h];
    g.moveTo(...P(0.37, 0.05)); g.quadraticCurveTo(...P(0.5, (opt.back ? 0.075 : 0.12) * 1.9 + 0.01), ...P(0.63, 0.05)); g.stroke();
    g.lineWidth = w * 0.006; g.strokeStyle = 'rgba(0,0,0,.22)';
    g.beginPath(); g.moveTo(...P(0.22, 0.955)); g.lineTo(...P(0.78, 0.955)); g.stroke();
    g.beginPath(); g.moveTo(...P(0.045, 0.33)); g.lineTo(...P(0.15, 0.405)); g.stroke();
    g.beginPath(); g.moveTo(...P(0.955, 0.33)); g.lineTo(...P(0.85, 0.405)); g.stroke();
    g.restore();
    // outline (sticker-free, slight dark edge to read against walls)
    g.save(); teePath(g, x, y, w, h, opt.back); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; g.stroke(); g.restore();
  }
  // packshot cut-out: remove the flat light-grey background by flood fill from the borders
  async function cutout(src, maxW = 900) {
    const img = await load(src); const s = Math.min(1, maxW / img.naturalWidth);
    const c = mk(Math.round(img.naturalWidth * s), Math.round(img.naturalHeight * s)), g = c.getContext('2d');
    g.drawImage(img, 0, 0, c.width, c.height);
    const id = g.getImageData(0, 0, c.width, c.height), d = id.data, W = c.width, H = c.height;
    const seen = new Uint8Array(W * H); const st = [];
    const ref = [d[0], d[1], d[2]];
    const close = i => Math.abs(d[i] - ref[0]) + Math.abs(d[i + 1] - ref[1]) + Math.abs(d[i + 2] - ref[2]) < 40;
    for (let x = 0; x < W; x++) { st.push(x, (H - 1) * W + x); } for (let y = 0; y < H; y++) { st.push(y * W, y * W + W - 1); }
    while (st.length) { const p = st.pop(); if (seen[p]) continue; seen[p] = 1; const i = p * 4; if (!close(i)) continue; d[i + 3] = 0; const x = p % W, y = (p / W) | 0; if (x > 0) st.push(p - 1); if (x < W - 1) st.push(p + 1); if (y > 0) st.push(p - W); if (y < H - 1) st.push(p + W); }
    // soften the alpha edge 1px
    g.putImageData(id, 0, 0);
    // trim
    let minx = W, miny = H, maxx = 0, maxy = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 0) { if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; }
    const t = mk(maxx - minx + 1, maxy - miny + 1); t.getContext('2d').drawImage(c, minx, miny, t.width, t.height, 0, 0, t.width, t.height);
    return t;
  }
  const fit = (g, src, x, y, w, h, pad = 0.04) => { const s = Math.min((w * (1 - 2 * pad)) / src.width, (h * (1 - 2 * pad)) / src.height); const dw = src.width * s, dh = src.height * s; g.drawImage(src, x + (w - dw) / 2, y + h * pad, dw, dh); return { top: y + h * pad, dw, dh }; };

  // ================= 1. GARMENTS ATLAS (2048, 4x4 cells of 512) =================
  {
    const A = mk(2048, 2048), g = A.getContext('2d');
    const TEES = [
      ['tee-onca-degrade', 'SITE_33', [225, 440, 615, 1120], { fabric: '#ef6b63' }],
      ['tee-azul', 'SITE_12', [230, 420, 660, 1150], { skin: true, fabric: '#4d6dcf' }],
      ['tee-amarela', 'SITE_23', [170, 480, 550, 1080], { skin: true, fabric: '#efd45e' }],
      ['tee-onca-preta', 'SITE_10', [260, 430, 620, 990], { skin: true, fabric: '#2a2a2c' }],
      ['tee-mapa', 'SITE_9', [230, 490, 620, 1040], { skin: true, fabric: '#151515' }],
      ['tee-palhaco', 'SITE_22', [165, 460, 590, 1140], { skin: true, fabric: '#eeeeea' }],
      ['tee-55', 'SITE_24', [240, 440, 700, 1000], { skin: true, fabric: '#141414' }],
      ['tee-guadalupe', 'SITE_25', [175, 440, 595, 1110], { fabric: '#141414' }],
      ['tee-costas', 'SITE_26', [150, 480, 630, 1150], { skin: true, back: true, fabric: '#161616' }],
      ['tee-mapa-branca', 'SITE_15', [320, 420, 690, 800], { fabric: '#ededea' }],
      ['tee-foto', 'SITE_19', [280, 410, 680, 1100], { skin: true, fabric: '#141414' }],
    ];
    const cells = {};
    let k = 0;
    for (const [id, f, crop, opt] of TEES) {
      const img = await load(`/dl/stills/${f}.jpg`);
      const cx = (k % 4) * 512, cy = Math.floor(k / 4) * 512;
      const hex2rgb = h => { const n = parseInt(h.slice(1), 16); return `rgb(${n >> 16},${(n >> 8) & 255},${n & 255})`; };
      const fabric = (opt && opt.fabric) ? hex2rgb(opt.fabric) : sampleFabric(img, crop);
      drawTee(g, cx + 6, cy + 10, 500, 492, img, crop, fabric, opt || {});
      cells[id] = [k % 4, Math.floor(k / 4), fabric]; k++;
    }
    // packshots: regata front/back, shorts, socks
    const packs = [['regata-frente', '/dl/products/regata-survival-dupla-face-furada-0.jpg'], ['regata-costas', '/dl/products/regata-survival-dupla-face-furada-3.jpg'], ['shorts', '/dl/products/shorts-sarja-survival-logo-preta-0.jpg'], ['meias', '/dl/products/survival-spray-logo-pack-0.jpg']];
    for (const [id, src] of packs) {
      const t = await cutout(src, 1000);
      const cx = (k % 4) * 512, cy = Math.floor(k / 4) * 512;
      fit(g, t, cx, cy, 512, 512, 0.02);
      cells[id] = [k % 4, Math.floor(k / 4)]; k++;
    }
    save('garments.png', A);
    files[OUT + 'garments.json'] = btoa(JSON.stringify(cells));
  }

  // ================= 2. POSTERS ATLAS (2048: 4 posters 512x768 x2 rows + stickers row) =================
  {
    const A = mk(2048, 2048), g = A.getContext('2d');
    function torn(g, x, y, w, h, j = 6) {
      g.beginPath(); const step = 14;
      g.moveTo(x + rr(0, j), y + rr(0, j));
      for (let px = x; px <= x + w; px += step) g.lineTo(px, y + rr(0, j));
      for (let py = y; py <= y + h; py += step) g.lineTo(x + w - rr(0, j), py);
      for (let px = x + w; px >= x; px -= step) g.lineTo(px, y + h - rr(0, j));
      for (let py = y + h; py >= y; py -= step) g.lineTo(x + rr(0, j), py);
      g.closePath();
    }
    function paper(g, x, y, w, h) {
      g.save(); g.globalCompositeOperation = 'multiply';
      const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, 'rgba(255,240,210,.35)'); gr.addColorStop(1, 'rgba(230,215,190,.45)');
      g.fillStyle = gr; g.fillRect(x, y, w, h);
      for (let i = 0; i < 26; i++) { // creases
        g.strokeStyle = `rgba(0,0,0,${rr(0.04, 0.12)})`; g.lineWidth = rr(0.6, 2);
        g.beginPath(); const sx = x + rr(0, w), sy = y + rr(0, h); g.moveTo(sx, sy); g.lineTo(sx + rr(-w * 0.4, w * 0.4), sy + rr(-h * 0.2, h * 0.2)); g.stroke();
      }
      g.restore();
      g.save(); g.globalCompositeOperation = 'screen';
      for (let i = 0; i < 10; i++) { g.strokeStyle = `rgba(255,255,255,${rr(0.05, 0.15)})`; g.lineWidth = rr(1, 3); g.beginPath(); const sx = x + rr(0, w), sy = y + rr(0, h); g.moveTo(sx, sy); g.lineTo(sx + rr(-w * 0.3, w * 0.3), sy + rr(-h * 0.15, h * 0.15)); g.stroke(); }
      g.restore();
    }
    const photoPosters = ['SITE_33', 'SITE_12', 'SITE_22', 'SITE_25', 'SITE_23', 'SITE_9'];
    const cells = {};
    for (let i = 0; i < 8; i++) {
      const cx = (i % 4) * 512, cy = Math.floor(i / 4) * 768;
      g.save(); torn(g, cx + 8, cy + 8, 496, 752, 7); g.clip();
      if (i < 6) {
        const img = await load(`/dl/stills/${photoPosters[i]}.jpg`);
        // cover
        const s = Math.max(496 / img.naturalWidth, 752 / img.naturalHeight);
        const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
        g.filter = 'contrast(1.08) saturate(0.92)';
        g.drawImage(img, cx + 8 + (496 - dw) / 2, cy + 8 + (752 - dh) / 2, dw, dh);
        g.filter = 'none';
        // brand strip
        g.fillStyle = '#000'; g.fillRect(cx + 8, cy + 640, 496, 120);
        g.drawImage(tinted(word, 2538, 576, '#f2ff00'), cx + 40, cy + 660, 300, 68);
        g.fillStyle = '#fff'; g.font = '700 22px Archivo'; g.textAlign = 'right'; g.fillText('SURVIVAL DEZ', cx + 480, cy + 690); g.fillText('+55', cx + 480, cy + 722);
        g.textAlign = 'left';
        cells[photoPosters[i]] = [i % 4, Math.floor(i / 4)];
      } else if (i === 6) {
        g.fillStyle = '#f2ff00'; g.fillRect(cx, cy, 512, 768);
        g.drawImage(tinted(onca, 1918, 958, '#000'), cx + 40, cy + 70, 432, 216);
        g.fillStyle = '#000'; g.font = '120px Anton'; g.textAlign = 'center';
        g.fillText('A NOVA', cx + 256, cy + 430); g.fillText('ORDEM', cx + 256, cy + 550);
        g.font = '700 30px Archivo'; g.fillText('NA AMÉRICA LATINA', cx + 256, cy + 610);
        g.drawImage(tinted(word, 2538, 576, '#000'), cx + 130, cy + 650, 252, 57);
        g.textAlign = 'left'; cells['nova-ordem'] = [2, 1];
      } else {
        g.fillStyle = '#0b0b0b'; g.fillRect(cx, cy, 512, 768);
        g.fillStyle = '#f2ff00'; g.font = '300px Anton'; g.textAlign = 'center'; g.fillText('+55', cx + 256, cy + 330);
        g.drawImage(tinted(onca, 1918, 958, '#fff'), cx + 56, cy + 380, 400, 200);
        g.drawImage(tinted(word, 2538, 576, '#fff'), cx + 90, cy + 610, 332, 75);
        g.textAlign = 'left'; cells['mais-55'] = [3, 1];
      }
      paper(g, cx, cy, 512, 768);
      g.restore();
    }
    // stickers row (y 1536..2048): 8 stickers 256x256
    const stick = [
      ['#f2ff00', '#000', 'onca'], ['#000', '#f2ff00', 'word'], ['#fff', '#000', 'onca'], ['#e8343c', '#fff', 'word'],
      ['#000', '#fff', '+55'], ['#f2ff00', '#000', 'SV'], ['#1f4fd1', '#fff', 'onca'], ['#fff', '#000', 'word'],
    ];
    stick.forEach(([bg, fg, kind], i) => {
      const cx = i * 256, cy = 1536; const r = 110;
      g.save(); g.translate(cx + 128, cy + 128); g.rotate(rr(-0.2, 0.2));
      g.fillStyle = '#fff'; g.beginPath(); if (i % 2) g.roundRect(-118, -80, 236, 160, 14); else g.arc(0, 0, r + 8, 0, 7); g.fill();
      g.fillStyle = bg; g.beginPath(); if (i % 2) g.roundRect(-110, -72, 220, 144, 10); else g.arc(0, 0, r, 0, 7); g.fill();
      if (kind === 'onca') g.drawImage(tinted(onca, 1918, 958, fg), -95, -48, 190, 95);
      else if (kind === 'word') g.drawImage(tinted(word, 2538, 576, fg), -95, -22, 190, 43);
      else { g.fillStyle = fg; g.font = (kind === 'SV' ? '110px' : '96px') + ' Anton'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(kind, 0, 6); }
      g.restore();
    });
    save('posters.png', A);
    files[OUT + 'posters.json'] = btoa(JSON.stringify(cells));
  }

  // ================= 3. DECALS ATLAS (2048) =================
  {
    const A = mk(2048, 2048), g = A.getContext('2d');
    // (a) mural 0..1024 x 0..640: black painted panel, yellow onça, drips, wordmark
    {
      const x = 0, y = 0, w = 1024, h = 640;
      g.save();
      g.beginPath(); g.moveTo(x + 10, y + 14);
      for (let px = 10; px <= w - 10; px += 20) g.lineTo(x + px, y + 10 + rr(-4, 4));
      for (let py = 10; py <= h - 30; py += 20) g.lineTo(x + w - 10 + rr(-4, 4), y + py);
      for (let px = w - 10; px >= 10; px -= 12) g.lineTo(x + px, y + h - 30 + (rnd() < 0.15 ? rr(5, 28) : rr(-3, 3)));
      g.closePath(); g.fillStyle = '#0d0d0d'; g.fill();
      g.drawImage(tinted(onca, 1918, 958, '#f2ff00'), x + 70, y + 40, 880, 440);
      g.drawImage(tinted(word, 2538, 576, '#f2ff00'), x + 260, y + 492, 504, 114);
      // yellow drips
      g.fillStyle = '#f2ff00';
      for (let i = 0; i < 9; i++) { const dx = x + rr(180, 900), dy = y + rr(380, 470), dl = rr(20, 90); g.fillRect(dx, dy, rr(3, 6), dl); g.beginPath(); g.arc(dx + 2.5, dy + dl, 4, 0, 7); g.fill(); }
      g.restore();
    }
    // (b) throw-up SURVIVAL 1024..2048 x 0..384: yellow shadow, black outline, white fill
    {
      const x = 1024, y = 0;
      const W = tinted(word, 2538, 576, '#fff'), K = tinted(word, 2538, 576, '#000'), Y = tinted(word, 2538, 576, '#f2ff00');
      for (let a = 0; a < 6.28; a += 0.4) g.drawImage(K, x + 40 + Math.cos(a) * 12, y + 70 + Math.sin(a) * 12, 940, 213);
      g.drawImage(Y, x + 60, y + 92, 940, 213);
      for (let a = 0; a < 6.28; a += 0.4) g.drawImage(K, x + 40 + Math.cos(a) * 10, y + 70 + Math.sin(a) * 10, 940, 213);
      g.drawImage(W, x + 40, y + 70, 940, 213);
    }
    // (c) pixação tags (tall angular letters) 1024..2048 x 384..1024 : three rows 0..2
    function pixo(text, x, y, h, col, lw) {
      g.save(); g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'square'; g.lineJoin = 'miter';
      let cx = x;
      for (const ch of text) {
        const w = h * 0.34; const T = (u, v) => [cx + u * w, y + v * h];
        g.beginPath();
        const L = {
          S: [[1, 0.05], [0, 0.05], [0, 0.5], [1, 0.5], [1, 0.95], [0, 0.95]],
          U: [[0, 0], [0, 0.95], [1, 0.95], [1, 0]],
          R: [[0, 1], [0, 0], [1, 0], [1, 0.45], [0, 0.45], [1, 1]],
          V: [[0, 0], [0.5, 1], [1, 0]],
          I: [[0.5, 0], [0.5, 1]],
          A: [[0, 1], [0.5, 0], [1, 1], [0.8, 0.6], [0.2, 0.6]],
          L: [[0, 0], [0, 1], [1, 1]],
          N: [[0, 1], [0, 0], [1, 1], [1, 0]],
          O: [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]],
          D: [[0, 0], [0.7, 0], [1, 0.3], [1, 0.7], [0.7, 1], [0, 1], [0, 0]],
          E: [[1, 0], [0, 0], [0, 1], [1, 1], [0, 1], [0, 0.5], [0.8, 0.5]],
          M: [[0, 1], [0, 0], [0.5, 0.6], [1, 0], [1, 1]],
          '5': [[1, 0], [0, 0], [0, 0.45], [1, 0.45], [1, 1], [0, 1]],
          '+': [[0.5, 0.3], [0.5, 0.8], [0.5, 0.55], [0, 0.55], [1, 0.55]],
          ' ': [],
        }[ch] || [[0, 0], [1, 1]];
        L.forEach((p, i) => { const q = T(p[0], p[1] + (p[1] === 0 ? -0.06 : 0)); i ? g.lineTo(...q) : g.moveTo(...q); });
        g.stroke(); cx += w + h * 0.09;
      }
      g.restore();
    }
    pixo('SURVIVAL', 1060, 420, 160, '#0a0a0a', 13);
    pixo('NOVA ORDEM', 1040, 640, 150, '#0a0a0a', 12);
    pixo('+55 SV', 1060, 850, 150, '#141414', 12);
    // (d) painted lettering: A NOVA ORDEM NA AMÉRICA LATINA (yellow band) 0..1024 x 640..896
    {
      const x = 0, y = 660; g.fillStyle = '#f2ff00'; g.fillRect(x + 8, y, 1008, 200);
      g.fillStyle = '#000'; g.font = '86px Anton'; g.textAlign = 'center'; g.fillText('A NOVA ORDEM', x + 512, y + 96); g.font = '64px Anton'; g.fillText('NA AMÉRICA LATINA', x + 512, y + 178); g.textAlign = 'left';
    }
    // (e) sign board "SURVIVAL" + onça, white on black (used as emissive too) 0..1024 x 900..1156
    {
      const x = 0, y = 910; g.fillStyle = '#0a0a0a'; g.fillRect(x, y, 1024, 240);
      g.drawImage(tinted(onca, 1918, 958, '#f2ff00'), x + 30, y + 30, 360, 180);
      g.drawImage(tinted(word, 2538, 576, '#f2ff00'), x + 420, y + 64, 560, 127);
    }
    // (f) house numbers / misc small 0..1024 x 1180..1436 : "55" plaque, arrow "SOBE", "BECO"
    {
      const y = 1180;
      g.fillStyle = '#1d3f9e'; g.fillRect(10, y, 230, 150); g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(22, y + 12, 206, 126);
      g.fillStyle = '#fff'; g.font = '96px Anton'; g.textAlign = 'center'; g.fillText('55', 125, y + 112);
      g.fillStyle = '#0d0d0d'; g.font = '110px Marker'; g.fillText('SOBE', 420, y + 120);
      g.save(); g.translate(700, y + 70); g.strokeStyle = '#0d0d0d'; g.lineWidth = 18; g.beginPath(); g.moveTo(-60, 30); g.lineTo(60, 30); g.lineTo(60, -40); g.stroke(); g.beginPath(); g.moveTo(30, -20); g.lineTo(60, -60); g.lineTo(90, -20); g.stroke(); g.restore();
      g.fillStyle = '#f2ff00'; g.fillRect(800, y + 20, 214, 110); g.fillStyle = '#000'; g.font = '82px Anton'; g.fillText('BECO', 907, y + 108);
      g.textAlign = 'left';
    }
    // (g) marker tags 1024..2048 x 1040..1536
    g.save(); g.fillStyle = '#111'; g.font = '120px Marker';
    g.translate(1080, 1180); g.rotate(-0.08); g.fillText('Survival', 0, 0); g.restore();
    g.save(); g.fillStyle = '#e9e9e9'; g.font = '96px Marker'; g.translate(1100, 1330); g.rotate(0.05); g.fillText('nova ordem', 0, 0); g.restore();
    g.save(); g.fillStyle = '#f2ff00'; g.font = '110px Marker'; g.translate(1120, 1480); g.rotate(-0.04); g.fillText('+55 forever', 0, 0); g.restore();
    save('decals.png', A);
  }

  // ================= 4. WINDOWS / DOORS ATLAS (1024, 4x4 of 256) + emissive =================
  {
    const A = mk(1024, 1024), g = A.getContext('2d');
    const E = mk(1024, 1024), e = E.getContext('2d'); e.fillStyle = '#000'; e.fillRect(0, 0, 1024, 1024);
    const cell = (i, j) => [i * 256, j * 256];
    const glass = (x, y, w, h, lit) => {
      const gr = g.createLinearGradient(x, y, x + w * 0.6, y + h);
      gr.addColorStop(0, '#9cb7c9'); gr.addColorStop(0.45, '#4b5f6d'); gr.addColorStop(0.5, '#6f8796'); gr.addColorStop(1, '#2a343b');
      g.fillStyle = gr; g.fillRect(x, y, w, h);
    };
    const lit = (x, y, w, h, col = '#ffb45a', curtain = '#7a2b1e') => {
      const gr = e.createRadialGradient(x + w / 2, y + h * 0.4, 5, x + w / 2, y + h / 2, w * 0.8);
      gr.addColorStop(0, '#ffd9a0'); gr.addColorStop(1, col); e.fillStyle = gr; e.fillRect(x, y, w, h);
      if (curtain) { e.fillStyle = curtain; e.globalAlpha = 0.85; e.fillRect(x, y, w * 0.28, h); e.fillRect(x + w * 0.72, y, w * 0.28, h); e.globalAlpha = 1; }
    };
    // 0,0 aluminium sliding window
    { const [x, y] = cell(0, 0); g.fillStyle = '#b9bcbe'; g.fillRect(x + 16, y + 40, 224, 176); glass(x + 26, y + 50, 100, 156); glass(x + 130, y + 50, 100, 156); g.fillStyle = '#9da1a4'; g.fillRect(x + 124, y + 46, 8, 164); g.fillStyle = '#d8d8d6'; g.fillRect(x + 8, y + 214, 240, 14); }
    // 1,0 aluminium window with grate (grade)
    { const [x, y] = cell(1, 0); g.fillStyle = '#b9bcbe'; g.fillRect(x + 16, y + 40, 224, 176); glass(x + 26, y + 50, 204, 156); g.strokeStyle = '#1b1b1b'; g.lineWidth = 6; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(x + 30 + i * 25, y + 44); g.lineTo(x + 30 + i * 25, y + 212); g.stroke(); } g.beginPath(); g.moveTo(x + 20, y + 128); g.lineTo(x + 236, y + 128); g.stroke(); g.fillStyle = '#d8d8d6'; g.fillRect(x + 8, y + 214, 240, 14); }
    // 2,0 blue wooden shutters (closed)
    { const [x, y] = cell(2, 0); g.fillStyle = '#244d8f'; g.fillRect(x + 20, y + 36, 216, 184); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; for (let i = 0; i < 16; i++) { g.beginPath(); g.moveTo(x + 22, y + 46 + i * 11); g.lineTo(x + 234, y + 46 + i * 11); g.stroke(); } g.fillStyle = '#1a3566'; g.fillRect(x + 125, y + 36, 6, 184); g.fillStyle = '#d6d4cf'; g.fillRect(x + 10, y + 218, 236, 12); }
    // 3,0 basculante (small high window)
    { const [x, y] = cell(3, 0); g.fillStyle = '#a9adb0'; g.fillRect(x + 48, y + 70, 160, 110); for (let i = 0; i < 3; i++) { glass(x + 56, y + 78 + i * 33, 144, 28); } g.fillStyle = '#d6d4cf'; g.fillRect(x + 40, y + 178, 176, 10); }
    // 0,1 window with curtain (lit variant source)
    { const [x, y] = cell(0, 1); g.fillStyle = '#c9c4bb'; g.fillRect(x + 16, y + 40, 224, 176); g.fillStyle = '#3a2a22'; g.fillRect(x + 26, y + 50, 204, 156); g.fillStyle = '#8e3a2a'; g.fillRect(x + 26, y + 50, 60, 156); g.fillRect(x + 170, y + 50, 60, 156); g.fillStyle = '#d8d8d6'; g.fillRect(x + 8, y + 214, 240, 14); lit(x + 26, y + 50, 204, 156); }
    // 1,1 iron window black grid (vitrô)
    { const [x, y] = cell(1, 1); g.fillStyle = '#202020'; g.fillRect(x + 20, y + 40, 216, 176); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) glass(x + 28 + i * 52, y + 48 + j * 56, 46, 50); g.fillStyle = '#d8d8d6'; g.fillRect(x + 10, y + 214, 236, 14); lit(x + 28, y + 48, 206, 162, '#ffc06a', null); }
    // 2,1 green shutters half open
    { const [x, y] = cell(2, 1); g.fillStyle = '#2f3a33'; g.fillRect(x + 40, y + 36, 176, 184); g.fillStyle = '#2f7a4a'; g.fillRect(x + 12, y + 36, 60, 184); g.fillRect(x + 184, y + 36, 60, 184); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; for (let i = 0; i < 16; i++) { g.beginPath(); g.moveTo(x + 12, y + 46 + i * 11); g.lineTo(x + 72, y + 46 + i * 11); g.moveTo(x + 184, y + 46 + i * 11); g.lineTo(x + 244, y + 46 + i * 11); g.stroke(); } lit(x + 72, y + 40, 112, 176, '#ffae55', null); }
    // 3,1 glass block
    { const [x, y] = cell(3, 1); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const gr = g.createRadialGradient(x + 50 + i * 52, y + 50 + j * 52, 2, x + 50 + i * 52, y + 50 + j * 52, 30); gr.addColorStop(0, '#d9e6ea'); gr.addColorStop(1, '#7f959c'); g.fillStyle = gr; g.fillRect(x + 26 + i * 52, y + 26 + j * 52, 48, 48); } }
    // 0,2 metal gate (portão) grey with vertical slats
    { const [x, y] = cell(0, 2); g.fillStyle = '#5d6266'; g.fillRect(x + 8, y + 8, 240, 248); g.fillStyle = '#4a4e52'; for (let i = 0; i < 12; i++) g.fillRect(x + 14 + i * 20, y + 8, 10, 248); g.fillStyle = '#3c3f42'; g.fillRect(x + 8, y + 8, 240, 10); g.fillRect(x + 8, y + 120, 240, 8); g.fillStyle = 'rgba(120,60,20,.35)'; for (let i = 0; i < 30; i++) g.fillRect(x + rr(10, 240), y + rr(150, 250), rr(2, 8), rr(4, 20)); }
    // 1,2 roll-up steel door (closed)
    { const [x, y] = cell(1, 2); g.fillStyle = '#8d9296'; g.fillRect(x + 4, y + 4, 248, 252); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; for (let i = 0; i < 25; i++) { g.beginPath(); g.moveTo(x + 4, y + 8 + i * 10); g.lineTo(x + 252, y + 8 + i * 10); g.stroke(); } g.fillStyle = 'rgba(255,255,255,.12)'; for (let i = 0; i < 25; i++) g.fillRect(x + 4, y + 10 + i * 10, 248, 3); }
    // 2,2 wooden door
    { const [x, y] = cell(2, 2); g.fillStyle = '#6b3f22'; g.fillRect(x + 40, y + 6, 176, 250); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 4; g.strokeRect(x + 60, y + 26, 136, 90); g.strokeRect(x + 60, y + 136, 136, 100); g.fillStyle = '#c9a54a'; g.beginPath(); g.arc(x + 196, y + 140, 6, 0, 7); g.fill(); }
    // 3,2 painted metal door red
    { const [x, y] = cell(3, 2); g.fillStyle = '#a3262a'; g.fillRect(x + 40, y + 6, 176, 250); g.fillStyle = '#7f1c1f'; g.fillRect(x + 56, y + 22, 144, 60); g.fillStyle = '#2b2f33'; g.fillRect(x + 64, y + 30, 128, 44); g.strokeStyle = '#1b1b1b'; g.lineWidth = 4; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(x + 70 + i * 22, y + 30); g.lineTo(x + 70 + i * 22, y + 74); g.stroke(); } g.fillStyle = '#ddd'; g.beginPath(); g.arc(x + 196, y + 150, 6, 0, 7); g.fill(); }
    // 0,3 electric meter box (padrão de luz)
    { const [x, y] = cell(0, 3); g.fillStyle = '#c8c9c4'; g.fillRect(x + 70, y + 30, 116, 150); g.fillStyle = '#1e1e1e'; g.fillRect(x + 90, y + 60, 76, 50); g.fillStyle = '#e8e8e8'; g.fillRect(x + 98, y + 70, 60, 26); g.fillStyle = '#6b6b6b'; g.fillRect(x + 76, y + 130, 104, 40); }
    // 1,3 AC unit front grille
    { const [x, y] = cell(1, 3); g.fillStyle = '#e3e3df'; g.fillRect(x + 8, y + 50, 240, 156); g.fillStyle = '#b5b6b1'; g.beginPath(); g.arc(x + 160, y + 128, 64, 0, 7); g.fill(); g.strokeStyle = '#8a8b87'; g.lineWidth = 3; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(x + 96, y + 70 + i * 14); g.lineTo(x + 224, y + 70 + i * 14); g.stroke(); } }
    // 2,3 open shop interior (dark, shelves)
    { const [x, y] = cell(2, 3); const gr = g.createLinearGradient(x, y, x, y + 256); gr.addColorStop(0, '#2a2420'); gr.addColorStop(1, '#151210'); g.fillStyle = gr; g.fillRect(x, y, 256, 256); g.fillStyle = '#3d342c'; for (let i = 0; i < 3; i++) g.fillRect(x + 10, y + 70 + i * 60, 236, 8); const ecol = ['#f2ff00', '#e8343c', '#1f4fd1', '#ffffff', '#2fa84f']; for (let i = 0; i < 18; i++) { g.fillStyle = ecol[i % 5]; g.fillRect(x + 14 + (i % 6) * 38, y + 30 + Math.floor(i / 6) * 60, 26, 38); } e.fillStyle = '#5a3f20'; e.fillRect(x, y, 256, 256); e.fillStyle = '#ffd38a'; e.fillRect(x, y, 256, 18); }
    // 3,3 lit window (warm, blinds)
    { const [x, y] = cell(3, 3); g.fillStyle = '#c9c4bb'; g.fillRect(x + 16, y + 40, 224, 176); g.fillStyle = '#5b4a36'; g.fillRect(x + 26, y + 50, 204, 156); lit(x + 26, y + 50, 204, 156, '#ffb85e', null); e.fillStyle = 'rgba(0,0,0,.35)'; for (let i = 0; i < 12; i++) e.fillRect(x + 26, y + 54 + i * 13, 204, 4); }
    save('windows.png', A); save('windows_e.png', E);
  }

  // ================= 5. KITES (512, 4 cells) =================
  {
    const A = mk(512, 512), g = A.getContext('2d');
    const kc = [['#f2ff00', '#111'], ['#e8343c', '#fff'], ['#1f4fd1', '#f2ff00'], ['#2fa84f', '#fff']];
    kc.forEach(([a, b], i) => {
      const cx = (i % 2) * 256 + 128, cy = Math.floor(i / 2) * 256 + 120;
      g.beginPath(); g.moveTo(cx, cy - 100); g.lineTo(cx + 85, cy); g.lineTo(cx, cy + 110); g.lineTo(cx - 85, cy); g.closePath(); g.fillStyle = a; g.fill();
      g.beginPath(); g.moveTo(cx, cy - 100); g.lineTo(cx + 85, cy); g.lineTo(cx, cy); g.closePath(); g.fillStyle = b; g.fill();
      g.beginPath(); g.moveTo(cx - 85, cy); g.lineTo(cx, cy + 110); g.lineTo(cx, cy); g.closePath(); g.fillStyle = b; g.fill();
      g.strokeStyle = '#3b2b1a'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, cy - 100); g.lineTo(cx, cy + 110); g.moveTo(cx - 85, cy); g.quadraticCurveTo(cx, cy - 30, cx + 85, cy); g.stroke();
    });
    save('kites.png', A);
  }

  // ================= 6. CITY WINDOWS (256 tile) + emissive =================
  {
    const A = mk(256, 256), g = A.getContext('2d'), E = mk(256, 256), e = E.getContext('2d');
    g.fillStyle = '#5d6670'; g.fillRect(0, 0, 256, 256); e.fillStyle = '#000'; e.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      g.fillStyle = rnd() < 0.5 ? '#2b333b' : '#3a4550'; g.fillRect(x * 16 + 3, y * 16 + 4, 10, 9);
      if (rnd() < 0.18) { e.fillStyle = rnd() < 0.7 ? '#ffcf8a' : '#dfeaff'; e.fillRect(x * 16 + 3, y * 16 + 4, 10, 9); }
    }
    save('city.png', A); save('city_e.png', E);
  }

  // ================= 7. GLOW sprite =================
  {
    const A = mk(128, 128), g = A.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,230,180,1)'); gr.addColorStop(0.2, 'rgba(255,190,110,.55)'); gr.addColorStop(1, 'rgba(255,150,60,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); save('glow.png', A);
  }
  return { __files: files };
})()
