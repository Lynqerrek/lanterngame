import * as THREE from 'three';

export interface TextureBundle {
  floorColor: THREE.CanvasTexture;
  floorRoughness: THREE.CanvasTexture;
  floorBump: THREE.CanvasTexture;
  concreteColor: THREE.CanvasTexture;
  concreteRoughness: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  woodColor: THREE.CanvasTexture;
  woodRoughness: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  brassRoughness: THREE.CanvasTexture;
  brassBump: THREE.CanvasTexture;
  fabricColor: THREE.CanvasTexture;
  fabricBump: THREE.CanvasTexture;
  skinColor: THREE.CanvasTexture;
  skinRoughness: THREE.CanvasTexture;
  leatherColor: THREE.CanvasTexture;
  leatherRoughness: THREE.CanvasTexture;
  leatherBump: THREE.CanvasTexture;
  knurlBump: THREE.CanvasTexture;
  dialFace: THREE.CanvasTexture;
  cameraBack: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  softGlow: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = Math.min(maxAnisotropy, 16);
  texture.needsUpdate = true;
  return texture;
}

export function createTextureBundle(maxAnisotropy: number): TextureBundle {
  const disposables: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    disposables.push(t);
    return t;
  };

  // 1. Test grid floor (1 tile = 2m x 2m world space)
  const floorSize = 512;
  const fColor = document.createElement('canvas');
  fColor.width = floorSize;
  fColor.height = floorSize;
  const fc = fColor.getContext('2d')!;

  const fRough = document.createElement('canvas');
  fRough.width = floorSize;
  fRough.height = floorSize;
  const fr = fRough.getContext('2d')!;

  const fBump = document.createElement('canvas');
  fBump.width = floorSize;
  fBump.height = floorSize;
  const fb = fBump.getContext('2d')!;

  const randFloor = seededRandom(104729);
  fc.fillStyle = '#3b424c';
  fc.fillRect(0, 0, floorSize, floorSize);
  fr.fillStyle = '#c8c8c8';
  fr.fillRect(0, 0, floorSize, floorSize);
  fb.fillStyle = '#808080';
  fb.fillRect(0, 0, floorSize, floorSize);

  // Subtle checker tonal split between 1m quadrants for crisp motion reading
  fc.fillStyle = '#343b45';
  fc.fillRect(0, 0, floorSize / 2, floorSize / 2);
  fc.fillRect(floorSize / 2, floorSize / 2, floorSize / 2, floorSize / 2);
  fr.fillStyle = '#d4d4d4';
  fr.fillRect(0, 0, floorSize / 2, floorSize / 2);
  fr.fillRect(floorSize / 2, floorSize / 2, floorSize / 2, floorSize / 2);

  // Mineral aggregate speckle
  for (let i = 0; i < 6500; i++) {
    const x = randFloor() * floorSize;
    const y = randFloor() * floorSize;
    const r = 1 + randFloor() * 2.8;
    const light = randFloor() > 0.5;
    fc.fillStyle = light ? 'rgba(255,255,255,0.03)' : 'rgba(10,12,16,0.05)';
    fc.fillRect(x, y, r, r);

    const g = light ? 218 : 172;
    fr.fillStyle = `rgba(${g},${g},${g},0.16)`;
    fr.fillRect(x, y, r * 1.3, r * 1.3);

    const b = light ? 152 : 104;
    fb.fillStyle = `rgba(${b},${b},${b},0.22)`;
    fb.fillRect(x, y, r, r);
  }

  // Broad trowel mottling patches
  for (let i = 0; i < 36; i++) {
    const x = randFloor() * floorSize;
    const y = randFloor() * floorSize;
    const rad = 24 + randFloor() * 64;
    const grad = fr.createRadialGradient(x, y, 0, x, y, rad);
    const bright = randFloor() > 0.45 ? 160 : 230;
    grad.addColorStop(0, `rgba(${bright},${bright},${bright},0.14)`);
    grad.addColorStop(1, `rgba(${bright},${bright},${bright},0)`);
    fr.fillStyle = grad;
    fr.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Fine sub-grid lines (0.5m)
  fc.strokeStyle = 'rgba(180, 194, 212, 0.14)';
  fc.lineWidth = 2;
  fb.strokeStyle = 'rgba(65, 65, 65, 0.55)';
  fb.lineWidth = 2;
  for (let k = 1; k < 4; k++) {
    const p = (floorSize / 4) * k;
    fc.beginPath();
    fc.moveTo(p, 0);
    fc.lineTo(p, floorSize);
    fc.moveTo(0, p);
    fc.lineTo(floorSize, p);
    fc.stroke();

    fb.beginPath();
    fb.moveTo(p, 0);
    fb.lineTo(p, floorSize);
    fb.moveTo(0, p);
    fb.lineTo(floorSize, p);
    fb.stroke();
  }

  // Primary meter seam lines
  fc.strokeStyle = 'rgba(205, 216, 232, 0.28)';
  fc.lineWidth = 4;
  fc.strokeRect(2, 2, floorSize - 4, floorSize - 4);
  fc.beginPath();
  fc.moveTo(floorSize / 2, 0);
  fc.lineTo(floorSize / 2, floorSize);
  fc.moveTo(0, floorSize / 2);
  fc.lineTo(floorSize, floorSize / 2);
  fc.stroke();

  fr.strokeStyle = '#707070';
  fr.lineWidth = 4;
  fr.strokeRect(2, 2, floorSize - 4, floorSize - 4);

  fb.strokeStyle = '#3a3a3a';
  fb.lineWidth = 6;
  fb.strokeRect(3, 3, floorSize - 6, floorSize - 6);
  fb.beginPath();
  fb.moveTo(floorSize / 2, 0);
  fb.lineTo(floorSize / 2, floorSize);
  fb.moveTo(0, floorSize / 2);
  fb.lineTo(floorSize, floorSize / 2);
  fb.stroke();

  // Subtle corner calibration crosshairs
  fc.strokeStyle = 'rgba(235, 198, 134, 0.26)';
  fc.lineWidth = 2;
  const mark = 16;
  const cx = floorSize / 2;
  const cy = floorSize / 2;
  fc.beginPath();
  fc.moveTo(cx - mark, cy);
  fc.lineTo(cx + mark, cy);
  fc.moveTo(cx, cy - mark);
  fc.lineTo(cx, cy + mark);
  fc.stroke();

  // 2. Architectural poured concrete for blocks, pillars & walls
  const concSize = 256;
  const cColor = document.createElement('canvas');
  cColor.width = concSize;
  cColor.height = concSize;
  const cc = cColor.getContext('2d')!;

  const cRough = document.createElement('canvas');
  cRough.width = concSize;
  cRough.height = concSize;
  const cr = cRough.getContext('2d')!;

  const cBump = document.createElement('canvas');
  cBump.width = concSize;
  cBump.height = concSize;
  const cb = cBump.getContext('2d')!;

  const randConc = seededRandom(55109);
  cc.fillStyle = '#5c636d';
  cc.fillRect(0, 0, concSize, concSize);
  cr.fillStyle = '#d6d6d6';
  cr.fillRect(0, 0, concSize, concSize);
  cb.fillStyle = '#808080';
  cb.fillRect(0, 0, concSize, concSize);

  for (let i = 0; i < 3800; i++) {
    const x = randConc() * concSize;
    const y = randConc() * concSize;
    const s = 1 + randConc() * 2.5;
    const shade = randConc() > 0.5 ? 255 : 0;
    cc.fillStyle = `rgba(${shade},${shade},${shade},0.035)`;
    cc.fillRect(x, y, s, s);
    const rv = shade === 255 ? 235 : 175;
    cr.fillStyle = `rgba(${rv},${rv},${rv},0.18)`;
    cr.fillRect(x, y, s, s);
    const bv = shade === 255 ? 155 : 95;
    cb.fillStyle = `rgba(${bv},${bv},${bv},0.22)`;
    cb.fillRect(x, y, s, s);
  }

  // Formwork horizontal band + subtle tie holes
  cc.strokeStyle = 'rgba(20,24,30,0.22)';
  cc.lineWidth = 2;
  cc.beginPath();
  cc.moveTo(0, concSize / 2);
  cc.lineTo(concSize, concSize / 2);
  cc.stroke();
  cb.strokeStyle = '#505050';
  cb.lineWidth = 3;
  cb.beginPath();
  cb.moveTo(0, concSize / 2);
  cb.lineTo(concSize, concSize / 2);
  cb.stroke();

  const holes = [
    [48, 64],
    [208, 64],
    [48, 192],
    [208, 192],
  ];
  for (const [hx, hy] of holes) {
    cc.fillStyle = 'rgba(22,25,30,0.45)';
    cc.beginPath();
    cc.arc(hx, hy, 3.5, 0, Math.PI * 2);
    cc.fill();
    cb.fillStyle = '#303030';
    cb.beginPath();
    cb.arc(hx, hy, 4, 0, Math.PI * 2);
    cb.fill();
  }

  // Subtle calibration stripe near edges
  cc.strokeStyle = 'rgba(220,228,238,0.12)';
  cc.lineWidth = 2;
  cc.strokeRect(1, 1, concSize - 2, concSize - 2);

  // 3. Weathered wood planks for test crates
  const woodSize = 256;
  const wColor = document.createElement('canvas');
  wColor.width = woodSize;
  wColor.height = woodSize;
  const wc = wColor.getContext('2d')!;

  const wRough = document.createElement('canvas');
  wRough.width = woodSize;
  wRough.height = woodSize;
  const wr = wRough.getContext('2d')!;

  const wBump = document.createElement('canvas');
  wBump.width = woodSize;
  wBump.height = woodSize;
  const wb = wBump.getContext('2d')!;

  const randWood = seededRandom(88913);
  const plankCount = 4;
  const plankH = woodSize / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const tone = 112 + Math.floor((randWood() - 0.5) * 20);
    wc.fillStyle = `rgb(${tone + 18}, ${tone - 6}, ${tone - 32})`;
    wc.fillRect(0, y0, woodSize, plankH);

    wr.fillStyle = '#cccccc';
    wr.fillRect(0, y0, woodSize, plankH);

    wb.fillStyle = '#888888';
    wb.fillRect(0, y0, woodSize, plankH);

    for (let g = 0; g < 60; g++) {
      const gy = y0 + randWood() * plankH;
      const dark = randWood() > 0.45;
      wc.strokeStyle = dark ? 'rgba(42,24,12,0.18)' : 'rgba(220,185,140,0.09)';
      wc.lineWidth = 1 + randWood() * 2;
      wc.beginPath();
      wc.moveTo(0, gy);
      wc.bezierCurveTo(
        woodSize * 0.33,
        gy + (randWood() - 0.5) * 5,
        woodSize * 0.66,
        gy + (randWood() - 0.5) * 5,
        woodSize,
        gy
      );
      wc.stroke();

      wb.strokeStyle = dark ? 'rgba(75,75,75,0.28)' : 'rgba(155,155,155,0.18)';
      wb.lineWidth = 1.2;
      wb.beginPath();
      wb.moveTo(0, gy);
      wb.lineTo(woodSize, gy);
      wb.stroke();
    }

    // Plank seam
    wc.fillStyle = 'rgba(24,14,8,0.68)';
    wc.fillRect(0, y0, woodSize, 3);
    wb.fillStyle = '#252525';
    wb.fillRect(0, y0, woodSize, 4);
    wr.fillStyle = '#f0f0f0';
    wr.fillRect(0, y0, woodSize, 4);
  }

  // 4. Brushed brass micro-streaks for lantern housing
  const brassSize = 256;
  const bRough = document.createElement('canvas');
  bRough.width = brassSize;
  bRough.height = brassSize;
  const brCtx = bRough.getContext('2d')!;

  const bBump = document.createElement('canvas');
  bBump.width = brassSize;
  bBump.height = brassSize;
  const bbCtx = bBump.getContext('2d')!;

  const randBrass = seededRandom(31337);
  brCtx.fillStyle = '#5a5a5a';
  brCtx.fillRect(0, 0, brassSize, brassSize);
  bbCtx.fillStyle = '#808080';
  bbCtx.fillRect(0, 0, brassSize, brassSize);

  for (let y = 0; y < brassSize; y++) {
    const v = Math.floor(68 + (randBrass() - 0.5) * 48);
    brCtx.fillStyle = `rgb(${v},${v},${v})`;
    brCtx.fillRect(0, y, brassSize, 1);

    const bv = Math.floor(128 + (randBrass() - 0.5) * 32);
    bbCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bbCtx.fillRect(0, y, brassSize, 1);
  }
  // Subtle patina speckles
  for (let i = 0; i < 400; i++) {
    const x = randBrass() * brassSize;
    const y = randBrass() * brassSize;
    const rad = 1 + randBrass() * 4;
    brCtx.fillStyle = 'rgba(185,185,185,0.22)';
    brCtx.beginPath();
    brCtx.arc(x, y, rad, 0, Math.PI * 2);
    brCtx.fill();
  }

  // 5. Refined dark charcoal wool twill sleeve fabric (subtle diagonal weave)
  const fabSize = 256;
  const fabColor = document.createElement('canvas');
  fabColor.width = fabSize;
  fabColor.height = fabSize;
  const fabC = fabColor.getContext('2d')!;
  const fabBump = document.createElement('canvas');
  fabBump.width = fabSize;
  fabBump.height = fabSize;
  const fabB = fabBump.getContext('2d')!;

  const randFab = seededRandom(77319);
  fabC.fillStyle = '#252a33';
  fabC.fillRect(0, 0, fabSize, fabSize);
  fabB.fillStyle = '#808080';
  fabB.fillRect(0, 0, fabSize, fabSize);

  // Subtle fine diagonal twill ridges
  for (let i = -fabSize; i < fabSize * 2; i += 4) {
    fabC.strokeStyle = i % 8 === 0 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.05)';
    fabC.lineWidth = 1.5;
    fabC.beginPath();
    fabC.moveTo(i, 0);
    fabC.lineTo(i + fabSize, fabSize);
    fabC.stroke();

    fabB.strokeStyle = i % 8 === 0 ? 'rgba(170,170,170,0.22)' : 'rgba(95,95,95,0.22)';
    fabB.lineWidth = 1.5;
    fabB.beginPath();
    fabB.moveTo(i, 0);
    fabB.lineTo(i + fabSize, fabSize);
    fabB.stroke();
  }
  // Soft wool nap grain
  for (let i = 0; i < 2400; i++) {
    const x = randFab() * fabSize;
    const y = randFab() * fabSize;
    fabC.fillStyle = randFab() > 0.5 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.025)';
    fabC.fillRect(x, y, 2, 1);
  }

  // 5b. Organic warm skin micro-grain albedo & roughness maps
  const skSize = 256;
  const skColor = document.createElement('canvas');
  skColor.width = skSize;
  skColor.height = skSize;
  const skC = skColor.getContext('2d')!;
  const skRough = document.createElement('canvas');
  skRough.width = skSize;
  skRough.height = skSize;
  const skR = skRough.getContext('2d')!;

  const randSkin = seededRandom(42421);
  skC.fillStyle = '#c89272';
  skC.fillRect(0, 0, skSize, skSize);
  skR.fillStyle = '#b4b4b4'; // ~0.70 base matte skin roughness
  skR.fillRect(0, 0, skSize, skSize);

  // Broad soft subcutaneous warmth mottling
  for (let i = 0; i < 42; i++) {
    const x = randSkin() * skSize;
    const y = randSkin() * skSize;
    const r = 18 + randSkin() * 48;
    const grad = skC.createRadialGradient(x, y, 0, x, y, r);
    if (randSkin() > 0.45) {
      grad.addColorStop(0, 'rgba(182,102,78,0.09)');
      grad.addColorStop(1, 'rgba(182,102,78,0)');
    } else {
      grad.addColorStop(0, 'rgba(222,180,148,0.08)');
      grad.addColorStop(1, 'rgba(222,180,148,0)');
    }
    skC.fillStyle = grad;
    skC.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Fine pore/crease micro-variation
  for (let i = 0; i < 3200; i++) {
    const x = randSkin() * skSize;
    const y = randSkin() * skSize;
    const light = randSkin() > 0.5;
    skC.fillStyle = light ? 'rgba(255,228,206,0.03)' : 'rgba(92,48,34,0.035)';
    skC.fillRect(x, y, 2, 2);
    const rv = light ? 168 : 196;
    skR.fillStyle = `rgba(${rv},${rv},${rv},0.22)`;
    skR.fillRect(x, y, 2.5, 2.5);
  }

  // 6. Radial contact shadow texture
  const shSize = 128;
  const shCanvas = document.createElement('canvas');
  shCanvas.width = shSize;
  shCanvas.height = shSize;
  const shCtx = shCanvas.getContext('2d')!;
  const shGrad = shCtx.createRadialGradient(
    shSize / 2,
    shSize / 2,
    shSize * 0.08,
    shSize / 2,
    shSize / 2,
    shSize * 0.5
  );
  shGrad.addColorStop(0, 'rgba(0,0,0,0.68)');
  shGrad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  shGrad.addColorStop(1, 'rgba(0,0,0,0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, shSize, shSize);
  const contactShadow = track(new THREE.CanvasTexture(shCanvas));
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  // 7. Soft warm radial glow sprite (flame halo & dust motes)
  const glSize = 128;
  const glCanvas = document.createElement('canvas');
  glCanvas.width = glSize;
  glCanvas.height = glSize;
  const glCtx = glCanvas.getContext('2d')!;
  const glGrad = glCtx.createRadialGradient(
    glSize / 2,
    glSize / 2,
    0,
    glSize / 2,
    glSize / 2,
    glSize * 0.5
  );
  glGrad.addColorStop(0, 'rgba(255,244,210,1)');
  glGrad.addColorStop(0.28, 'rgba(255,178,76,0.58)');
  glGrad.addColorStop(0.65, 'rgba(255,120,24,0.16)');
  glGrad.addColorStop(1, 'rgba(255,96,12,0)');
  glCtx.fillStyle = glGrad;
  glCtx.fillRect(0, 0, glSize, glSize);
  const softGlow = track(new THREE.CanvasTexture(glCanvas));
  softGlow.colorSpace = THREE.SRGBColorSpace;

  // 8. Pebbled black leatherette wrap for the field camera chassis
  const lSize = 256;
  const lColor = document.createElement('canvas');
  lColor.width = lSize;
  lColor.height = lSize;
  const lc = lColor.getContext('2d')!;
  const lRough = document.createElement('canvas');
  lRough.width = lSize;
  lRough.height = lSize;
  const lr = lRough.getContext('2d')!;
  const lBump = document.createElement('canvas');
  lBump.width = lSize;
  lBump.height = lSize;
  const lb = lBump.getContext('2d')!;

  const randLeather = seededRandom(90210);
  lc.fillStyle = '#181a1e';
  lc.fillRect(0, 0, lSize, lSize);
  lr.fillStyle = '#a4a4a4';
  lr.fillRect(0, 0, lSize, lSize);
  lb.fillStyle = '#383838';
  lb.fillRect(0, 0, lSize, lSize);

  // Dense overlapping pebbled Morocco leather cells
  for (let i = 0; i < 4800; i++) {
    const x = randLeather() * lSize;
    const y = randLeather() * lSize;
    const r = 1.1 + randLeather() * 2.1;
    const tone = 24 + Math.floor(randLeather() * 20);
    lc.fillStyle = `rgb(${tone},${tone + 1},${tone + 3})`;
    lc.beginPath();
    lc.arc(x, y, r, 0, Math.PI * 2);
    lc.fill();

    const rv = 135 + Math.floor(randLeather() * 55);
    lr.fillStyle = `rgb(${rv},${rv},${rv})`;
    lr.beginPath();
    lr.arc(x, y, r * 0.95, 0, Math.PI * 2);
    lr.fill();

    const bv = 130 + Math.floor(randLeather() * 110);
    lb.fillStyle = `rgb(${bv},${bv},${bv})`;
    lb.beginPath();
    lb.arc(x, y, r * 0.86, 0, Math.PI * 2);
    lb.fill();
  }

  // 9. Fine precision machined vertical/diamond knurl bump map for focus/aperture rings
  const kSize = 256;
  const kBump = document.createElement('canvas');
  kBump.width = kSize;
  kBump.height = kSize;
  const kb = kBump.getContext('2d')!;
  kb.fillStyle = '#202020';
  kb.fillRect(0, 0, kSize, kSize);
  for (let x = 0; x < kSize; x += 4) {
    const g = kb.createLinearGradient(x, 0, x + 4, 0);
    g.addColorStop(0, '#181818');
    g.addColorStop(0.5, '#f0f0f0');
    g.addColorStop(1, '#181818');
    kb.fillStyle = g;
    kb.fillRect(x, 0, 4, kSize);
  }
  // Faint horizontal machining grooves across the ribs
  kb.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 0; y < kSize; y += 8) {
    kb.fillRect(0, y, kSize, 1.5);
  }

  // 10. Engraved top shutter speed dial face (classic vintage field camera markings)
  const dSize = 256;
  const dCanvas = document.createElement('canvas');
  dCanvas.width = dSize;
  dCanvas.height = dSize;
  const dc = dCanvas.getContext('2d')!;
  const dCx = dSize / 2;
  const dCy = dSize / 2;

  dc.fillStyle = '#1b1e23';
  dc.fillRect(0, 0, dSize, dSize);
  // Subtle concentric lathe sheen rings
  for (let r = 10; r < dSize * 0.5; r += 3) {
    dc.strokeStyle = r % 6 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.18)';
    dc.lineWidth = 1;
    dc.beginPath();
    dc.arc(dCx, dCy, r, 0, Math.PI * 2);
    dc.stroke();
  }
  // Outer tick ring
  const speeds = ['B', '1', '2', '4', '8', '15', '30', '60', '125', '250', '500', '1000', 'A'];
  dc.textAlign = 'center';
  dc.textBaseline = 'middle';
  dc.font = 'bold 20px "JetBrains Mono", monospace';
  speeds.forEach((label, idx) => {
    const angle = (idx / speeds.length) * Math.PI * 2 - Math.PI / 2;
    const tx = dCx + Math.cos(angle) * 86;
    const ty = dCy + Math.sin(angle) * 86;
    dc.save();
    dc.translate(tx, ty);
    dc.rotate(angle + Math.PI / 2);
    dc.fillStyle = label === 'A' ? '#e59a3a' : label === 'B' || label === '60' ? '#e05843' : '#e8eaed';
    dc.fillText(label, 0, 0);
    dc.restore();

    const ix = dCx + Math.cos(angle) * 108;
    const iy = dCy + Math.sin(angle) * 108;
    const ox = dCx + Math.cos(angle) * 119;
    const oy = dCy + Math.sin(angle) * 119;
    dc.strokeStyle = '#c9cdd4';
    dc.lineWidth = 2.5;
    dc.beginPath();
    dc.moveTo(ix, iy);
    dc.lineTo(ox, oy);
    dc.stroke();
  });
  // Brushed center cap screw
  dc.fillStyle = '#3c424c';
  dc.beginPath();
  dc.arc(dCx, dCy, 42, 0, Math.PI * 2);
  dc.fill();
  dc.strokeStyle = '#8d96a4';
  dc.lineWidth = 2;
  dc.stroke();
  dc.fillStyle = '#e59a3a';
  dc.beginPath();
  dc.arc(dCx, dCy, 8, 0, Math.PI * 2);
  dc.fill();

  // 11. Rear camera film-door memo card (vintage ISO 400 tab in black holder)
  const bSize = 256;
  const bCanvas = document.createElement('canvas');
  bCanvas.width = bSize;
  bCanvas.height = bSize;
  const bc = bCanvas.getContext('2d')!;
  bc.fillStyle = '#1e2126';
  bc.fillRect(0, 0, bSize, bSize);
  // Warm amber/cream film box tab
  bc.fillStyle = '#c79a44';
  bc.fillRect(18, 22, bSize - 36, bSize - 44);
  bc.fillStyle = '#1b1d20';
  bc.fillRect(18, 22, bSize - 36, 56);
  bc.fillStyle = '#f2ede1';
  bc.font = 'bold 28px "Plus Jakarta Sans", sans-serif';
  bc.textAlign = 'center';
  bc.textBaseline = 'middle';
  bc.fillText('FIELD 400', bSize / 2, 51);
  bc.fillStyle = '#1a1c1e';
  bc.font = 'bold 46px "JetBrains Mono", monospace';
  bc.fillText('ISO', bSize / 2, 128);
  bc.font = 'bold 54px "JetBrains Mono", monospace';
  bc.fillText('400', bSize / 2, 178);
  bc.strokeStyle = '#2d2412';
  bc.lineWidth = 4;
  bc.strokeRect(24, 28, bSize - 48, bSize - 56);

  return {
    floorColor: track(configureTexture(fColor, true, maxAnisotropy, 44, 44)),
    floorRoughness: track(configureTexture(fRough, false, maxAnisotropy, 44, 44)),
    floorBump: track(configureTexture(fBump, false, maxAnisotropy, 44, 44)),
    concreteColor: track(configureTexture(cColor, true, maxAnisotropy, 1, 1)),
    concreteRoughness: track(configureTexture(cRough, false, maxAnisotropy, 1, 1)),
    concreteBump: track(configureTexture(cBump, false, maxAnisotropy, 1, 1)),
    woodColor: track(configureTexture(wColor, true, maxAnisotropy, 1, 1)),
    woodRoughness: track(configureTexture(wRough, false, maxAnisotropy, 1, 1)),
    woodBump: track(configureTexture(wBump, false, maxAnisotropy, 1, 1)),
    brassRoughness: track(configureTexture(bRough, false, maxAnisotropy, 2, 1)),
    brassBump: track(configureTexture(bBump, false, maxAnisotropy, 2, 1)),
    fabricColor: track(configureTexture(fabColor, true, maxAnisotropy, 2, 2)),
    fabricBump: track(configureTexture(fabBump, false, maxAnisotropy, 2, 2)),
    skinColor: track(configureTexture(skColor, true, maxAnisotropy, 1, 1)),
    skinRoughness: track(configureTexture(skRough, false, maxAnisotropy, 1, 1)),
    leatherColor: track(configureTexture(lColor, true, maxAnisotropy, 2.5, 1.5)),
    leatherRoughness: track(configureTexture(lRough, false, maxAnisotropy, 2.5, 1.5)),
    leatherBump: track(configureTexture(lBump, false, maxAnisotropy, 2.5, 1.5)),
    knurlBump: track(configureTexture(kBump, false, maxAnisotropy, 6, 1)),
    dialFace: track(configureTexture(dCanvas, true, maxAnisotropy, 1, 1)),
    cameraBack: track(configureTexture(bCanvas, true, maxAnisotropy, 1, 1)),
    contactShadow,
    softGlow,
    dispose: () => {
      for (const tex of disposables) {
        tex.dispose();
      }
    },
  };
}
