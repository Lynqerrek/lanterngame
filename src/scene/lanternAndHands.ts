import * as THREE from 'three';
import { TextureBundle } from './textures';
import { createFieldCamera } from './fieldCamera';

export interface ViewmodelState {
  time: number;
  delta: number;
  moveSpeed: number;
  maxWalkSpeed: number;
  isGrounded: boolean;
  isSprinting: boolean;
  isCrouching: boolean;
  bobPhase: number;
  lookVelX: number;
  lookVelY: number;
  landingKick: number;
  lanternOn: boolean;
  aspect: number;
  worldPitch: number;
  worldCamera: THREE.PerspectiveCamera;
  moveRight?: number;
  sprintMomentum?: number;
  landingSlow?: number;
  photoMode?: boolean;
}

export interface LanternAndHandsRig {
  root: THREE.Group;
  flameLocalPosition: THREE.Vector3;
  lanternIntensity: number;
  lanternColor: THREE.Color;
  raiseBlend: number;
  update: (state: ViewmodelState) => void;
  setLanternOn: (on: boolean) => void;
  triggerShutter: () => void;
  resetPhysics: () => void;
  dispose: () => void;
}

/**
 * Generates ONE smooth, continuous, variable-radius curved loft along a CatmullRomCurve3.
 * Used for every finger & thumb so there are ZERO robotic seams or stubby capsule joints!
 */
function buildContinuousCurvedFinger(
  curvePoints: THREE.Vector3[],
  baseRadius: number,
  tipRadius: number,
  knucklePositions: number[],
  radialSegs = 14,
  lengthSegs = 26
): { geometry: THREE.BufferGeometry; tipPoint: THREE.Vector3; tipTangent: THREE.Vector3; tipNormal: THREE.Vector3 } {
  const curve = new THREE.CatmullRomCurve3(curvePoints);
  const frames = curve.computeFrenetFrames(lengthSegs, false);

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const tmpColor = new THREE.Color();
  const pt = new THREE.Vector3();
  const radial = new THREE.Vector3();

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    curve.getPointAt(t, pt);
    const N = frames.normals[i];
    const B = frames.binormals[i];

    // Smooth taper from MCP knuckle to fingertip
    let r = THREE.MathUtils.lerp(baseRadius, tipRadius, Math.pow(t, 0.92));

    // Gentle rounded fingertip dome at the final 10%
    if (t > 0.9) {
      const domeU = (t - 0.9) / 0.1;
      r *= Math.sqrt(Math.max(0.002, 1 - domeU * domeU));
    }

    // Subtle organic swelling over PIP / DIP joints
    let knuckleBump = 0;
    for (const kp of knucklePositions) {
      const d = (t - kp) / 0.09;
      knuckleBump += Math.exp(-d * d);
    }
    r *= 1 + knuckleBump * 0.11;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);

      // Slightly oval cross-section (slightly wider side-to-side than front-to-back)
      radial.set(0, 0, 0).addScaledVector(N, ct * r * 0.94).addScaledVector(B, st * r * 1.06);
      positions.push(pt.x + radial.x, pt.y + radial.y, pt.z + radial.z);
      uvs.push(u, t);

      // Subtle vertex shading: warm flush on knuckles & fingertips, soft occlusion near palm base
      const baseAO = THREE.MathUtils.smoothstep(0.14 - t, 0, 0.14) * 0.14;
      const tipWarmth = THREE.MathUtils.smoothstep(t, 0.65, 0.95) * 0.07;
      const kWarmth = Math.min(1, knuckleBump) * 0.06;
      const shade = 1.0 - baseAO;
      tmpColor.setRGB(
        THREE.MathUtils.clamp(shade + kWarmth + tipWarmth, 0.55, 1.06),
        THREE.MathUtils.clamp(shade - (kWarmth + tipWarmth) * 0.32, 0.5, 1.0),
        THREE.MathUtils.clamp(shade - (kWarmth + tipWarmth) * 0.45, 0.46, 1.0)
      );
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return {
    geometry,
    tipPoint: curve.getPointAt(0.88),
    tipTangent: curve.getTangentAt(0.88),
    tipNormal: frames.normals[Math.floor(lengthSegs * 0.88)].clone(),
  };
}

/**
 * Generates ONE continuous, sculpted slender adult hand + wrist + forearm mesh
 * with arched metacarpal tendons, thenar muscle pad, and subtle vertex-color anatomical shading.
 */
