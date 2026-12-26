import * as THREE from 'three';
import { TextureBundle } from './textures';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  walkable?: boolean;
}

export interface RampCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  // Axis along which height rises linearly
  axis: 'x' | 'z';
  startCoord: number;
  endCoord: number;
  startY: number;
  endY: number;
}

export interface TestMap {
  group: THREE.Group;
  resolveHorizontal: (
    x: number,
    z: number,
    footY: number,
    headY: number,
    radius: number
  ) => { x: number; z: number };
  sampleFloorHeight: (x: number, z: number, footY: number, radius: number) => number;
  sampleCeilingHeight: (x: number, z: number, footY: number, radius: number) => number;
  clampLightPosition: (origin: THREE.Vector3, target: THREE.Vector3, out: THREE.Vector3, margin?: number) => THREE.Vector3;
  boundsRadius: number;
  dispose: () => void;
}

export function createTestMap(textures: TextureBundle): TestMap {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const boxColliders: BoxCollider[] = [];
  const rampColliders: RampCollider[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // --- Shared PBR Materials ---
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.floorColor,
      roughnessMap: textures.floorRoughness,
      bumpMap: textures.floorBump,
      bumpScale: 0.015,
      roughness: 0.88,
      metalness: 0.06,
    })
  );

  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.concreteColor,
      roughnessMap: textures.concreteRoughness,
      bumpMap: textures.concreteBump,
      bumpScale: 0.018,
      roughness: 0.86,
      metalness: 0.04,
    })
  );

  const concreteDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b424d,
      roughnessMap: textures.concreteRoughness,
      bumpMap: textures.concreteBump,
      bumpScale: 0.014,
      roughness: 0.82,
      metalness: 0.08,
    })
  );

  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.woodColor,
      roughnessMap: textures.woodRoughness,
      bumpMap: textures.woodBump,
      bumpScale: 0.022,
      roughness: 0.82,
      metalness: 0.02,
    })
  );

  const ironMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2e3239,
      roughness: 0.44,
      metalness: 0.84,
    })
  );

  const accentAmberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb8843f,
      roughness: 0.48,
      metalness: 0.12,
    })
  );

  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8dee6,
      roughness: 0.16,
      metalness: 0.96,
      envMapIntensity: 1.25,
    })
  );

  const matteStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8d939c,
      roughness: 0.92,
      metalness: 0.0,
    })
  );

  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  // Helper to add a grounded contact shadow plane
  const addContactShadow = (x: number, z: number, sx: number, sz: number, y = 0.006) => {
    const shGeo = trackGeo(new THREE.PlaneGeometry(sx, sz));
    shGeo.rotateX(-Math.PI / 2);
    const sh = new THREE.Mesh(shGeo, contactShadowMat);
    sh.position.set(x, y, z);
    group.add(sh);
  };

  // Helper to add a solid box + collider
  const addBox = (
    cx: number,
    baseY: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    walkable = true,
    shadowPlane = false
  ) => {
    const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, baseY + h / 2, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    boxColliders.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minY: baseY,
      maxY: baseY + h,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      walkable,
    });

    if (shadowPlane && baseY === 0) {
      addContactShadow(cx, cz, w * 1.38, d * 1.38);
    }

    return mesh;
  };

  // Helper to build a composite wooden crate (planks + outer frame rails + iron corner brackets)
  const addCrate = (cx: number, baseY: number, cz: number, size: number, rotY = 0) => {
    const crate = new THREE.Group();
    crate.position.set(cx, baseY + size / 2, cz);
    crate.rotation.y = rotY;
    group.add(crate);

    // Core inner plank cube
    const innerGeo = trackGeo(new THREE.BoxGeometry(size * 0.94, size * 0.94, size * 0.94));
    const inner = new THREE.Mesh(innerGeo, woodMat);
    inner.castShadow = true;
    inner.receiveShadow = true;
    crate.add(inner);

    // Raised edge framing slats
    const beam = size * 0.085;
    const edgeOffset = size * 0.5 - beam * 0.5;
    const railHGeo = trackGeo(new THREE.BoxGeometry(size, beam, beam));
    const railVGeo = trackGeo(new THREE.BoxGeometry(beam, size, beam));
    const railDGeo = trackGeo(new THREE.BoxGeometry(beam, beam, size));

    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const rh = new THREE.Mesh(railHGeo, woodMat);
        rh.position.set(0, sy * edgeOffset, sz * edgeOffset);
        crate.add(rh);
      }
      for (const sx of [-1, 1]) {
        const rd = new THREE.Mesh(railDGeo, woodMat);
        rd.position.set(sx * edgeOffset, sy * edgeOffset, 0);
        crate.add(rd);
      }
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const rv = new THREE.Mesh(railVGeo, woodMat);
        rv.position.set(sx * edgeOffset, 0, sz * edgeOffset);
        crate.add(rv);
      }
    }

    // Dark iron corner caps (contrast roughness)
    const capSize = size * 0.14;
    const capGeo = trackGeo(new THREE.BoxGeometry(capSize, capSize, capSize));
    const cOff = size * 0.5 - capSize * 0.42;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const cap = new THREE.Mesh(capGeo, ironMat);
          cap.position.set(sx * cOff, sy * cOff, sz * cOff);
          crate.add(cap);
        }
      }
    }

    // Axis-aligned collider bounding box (conservative for rotated crates)
    const half = size * 0.5;
    boxColliders.push({
      minX: cx - half,
      maxX: cx + half,
      minY: baseY,
      maxY: baseY + size,
      minZ: cz - half,
      maxZ: cz + half,
      walkable: true,
    });

    if (baseY === 0) {
      addContactShadow(cx, cz, size * 1.48, size * 1.48);
    }
  };

  // Helper to add a composite architectural pillar (base plinth + shaft + top cap + amber band)
  const addPillar = (cx: number, cz: number, height = 4.2, width = 0.85) => {
    const plinthH = 0.28;
    const capH = 0.22;
    const shaftH = height - plinthH - capH;

    // Ground plinth
    const plinthGeo = trackGeo(new THREE.BoxGeometry(width * 1.24, plinthH, width * 1.24));
    const plinth = new THREE.Mesh(plinthGeo, concreteDarkMat);
    plinth.position.set(cx, plinthH / 2, cz);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    // Main concrete shaft
    const shaftGeo = trackGeo(new THREE.BoxGeometry(width, shaftH, width));
    const shaft = new THREE.Mesh(shaftGeo, concreteMat);
    shaft.position.set(cx, plinthH + shaftH / 2, cz);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    group.add(shaft);

    // Subtle calibration band at eye height
    const bandGeo = trackGeo(new THREE.BoxGeometry(width + 0.03, 0.09, width + 0.03));
    const band = new THREE.Mesh(bandGeo, accentAmberMat);
    band.position.set(cx, 1.55, cz);
    group.add(band);

    // Top capital
    const capGeo = trackGeo(new THREE.BoxGeometry(width * 1.22, capH, width * 1.22));
    const cap = new THREE.Mesh(capGeo, concreteDarkMat);
    cap.position.set(cx, height - capH / 2, cz);
    cap.castShadow = true;
    cap.receiveShadow = true;
    group.add(cap);

    addContactShadow(cx, cz, width * 1.85, width * 1.85);

    boxColliders.push({
      minX: cx - width * 0.56,
      maxX: cx + width * 0.56,
      minY: 0,
      maxY: height,
      minZ: cz - width * 0.56,
      maxZ: cz + width * 0.56,
      walkable: true,
    });
  };

  // --- 1. Extended Ground Plane (88m x 88m tiled test grid fading into fog) ---
  const groundGeo = trackGeo(new THREE.PlaneGeometry(88, 88));
  groundGeo.rotateX(-Math.PI / 2);
  const ground = new THREE.Mesh(groundGeo, floorMat);
  ground.receiveShadow = true;
  group.add(ground);

  // Spawn pad calibration circle (subtle inset ring right under spawn at (0, 0, 7.5))
  const padGeo = trackGeo(new THREE.RingGeometry(0.9, 1.05, 48));
  padGeo.rotateX(-Math.PI / 2);
  const pad = new THREE.Mesh(padGeo, accentAmberMat);
  pad.position.set(0, 0.012, 7.5);
  group.add(pad);

  // --- 2. Test Range Pillars (giving clean parallax & lantern falloff depth) ---
  const pillarPositions: [number, number][] = [
    [-5.5, 2.0],
    [5.5, 2.0],
    [-5.5, -5.5],
    [5.5, -5.5],
    [-5.5, -13.0],
    [5.5, -13.0],
  ];
  for (const [px, pz] of pillarPositions) {
    addPillar(px, pz, 4.4, 0.82);
  }

  // Subtle low concrete guide curbing along the outer perimeter of the main test court
  const curbPositions: { cx: number; cz: number; w: number; d: number }[] = [
    { cx: 0, cz: -17.5, w: 22, d: 0.6 },
    { cx: 0, cz: 13.5, w: 22, d: 0.6 },
    { cx: -11.3, cz: -2.0, w: 0.6, d: 31.6 },
    { cx: 11.3, cz: -2.0, w: 0.6, d: 31.6 },
  ];
  for (const c of curbPositions) {
    addBox(c.cx, 0, c.cz, c.w, 0.68, c.d, concreteDarkMat, true, false);
    // Thin top steel trim rail
    const railGeo = trackGeo(new THREE.BoxGeometry(c.w > c.d ? c.w : 0.14, 0.06, c.d > c.w ? c.d : 0.14));
    const rail = new THREE.Mesh(railGeo, ironMat);
    rail.position.set(c.cx, 0.71, c.cz);
    group.add(rail);
  }

  // --- 3. Foreground Left: Wooden Crate Cluster (illuminated directly by left-hand lantern) ---
  addCrate(-2.65, 0, 3.2, 0.96, 0.08);
  addCrate(-1.75, 0, 2.55, 0.74, -0.14);
  addCrate(-2.55, 0.96, 3.15, 0.68, 0.22);

  // Small calibration pedestal near the left lane showcasing metallic vs matte reflection
  const pedX = -2.0;
  const pedZ = 0.0;
  addBox(pedX, 0, pedZ, 0.78, 0.95, 0.78, concreteDarkMat, true, true);
  const pedCapGeo = trackGeo(new THREE.BoxGeometry(0.9, 0.08, 0.9));
  const pedCap = new THREE.Mesh(pedCapGeo, ironMat);
  pedCap.position.set(pedX, 0.99, pedZ);
  pedCap.castShadow = true;
  pedCap.receiveShadow = true;
  group.add(pedCap);

  const chromeSphereGeo = trackGeo(new THREE.SphereGeometry(0.24, 28, 22));
  const chromeSphere = new THREE.Mesh(chromeSphereGeo, chromeMat);
  chromeSphere.position.set(pedX - 0.16, 1.27, pedZ + 0.06);
  chromeSphere.castShadow = true;
  group.add(chromeSphere);

  const matteSphereGeo = trackGeo(new THREE.SphereGeometry(0.18, 24, 18));
  const matteSphere = new THREE.Mesh(matteSphereGeo, matteStoneMat);
  matteSphere.position.set(pedX + 0.2, 1.21, pedZ - 0.1);
  matteSphere.castShadow = true;
  group.add(matteSphere);

  // --- 4. Center: Crouch Test Arch (stand hits, crouch with C/Ctrl passes cleanly under) ---
  const archZ = -3.8;
  // Two thick side piers
  addBox(-1.75, 0, archZ, 0.65, 2.4, 0.85, concreteMat, true, true);
  addBox(1.75, 0, archZ, 0.65, 2.4, 0.85, concreteMat, true, true);
  // Overhead lintel: bottom underside sits at Y = 1.38m (standing eye is 1.65m, head ~1.8m; crouch head ~1.18m)
  addBox(0, 1.38, archZ, 4.15, 0.92, 0.92, concreteDarkMat, true, false);
  // Subtle amber caution edge bar on the front & back underside
  const barGeo = trackGeo(new THREE.BoxGeometry(2.85, 0.07, 0.96));
  const bar = new THREE.Mesh(barGeo, accentAmberMat);
  bar.position.set(0, 1.41, archZ);
  group.add(bar);

  // --- 5. Right Side: Jump Test Blocks (ascending heights) ---
  addBox(3.1, 0, 3.0, 1.25, 0.52, 1.25, concreteMat, true, true);
  addBox(3.2, 0, 0.8, 1.25, 0.92, 1.25, concreteMat, true, true);
  addCrate(3.25, 0, -1.6, 1.12, 0.05);

  // --- 6. Back Right: Walkable Stairs & Raised Observation Deck ---
  const stepCount = 5;
  const stepW = 2.6;
  const stepD = 0.58;
  const stepH = 0.28;
  const stairStartZ = -7.6;
  const stairX = 2.6;
  for (let i = 0; i < stepCount; i++) {
    const h = (i + 1) * stepH;
    addBox(stairX, 0, stairStartZ - i * stepD, stepW, h, stepD, concreteMat, true, i === 0);
  }
  const deckH = stepCount * stepH;
  const deckZ = stairStartZ - stepCount * stepD - 1.7;
  addBox(stairX, 0, deckZ, 3.4, deckH, 3.4, concreteDarkMat, true, true);

  // Metal corner guardrail posts on the deck (visual grounding, clear stair entry)
  const postGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.95, 10));
  const deckEdgeZ = deckZ - 1.55;
  for (const px of [stairX - 1.55, stairX + 1.55]) {
    const post = new THREE.Mesh(postGeo, ironMat);
    post.position.set(px, deckH + 0.475, deckEdgeZ);
    group.add(post);
  }
  const topRailGeo = trackGeo(new THREE.BoxGeometry(3.16, 0.045, 0.045));
  const topRail = new THREE.Mesh(topRailGeo, ironMat);
  topRail.position.set(stairX, deckH + 0.94, deckEdgeZ);
  group.add(topRail);

  // --- 7. Back Left: Walkable Concrete Slope / Ramp ---
  const rampX = -2.8;
  const rampW = 2.6;
  const rampMinZ = -11.4;
  const rampMaxZ = -6.8; // enters from +Z going -Z upward
  const rampTopY = 1.4;

  const rampShape = new THREE.Shape();
  rampShape.moveTo(0, 0);
  rampShape.lineTo(rampMaxZ - rampMinZ, 0);
  rampShape.lineTo(rampMaxZ - rampMinZ, rampTopY);
  rampShape.closePath();

  const rampGeo = trackGeo(
    new THREE.ExtrudeGeometry(rampShape, {
      depth: rampW,
      bevelEnabled: false,
    })
  );
  // Extrude runs along +Z; rotate so triangle spans along Z from maxZ (0) to minZ (rampTopY)
  rampGeo.rotateY(Math.PI / 2);
  const rampMesh = new THREE.Mesh(rampGeo, concreteMat);
  rampMesh.position.set(rampX - rampW / 2, 0, rampMaxZ);
  rampMesh.castShadow = true;
  rampMesh.receiveShadow = true;
  group.add(rampMesh);

  rampColliders.push({
    minX: rampX - rampW / 2,
    maxX: rampX + rampW / 2,
    minZ: rampMinZ,
    maxZ: rampMaxZ,
    axis: 'z',
    startCoord: rampMaxZ,
    endCoord: rampMinZ,
    startY: 0,
    endY: rampTopY,
  });

  // Elevated landing deck connecting ramp top to stair deck!
  addBox(-2.8, 0, -12.8, 3.0, rampTopY, 2.8, concreteDarkMat, true, true);
  // Elevated connecting bridge spanning across the back
  addBox(0.0, 0, -12.8, 2.8, rampTopY, 2.2, concreteMat, true, true);

  // Subtle wall-mounted unlit industrial sconce frame at rear backstop (for silhouette reference)
  const backBlockZ = -15.6;
  addBox(0, 0, backBlockZ, 6.2, 2.8, 0.7, concreteMat, true, true);
  const trimGeo = trackGeo(new THREE.BoxGeometry(6.3, 0.12, 0.78));
  const trim = new THREE.Mesh(trimGeo, ironMat);
  trim.position.set(0, 2.86, backBlockZ);
  group.add(trim);

  // Extra distant crates for scale reading in fog
  addCrate(-7.8, 0, -2.2, 1.05, 0.35);
  addCrate(8.1, 0, -9.2, 0.9, -0.2);

  // Subtle horizontal ground grid markers beyond the court (low scattered concrete blocks)
  addBox(-8.5, 0, 7.5, 1.2, 0.6, 1.2, concreteDarkMat, true, true);
  addBox(8.5, 0, 7.5, 1.2, 0.6, 1.2, concreteDarkMat, true, true);

  const boundsRadius = 38;

  const isInsideRamp = (x: number, z: number, r: RampCollider, pad = 0) =>
    x >= r.minX - pad && x <= r.maxX + pad && z >= r.minZ - pad && z <= r.maxZ + pad;

  const sampleRampHeight = (x: number, z: number, r: RampCollider): number => {
    const coord = r.axis === 'z' ? z : x;
    const t = THREE.MathUtils.clamp(
      (coord - r.startCoord) / (r.endCoord - r.startCoord),
      0,
      1
    );
    return THREE.MathUtils.lerp(r.startY, r.endY, t);
  };

  const sampleFloorHeight = (x: number, z: number, footY: number, radius: number): number => {
    let highest = 0;
    const stepAllowance = 0.42; // smoothly walk up stairs and low edges

    for (const b of boxColliders) {
      if (!b.walkable) continue;
      if (
        x + radius > b.minX &&
        x - radius < b.maxX &&
        z + radius > b.minZ &&
        z - radius < b.maxZ
      ) {
        if (b.maxY <= footY + stepAllowance && b.maxY > highest) {
          highest = b.maxY;
        }
      }
    }

    for (const r of rampColliders) {
      // Check strictly inside ramp horizontal footprint (with tiny tolerance)
      if (isInsideRamp(x, z, r, radius * 0.25)) {
        const rh = sampleRampHeight(x, z, r);
        if (rh <= footY + stepAllowance + 0.2 && rh > highest) {
          highest = rh;
        }
      }
    }

    return highest;
  };

  const sampleCeilingHeight = (x: number, z: number, footY: number, radius: number): number => {
    let lowest = Infinity;
    for (const b of boxColliders) {
      if (
        x + radius > b.minX &&
        x - radius < b.maxX &&
        z + radius > b.minZ &&
        z - radius < b.maxZ
      ) {
        if (b.minY > footY + 0.5 && b.minY < lowest) {
          lowest = b.minY;
        }
      }
    }
    return lowest;
  };

  const resolveHorizontal = (
    x: number,
    z: number,
    footY: number,
    headY: number,
    radius: number
  ): { x: number; z: number } => {
    let px = x;
    let pz = z;
    const stepAllowance = 0.42;

    // Two solver iterations for smooth corner sliding
    for (let iter = 0; iter < 2; iter++) {
      for (const b of boxColliders) {
        // Ignore if player is standing above this box or stepping right onto it
        if (b.maxY <= footY + stepAllowance) continue;
        // Ignore if player is entirely below this overhang (e.g. crouching under the arch)
        if (b.minY >= headY) continue;

        const closestX = THREE.MathUtils.clamp(px, b.minX, b.maxX);
        const closestZ = THREE.MathUtils.clamp(pz, b.minZ, b.maxZ);
        const dx = px - closestX;
        const dz = pz - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < radius * radius) {
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            const push = radius - dist;
            px += (dx / dist) * push;
            pz += (dz / dist) * push;
          } else {
            // Inside box center fallback: push out along nearest edge
            const penLeft = px - b.minX;
            const penRight = b.maxX - px;
            const penBack = pz - b.minZ;
            const penFront = b.maxZ - pz;
            const m = Math.min(penLeft, penRight, penBack, penFront);
            if (m === penLeft) px = b.minX - radius;
            else if (m === penRight) px = b.maxX + radius;
            else if (m === penBack) pz = b.minZ - radius;
            else pz = b.maxZ + radius;
          }
        }
      }

      // Solid collision against ramp side walls & tall back face
      for (const r of rampColliders) {
        const closestX = THREE.MathUtils.clamp(px, r.minX, r.maxX);
        const closestZ = THREE.MathUtils.clamp(pz, r.minZ, r.maxZ);
        const dx = px - closestX;
        const dz = pz - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq >= radius * radius) continue;

        // Height of the sloped deck at the closest point inside the ramp
        const rampH = sampleRampHeight(closestX, closestZ, r);
        // Allow walking smoothly onto the ramp wherever the slope is within step height
        if (rampH <= footY + stepAllowance + 0.1) continue;

        // Otherwise block against the tall side or tall rear wall of the ramp!
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          px += (dx / dist) * push;
          pz += (dz / dist) * push;
        } else {
          // If somehow deep inside the ramp footprint, push cleanly out the nearest non-entry edge
          const penLeft = px - r.minX;
          const penRight = r.maxX - px;
          const penHigh = r.axis === 'z'
            ? (r.endCoord < r.startCoord ? pz - r.minZ : r.maxZ - pz)
            : (r.endCoord < r.startCoord ? px - r.minX : r.maxX - px);
          const m = Math.min(penLeft, penRight, penHigh);
          if (m === penLeft) px = r.minX - radius;
          else if (m === penRight) px = r.maxX + radius;
          else if (r.axis === 'z') {
            pz = r.endCoord < r.startCoord ? r.minZ - radius : r.maxZ + radius;
          } else {
            px = r.endCoord < r.startCoord ? r.minX - radius : r.maxX + radius;
          }
        }
      }
    }

    // Soft outer world limit inside the fogged ground plane
    const distFromOrigin = Math.hypot(px, pz);
    if (distFromOrigin > boundsRadius) {
      const s = boundsRadius / distFromOrigin;
      px *= s;
      pz *= s;
    }

    return { x: px, z: pz };
  };

  // Exact slab ray-AABB intersection returning entry parameter t in [0, 1] or null
  const rayAABB = (
    ox: number, oy: number, oz: number,
    dx: number, dy: number, dz: number,
    minX: number, minY: number, minZ: number,
    maxX: number, maxY: number, maxZ: number
  ): number | null => {
    let tmin = 0;
    let tmax = 1;

    const axes: [number, number, number, number][] = [
      [ox, dx, minX, maxX],
      [oy, dy, minY, maxY],
      [oz, dz, minZ, maxZ],
    ];
    for (const [o, d, mn, mx] of axes) {
      if (Math.abs(d) < 1e-6) {
        if (o < mn || o > mx) return null;
      } else {
        const inv = 1 / d;
        let t1 = (mn - o) * inv;
        let t2 = (mx - o) * inv;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return null;
      }
    }
    return tmin;
  };

  // Prevents the world lantern PointLight from ever clipping inside walls, pillars, crates, ramps, or floors
  const clampLightPosition = (
    origin: THREE.Vector3,
    target: THREE.Vector3,
    out: THREE.Vector3,
    margin = 0.22
  ): THREE.Vector3 => {
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const dz = target.z - origin.z;
    const totalLen = Math.hypot(dx, dy, dz);
    let bestT = 1.0;

    if (totalLen > 1e-4) {
      // Check against all solid boxes expanded by margin so light never penetrates or bleeds through back faces
      for (const b of boxColliders) {
        const t = rayAABB(
          origin.x, origin.y, origin.z,
          dx, dy, dz,
          b.minX - margin, b.minY - margin, b.minZ - margin,
          b.maxX + margin, b.maxY + margin, b.maxZ + margin
        );
        if (t !== null && t < bestT) {
          bestT = t;
        }
      }

      // Check against sloped ramps (march a few samples along the short eye->flame segment)
      const samples = 8;
      for (const r of rampColliders) {
        for (let i = 1; i <= samples; i++) {
          const s = (i / samples) * bestT;
          const sx = origin.x + dx * s;
          const sy = origin.y + dy * s;
          const sz = origin.z + dz * s;
          if (isInsideRamp(sx, sz, r, margin * 0.65)) {
            const rh = sampleRampHeight(sx, sz, r);
            if (sy < rh + margin) {
              bestT = Math.min(bestT, Math.max(0.05, ((i - 1) / samples) * bestT));
              break;
            }
          }
        }
      }
    }

    out.set(
      origin.x + dx * bestT,
      origin.y + dy * bestT,
      origin.z + dz * bestT
    );

    // Guarantee light always stays cleanly above the ground plane & walkable surface beneath it
    const floorUnder = Math.max(0, sampleFloorHeight(out.x, out.z, out.y, 0.12));
    if (out.y < floorUnder + margin) {
      out.y = floorUnder + margin;
    }

    return out;
  };

  const dispose = () => {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  };

  return {
    group,
    resolveHorizontal,
    sampleFloorHeight,
    sampleCeilingHeight,
    clampLightPosition,
    boundsRadius,
    dispose,
  };
}
