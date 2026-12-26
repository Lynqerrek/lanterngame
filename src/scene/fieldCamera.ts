import * as THREE from 'three';
import { TextureBundle } from './textures';

export interface FieldCameraRig {
  group: THREE.Group;
  update: (params: {
    time: number;
    delta: number;
    moveSpeed: number;
    bobPhase: number;
    lookVelX: number;
    lookVelY: number;
    landingKick: number;
  }) => void;
  resetPhysics: () => void;
  triggerShutter: () => void;
  dispose: () => void;
}

/**
 * Helper to create a rounded stadium / pill-shaped 2D cross-section for authentic
 * camera top decks, base plates, and leatherette chassis wraps.
 */
function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = Math.min(radius, hw * 0.9, hh * 0.9);
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.absarc(hw - r, -hh + r, r, -Math.PI / 2, 0, false);
  s.lineTo(hw, hh - r);
  s.absarc(hw - r, hh - r, r, 0, Math.PI / 2, false);
  s.lineTo(-hw + r, hh);
  s.absarc(-hw + r, hh - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-hw, -hh + r);
  s.absarc(-hw + r, -hh + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

export function createFieldCamera(
  textures: TextureBundle,
  isSoftwareGl: boolean
): FieldCameraRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const group = new THREE.Group();

  // --- Calibrated Multi-Material PBR Palette (High Roughness/Metalness Contrast) ---
  const gunmetalTopMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xaab0b8,
      metalness: 0.92,
      roughness: 0.28,
      roughnessMap: textures.brassRoughness,
      bumpMap: textures.brassBump,
      bumpScale: 0.0012,
      envMapIntensity: 1.25,
    })
  );

  const anodizedBlackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x202328,
      metalness: 0.82,
      roughness: 0.42,
      envMapIntensity: 0.95,
    })
  );

  const chromeTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd6dbe2,
      metalness: 0.96,
      roughness: 0.16,
      envMapIntensity: 1.35,
    })
  );

  const brassAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc99c4e,
      metalness: 0.92,
      roughness: 0.28,
      roughnessMap: textures.brassRoughness,
      envMapIntensity: 1.25,
    })
  );

  const leatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.leatherColor,
      roughnessMap: textures.leatherRoughness,
      bumpMap: textures.leatherBump,
      bumpScale: 0.0032,
      metalness: 0.0,
      roughness: 0.92,
      envMapIntensity: 0.22,
    })
  );

  const gripRubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16181b,
      bumpMap: textures.leatherBump,
      bumpScale: 0.0022,
      metalness: 0.0,
      roughness: 0.88,
      envMapIntensity: 0.2,
    })
  );

  const knurlMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x25282e,
      bumpMap: textures.knurlBump,
      bumpScale: 0.0035,
      metalness: 0.78,
      roughness: 0.44,
      envMapIntensity: 0.9,
    })
  );

  const dialFaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.dialFace,
      metalness: 0.55,
      roughness: 0.36,
      envMapIntensity: 0.85,
    })
  );

  const memoBackMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.cameraBack,
      metalness: 0.04,
      roughness: 0.78,
    })
  );

  const redEnamelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc9352b,
      metalness: 0.15,
      roughness: 0.32,
      envMapIntensity: 0.8,
    })
  );

  const bladeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x191b1f,
      metalness: 0.72,
      roughness: 0.52,
      side: THREE.DoubleSide,
    })
  );

  const lensGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1f3a42,
      metalness: 0.12,
      roughness: 0.04,
      ior: 1.54,
      transparent: true,
      opacity: isSoftwareGl ? 0.52 : 0.46,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      iridescence: isSoftwareGl ? 0 : 0.75,
      iridescenceIOR: 1.38,
      depthWrite: false,
      envMapIntensity: 1.55,
    })
  );

  const eyepieceGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x101c22,
      metalness: 0.25,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.3,
    })
  );

  const flashLensMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbe0e6,
      emissive: 0xfff3dc,
      emissiveIntensity: 0,
      metalness: 0.05,
      roughness: 0.24,
      envMapIntensity: 0.9,
    })
  );

  const statusLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x243b2c,
      metalness: 0.15,
      roughness: 0.28,
    })
  );

  const flashReadyLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c361a,
      metalness: 0.15,
      roughness: 0.28,
    })
  );

  const strapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b3b2e,
      bumpMap: textures.fabricBump,
      bumpScale: 0.0028,
      metalness: 0.0,
      roughness: 0.94,
      envMapIntensity: 0.18,
    })
  );

  const darkRecessMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0b0c0e,
      metalness: 0.15,
      roughness: 0.92,
    })
  );

  // =========================================================================
  // 1. MAIN CHASSIS BODY (Classic Satin Top Deck + Pebbled Leatherette Waist + Base Plate)
  // =========================================================================
  const bodyW = 0.144;
  const bodyD = 0.048;
  const cornerR = 0.014;

  // Leatherette center waist
  const waistShape = createRoundedRectShape(bodyW, bodyD, cornerR);
  const waistGeo = trackGeo(
    new THREE.ExtrudeGeometry(waistShape, {
      depth: 0.058,
      bevelEnabled: true,
      bevelThickness: 0.0018,
      bevelSize: 0.0012,
      bevelSegments: 2,
      curveSegments: 14,
    })
  );
  waistGeo.rotateX(-Math.PI / 2);
  waistGeo.translate(0, -0.032, 0);
  group.add(new THREE.Mesh(waistGeo, leatherMat));

  // Brushed gunmetal / satin-silver top deck plate
  const topShape = createRoundedRectShape(bodyW + 0.0025, bodyD + 0.002, cornerR + 0.001);
  const topGeo = trackGeo(
    new THREE.ExtrudeGeometry(topShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.0025,
      bevelSize: 0.0018,
      bevelSegments: 3,
      curveSegments: 14,
    })
  );
  topGeo.rotateX(-Math.PI / 2);
  topGeo.translate(0, 0.026, 0);
  group.add(new THREE.Mesh(topGeo, gunmetalTopMat));

  // Lower base plate with thin brass accent fillet
  const baseShape = createRoundedRectShape(bodyW + 0.002, bodyD + 0.0015, cornerR + 0.001);
  const baseGeo = trackGeo(
    new THREE.ExtrudeGeometry(baseShape, {
      depth: 0.01,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.0015,
      bevelSegments: 2,
      curveSegments: 14,
    })
  );
  baseGeo.rotateX(-Math.PI / 2);
  baseGeo.translate(0, -0.043, 0);
  group.add(new THREE.Mesh(baseGeo, anodizedBlackMat));

  // Thin chamfered top chrome beltline trim separating leather from metal
  const beltGeo = trackGeo(
    new THREE.ExtrudeGeometry(createRoundedRectShape(bodyW + 0.0032, bodyD + 0.0026, cornerR + 0.001), {
      depth: 0.0022,
      bevelEnabled: false,
      curveSegments: 14,
    })
  );
  beltGeo.rotateX(-Math.PI / 2);
  beltGeo.translate(0, 0.0245, 0);
  group.add(new THREE.Mesh(beltGeo, chromeTrimMat));

  // Ergonomic sculpted front-right rubberized hand grip (+X side, protruding toward -Z)
  const gripShape = new THREE.Shape();
  gripShape.moveTo(0, -0.01);
  gripShape.quadraticCurveTo(0.022, -0.018, 0.028, -0.002);
  gripShape.quadraticCurveTo(0.03, 0.016, 0.018, 0.019);
  gripShape.lineTo(-0.002, 0.012);
  gripShape.closePath();
  const gripGeo = trackGeo(
    new THREE.ExtrudeGeometry(gripShape, {
      depth: 0.056,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.0022,
      bevelSegments: 3,
      curveSegments: 10,
    })
  );
  gripGeo.rotateX(Math.PI / 2);
  gripGeo.rotateY(Math.PI / 2);
  const gripMesh = new THREE.Mesh(gripGeo, gripRubberMat);
  gripMesh.position.set(0.056, 0.024, -0.015);
  group.add(gripMesh);

  // Subtle rear right thumb rest contour pad (+Z side)
  const thumbRestGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.009, 0.008));
  const thumbRest = new THREE.Mesh(thumbRestGeo, gripRubberMat);
  thumbRest.position.set(0.054, 0.018, 0.027);
  thumbRest.rotation.z = -0.18;
  group.add(thumbRest);

  // Tiny front vertical anodized grip accent stripe
  const stripeGeo = trackGeo(new THREE.BoxGeometry(0.0035, 0.046, 0.004));
  const gripStripe = new THREE.Mesh(stripeGeo, redEnamelMat);
  gripStripe.position.set(0.046, -0.004, -0.0265);
  group.add(gripStripe);

  // Self-timer lever / PC sync cap on front-left shoulder
  const timerBoss = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0055, 0.006, 0.008, 12)), chromeTrimMat);
  timerBoss.rotation.x = Math.PI / 2;
  timerBoss.position.set(-0.048, -0.004, -0.026);
  group.add(timerBoss);
  const timerArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.004, 0.024, 0.0035)), anodizedBlackMat);
  timerArm.position.set(-0.048, -0.014, -0.030);
  group.add(timerArm);
  const syncCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0035, 0.0035, 0.006, 10)), brassAccentMat);
  syncCap.rotation.x = Math.PI / 2;
  syncCap.position.set(-0.054, 0.033, -0.026);
  group.add(syncCap);

  // =========================================================================
  // 2. PENTAPRISM HUMP & HOT-SHOE MOUNT
  // =========================================================================
  const prismShape = new THREE.Shape();
  prismShape.moveTo(-0.029, 0);
  prismShape.lineTo(0.029, 0);
  prismShape.lineTo(0.021, 0.023);
  prismShape.lineTo(0.014, 0.027);
  prismShape.lineTo(-0.014, 0.027);
  prismShape.lineTo(-0.021, 0.023);
  prismShape.closePath();

  const prismGeo = trackGeo(
    new THREE.ExtrudeGeometry(prismShape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.0022,
      bevelSize: 0.0018,
      bevelSegments: 2,
    })
  );
  prismGeo.translate(0, 0.044, -0.021);
  group.add(new THREE.Mesh(prismGeo, gunmetalTopMat));

  // Front anodized nameplate inset on the pentaprism nose
  const plateGeo = trackGeo(new THREE.BoxGeometry(0.028, 0.009, 0.003));
  const frontPlate = new THREE.Mesh(plateGeo, anodizedBlackMat);
  frontPlate.position.set(0, 0.057, -0.0225);
  frontPlate.rotation.x = -0.22;
  group.add(frontPlate);
  const badgeDot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0022, 0.0022, 0.002, 10)), brassAccentMat);
  badgeDot.rotation.x = Math.PI / 2;
  badgeDot.position.set(-0.009, 0.057, -0.0242);
  group.add(badgeDot);

  // Hot-shoe bracket on top of pentaprism
  const shoeBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.003, 0.02)), anodizedBlackMat);
  shoeBase.position.set(0, 0.072, 0.001);
  group.add(shoeBase);
  for (const s of [-1, 1]) {
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0035, 0.0045, 0.02)), chromeTrimMat);
    rail.position.set(s * 0.0095, 0.0745, 0.001);
    group.add(rail);
  }
  const hotPin = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0022, 0.0022, 0.003, 10)), brassAccentMat);
  hotPin.position.set(0, 0.074, 0.001);
  group.add(hotPin);

  // =========================================================================
  // 3. LOW-PROFILE VINTAGE HOT-SHOE FIELD FLASH STROBE (Flashes on shutter!)
  // =========================================================================
  const flashGroup = new THREE.Group();
  flashGroup.position.set(0, 0.075, -0.002);
  group.add(flashGroup);

  const flashFoot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.019, 0.007, 0.018)), anodizedBlackMat);
  flashFoot.position.set(0, 0.0035, 0.002);
  flashGroup.add(flashFoot);

  const flashLockWheel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.003, 16)), knurlMetalMat);
  flashLockWheel.position.set(0, 0.0075, 0.002);
  flashGroup.add(flashLockWheel);

  const flashHeadShape = createRoundedRectShape(0.044, 0.02, 0.004);
  const flashHeadGeo = trackGeo(
    new THREE.ExtrudeGeometry(flashHeadShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.0018,
      bevelSize: 0.0012,
      bevelSegments: 2,
      curveSegments: 8,
    })
  );
  flashHeadGeo.translate(0, 0.019, -0.012);
  flashGroup.add(new THREE.Mesh(flashHeadGeo, anodizedBlackMat));

  // Brushed bezel around strobe window
  const flashBezel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.013, 0.004)), chromeTrimMat);
  flashBezel.position.set(0, 0.019, -0.0135);
  flashGroup.add(flashBezel);

  // Frosted Fresnel flash glass window (emissive spikes on shutter fire!)
  const flashWindow = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.032, 0.01)), flashLensMat);
  flashWindow.rotation.y = Math.PI;
  flashWindow.position.set(0, 0.019, -0.0158);
  flashGroup.add(flashWindow);

  // Tiny rear capacitor glass bead on the back of the flash head
  const flashLed = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0021, 8, 8)), flashReadyLedMat);
  flashLed.position.set(0.014, 0.019, 0.0118);
  flashGroup.add(flashLed);

  // =========================================================================
  // 4. REAR VIEWFINDER EYECUP, ISO MEMO CARD & DETAILS (+Z faces player!)
  // =========================================================================
  const vfFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.02, 0.006)), anodizedBlackMat);
  vfFrame.position.set(0, 0.051, 0.026);
  group.add(vfFrame);

  const eyecupGeo = trackGeo(new THREE.TorusGeometry(0.0095, 0.0032, 10, 20));
  const eyecup = new THREE.Mesh(eyecupGeo, gripRubberMat);
  eyecup.scale.set(1.22, 0.92, 1.0);
  eyecup.position.set(0, 0.051, 0.030);
  group.add(eyecup);

  const vfGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.019, 0.013)), eyepieceGlassMat);
  vfGlass.position.set(0, 0.051, 0.0288);
  group.add(vfGlass);

  // Recessed rear film-door seam lines
  const doorFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.118, 0.05, 0.002)), anodizedBlackMat);
  doorFrame.position.set(-0.004, -0.005, 0.0245);
  group.add(doorFrame);

  // Film-box memo card holder ("FIELD 400 / ISO 400")
  const memoHolder = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.034, 0.003)), anodizedBlackMat);
  memoHolder.position.set(-0.006, -0.006, 0.026);
  group.add(memoHolder);
  const memoCard = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.031, 0.029)), memoBackMat);
  memoCard.position.set(-0.006, -0.006, 0.0278);
  group.add(memoCard);

  // Small exposure status LED beside viewfinder
  const statusLed = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0022, 8, 8)), statusLedMat);
  statusLed.position.set(0.022, 0.048, 0.0262);
  group.add(statusLed);

  // Left-side rear hinge pin strip
  const hingeStrip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0028, 0.0028, 0.056, 8)), chromeTrimMat);
  hingeStrip.position.set(-0.068, -0.004, 0.021);
  group.add(hingeStrip);

  // =========================================================================
  // 5. TOP DECK MECHANICAL CONTROLS (Animated shutter, advance lever, dials, rewind crank)
  // =========================================================================
  // Top-right engraved shutter speed dial
  const dialSideGeo = trackGeo(new THREE.CylinderGeometry(0.013, 0.0135, 0.009, 24));
  const speedDial = new THREE.Mesh(dialSideGeo, knurlMetalMat);
  speedDial.position.set(0.031, 0.049, 0.001);
  group.add(speedDial);

  const dialCapGeo = trackGeo(new THREE.CircleGeometry(0.0126, 24));
  dialCapGeo.rotateX(-Math.PI / 2);
  const dialCap = new THREE.Mesh(dialCapGeo, dialFaceMat);
  dialCap.position.set(0.031, 0.0537, 0.001);
  group.add(dialCap);

  // Amber alignment index dot next to shutter speed dial
  const indexDot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0014, 0.0014, 0.002, 8)), brassAccentMat);
  indexDot.position.set(0.031, 0.0465, 0.0165);
  group.add(indexDot);

  // Tiny recessed circular frame counter window
  const counterBezel = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0042, 0.001, 8, 16)), chromeTrimMat);
  counterBezel.rotation.x = Math.PI / 2;
  counterBezel.position.set(0.055, 0.0468, 0.011);
  group.add(counterBezel);
  const counterDisc = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0038, 12)), darkRecessMat);
  counterDisc.rotation.x = -Math.PI / 2;
  counterDisc.position.set(0.055, 0.0466, 0.011);
  group.add(counterDisc);

  // Animated Shutter Release Button + Collar (on top-right shoulder!)
  const shutterCollar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0085, 0.0098, 0.0055, 18)), chromeTrimMat);
  shutterCollar.position.set(0.054, 0.048, -0.009);
  group.add(shutterCollar);

  const shutterRedRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0066, 0.001, 8, 18)), redEnamelMat);
  shutterRedRing.rotation.x = Math.PI / 2;
  shutterRedRing.position.set(0.054, 0.0508, -0.009);
  group.add(shutterRedRing);

  const shutterButtonPivot = new THREE.Group();
  shutterButtonPivot.position.set(0.054, 0.0525, -0.009);
  group.add(shutterButtonPivot);

  const shutterBtn = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0058, 0.006, 0.0065, 18)), brassAccentMat);
  shutterBtn.position.set(0, 0.0012, 0);
  shutterButtonPivot.add(shutterBtn);

  // Animated Curved Film Advance Lever (sweeps back & returns after every shot!)
  const advancePivot = new THREE.Group();
  advancePivot.position.set(0.046, 0.0475, 0.002);
  group.add(advancePivot);

  const advHub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.007, 0.0078, 0.006, 16)), chromeTrimMat);
  advHub.position.set(0, 0.0025, 0);
  advancePivot.add(advHub);

  const advCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.004, 0),
    new THREE.Vector3(0.013, 0.0045, 0.011),
    new THREE.Vector3(0.025, 0.004, 0.021),
  ]);
  advancePivot.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(advCurve, 12, 0.0022, 8, false)), chromeTrimMat));
  const advTip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.0042, 0.0072)), gripRubberMat);
  advTip.position.set(0.026, 0.004, 0.023);
  advTip.rotation.y = -0.68;
  advancePivot.add(advTip);

  // Top-left Rewind Crank Housing + Hinged Arm
  const rewindBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0145, 0.0155, 0.009, 20)), gunmetalTopMat);
  rewindBase.position.set(-0.046, 0.0485, 0.001);
  group.add(rewindBase);
  const rewindTurret = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0115, 0.012, 0.0065, 20)), knurlMetalMat);
  rewindTurret.position.set(-0.046, 0.0555, 0.001);
  group.add(rewindTurret);
  const rewindArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.003, 0.0055)), chromeTrimMat);
  rewindArm.position.set(-0.036, 0.0595, 0.001);
  group.add(rewindArm);
  const rewindKnob = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0032, 0.0032, 0.007, 10)), brassAccentMat);
  rewindKnob.position.set(-0.026, 0.063, 0.001);
  group.add(rewindKnob);

  // =========================================================================
  // 6. MULTI-ELEMENT PRIME / FIELD LENS ASSEMBLY (Points along -Z)
  // =========================================================================
  const lensRoot = new THREE.Group();
  lensRoot.position.set(-0.004, -0.004, -0.024);
  group.add(lensRoot);

  // Chrome bayonet mount collar + red alignment dot
  const mountFlange = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.034, 0.01, 32)), chromeTrimMat);
  mountFlange.rotation.x = Math.PI / 2;
  mountFlange.position.set(0, 0, -0.004);
  lensRoot.add(mountFlange);

  const alignDot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0018, 8, 8)), redEnamelMat);
  alignDot.position.set(0, 0.0328, -0.007);
  lensRoot.add(alignDot);

  // Stepped aperture ring
  const apertureRing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0295, 0.0305, 0.012, 32)), anodizedBlackMat);
  apertureRing.rotation.x = Math.PI / 2;
  apertureRing.position.set(0, 0, -0.014);
  lensRoot.add(apertureRing);

  // Tiny brass aperture tab notch
  const apTab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.005, 0.005, 0.006)), brassAccentMat);
  apTab.position.set(0.0305, 0.004, -0.014);
  lensRoot.add(apTab);

  // Animated rotating knurled focus barrel
  const focusRingPivot = new THREE.Group();
  focusRingPivot.position.set(0, 0, -0.032);
  lensRoot.add(focusRingPivot);

  const focusBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0292, 0.0292, 0.024, 36)), knurlMetalMat);
  focusBarrel.rotation.x = Math.PI / 2;
  focusRingPivot.add(focusBarrel);

  // Engraved distance index marker line on top of focus barrel
  const focusMark = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0022, 0.0018, 0.008)), redEnamelMat);
  focusMark.position.set(0, 0.0295, 0.005);
  focusRingPivot.add(focusMark);

  // Gold accent trim ring near lens tip
  const goldRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0282, 0.0013, 8, 36)), brassAccentMat);
  goldRing.position.set(0, 0, -0.0445);
  lensRoot.add(goldRing);

  // Sleek chamfered outer lens hood lip (LatheGeometry hollow shell!)
  const hoodProfile = [
    new THREE.Vector2(0.0278, 0.0),
    new THREE.Vector2(0.0286, -0.016),
    new THREE.Vector2(0.0306, -0.022),
    new THREE.Vector2(0.0268, -0.022),
    new THREE.Vector2(0.0248, -0.006),
    new THREE.Vector2(0.0242, 0.0),
  ];
  const hoodGeo = trackGeo(new THREE.LatheGeometry(hoodProfile, 36));
  hoodGeo.rotateX(Math.PI / 2);
  const hoodMesh = new THREE.Mesh(hoodGeo, anodizedBlackMat);
  hoodMesh.position.set(0, 0, -0.042);
  lensRoot.add(hoodMesh);

  // Deep recessed dark baffle chamber inside barrel
  const baffleBack = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0235, 24)), darkRecessMat);
  baffleBack.rotation.y = Math.PI;
  baffleBack.position.set(0, 0, -0.022);
  lensRoot.add(baffleBack);

  // Inner stepped light-baffle rings
  for (const bz of [-0.032, -0.04, -0.047]) {
    const bRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0238, 0.0012, 6, 28)), darkRecessMat);
    bRing.position.set(0, 0, bz);
    lensRoot.add(bRing);
  }

  // 6-Blade Animated Mechanical Iris / Shutter Diaphragm inside the lens!
  const irisBlades: THREE.Group[] = [];
  const bladeGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.012, 0.0012));
  const irisGroup = new THREE.Group();
  irisGroup.position.set(0, 0, -0.034);
  lensRoot.add(irisGroup);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const bladePivot = new THREE.Group();
    bladePivot.rotation.z = ang;
    bladePivot.position.set(Math.cos(ang) * 0.021, Math.sin(ang) * 0.021, 0);
    const bladeMesh = new THREE.Mesh(bladeGeo, bladeMat);
    bladeMesh.position.set(-0.006, 0.004, 0);
    bladePivot.add(bladeMesh);
    irisGroup.add(bladePivot);
    irisBlades.push(bladePivot);
  }

  // Convex multi-coated front optical glass element
  const frontGlassGeo = trackGeo(new THREE.SphereGeometry(0.031, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.34));
  frontGlassGeo.rotateX(-Math.PI / 2);
  const frontGlass = new THREE.Mesh(frontGlassGeo, lensGlassMat);
  frontGlass.scale.set(0.76, 0.76, 0.36);
  frontGlass.position.set(0, 0, -0.039);
  frontGlass.renderOrder = 3;
  lensRoot.add(frontGlass);

  // Inner smaller meniscus reflection ring
  const innerRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.014, 0.001, 8, 24)), chromeTrimMat);
  innerRing.position.set(0, 0, -0.038);
  lensRoot.add(innerRing);

  // =========================================================================
  // 7. BRASS STRAP LUGS + DUAL-SEGMENT SWINGING WOVEN WRIST STRAP
  // =========================================================================
  const lugGeo = trackGeo(new THREE.TorusGeometry(0.0052, 0.0014, 8, 14));
  for (const s of [-1, 1]) {
    const lug = new THREE.Mesh(lugGeo, brassAccentMat);
    lug.rotation.y = Math.PI / 2;
    lug.position.set(s * 0.075, 0.022, 0.001);
    group.add(lug);
  }

  // Dangling woven wrist strap hanging from the RIGHT lug (physics-driven!)
  const strapPivotA = new THREE.Group();
  strapPivotA.position.set(0.076, 0.019, 0.001);
  group.add(strapPivotA);

  const strapLinkGeo = trackGeo(new THREE.CylinderGeometry(0.0026, 0.0026, 0.008, 8));
  const strapLink = new THREE.Mesh(strapLinkGeo, brassAccentMat);
  strapLink.position.set(0, -0.004, 0);
  strapPivotA.add(strapLink);

  const strapSegACurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.006, 0),
    new THREE.Vector3(0.007, -0.034, 0.005),
    new THREE.Vector3(0.004, -0.068, 0.002),
  ]);
  strapPivotA.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(strapSegACurve, 10, 0.0032, 6, false)), strapMat));

  const strapPivotB = new THREE.Group();
  strapPivotB.position.set(0.004, -0.068, 0.002);
  strapPivotA.add(strapPivotB);

  const keeperBead = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0052, 0.0052, 0.009, 10)), gripRubberMat);
  strapPivotB.add(keeperBead);

  const loopCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.004, 0),
    new THREE.Vector3(0.014, -0.042, 0.008),
    new THREE.Vector3(0.001, -0.068, -0.002),
    new THREE.Vector3(-0.013, -0.042, -0.007),
    new THREE.Vector3(0, -0.004, 0),
  ]);
  strapPivotB.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(loopCurve, 18, 0.0028, 6, true)), strapMat));

  // =========================================================================
  // 8. PASSIVE WRIST-STRAP PENDULUM + SHUTTER FEEDBACK ANIMATION
  // =========================================================================
  let strapAX = 0;
  let strapAZ = 0;
  let strapAVelX = 0;
  let strapAVelZ = 0;
  let strapBX = 0;
  let strapBZ = 0;
  let strapBVelX = 0;
  let strapBVelZ = 0;

  let shutterTimer = 0;
  let shutterPress = 0;
  let leverAngle = 0;
  let irisClose = 0;
  let flashPulse = 0;

  const triggerShutter = () => {
    shutterTimer = 0.52;
    shutterPress = 1.0;
    irisClose = 1.0;
    flashPulse = 1.0;
    strapAVelX -= 4.2;
    strapBVelZ += (Math.random() - 0.5) * 2.8;
  };

  const resetPhysics = () => {
    strapAX = strapAZ = strapAVelX = strapAVelZ = 0;
    strapBX = strapBZ = strapBVelX = strapBVelZ = 0;
    shutterTimer = shutterPress = leverAngle = irisClose = flashPulse = 0;
    strapPivotA.rotation.set(0, 0, 0);
    strapPivotB.rotation.set(0, 0, 0);
    shutterButtonPivot.position.y = 0.0525;
    advancePivot.rotation.y = 0;
    flashLensMat.emissiveIntensity = 0;
    for (let i = 0; i < irisBlades.length; i++) {
      irisBlades[i].rotation.z = (i / 6) * Math.PI * 2;
    }
  };

  const rig: FieldCameraRig = {
    group,
    resetPhysics,
    triggerShutter,
    update: ({ time, delta, moveSpeed, bobPhase, lookVelX, lookVelY, landingKick }) => {
      const dt = Math.min(delta, 0.05);
      if (dt <= 0.0001) return;

      // Physical shutter release, brief iris snap & advance lever sweep
      shutterPress = THREE.MathUtils.damp(shutterPress, 0, 18, dt);
      irisClose = THREE.MathUtils.damp(irisClose, 0, 22, dt);
      flashPulse = THREE.MathUtils.damp(flashPulse, 0, 24, dt);

      if (shutterTimer > 0) {
        shutterTimer = Math.max(0, shutterTimer - dt);
        const phase = 1 - shutterTimer / 0.52; // 0 -> 1
        // Brief pause on shutter click, then smooth wind-advance stroke & return
        if (phase > 0.16 && phase < 0.72) {
          const tStroke = (phase - 0.16) / 0.56;
          leverAngle = Math.sin(tStroke * Math.PI) * 0.85;
        } else {
          leverAngle = THREE.MathUtils.damp(leverAngle, 0, 16, dt);
        }
      } else {
        leverAngle = THREE.MathUtils.damp(leverAngle, 0, 16, dt);
      }

      shutterButtonPivot.position.y = 0.0525 - shutterPress * 0.0038;
      advancePivot.rotation.y = -leverAngle;
      flashLensMat.emissiveIntensity = flashPulse * 5.0;
      for (let i = 0; i < irisBlades.length; i++) {
        irisBlades[i].rotation.z = (i / 6) * Math.PI * 2 + irisClose * 0.55;
      }

      // Dual-segment dangling wrist strap physics
      const walkImpulseZ = Math.cos(bobPhase) * Math.min(1.4, moveSpeed * 0.25) * 4.2;
      const forceX = lookVelY * 6.5 + Math.sin(time * 1.35) * 0.45;
      const forceZ = -lookVelX * 9.5 + walkImpulseZ + Math.cos(time * 1.1) * 0.4;

      if (landingKick > 0) {
        strapAVelX += landingKick * 5.2;
        strapBVelZ += (Math.random() - 0.5) * landingKick * 4.5;
      }

      strapAVelX += (-26 * strapAX - 4.2 * strapAVelX + forceX) * dt;
      strapAVelZ += (-26 * strapAZ - 4.2 * strapAVelZ + forceZ) * dt;
      strapAX = THREE.MathUtils.clamp(strapAX + strapAVelX * dt, -0.68, 0.68);
      strapAZ = THREE.MathUtils.clamp(strapAZ + strapAVelZ * dt, -0.78, 0.78);

      strapBVelX += (-18 * (strapBX - strapAX * 0.2) - 3.0 * strapBVelX + forceX * 0.6) * dt;
      strapBVelZ += (-18 * (strapBZ - strapAZ * 0.2) - 3.0 * strapBVelZ + forceZ * 0.6) * dt;
      strapBX = THREE.MathUtils.clamp(strapBX + strapBVelX * dt, -0.65, 0.65);
      strapBZ = THREE.MathUtils.clamp(strapBZ + strapBVelZ * dt, -0.65, 0.65);

      strapPivotA.rotation.set(strapAX, 0, strapAZ);
      strapPivotB.rotation.set(strapBX, 0, strapBZ);
    },
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };

  return rig;
}