function buildSeamlessPalmAndForearm(
  side: 'left' | 'right',
  pose: 'grip' | 'relaxed' | 'camera'
): THREE.BufferGeometry {
  const sign = side === 'left' ? -1 : 1;
  const thumbSide = -sign;

  const rings = 32;
  const segs = 28;

  interface Slice {
    z: number;
    yCenter: number;
    xCenter: number;
    rx: number;
    ry: number;
    arch: number;
    palmHollow: number;
  }

  const slices: Slice[] = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings; // 0 = knuckle arch, 1 = deep forearm

    let z: number;
    let yCenter: number;
    let xCenter: number;
    let rx: number;
    let ry: number;
    let arch: number;
    let palmHollow: number;

    if (t < 0.08) {
      const u = t / 0.08;
      const dome = Math.sin(u * Math.PI * 0.5);
      z = THREE.MathUtils.lerp(-0.022, -0.008, u);
      rx = 0.0355 * dome;
      ry = 0.0112 * dome;
      yCenter = 0.01;
      xCenter = 0;
      arch = 0.0038 * dome;
      palmHollow = 0;
    } else if (t < 0.39) {
      const u = (t - 0.08) / 0.31;
      z = THREE.MathUtils.lerp(-0.008, 0.056, u);
      const flare = Math.sin(u * Math.PI) * 0.0042;
      rx = THREE.MathUtils.lerp(0.0358, 0.0265, Math.pow(u, 1.38)) + flare * 0.65;
      ry = THREE.MathUtils.lerp(0.0118, 0.0175, u) + flare * 0.25;
      yCenter = pose === 'grip'
        ? THREE.MathUtils.lerp(0.01, 0.003, u)
        : pose === 'camera'
          ? THREE.MathUtils.lerp(0.004, 0.008, u)
          : THREE.MathUtils.lerp(0.005, 0.0, u);
      xCenter = pose === 'camera'
        ? THREE.MathUtils.lerp(0.0, 0.004, u)
        : -thumbSide * THREE.MathUtils.lerp(0.0, 0.0018, u);
      arch = pose === 'grip' ? 0.0052 * Math.sin(u * Math.PI) + 0.0022 : 0.0032 * (1 - u * 0.45);
      palmHollow = pose === 'grip' ? 0.0045 * (1 - u * 0.72) : pose === 'camera' ? 0.0038 * (1 - u * 0.65) : 0.0022 * (1 - u);
    } else if (t < 0.56) {
      const u = (t - 0.39) / 0.17;
      const smooth = u * u * (3 - 2 * u);
      z = THREE.MathUtils.lerp(0.056, 0.098, u);
      rx = THREE.MathUtils.lerp(0.0265, 0.0242, smooth); // slender anatomical wrist!
      ry = THREE.MathUtils.lerp(0.0175, 0.019, smooth);
      yCenter = pose === 'grip'
        ? THREE.MathUtils.lerp(0.003, -0.012, smooth)
        : pose === 'camera'
          ? THREE.MathUtils.lerp(0.008, 0.014, smooth)
          : THREE.MathUtils.lerp(0.0, -0.008, smooth);
      xCenter = pose === 'camera'
        ? THREE.MathUtils.lerp(0.004, 0.016, smooth)
        : -thumbSide * THREE.MathUtils.lerp(0.0018, 0.0055, smooth);
      arch = THREE.MathUtils.lerp(0.0022, 0.0, smooth);
      palmHollow = 0;
    } else {
      const u = (t - 0.56) / 0.44;
      z = THREE.MathUtils.lerp(0.098, 0.25, u);
      rx = THREE.MathUtils.lerp(0.0242, 0.034, u);
      ry = THREE.MathUtils.lerp(0.019, 0.0275, u);
      yCenter = pose === 'grip'
        ? THREE.MathUtils.lerp(-0.012, -0.068, u)
        : pose === 'camera'
          ? THREE.MathUtils.lerp(0.014, 0.056, u)
          : THREE.MathUtils.lerp(-0.008, -0.05, u);
      xCenter = pose === 'camera'
        ? THREE.MathUtils.lerp(0.016, 0.072, u)
        : -thumbSide * THREE.MathUtils.lerp(0.0055, 0.024, u);
      arch = 0;
      palmHollow = 0;
    }

    slices.push({ z, yCenter, xCenter, rx, ry, arch, palmHollow });
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const tmpColor = new THREE.Color();

  for (let i = 0; i <= rings; i++) {
    const s = slices[i];
    const v = i / rings;

    for (let j = 0; j <= segs; j++) {
      const u = j / segs;
      const theta = u * Math.PI * 2;
      const cx = Math.cos(theta);
      const sy = Math.sin(theta);

      const sqx = Math.sign(cx) * Math.pow(Math.abs(cx), 0.88);
      const sqy = Math.sign(sy) * Math.pow(Math.abs(sy), 0.92);

      let px = s.xCenter + sqx * s.rx;
      let py = s.yCenter + sqy * s.ry;

      // Crisp subtle extensor tendons along the back of the hand
      if (sy > 0 && v < 0.46) {
        const ridgeFade = Math.sin(Math.min(1, v / 0.46) * Math.PI);
        py += s.arch * (1 - sqx * sqx * 0.55) * sy;
        py += Math.cos(cx * Math.PI * 4.0) * 0.00145 * ridgeFade * sy;
      }

      // Concave hollow palm underside
      if (sy < 0 && s.palmHollow > 0) {
        py += s.palmHollow * (1 - sqx * sqx * 0.6) * Math.abs(sy);
      }

      // Smooth sculpted thenar muscle bulge (thumb base)
      if (v > 0.14 && v < 0.46 && cx * thumbSide > 0.18) {
        const bulgeT = Math.sin(((v - 0.14) / 0.32) * Math.PI);
        const sideT = (cx * thumbSide - 0.18) / 0.82;
        px += thumbSide * 0.0072 * bulgeT * sideT;
        py -= 0.0044 * bulgeT * sideT;
      }

      // Hypothenar fullness (outer edge of palm)
      if (v > 0.22 && v < 0.48 && -cx * thumbSide > 0.32) {
        const hT = Math.sin(((v - 0.22) / 0.26) * Math.PI);
        const sT = (-cx * thumbSide - 0.32) / 0.68;
        px -= thumbSide * 0.003 * hT * sT;
        py -= 0.002 * hT * sT;
      }

      // Subtle wrist bone (ulnar styloid bump on outer pinky side of wrist)
      if (v > 0.48 && v < 0.62 && -cx * thumbSide > 0.55 && sy > -0.2) {
        const bT = Math.sin(((v - 0.48) / 0.14) * Math.PI);
        px -= thumbSide * 0.0025 * bT;
        py += 0.0014 * bT;
      }

      positions.push(px, py, s.z);
      uvs.push(u, v);

      const knuckleWarmth = Math.exp(-Math.pow((v - 0.11) / 0.075, 2)) * Math.max(0, sy);
      const tendonShade = sy > 0 && v > 0.14 && v < 0.4 ? Math.max(0, -Math.cos(cx * Math.PI * 4.0)) * 0.065 : 0;
      const cuffAO = THREE.MathUtils.smoothstep(v, 0.56, 0.88) * 0.26;
      const underAO = Math.max(0, -sy) * 0.14;
      const shade = 1.0 - cuffAO - underAO - tendonShade;
      tmpColor.setRGB(
        THREE.MathUtils.clamp(shade + knuckleWarmth * 0.11, 0.5, 1.05),
        THREE.MathUtils.clamp(shade - knuckleWarmth * 0.04, 0.46, 1.0),
        THREE.MathUtils.clamp(shade - knuckleWarmth * 0.06, 0.44, 1.0)
      );
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }

  const stride = segs + 1;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * stride + j;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Tailored dark charcoal wool coat sleeve + crisp off-white linen inner shirt cuff.
 */
function buildSleeveGroup(
  side: 'left' | 'right',
  pose: 'grip' | 'relaxed' | 'camera',
  materials: {
    fabric: THREE.MeshStandardMaterial;
    shirt: THREE.MeshStandardMaterial;
    trim: THREE.MeshStandardMaterial;
    metal: THREE.MeshStandardMaterial;
  },
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.Group {
  const sign = side === 'left' ? -1 : 1;
  const thumbSide = -sign;

  const group = new THREE.Group();

  const start = pose === 'camera'
    ? new THREE.Vector3(0.03, 0.024, 0.132)
    : new THREE.Vector3(
        -thumbSide * 0.013,
        pose === 'grip' ? -0.028 : -0.022,
        0.135
      );
  const end = pose === 'camera'
    ? new THREE.Vector3(0.155, 0.125, 0.45)
    : new THREE.Vector3(
        -thumbSide * 0.068,
        pose === 'grip' ? -0.158 : -0.122,
        0.46
      );
  const dir = new THREE.Vector3().subVectors(end, start).normalize();

  const sleeveAxis = new THREE.Group();
  sleeveAxis.position.copy(start);
  sleeveAxis.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  group.add(sleeveAxis);

  // Inner cream linen shirt cuff peeking cleanly out
  const shirtProfile = [
    new THREE.Vector2(0.032, -0.013),
    new THREE.Vector2(0.0365, -0.014),
    new THREE.Vector2(0.038, -0.005),
    new THREE.Vector2(0.0395, 0.028),
  ];
  const shirtGeo = trackGeo(new THREE.LatheGeometry(shirtProfile, 24));
  shirtGeo.rotateX(Math.PI / 2);
  const shirtMesh = new THREE.Mesh(shirtGeo, materials.shirt);
  shirtMesh.scale.set(1.06, 0.88, 1.0);
  sleeveAxis.add(shirtMesh);

  // Outer tailored wool jacket sleeve
  const coatProfile = [
    new THREE.Vector2(0.037, 0.007),
    new THREE.Vector2(0.043, 0.005),
    new THREE.Vector2(0.0465, 0.017),
    new THREE.Vector2(0.0478, 0.05),
    new THREE.Vector2(0.045, 0.056),
    new THREE.Vector2(0.0488, 0.064),
    new THREE.Vector2(0.055, 0.165),
    new THREE.Vector2(0.065, 0.35),
  ];
  const sleeveGeo = trackGeo(new THREE.LatheGeometry(coatProfile, 24));
  sleeveGeo.rotateX(Math.PI / 2);
  const sleeveMesh = new THREE.Mesh(sleeveGeo, materials.fabric);
  sleeveMesh.scale.set(1.08, 0.9, 1.0);
  sleeveAxis.add(sleeveMesh);

  const liningGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.031, 0.024, 20));
  liningGeo.rotateX(Math.PI / 2);
  const lining = new THREE.Mesh(liningGeo, materials.trim);
  lining.position.set(0, 0, 0.012);
  lining.scale.set(1.04, 0.87, 1);
  sleeveAxis.add(lining);

  const btnGeo = trackGeo(new THREE.CylinderGeometry(0.0045, 0.0045, 0.003, 12));
  btnGeo.rotateZ(Math.PI / 2);
  const btn = new THREE.Mesh(btnGeo, materials.metal);
  btn.position.set(sign * 0.049, -0.005, 0.032);
  sleeveAxis.add(btn);

  return group;
}

function buildOrganicHand(
  side: 'left' | 'right',
  pose: 'grip' | 'relaxed' | 'camera',
  materials: {
    skinVertex: THREE.MeshStandardMaterial;
    nail: THREE.MeshStandardMaterial;
    fabric: THREE.MeshStandardMaterial;
    shirt: THREE.MeshStandardMaterial;
    trim: THREE.MeshStandardMaterial;
    metal: THREE.MeshStandardMaterial;
  },
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.Group {
  const sign = side === 'left' ? -1 : 1;
  const thumbSide = -sign;
  const root = new THREE.Group();

  // Seamless continuous palm + wrist + forearm
  root.add(new THREE.Mesh(trackGeo(buildSeamlessPalmAndForearm(side, pose)), materials.skinVertex));

  // Layered two-piece sleeve cuff
  root.add(buildSleeveGroup(side, pose, materials, trackGeo));

  const addNail = (tipPoint: THREE.Vector3, tipTangent: THREE.Vector3, r: number, dorsalHint: THREE.Vector3) => {
    const nailGeo = trackGeo(new THREE.SphereGeometry(r * 0.78, 10, 8));
    nailGeo.scale(0.86, 0.28, 1.18);
    const nail = new THREE.Mesh(nailGeo, materials.nail);
    nail.position.copy(tipPoint).addScaledVector(dorsalHint, r * 0.66);
    const m = new THREE.Matrix4().lookAt(
      nail.position,
      nail.position.clone().add(tipTangent),
      dorsalHint
    );
    nail.quaternion.setFromRotationMatrix(m);
    root.add(nail);
  };

  if (pose === 'grip') {
    // Grip bar runs horizontally along X centered at (0, -0.012, -0.002), radius = 0.0098
    const barY = -0.012;
    const barZ = -0.002;
    const fingerData = [
      { x: thumbSide * 0.0245, baseR: 0.0076, tipR: 0.0056, lenScale: 0.96, splay: thumbSide * 0.002 },
      { x: thumbSide * 0.0082, baseR: 0.0079, tipR: 0.0058, lenScale: 1.03, splay: 0 },
      { x: -thumbSide * 0.0085, baseR: 0.0075, tipR: 0.0055, lenScale: 0.99, splay: -thumbSide * 0.002 },
      { x: -thumbSide * 0.024, baseR: 0.0066, tipR: 0.0049, lenScale: 0.86, splay: -thumbSide * 0.004 },
    ];

    for (const f of fingerData) {
      const rWrap = 0.0175 * f.lenScale;
      const pts = [
        new THREE.Vector3(f.x, 0.011, -0.005), // rooted deep inside palm front
        new THREE.Vector3(f.x + f.splay * 0.5, 0.008, -0.016), // over knuckle crest
        new THREE.Vector3(f.x + f.splay, barY + 0.005, barZ - rWrap), // front face of wooden grip
        new THREE.Vector3(f.x + f.splay * 0.8, barY - rWrap * 0.92, barZ - 0.004), // wrapping snugly under grip
        new THREE.Vector3(f.x + f.splay * 0.5, barY - 0.013, barZ + 0.008), // fingertip cradling underside
      ];
      const built = buildContinuousCurvedFinger(pts, f.baseR, f.tipR, [0.32, 0.68], 12, 24);
      root.add(new THREE.Mesh(trackGeo(built.geometry), materials.skinVertex));
      addNail(built.tipPoint, built.tipTangent, f.tipR, new THREE.Vector3(0, -1, -0.35).normalize());
    }

    // Continuous smooth curved thumb wrapping firmly across the inner top-side of the wooden grip!
    const thumbPts = [
      new THREE.Vector3(thumbSide * 0.024, 0.0, 0.03), // deep inside fleshy thenar pad
      new THREE.Vector3(thumbSide * 0.039, -0.002, 0.014),
      new THREE.Vector3(thumbSide * 0.04, -0.007, -0.005),
      new THREE.Vector3(thumbSide * 0.028, -0.014, -0.016), // opposing index knuckle snugly!
    ];
    const thumbBuilt = buildContinuousCurvedFinger(thumbPts, 0.0094, 0.0068, [0.46], 12, 22);
    root.add(new THREE.Mesh(trackGeo(thumbBuilt.geometry), materials.skinVertex));
    addNail(thumbBuilt.tipPoint, thumbBuilt.tipTangent, 0.0068, new THREE.Vector3(thumbSide * 0.3, 0.85, -0.45).normalize());
  } else if (pose === 'camera') {
    // Exact anatomical coordinates converted from camera local space via:
    //   rightHandHolder at (0.088, -0.002, -0.014) rotated (0, 0, -PI/2)
    //   => cx = 0.088 + ly, cy = -0.002 - lx, cz = -0.014 + lz
    //   => lx = -0.002 - cy, ly = cx - 0.088, lz = cz + 0.014

    // 1. Index finger arches cleanly over top-right deck onto brass shutter button (0.054, 0.058, -0.009)
    const idxPts = [
      new THREE.Vector3(-0.028, -0.006, -0.004), // knuckle flush at right-top front corner
      new THREE.Vector3(-0.052, -0.010, -0.012), // rises over top bevel
      new THREE.Vector3(-0.062, -0.024, -0.004), // curves inward across top deck
      new THREE.Vector3(-0.060, -0.034, 0.005),  // fingertip resting squarely on shutter button!
    ];
    const idxBuilt = buildContinuousCurvedFinger(idxPts, 0.0076, 0.0054, [0.36, 0.68], 12, 22);
    root.add(new THREE.Mesh(trackGeo(idxBuilt.geometry), materials.skinVertex));
    addNail(idxBuilt.tipPoint, idxBuilt.tipTangent, 0.0054, new THREE.Vector3(-0.85, 0.35, -0.35).normalize());

    // 2. Middle, ring & pinky fingers wrapping tightly around the front rubber grip (cx~0.044..0.080, cz~-0.048)
    const gripFingers = [
      { lx: -0.014, baseR: 0.0076, tipR: 0.0055, sideZ: -0.026, frontZ: -0.036, tipY: -0.044, tipZ: -0.030 },
      { lx: 0.006, baseR: 0.0073, tipR: 0.0052, sideZ: -0.025, frontZ: -0.035, tipY: -0.043, tipZ: -0.028 },
      { lx: 0.022, baseR: 0.0065, tipR: 0.0047, sideZ: -0.022, frontZ: -0.030, tipY: -0.040, tipZ: -0.024 },
    ];
    for (const f of gripFingers) {
      const pts = [
        new THREE.Vector3(f.lx, -0.006, -0.006),
        new THREE.Vector3(f.lx, -0.008, f.sideZ),
        new THREE.Vector3(f.lx, -0.025, f.frontZ),
        new THREE.Vector3(f.lx, f.tipY, f.tipZ),
      ];
      const built = buildContinuousCurvedFinger(pts, f.baseR, f.tipR, [0.36, 0.7], 12, 22);
      root.add(new THREE.Mesh(trackGeo(built.geometry), materials.skinVertex));
      addNail(built.tipPoint, built.tipTangent, f.tipR, new THREE.Vector3(0.0, 0.35, -0.92).normalize());
    }

    // 3. Thumb resting flush on rear camera thumb pad (0.048..0.062, 0.018, 0.030..0.034)
    const thumbPts = [
      new THREE.Vector3(-0.014, -0.006, 0.042),
      new THREE.Vector3(-0.018, -0.010, 0.050),
      new THREE.Vector3(-0.020, -0.026, 0.048),
      new THREE.Vector3(-0.020, -0.040, 0.044),
    ];
    const thumbBuilt = buildContinuousCurvedFinger(thumbPts, 0.0091, 0.0065, [0.46], 12, 20);
    root.add(new THREE.Mesh(trackGeo(thumbBuilt.geometry), materials.skinVertex));
    addNail(thumbBuilt.tipPoint, thumbBuilt.tipTangent, 0.0065, new THREE.Vector3(-0.65, 0.25, 0.7).normalize());
  } else {
    // Graceful relaxed companion right hand with staggered organic curl
    const fingerData = [
      { x: thumbSide * 0.0245, baseR: 0.0076, tipR: 0.0055, curl: 0.72, splay: thumbSide * 0.006, len: 0.068 },
      { x: thumbSide * 0.0082, baseR: 0.0079, tipR: 0.0057, curl: 0.88, splay: thumbSide * 0.002, len: 0.074 },
      { x: -thumbSide * 0.0085, baseR: 0.0075, tipR: 0.0054, curl: 1.06, splay: -thumbSide * 0.003, len: 0.069 },
      { x: -thumbSide * 0.024, baseR: 0.0066, tipR: 0.0048, curl: 1.24, splay: -thumbSide * 0.007, len: 0.058 },
    ];

    for (const f of fingerData) {
      const L = f.len;
      const c = f.curl;
      const pts = [
        new THREE.Vector3(f.x, 0.007, -0.004),
        new THREE.Vector3(f.x + f.splay * 0.35, 0.005 - Math.sin(c * 0.25) * L * 0.2, -0.014 - L * 0.22),
        new THREE.Vector3(f.x + f.splay * 0.75, 0.002 - Math.sin(c * 0.65) * L * 0.52, -0.014 - Math.cos(c * 0.45) * L * 0.54),
        new THREE.Vector3(f.x + f.splay, -0.002 - Math.sin(c * 0.98) * L * 0.78, -0.012 - Math.cos(c * 0.85) * L * 0.78),
      ];
      const built = buildContinuousCurvedFinger(pts, f.baseR, f.tipR, [0.35, 0.7], 12, 22);
      root.add(new THREE.Mesh(trackGeo(built.geometry), materials.skinVertex));
      addNail(built.tipPoint, built.tipTangent, f.tipR, new THREE.Vector3(0, 0.9, -0.4).normalize());
    }

    // Relaxed smooth curved thumb
    const thumbPts = [
      new THREE.Vector3(thumbSide * 0.025, 0.0, 0.028),
      new THREE.Vector3(thumbSide * 0.041, -0.004, 0.008),
      new THREE.Vector3(thumbSide * 0.044, -0.012, -0.016),
      new THREE.Vector3(thumbSide * 0.039, -0.022, -0.035),
    ];
    const thumbBuilt = buildContinuousCurvedFinger(thumbPts, 0.0094, 0.0067, [0.48], 12, 20);
    root.add(new THREE.Mesh(trackGeo(thumbBuilt.geometry), materials.skinVertex));
    addNail(thumbBuilt.tipPoint, thumbBuilt.tipTangent, 0.0067, new THREE.Vector3(thumbSide * 0.7, 0.65, -0.25).normalize());
  }

  return root;
}

// Reusable scratch math objects (zero GC in loop)
const _gripWorldPos = new THREE.Vector3();
const _gripWorldVel = new THREE.Vector3();
const _gripWorldAccel = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _camQuatInv = new THREE.Quaternion();
const _prevCamQuat = new THREE.Quaternion();
const _deltaQuat = new THREE.Quaternion();
const _angAxis = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _flameParentQuatInv = new THREE.Quaternion();
const _localUp = new THREE.Vector3();
const _parentQuatInv = new THREE.Quaternion();
const _gravityCounterQuat = new THREE.Quaternion();
const _swingQuat = new THREE.Quaternion();
const _swingEuler = new THREE.Euler(0, 0, 0, 'ZXY');
const _xAxis = new THREE.Vector3(1, 0, 0);
const _vmFlameLocal = new THREE.Vector3();

export function createLanternAndHands(textures: TextureBundle, isSoftwareGl: boolean): LanternAndHandsRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materialsList: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materialsList.push(m);
    return m;
  };

  const root = new THREE.Group();

  // --- Shared PBR Materials ---
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcfa050,
      metalness: 0.92,
      roughness: 0.3,
      roughnessMap: textures.brassRoughness,
      bumpMap: textures.brassBump,
      bumpScale: 0.002,
      envMapIntensity: 1.25,
    })
  );

  const darkIronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x36312d,
      metalness: 0.85,
      roughness: 0.54,
      envMapIntensity: 0.9,
    })
  );

  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xfff0d4,
      metalness: 0.0,
      roughness: 0.07,
      ior: 1.5,
      transparent: true,
      opacity: isSoftwareGl ? 0.32 : 0.27,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
      envMapIntensity: 1.35,
    })
  );

  const flameOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff8a22,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const flameInnerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff6ce,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
    })
  );

  const glowSpriteMat = trackMat(
    new THREE.SpriteMaterial({
      map: textures.softGlow,
      color: 0xffaa44,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    })
  );

  // Calibrated natural warm skin — NOT blown-out flat peach!
  const skinVertexMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.skinColor,
      roughnessMap: textures.skinRoughness,
      color: 0xc89a7e,
      vertexColors: true,
      metalness: 0.0,
      roughness: 0.78,
      envMapIntensity: 0.24,
    })
  );

  const nailMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd0a78e,
      metalness: 0.0,
      roughness: 0.32,
      envMapIntensity: 0.35,
    })
  );

  const fabricMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.fabricColor,
      bumpMap: textures.fabricBump,
      bumpScale: 0.003,
      metalness: 0.0,
      roughness: 0.96,
      envMapIntensity: 0.25,
    })
  );

  const shirtMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbfb9ae,
      metalness: 0.0,
      roughness: 0.9,
      envMapIntensity: 0.2,
    })
  );

  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b2a1e,
      metalness: 0.08,
      roughness: 0.52,
    })
  );

  const wickMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a1512,
      metalness: 0.0,
      roughness: 0.96,
    })
  );

  const handMaterials = {
    skinVertex: skinVertexMat,
    nail: nailMat,
    fabric: fabricMat,
    shirt: shirtMat,
    trim: trimMat,
    metal: brassMat,
  };

  // --- LEFT HAND + SWIVEL-RING SUSPENDED LANTERN (ZERO HAND CLIPPING!) ---
  const leftAnchor = new THREE.Group();
  const baseLeftPos = new THREE.Vector3(-0.30, -0.005, -0.54);
  leftAnchor.position.copy(baseLeftPos);
  root.add(leftAnchor);

  const leftSway = new THREE.Group();
  leftAnchor.add(leftSway);

  // Three-quarter angle shows the slender fingers wrapping around the handle, wrist curve, and tendons!
  const leftHandHolder = new THREE.Group();
  leftHandHolder.rotation.set(0.16, -0.46, -0.14);
  leftSway.add(leftHandHolder);

  leftHandHolder.add(buildOrganicHand('left', 'grip', handMaterials, trackGeo));

  // Fixed wooden grip bar seated snugly inside the curled fingers
  const gripAnchor = new THREE.Group();
  gripAnchor.position.set(0, -0.012, -0.002);
  leftHandHolder.add(gripAnchor);

  const handleBarGeo = trackGeo(new THREE.CylinderGeometry(0.0062, 0.0062, 0.09, 12));
  handleBarGeo.rotateZ(Math.PI / 2);
  gripAnchor.add(new THREE.Mesh(handleBarGeo, darkIronMat));

  const gripWoodGeo = trackGeo(new THREE.CylinderGeometry(0.0098, 0.0098, 0.068, 16));
  gripWoodGeo.rotateZ(Math.PI / 2);
  gripAnchor.add(new THREE.Mesh(gripWoodGeo, trimMat));

  // Fixed curved iron yoke dropping cleanly below the grip bar to a central swivel ring!
  const SWIVEL_Y = -0.036;
  for (const s of [-1, 1]) {
    const yokeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.042, 0, 0),
      new THREE.Vector3(s * 0.038, -0.02, 0),
      new THREE.Vector3(s * 0.01, SWIVEL_Y + 0.004, 0),
      new THREE.Vector3(0, SWIVEL_Y + 0.003, 0),
    ]);
    gripAnchor.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(yokeCurve, 14, 0.0034, 8, false)), darkIronMat));
  }

  // Fixed swivel eye ring directly beneath the hand — visually anchors the hanging lantern!
  const eyeRingGeo = trackGeo(new THREE.TorusGeometry(0.0085, 0.0026, 8, 18));
  eyeRingGeo.rotateY(Math.PI / 2);
  const eyeRing = new THREE.Mesh(eyeRingGeo, brassMat);
  eyeRing.position.set(0, SWIVEL_Y - 0.003, 0);
  gripAnchor.add(eyeRing);

  // UPPER SWIVEL PIVOT (hangs strictly BELOW the hand at SWIVEL_Y -> mechanically impossible to clip or detach!)
  const bailPivot = new THREE.Group();
  bailPivot.position.set(0, SWIVEL_Y - 0.008, 0);
  gripAnchor.add(bailPivot);

  // Swivel top link hanging inside the brass eye ring
  const linkRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0085, 0.0026, 8, 18)), darkIronMat);
  linkRing.position.set(0, -0.006, 0);
  bailPivot.add(linkRing);

  // Curved lantern bail arch starting cleanly from the swivel link down to the side hinge lugs
  const LUG_Y = -0.112;
  for (const s of [-1, 1]) {
    const bailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.004, -0.014, 0),
      new THREE.Vector3(s * 0.056, -0.022, 0),
      new THREE.Vector3(s * 0.072, -0.068, 0),
      new THREE.Vector3(s * 0.06, LUG_Y, 0),
    ]);
    bailPivot.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(bailCurve, 20, 0.0035, 8, false)), darkIronMat));
  }

  // LOWER PIVOT (Heavy brass lantern body swinging inside the side lugs)
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, LUG_Y, 0);
  bailPivot.add(bodyPivot);

  // Slightly compact vertical offset so crown sits well clear beneath the bail & swivel!
  const lanternBody = new THREE.Group();
  lanternBody.position.set(0, -0.088, 0);
  bodyPivot.add(lanternBody);

  // 1. Oil reservoir base
  const baseProfile = [
    new THREE.Vector2(0.001, -0.11),
    new THREE.Vector2(0.066, -0.11),
    new THREE.Vector2(0.07, -0.101),
    new THREE.Vector2(0.065, -0.088),
    new THREE.Vector2(0.058, -0.071),
    new THREE.Vector2(0.047, -0.062),
    new THREE.Vector2(0.05, -0.056),
    new THREE.Vector2(0.041, -0.052),
    new THREE.Vector2(0.001, -0.052),
  ];
  lanternBody.add(new THREE.Mesh(trackGeo(new THREE.LatheGeometry(baseProfile, 28)), brassMat));

  const capGeo = trackGeo(new THREE.CylinderGeometry(0.0085, 0.0095, 0.011, 12));
  const fillerCap = new THREE.Mesh(capGeo, darkIronMat);
  fillerCap.position.set(0.04, -0.064, 0.031);
  fillerCap.rotation.z = -0.35;
  lanternBody.add(fillerCap);

  const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.0022, 0.0022, 0.034, 8));
  shaftGeo.rotateZ(Math.PI / 2);
  const shaft = new THREE.Mesh(shaftGeo, brassMat);
  shaft.position.set(0.056, -0.049, 0.002);
  lanternBody.add(shaft);

  const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.0105, 0.0105, 0.0038, 16));
  wheelGeo.rotateZ(Math.PI / 2);
  const thumbWheel = new THREE.Mesh(wheelGeo, darkIronMat);
  thumbWheel.position.set(0.073, -0.049, 0.002);
  lanternBody.add(thumbWheel);

  // 2. Burner & wick
  const burner = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.015, 0.025, 0.022, 16)), darkIronMat);
  burner.position.set(0, -0.043, 0);
  lanternBody.add(burner);

  const wick = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.011, 0.013, 0.003)), wickMat);
  wick.position.set(0, -0.029, 0);
  lanternBody.add(wick);

  // 3. Buoyant flame
  const flamePivot = new THREE.Group();
  flamePivot.position.set(0, -0.025, 0);
  lanternBody.add(flamePivot);

  const outerFlameGeo = trackGeo(new THREE.SphereGeometry(0.014, 14, 12));
  outerFlameGeo.scale(0.82, 2.2, 0.65);
  outerFlameGeo.translate(0, 0.024, 0);
  const outerFlame = new THREE.Mesh(outerFlameGeo, flameOuterMat);
  outerFlame.renderOrder = 2;
  flamePivot.add(outerFlame);

  const innerFlameGeo = trackGeo(new THREE.SphereGeometry(0.0085, 12, 10));
  innerFlameGeo.scale(0.75, 1.8, 0.6);
  innerFlameGeo.translate(0, 0.016, 0);
  const innerFlame = new THREE.Mesh(innerFlameGeo, flameInnerMat);
  innerFlame.renderOrder = 2;
  flamePivot.add(innerFlame);

  const glowSprite = new THREE.Sprite(glowSpriteMat);
  glowSprite.position.set(0, 0.016, 0);
  glowSprite.scale.set(0.2, 0.2, 1);
  glowSprite.renderOrder = 4;
  flamePivot.add(glowSprite);

  // 4. Glass chimney globe
  const glassProfile = [
    new THREE.Vector2(0.039, -0.05),
    new THREE.Vector2(0.047, -0.034),
    new THREE.Vector2(0.057, -0.011),
    new THREE.Vector2(0.058, 0.016),
    new THREE.Vector2(0.05, 0.043),
    new THREE.Vector2(0.038, 0.06),
  ];
  const glassGlobe = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(glassProfile, 26)), glassMat);
  glassGlobe.renderOrder = 3;
  lanternBody.add(glassGlobe);

  // 5. Four arched protective cage struts + two wire guard rings
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const strutCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cos * 0.054, -0.056, sin * 0.054),
      new THREE.Vector3(cos * 0.07, -0.008, sin * 0.07),
      new THREE.Vector3(cos * 0.069, 0.031, sin * 0.069),
      new THREE.Vector3(cos * 0.051, 0.066, sin * 0.051),
    ]);
    lanternBody.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(strutCurve, 14, 0.0031, 6, false)), darkIronMat));
  }

  const ringLowerGeo = trackGeo(new THREE.TorusGeometry(0.0695, 0.0024, 6, 28));
  ringLowerGeo.rotateX(Math.PI / 2);
  const ringLower = new THREE.Mesh(ringLowerGeo, brassMat);
  ringLower.position.y = -0.008;
  lanternBody.add(ringLower);

  const ringUpperGeo = trackGeo(new THREE.TorusGeometry(0.0655, 0.0024, 6, 28));
  ringUpperGeo.rotateX(Math.PI / 2);
  const ringUpper = new THREE.Mesh(ringUpperGeo, brassMat);
  ringUpper.position.y = 0.033;
  lanternBody.add(ringUpper);

  // 6. Vented upper bell chimney hood & heat cap
  const hoodProfile = [
    new THREE.Vector2(0.001, 0.056),
    new THREE.Vector2(0.047, 0.056),
    new THREE.Vector2(0.06, 0.064),
    new THREE.Vector2(0.043, 0.074),
    new THREE.Vector2(0.036, 0.092),
    new THREE.Vector2(0.049, 0.1),
    new THREE.Vector2(0.046, 0.107),
    new THREE.Vector2(0.023, 0.114),
    new THREE.Vector2(0.001, 0.114),
  ];
  lanternBody.add(new THREE.Mesh(trackGeo(new THREE.LatheGeometry(hoodProfile, 26)), brassMat));

  const lugGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.015, 12));
  lugGeo.rotateZ(Math.PI / 2);
  for (const s of [-1, 1]) {
    const lug = new THREE.Mesh(lugGeo, darkIronMat);
    lug.position.set(s * 0.056, 0.088, 0);
    lanternBody.add(lug);
  }

  // Local warm lantern light for the viewmodel overlay (low intensity so hands stay warmly modeled, never blown out!)
  const vmLanternLight = new THREE.PointLight(0xffaa4d, 1.55, 2.4, 1.7);
  vmLanternLight.position.set(0.0, 0.01, -0.02);
  lanternBody.add(vmLanternLight);

  // --- RIGHT HAND + HIGHLY DETAILED FIELD CAMERA (Static prop with passive wrist strap) ---
  const rightAnchor = new THREE.Group();
  const baseRightPos = new THREE.Vector3(0.24, -0.17, -0.44);
  rightAnchor.position.copy(baseRightPos);
  root.add(rightAnchor);

  const rightSway = new THREE.Group();
  rightAnchor.add(rightSway);

  // Level, forward-facing carry angle: lens points nearly straight ahead with a slight outward rest
  // angle (~-3.4° yaw) so the camera doesn't veer left across the screen, while keeping the top deck and rear readable.
  const rightCameraGroup = new THREE.Group();
  rightCameraGroup.rotation.set(0.14, -0.06, -0.03);
  rightSway.add(rightCameraGroup);

  const fieldCamera = createFieldCamera(textures, isSoftwareGl);
  rightCameraGroup.add(fieldCamera.group);

  // Right hand sits flush on camera's +X right face (0.072..0.075), knuckles aligned with front edge (-0.022)
  const rightHandHolder = new THREE.Group();
  rightHandHolder.position.set(0.088, -0.002, -0.014);
  rightHandHolder.rotation.set(0.0, 0.0, -Math.PI * 0.5);
  rightCameraGroup.add(rightHandHolder);

  rightHandHolder.add(buildOrganicHand('right', 'camera', handMaterials, trackGeo));

  // --- Dual-Pivot Physical Pendulum + Spring-Driven Arm State ---
  let lanternOn = true;
  let flamePower = 1;
  let hasHistory = false;
  const prevGripWorldPos = new THREE.Vector3();
  const prevGripWorldVel = new THREE.Vector3();

  // Upper swivel pivot (Bail wire swinging from brass eye ring)
  let bailX = 0;
  let bailZ = 0;
  let bailVelX = 0;
  let bailVelZ = 0;

  // Lower lug pivot (Heavy brass oil reservoir lagging independently behind the bail)
  let bodyX = 0;
  let bodyZ = 0;
  let bodyYaw = 0;
  let bodyVelX = 0;
  let bodyVelZ = 0;
  let bodyVelYaw = 0;

  // Second-order springs for buttery, non-rigid arm lag & look sway
  let swayPosX = 0;
  let swayPosY = 0;
  let swayVelX = 0;
  let swayVelY = 0;

  let swayRotX = 0;
  let swayRotY = 0;
  let swayRotVelX = 0;
  let swayRotVelY = 0;

  let strafeTilt = 0;
  let strafeTiltVel = 0;
  let crouchBlend = 0;
  let sprintBlend = 0;
  let airborneBlend = 0;
  let landingSpring = 0;
  let landingSpringVel = 0;
  let jumpFloat = 0;
  let jumpFloatVel = 0;
  let flameLeanX = 0;
  let flameLeanZ = 0;
  let smoothedSpeed = 0;
  let prevVertVel = 0;
  let raiseBlend = 0;
  let recoilSpring = 0;
  let recoilSpringVel = 0;
  const smoothGripVel = new THREE.Vector3();
  const smoothGripAccel = new THREE.Vector3();

  // Tuned right in the sweet spot: weighty & fluid with controlled settle (not stiff, not floppy)
  const GRAVITY = 10.2;
  const BAIL_LENGTH = 0.145;
  const BODY_LENGTH = 0.112;
  const BAIL_DAMP_LIN = 1.75;
  const BAIL_DAMP_QUAD = 0.85;
  const BODY_DAMP_LIN = 1.25;
  const BODY_DAMP_QUAD = 0.65;
  const YAW_STIFFNESS = 10.0;
  const YAW_DAMPING = 2.3;

  const flameLocalPosition = new THREE.Vector3(-0.30, -0.22, -0.54);
  const lanternColor = new THREE.Color(0xffad52);

  const resetPhysics = () => {
    hasHistory = false;
    bailX = bailZ = bailVelX = bailVelZ = 0;
    bodyX = bodyZ = bodyYaw = bodyVelX = bodyVelZ = bodyVelYaw = 0;
    swayPosX = swayPosY = swayVelX = swayVelY = 0;
    swayRotX = swayRotY = swayRotVelX = swayRotVelY = 0;
    strafeTilt = strafeTiltVel = landingSpring = landingSpringVel = 0;
    jumpFloat = jumpFloatVel = 0;
    flameLeanX = flameLeanZ = 0;
    raiseBlend = 0;
    recoilSpring = recoilSpringVel = 0;
    smoothGripVel.set(0, 0, 0);
    smoothGripAccel.set(0, 0, 0);
    bailPivot.quaternion.identity();
    bodyPivot.rotation.set(0, 0, 0);
    rightCameraGroup.rotation.set(0.14, -0.06, -0.03);
    rig.raiseBlend = 0;
    fieldCamera.resetPhysics();
  };

  const triggerShutter = () => {
    recoilSpringVel += 1.65;
    fieldCamera.triggerShutter();
  };

  const rig: LanternAndHandsRig = {
    root,
    flameLocalPosition,
    lanternIntensity: 18.5,
    lanternColor,
    raiseBlend: 0,
    resetPhysics,
    triggerShutter,
    setLanternOn: (on: boolean) => {
      lanternOn = on;
    },
    update: (state: ViewmodelState) => {
      const dt = Math.min(state.delta, 0.05);
      if (dt <= 0.0001) return;

      const spread = THREE.MathUtils.clamp((state.aspect - 0.85) / 0.75, 0.58, 1.0);
      leftAnchor.position.x = baseLeftPos.x * spread;
      rightAnchor.position.x = baseRightPos.x * spread;

      flamePower = THREE.MathUtils.damp(flamePower, lanternOn ? 1 : 0, 10, dt);

      // Refresh world camera first so we read true world motion & angular velocity
      // Use the clean world camera position (NOT bailPivot) so viewmodel tug/bob never feeds back into acceleration!
      root.updateMatrixWorld(true);
      state.worldCamera.updateMatrixWorld(true);
      _gripWorldPos.copy(state.worldCamera.position);

      let localAx = 0;
      let localAy = 0;
      let localAz = 0;
      let localVx = 0;
      let localVy = 0;
      let camYawRate = 0;
      let camPitchRate = 0;

      if (!hasHistory) {
        prevGripWorldPos.copy(_gripWorldPos);
        prevGripWorldVel.set(0, 0, 0);
        smoothGripVel.set(0, 0, 0);
        smoothGripAccel.set(0, 0, 0);
        _prevCamQuat.copy(state.worldCamera.quaternion);
        hasHistory = true;
      } else {
        // Low-pass filter velocity & acceleration so frame dt jitter and WASD taps feel weighty, never shaky!
        _gripWorldVel.subVectors(_gripWorldPos, prevGripWorldPos).divideScalar(dt);
        smoothGripVel.x = THREE.MathUtils.damp(smoothGripVel.x, _gripWorldVel.x, 12, dt);
        smoothGripVel.y = THREE.MathUtils.damp(smoothGripVel.y, _gripWorldVel.y, 12, dt);
        smoothGripVel.z = THREE.MathUtils.damp(smoothGripVel.z, _gripWorldVel.z, 12, dt);

        _gripWorldAccel.subVectors(smoothGripVel, prevGripWorldVel).divideScalar(dt);
        const rawAccelMag = _gripWorldAccel.length();
        if (rawAccelMag > 18) _gripWorldAccel.multiplyScalar(18 / rawAccelMag);

        smoothGripAccel.x = THREE.MathUtils.damp(smoothGripAccel.x, _gripWorldAccel.x, 9, dt);
        smoothGripAccel.y = THREE.MathUtils.damp(smoothGripAccel.y, _gripWorldAccel.y, 9, dt);
        smoothGripAccel.z = THREE.MathUtils.damp(smoothGripAccel.z, _gripWorldAccel.z, 9, dt);

        prevGripWorldPos.copy(_gripWorldPos);
        prevGripWorldVel.copy(smoothGripVel);

        _camRight.set(1, 0, 0).applyQuaternion(state.worldCamera.quaternion);
        _camRight.y = 0;
        if (_camRight.lengthSq() > 1e-5) _camRight.normalize();
        else _camRight.set(1, 0, 0);

        _camFwd.set(0, 0, -1).applyQuaternion(state.worldCamera.quaternion);
        _camFwd.y = 0;
        if (_camFwd.lengthSq() > 1e-5) _camFwd.normalize();
        else _camFwd.set(0, 0, -1);

        _camUp.copy(_worldUp);

        localAx = smoothGripAccel.dot(_camRight);
        localAy = smoothGripAccel.dot(_camUp);
        localAz = smoothGripAccel.dot(_camFwd);
        localVx = smoothGripVel.dot(_camRight);
        localVy = smoothGripVel.dot(_camUp);

        _camQuatInv.copy(_prevCamQuat).invert();
        _deltaQuat.multiplyQuaternions(state.worldCamera.quaternion, _camQuatInv);
        _prevCamQuat.copy(state.worldCamera.quaternion);

        if (_deltaQuat.w < 0) {
          _deltaQuat.x = -_deltaQuat.x;
          _deltaQuat.y = -_deltaQuat.y;
          _deltaQuat.z = -_deltaQuat.z;
          _deltaQuat.w = -_deltaQuat.w;
        }
        const sinHalf = Math.hypot(_deltaQuat.x, _deltaQuat.y, _deltaQuat.z);
        if (sinHalf > 1e-6) {
          const angle = 2 * Math.atan2(sinHalf, _deltaQuat.w);
          _angAxis.set(_deltaQuat.x / sinHalf, _deltaQuat.y / sinHalf, _deltaQuat.z / sinHalf);
          const omegaMag = Math.min(20, angle / dt);
          camYawRate = _angAxis.dot(_worldUp) * omegaMag;
          camPitchRate = _angAxis.dot(_camRight) * omegaMag;
        }
      }

      // --- Spring-driven Arm Sway, Banking, Jump Float & Landing Cushion ---
      const targetSwayX = THREE.MathUtils.clamp(-state.lookVelX * 0.042 - camYawRate * 0.012, -0.095, 0.095);
      const targetSwayY = THREE.MathUtils.clamp(-state.lookVelY * 0.032 + camPitchRate * 0.009, -0.072, 0.072);
      const targetRotX = THREE.MathUtils.clamp(state.lookVelY * 0.065, -0.18, 0.18);
      const targetRotY = THREE.MathUtils.clamp(state.lookVelX * 0.085, -0.22, 0.22);

      // Soft under-damped springs give silky lag + subtle organic settle overshoot!
      swayVelX += (52 * (targetSwayX - swayPosX) - 9.2 * swayVelX) * dt;
      swayVelY += (52 * (targetSwayY - swayPosY) - 9.2 * swayVelY) * dt;
      swayPosX = THREE.MathUtils.clamp(swayPosX + swayVelX * dt, -0.12, 0.12);
      swayPosY = THREE.MathUtils.clamp(swayPosY + swayVelY * dt, -0.09, 0.09);

      swayRotVelX += (48 * (targetRotX - swayRotX) - 8.6 * swayRotVelX) * dt;
      swayRotVelY += (48 * (targetRotY - swayRotY) - 8.6 * swayRotVelY) * dt;
      swayRotX = THREE.MathUtils.clamp(swayRotX + swayRotVelX * dt, -0.24, 0.24);
      swayRotY = THREE.MathUtils.clamp(swayRotY + swayRotVelY * dt, -0.28, 0.28);

      // Strafe bank roll on arms & wrists
      const targetStrafeTilt = THREE.MathUtils.clamp(-localVx * 0.022 - camYawRate * 0.03, -0.16, 0.16);
      strafeTiltVel += (38 * (targetStrafeTilt - strafeTilt) - 7.8 * strafeTiltVel) * dt;
      strafeTilt = THREE.MathUtils.clamp(strafeTilt + strafeTiltVel * dt, -0.22, 0.22);

      // Airborne float feel (hands dip down slightly on jump takeoff, drift gently upward on descent!)
      const dVertVel = (localVy - prevVertVel) / dt;
      prevVertVel = localVy;
      const targetFloat = state.isGrounded ? 0 : THREE.MathUtils.clamp(-localVy * 0.011, -0.06, 0.065);
      jumpFloatVel += (36 * (targetFloat - jumpFloat) - 6.8 * jumpFloatVel - THREE.MathUtils.clamp(dVertVel * 0.004, -0.1, 0.1)) * dt;
      jumpFloat = THREE.MathUtils.clamp(jumpFloat + jumpFloatVel * dt, -0.08, 0.08);

      if (state.landingKick > 0) {
        landingSpringVel += state.landingKick * 1.15;
        bailVelX += state.landingKick * 3.8;
        bodyVelX += state.landingKick * 4.6;
        bodyVelZ += (Math.random() - 0.5) * state.landingKick * 2.8;
        bodyVelYaw += (Math.random() - 0.5) * state.landingKick * 3.2;
      }
      landingSpringVel += (-62 * landingSpring - 8.2 * landingSpringVel) * dt;
      landingSpring = THREE.MathUtils.clamp(landingSpring + landingSpringVel * dt, -0.04, 0.095);

      crouchBlend = THREE.MathUtils.damp(crouchBlend, state.isCrouching ? 1 : 0, 5.5, dt);
      const sprintTarget = state.isSprinting && state.moveSpeed > 0.5 ? (state.sprintMomentum ?? 1) : 0;
      sprintBlend = THREE.MathUtils.damp(sprintBlend, sprintTarget, 5.5, dt);
      airborneBlend = THREE.MathUtils.damp(airborneBlend, state.isGrounded ? 0 : 1, 7, dt);
      smoothedSpeed = THREE.MathUtils.damp(smoothedSpeed, state.moveSpeed, 7, dt);

      raiseBlend = THREE.MathUtils.damp(raiseBlend, state.photoMode ? 1 : 0, state.photoMode ? 11.5 : 10.0, dt);
      rig.raiseBlend = raiseBlend;
      const raiseEase = raiseBlend * raiseBlend * (3 - 2 * raiseBlend);

      recoilSpringVel += (-95 * recoilSpring - 11.5 * recoilSpringVel) * dt;
      recoilSpring = THREE.MathUtils.clamp(recoilSpring + recoilSpringVel * dt, -0.02, 0.08);

      const moveRightInput = state.moveRight ?? 0;
      const speedRatio = THREE.MathUtils.clamp(smoothedSpeed / Math.max(0.1, state.maxWalkSpeed), 0, 1.55);
      const strideGain = THREE.MathUtils.lerp(1.0, 0.26, airborneBlend) * THREE.MathUtils.lerp(1.0, 0.55, crouchBlend);

      // Update wrist-strap pendulum sway & shutter release mechanics
      fieldCamera.update({
        time: state.time,
        delta: dt,
        moveSpeed: smoothedSpeed,
        bobPhase: state.bobPhase,
        lookVelX: state.lookVelX,
        lookVelY: state.lookVelY,
        landingKick: state.landingKick,
      });

      // Grounded breathing + weighted figure-8 stride!
      const t = state.time;
      const breathSpeed = 1.45 + sprintBlend * 0.65;
      const breathAmp = 0.0072 * (1 + sprintBlend * 0.55);
      const breathY = Math.sin(t * breathSpeed) * breathAmp;
      const breathX = Math.cos(t * breathSpeed * 0.53) * breathAmp * 0.55;
      const bobX = Math.cos(state.bobPhase) * 0.022 * speedRatio * strideGain;
      const bobY = Math.abs(Math.sin(state.bobPhase)) * 0.03 * speedRatio * strideGain;
      const bobZ = Math.sin(state.bobPhase) * 0.026 * speedRatio * strideGain;

      // *** Weight coupling: the swinging brass lantern visibly TUGS the left hand & wrist! ***
      const lanternTugX = (bailZ + bodyZ * 0.5) * 0.028;
      const lanternTugZ = -(bailX + bodyX * 0.4) * 0.022;
      const lanternTugRoll = bailZ * 0.14;
      const lanternTugPitch = bailX * 0.1;

      leftSway.position.set(
        swayPosX + bobX * 0.85 + breathX + lanternTugX - moveRightInput * 0.012,
        swayPosY + breathY - bobY * 0.85 - landingSpring + jumpFloat + crouchBlend * 0.032 + sprintBlend * 0.022,
        bobZ * 0.6 + sprintBlend * 0.044 + lanternTugZ
      );
      leftSway.rotation.set(
        swayRotX + sprintBlend * 0.16 - landingSpring * 1.35 + Math.sin(state.bobPhase) * 0.042 * speedRatio * strideGain + lanternTugPitch,
        swayRotY - swayPosX * 0.8 + Math.cos(state.bobPhase) * 0.028 * speedRatio * strideGain,
        strafeTilt + Math.cos(state.bobPhase) * 0.052 * speedRatio * strideGain - sprintBlend * 0.09 + lanternTugRoll - moveRightInput * 0.025
      );

      // Gentle arm pitch follow & push forward when looking UP so lantern never swings back into forearm
      // When raising the camera into photographer mode, dip lantern lower/left to clear the viewfinder
      const wristPitchComp = THREE.MathUtils.clamp(-state.worldPitch * 0.35, -0.38, 0.38);
      leftHandHolder.rotation.set(0.16 + wristPitchComp, -0.46, -0.14);
      leftAnchor.position.x = baseLeftPos.x * spread - raiseEase * 0.08;
      leftAnchor.position.y = baseLeftPos.y + Math.max(0, -state.worldPitch) * 0.1 - raiseEase * 0.14;
      leftAnchor.position.z = baseLeftPos.z - Math.max(0, state.worldPitch) * 0.08 + raiseEase * 0.06;

      // Right hand smoothly raises field camera up to eye level when entering photographer mode
      const rightIdleWave = Math.sin(t * 1.1 + 1.1) * 0.008 * (1 - raiseEase * 0.65);
      rightAnchor.position.set(
        THREE.MathUtils.lerp(baseRightPos.x * spread, 0.006, raiseEase),
        THREE.MathUtils.lerp(baseRightPos.y, -0.052, raiseEase),
        THREE.MathUtils.lerp(baseRightPos.z, -0.18, raiseEase)
      );
      rightCameraGroup.rotation.set(
        THREE.MathUtils.lerp(0.14, 0.0, raiseEase) + recoilSpring * 0.4,
        THREE.MathUtils.lerp(-0.06, 0.0, raiseEase),
        THREE.MathUtils.lerp(-0.03, 0.0, raiseEase)
      );

      const swayScale = 1 - raiseEase * 0.72;
      rightSway.position.set(
        (swayPosX * 0.78 - bobX * 0.82 - breathX * 0.7 - moveRightInput * 0.01) * swayScale,
        (swayPosY * 0.78 - breathY * 0.8 + Math.sin(state.bobPhase * 2) * 0.014 * speedRatio * strideGain - landingSpring * 1.25 + jumpFloat * 1.1 - crouchBlend * 0.018 - sprintBlend * 0.042) * swayScale,
        (-bobZ * 0.85 + sprintBlend * 0.04) * swayScale + recoilSpring * 0.18
      );
      rightSway.rotation.set(
        (swayRotX * 0.9 - sprintBlend * 0.22 + Math.sin(state.bobPhase) * 0.08 * speedRatio * strideGain - landingSpring * 1.15) * swayScale + rightIdleWave,
        (swayRotY * 0.85 - swayPosX * 0.75 - Math.cos(state.bobPhase) * 0.032 * speedRatio * strideGain) * swayScale,
        (strafeTilt * 0.95 - 0.12 * sprintBlend + Math.cos(state.bobPhase) * 0.045 * speedRatio * strideGain - moveRightInput * 0.018) * swayScale + rightIdleWave * 0.6
      );

      // --- Balanced Dual-Pivot 120Hz Pendulum Physics ---
      const armTurnImpulseZ = THREE.MathUtils.clamp(-camYawRate * 2.15, -14, 14);
      const armTurnImpulseX = THREE.MathUtils.clamp(camPitchRate * 1.25, -9, 9);
      const strideSwayImpulseZ = Math.cos(state.bobPhase) * 0.6 * speedRatio * strideGain;
      const microImpulseX = Math.sin(t * 1.85) * 0.12;
      const microImpulseZ = Math.cos(t * 1.42) * 0.11;

      const gEff = THREE.MathUtils.clamp(GRAVITY + localAy * 0.8, 2.0, 26.0);

      const maxStep = 1 / 120;
      let remaining = dt;
      while (remaining > 0) {
        const h = Math.min(remaining, maxStep);
        remaining -= h;

        const bailForceX = -(localAz * 0.78) / BAIL_LENGTH + armTurnImpulseX;
        const bailForceZ = -(localAx * 0.84) / BAIL_LENGTH + armTurnImpulseZ + strideSwayImpulseZ * 1.8;

        const bailAccX =
          -(gEff / BAIL_LENGTH) * Math.sin(bailX) * 0.6 +
          bailForceX * 0.24 * Math.cos(bailX) +
          microImpulseX -
          bailVelX * (BAIL_DAMP_LIN + BAIL_DAMP_QUAD * Math.abs(bailVelX));

        const bailAccZ =
          -(gEff / BAIL_LENGTH) * Math.sin(bailZ) * 0.6 +
          bailForceZ * 0.24 * Math.cos(bailZ) +
          microImpulseZ -
          bailVelZ * (BAIL_DAMP_LIN + BAIL_DAMP_QUAD * Math.abs(bailVelZ));

        bailVelX += bailAccX * h;
        bailVelZ += bailAccZ * h;
        bailX += bailVelX * h;
        bailZ += bailVelZ * h;

        const minBailX = -0.36;
        const maxBailX = 0.64;
        const maxBailZ = 0.64;
        if (bailX > maxBailX) {
          bailX = maxBailX;
          bailVelX *= -0.28;
        } else if (bailX < minBailX) {
          bailX = minBailX;
          bailVelX *= -0.28;
        }
        if (bailZ > maxBailZ) {
          bailZ = maxBailZ;
          bailVelZ *= -0.28;
        } else if (bailZ < -maxBailZ) {
          bailZ = -maxBailZ;
          bailVelZ *= -0.28;
        }

        // Balanced secondary brass body hinge
        const totalBodyX = bailX + bodyX;
        const bodyAccX =
          -(gEff / BODY_LENGTH) * Math.sin(totalBodyX) * 0.4 -
          bailAccX * 0.68 -
          (localAz * 0.32) / BODY_LENGTH * 0.13 -
          bodyVelX * (BODY_DAMP_LIN + BODY_DAMP_QUAD * Math.abs(bodyVelX)) -
          bodyX * 6.2;

        const bodyAccZ =
          -(gEff / BODY_LENGTH) * Math.sin(bodyZ) * 0.3 -
          bailAccZ * 0.28 -
          bodyVelZ * 2.8 -
          bodyZ * 16.0;

        const twistTorque = camYawRate * 1.35 + bailVelZ * 0.65 - localAx * 0.12;
        const bodyAccYaw = twistTorque - bodyYaw * YAW_STIFFNESS - bodyVelYaw * YAW_DAMPING;

        bodyVelX += bodyAccX * h;
        bodyVelZ += bodyAccZ * h;
        bodyVelYaw += bodyAccYaw * h;

        bodyX += bodyVelX * h;
        bodyZ += bodyVelZ * h;
        bodyYaw += bodyVelYaw * h;

        bodyX = THREE.MathUtils.clamp(bodyX, -0.4, 0.48);
        bodyZ = THREE.MathUtils.clamp(bodyZ, -0.2, 0.2);
        bodyYaw = THREE.MathUtils.clamp(bodyYaw, -0.48, 0.48);
      }

      // Gravity-down alignment clamped gently on extreme upward pitch so it stays clear of forearm
      const safePitch = THREE.MathUtils.clamp(state.worldPitch, -1.2, 0.72);
      gripAnchor.getWorldQuaternion(_parentQuatInv).invert();
      _gravityCounterQuat.setFromAxisAngle(_xAxis, -safePitch);
      bailPivot.quaternion.multiplyQuaternions(_parentQuatInv, _gravityCounterQuat);
      _swingEuler.set(bailX, 0, bailZ, 'ZXY');
      _swingQuat.setFromEuler(_swingEuler);
      bailPivot.quaternion.multiply(_swingQuat);

      bodyPivot.rotation.set(bodyX, bodyYaw, bodyZ, 'YXZ');

      // Reactive buoyant flame leaning dramatically against swing draft!
      const swingEnergy = Math.min(1, (Math.abs(bailVelX) + Math.abs(bailVelZ) + Math.abs(bodyVelX)) * 0.22);
      const flicker =
        1.0 +
        Math.sin(t * 9.4) * (0.06 + swingEnergy * 0.08) +
        Math.sin(t * 17.8) * 0.045 +
        Math.sin(t * 29.1) * 0.03;
      const effectivePower = flamePower * flicker;
      flamePivot.visible = flamePower > 0.01;

      lanternBody.getWorldQuaternion(_flameParentQuatInv).invert();
      _localUp.copy(_worldUp).applyQuaternion(_gravityCounterQuat).applyQuaternion(_flameParentQuatInv);

      const targetLeanX = THREE.MathUtils.clamp(
        -_localUp.z + bailVelX * 0.22 + bodyVelX * 0.16 + Math.sin(t * 11.4) * (0.05 + swingEnergy * 0.08),
        -0.72,
        0.72
      );
      const targetLeanZ = THREE.MathUtils.clamp(
        _localUp.x - bailVelZ * 0.22 - bodyVelZ * 0.16 + Math.cos(t * 8.9) * (0.055 + swingEnergy * 0.08),
        -0.72,
        0.72
      );
      flameLeanX = THREE.MathUtils.damp(flameLeanX, targetLeanX, 18, dt);
      flameLeanZ = THREE.MathUtils.damp(flameLeanZ, targetLeanZ, 18, dt);

      flamePivot.rotation.set(flameLeanX, 0, flameLeanZ);
      flamePivot.scale.set(
        THREE.MathUtils.clamp(0.86 + 0.14 * flicker - swingEnergy * 0.12, 0.62, 1.2) * flamePower,
        THREE.MathUtils.clamp(0.84 + 0.24 * flicker + swingEnergy * 0.34, 0.65, 1.52) * flamePower,
        THREE.MathUtils.clamp(0.86 + 0.14 * flicker - swingEnergy * 0.12, 0.62, 1.2) * flamePower
      );

      glowSpriteMat.opacity = (0.48 + swingEnergy * 0.1) * effectivePower;
      glowSprite.scale.setScalar(0.19 + 0.036 * flicker + swingEnergy * 0.02);

      root.updateMatrixWorld(true);
      flamePivot.getWorldPosition(_vmFlameLocal);
      flameLocalPosition.copy(_vmFlameLocal);
      lanternColor.setHSL(0.086 + Math.sin(t * 7.2) * 0.005, 0.96, 0.63);
      rig.lanternIntensity = 18.5 * effectivePower;

      vmLanternLight.intensity = 1.55 * effectivePower;
      vmLanternLight.color.copy(lanternColor);
    },
    dispose: () => {
      fieldCamera.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materialsList) m.dispose();
    },
  };

  return rig;
}
