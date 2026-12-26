import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createTextureBundle } from './textures';
import { createLanternAndHands } from './lanternAndHands';
import { createTestMap } from './testMap';

export type LightingMood = 'night' | 'dusk' | 'bright';

export interface CapturedPhoto {
  id: string;
  frameNumber: number;
  dataUrl: string;
  focalLength: number;
  focusDistance: number | null;
  mood: LightingMood;
  shutterSpeed: string;
  aperture: string;
  iso: number;
  capturedAt: string;
}

export interface CameraTelemetry {
  focalLength: number;
  focusDistance: number | null;
  shutterSpeed: string;
  aperture: string;
  iso: number;
  flashEnabled: boolean;
  mood: LightingMood;
  rollDeg: number;
}

export interface EngineCallbacks {
  onLockChange?: (locked: boolean) => void;
  onLanternChange?: (on: boolean) => void;
  onContextLost?: (lost: boolean) => void;
  onPhotoModeChange?: (active: boolean) => void;
  onViewfinderVisibleChange?: (visible: boolean) => void;
  onPhotoCaptured?: (photo: CapturedPhoto) => void;
  onShutterPress?: () => void;
  onShutterRelease?: () => void;
  onWindingChange?: (winding: boolean) => void;
  onCameraTelemetry?: (data: CameraTelemetry) => void;
}

export interface EngineController {
  setLanternOn: (on: boolean) => void;
  toggleLantern: () => void;
  setLightingMood: (mood: LightingMood) => void;
  setPhotoMode: (active: boolean) => void;
  togglePhotoMode: () => void;
  shootPhoto: () => void;
  setGalleryOpen: (open: boolean) => void;
  toggleFlash: () => void;
  resetPosition: () => void;
  requestPointerLock: () => void;
  dispose: () => void;
}

const FIXED_FOCAL_LENGTH = 50;
const SHUTTER_LAG_SECONDS = 0.11;
const SHUTTER_COOLDOWN_SECONDS = 0.85;

const MOOD_EXPOSURE: Record<LightingMood, { shutter: string; aperture: string; iso: number }> = {
  night: { shutter: '1/60', aperture: 'f/2.0', iso: 400 },
  dusk: { shutter: '1/125', aperture: 'f/2.8', iso: 400 },
  bright: { shutter: '1/500', aperture: 'f/5.6', iso: 400 },
};

const MOOD_PRESETS: Record<
  LightingMood,
  {
    bgTop: number;
    bgHorizon: number;
    fogColor: number;
    fogDensity: number;
    hemiSky: number;
    hemiGround: number;
    hemiIntensity: number;
    keyColor: number;
    keyIntensity: number;
    keyPos: [number, number, number];
    envIntensity: number;
    exposure: number;
    starOpacity: number;
  }
> = {
  night: {
    bgTop: 0x0a0f18,
    bgHorizon: 0x1a2333,
    fogColor: 0x161f2e,
    fogDensity: 0.026,
    hemiSky: 0x5c75a1,
    hemiGround: 0x1f222a,
    hemiIntensity: 0.55,
    keyColor: 0x9bb7e6,
    keyIntensity: 0.72,
    keyPos: [14, 22, 12],
    envIntensity: 0.28,
    exposure: 1.08,
    starOpacity: 0.65,
  },
  dusk: {
    bgTop: 0x1f2b46,
    bgHorizon: 0x5b4a5e,
    fogColor: 0x3b3648,
    fogDensity: 0.02,
    hemiSky: 0xa494be,
    hemiGround: 0x2c2833,
    hemiIntensity: 0.78,
    keyColor: 0xffb380,
    keyIntensity: 1.25,
    keyPos: [-18, 14, -10],
    envIntensity: 0.45,
    exposure: 1.05,
    starOpacity: 0.18,
  },
  bright: {
    bgTop: 0x7398c4,
    bgHorizon: 0xd0d9e4,
    fogColor: 0xc2ccd8,
    fogDensity: 0.014,
    hemiSky: 0xdce7f5,
    hemiGround: 0x616670,
    hemiIntensity: 1.15,
    keyColor: 0xfff3df,
    keyIntensity: 2.1,
    keyPos: [16, 26, 14],
    envIntensity: 0.72,
    exposure: 1.0,
    starOpacity: 0.0,
  },
};

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

// Reusable scratch math objects (zero GC in loop)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _wishDir = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _flameWorld = new THREE.Vector3();
const _clampedFlameWorld = new THREE.Vector3();
const _vmKeyDir = new THREE.Vector3();
const _invCamQuat = new THREE.Quaternion();
const _flashPos = new THREE.Vector3();
const _focusRaycaster = new THREE.Raycaster();
const _focusOrigin = new THREE.Vector2(0, 0);
const _focusHits: THREE.Intersection[] = [];

export function createFirstPersonEngine(
  container: HTMLElement,
  callbacks: EngineCallbacks = {}
): EngineController {
  const isSoftwareGl = detectSoftwareWebGL();
  const width = Math.max(1, container.clientWidth);
  const height = Math.max(1, container.clientHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = MOOD_PRESETS.night.exposure;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.autoClear = false;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.outline = 'none';
  renderer.domElement.style.cursor = 'grab';
  renderer.domElement.tabIndex = 0;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2(MOOD_PRESETS.night.fogColor, MOOD_PRESETS.night.fogDensity);
  scene.fog = fog;
  scene.background = new THREE.Color(MOOD_PRESETS.night.bgHorizon);

  // Environment reflection map for brass lantern, steel trim, and chrome calibration sphere
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = MOOD_PRESETS.night.envIntensity;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(68, width / height, 0.08, 140);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  // Dedicated no-clip overlay scene for hands & swinging lantern
  const viewmodelScene = new THREE.Scene();
  viewmodelScene.environment = envTarget.texture;
  viewmodelScene.environmentIntensity = MOOD_PRESETS.night.envIntensity * 1.15;

  const viewmodelCamera = new THREE.PerspectiveCamera(68, width / height, 0.03, 5);
  viewmodelScene.add(viewmodelCamera);

  // World-synced subtle lights inside the viewmodel overlay scene
  const vmHemiLight = new THREE.HemisphereLight(
    MOOD_PRESETS.night.hemiSky,
    MOOD_PRESETS.night.hemiGround,
    MOOD_PRESETS.night.hemiIntensity * 0.95
  );
  viewmodelScene.add(vmHemiLight);

  const vmKeyLight = new THREE.DirectionalLight(
    MOOD_PRESETS.night.keyColor,
    MOOD_PRESETS.night.keyIntensity * 0.85
  );
  viewmodelScene.add(vmKeyLight);

  // --- Lighting Rig (Cool Moonlight Key + Hemisphere Fill + Warm Lantern) ---
  const hemiLight = new THREE.HemisphereLight(
    MOOD_PRESETS.night.hemiSky,
    MOOD_PRESETS.night.hemiGround,
    MOOD_PRESETS.night.hemiIntensity
  );
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(
    MOOD_PRESETS.night.keyColor,
    MOOD_PRESETS.night.keyIntensity
  );
  keyLight.position.set(...MOOD_PRESETS.night.keyPos);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.width = 2048;
  keyLight.shadow.mapSize.height = 2048;
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 65;
  const sd = 20;
  keyLight.shadow.camera.left = -sd;
  keyLight.shadow.camera.right = sd;
  keyLight.shadow.camera.top = sd;
  keyLight.shadow.camera.bottom = -sd;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.025;
  scene.add(keyLight);

  // Subtle cool rim directional light from behind so silhouette of pillars/crates always reads
  const rimLight = new THREE.DirectionalLight(0x6b87b8, 0.35);
  rimLight.position.set(-14, 10, -18);
  scene.add(rimLight);

  // --- Gradient Sky Dome ---
  const skyGeo = new THREE.SphereGeometry(95, 24, 16);
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(MOOD_PRESETS.night.bgTop) },
    uHorizonColor: { value: new THREE.Color(MOOD_PRESETS.night.bgHorizon) },
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.58));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyDome);

  // --- Subtle Starfield ---
  const starCount = 260;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.18 + Math.random() * 0.82); // upper sky dome
    const r = 82;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xdbe7ff,
    size: 0.45,
    transparent: true,
    opacity: MOOD_PRESETS.night.starOpacity,
    depthWrite: false,
    fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);

  // --- Procedural Textures, Test Map, Lantern & Hands ---
  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
  const textures = createTextureBundle(maxAnisotropy);
  const testMap = createTestMap(textures);
  scene.add(testMap.group);

  const viewmodel = createLanternAndHands(textures, isSoftwareGl);
  viewmodelScene.add(viewmodel.root);

  // World-space lantern light synced every frame to the exact swinging flame position
  const worldLanternLight = new THREE.PointLight(0xffad52, 18.5, 22, 1.55);
  scene.add(worldLanternLight);

  // Transient hot-shoe strobe flash light for taking photos in dark areas
  const cameraFlashLight = new THREE.PointLight(0xfff4e0, 0, 26, 1.35);
  scene.add(cameraFlashLight);

  // --- Atmospheric Dust Motes around the test arena ---
  const moteCount = 90;
  const motePos = new Float32Array(moteCount * 3);
  const moteSeeds = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 18;
    motePos[i * 3 + 1] = 0.4 + Math.random() * 3.8;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 20;
    moteSeeds[i] = Math.random() * Math.PI * 2;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    map: textures.softGlow,
    color: 0xffd196,
    size: 0.11,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  scene.add(motes);

  // --- Grounded Explorer Physics & Input State (Firewatch + Amnesia + Hunt blend) ---
  const STAND_EYE = 1.65;
  const CROUCH_EYE = 1.04;
  const STAND_HEAD = 1.82;
  const CROUCH_HEAD = 1.18;
  const PLAYER_RADIUS = 0.42;
  const WALK_SPEED = 3.85;
  const SPRINT_SPEED = 6.35;
  const CROUCH_SPEED = 2.05;
  const GRAVITY = 22.8;
  const JUMP_VELOCITY = 6.85;
  const COYOTE_TIME = 0.11;
  const JUMP_BUFFER_TIME = 0.12;

  const spawnPos = new THREE.Vector3(0, 0, 7.5);
  const playerPos = spawnPos.clone();
  const velocity = new THREE.Vector3();
  let yaw = 0.08; // slightly aimed toward the left crate cluster & crouch arch
  let pitch = -0.05;
  let eyeHeight = STAND_EYE;
  let visualStepOffset = 0; // smooths stair risers & sudden slope transitions
  let prevFloorY = 0;
  let isGrounded = true;
  let isCrouching = false;
  let crouchToggled = false;
  let coyoteTimer = 0;
  let jumpBufferTimer = 0;
  let sprintMomentum = 0;
  let landingSlowTimer = 0;
  let slopeFactor = 1.0;
  let bobPhase = 0;
  let bobIntensity = 0;
  let breathPhase = 0;
  let landingDip = 0;
  let landingRoll = 0;
  let lookVelX = 0;
  let lookVelY = 0;
  let cameraRoll = 0;
  let cameraPitchOffset = 0;
  let lanternOn = true;
  let lanternBeforePhotoMode = true;
  let pointerLocked = false;
  let isDragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let dragDistance = 0;
  let currentFov = 68;
  let currentMood: LightingMood = 'night';
  let photoMode = false;
  let viewfinderVisible = false;
  let galleryOpen = false;
  let flashEnabled = false;
  let flashLightPower = 0;
  let shutterCooldown = 0;
  let captureDelayTimer = 0;
  let windingReported = false;
  let photoCounter = 0;
  let pendingCapture = false;
  let focusDistance: number | null = null;
  let focusTimer = 0;
  let rmbDownX = 0;
  let rmbDownY = 0;
  const captureCanvas = document.createElement('canvas');
  const captureCtx = captureCanvas.getContext('2d');

  const keys = new Set<string>();

  const applyCameraTransform = () => {
    _euler.set(pitch, yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(_euler);
    camera.position.set(playerPos.x, playerPos.y + eyeHeight - landingDip, playerPos.z);
  };

  applyCameraTransform();

  const applyMood = (mood: LightingMood) => {
    currentMood = mood;
    const p = MOOD_PRESETS[mood];
    fog.color.setHex(p.fogColor);
    fog.density = p.fogDensity;
    (scene.background as THREE.Color).setHex(p.bgHorizon);
    skyUniforms.uTopColor.value.setHex(p.bgTop);
    skyUniforms.uHorizonColor.value.setHex(p.bgHorizon);
    hemiLight.color.setHex(p.hemiSky);
    hemiLight.groundColor.setHex(p.hemiGround);
    hemiLight.intensity = p.hemiIntensity;
    keyLight.color.setHex(p.keyColor);
    keyLight.intensity = p.keyIntensity;
    keyLight.position.set(...p.keyPos);
    scene.environmentIntensity = p.envIntensity;
    viewmodelScene.environmentIntensity = p.envIntensity * 1.15;
    vmHemiLight.color.setHex(p.hemiSky);
    vmHemiLight.groundColor.setHex(p.hemiGround);
    vmHemiLight.intensity = p.hemiIntensity * 0.95;
    vmKeyLight.color.setHex(p.keyColor);
    vmKeyLight.intensity = p.keyIntensity * 0.85;
    renderer.toneMappingExposure = p.exposure;
    starMat.opacity = p.starOpacity;
    stars.visible = p.starOpacity > 0.01;
    moteMat.opacity = mood === 'night' ? 0.36 : mood === 'dusk' ? 0.24 : 0.0;
    motes.visible = mood !== 'bright';
  };

  const resetPosition = () => {
    playerPos.copy(spawnPos);
    velocity.set(0, 0, 0);
    yaw = 0.08;
    pitch = -0.05;
    eyeHeight = STAND_EYE;
    visualStepOffset = 0;
    prevFloorY = 0;
    isGrounded = true;
    isCrouching = false;
    crouchToggled = false;
    coyoteTimer = 0;
    jumpBufferTimer = 0;
    sprintMomentum = 0;
    landingSlowTimer = 0;
    slopeFactor = 1.0;
    bobPhase = 0;
    bobIntensity = 0;
    landingDip = 0;
    landingRoll = 0;
    cameraPitchOffset = 0;
    photoMode = false;
    viewfinderVisible = false;
    flashLightPower = 0;
    shutterCooldown = 0;
    captureDelayTimer = 0;
    windingReported = false;
    pendingCapture = false;
    lanternBeforePhotoMode = true;
    lanternOn = true;
    viewmodel.setLanternOn(true);
    callbacks.onLanternChange?.(true);
    callbacks.onWindingChange?.(false);
    callbacks.onPhotoModeChange?.(false);
    callbacks.onViewfinderVisibleChange?.(false);
    applyCameraTransform();
    viewmodel.resetPhysics();
  };

  const emitTelemetry = () => {
    const exp = MOOD_EXPOSURE[currentMood];
    callbacks.onCameraTelemetry?.({
      focalLength: FIXED_FOCAL_LENGTH,
      focusDistance,
      shutterSpeed: exp.shutter,
      aperture: exp.aperture,
      iso: exp.iso,
      flashEnabled,
      mood: currentMood,
      rollDeg: (cameraRoll + landingRoll) * (180 / Math.PI),
    });
  };

  const setPhotoMode = (active: boolean) => {
    if (photoMode === active) return;
    photoMode = active;
    if (!active) {
      captureDelayTimer = 0;
      pendingCapture = false;
      if (viewfinderVisible) {
        viewfinderVisible = false;
        callbacks.onViewfinderVisibleChange?.(false);
      }
      if (lanternBeforePhotoMode && !lanternOn) {
        lanternOn = true;
        viewmodel.setLanternOn(true);
        callbacks.onLanternChange?.(true);
      }
    } else {
      lanternBeforePhotoMode = lanternOn;
      if (lanternOn) {
        lanternOn = false;
        viewmodel.setLanternOn(false);
        callbacks.onLanternChange?.(false);
      }
      focusTimer = 0; // update distance promptly when entering
    }
    callbacks.onPhotoModeChange?.(active);
    emitTelemetry();
  };

  const togglePhotoMode = () => {
    setPhotoMode(!photoMode);
  };

  const toggleFlash = () => {
    flashEnabled = !flashEnabled;
    emitTelemetry();
  };

  const setGalleryOpen = (open: boolean) => {
    galleryOpen = open;
    if (open) {
      keys.clear();
      isDragging = false;
      renderer.domElement.style.cursor = 'default';
      if (document.pointerLockElement === renderer.domElement && typeof document.exitPointerLock === 'function') {
        document.exitPointerLock();
      }
    } else {
      renderer.domElement.style.cursor = pointerLocked || photoMode ? 'none' : 'grab';
      requestPointerLock();
    }
  };

  const shootPhoto = () => {
    if (!photoMode || galleryOpen || shutterCooldown > 0) return;
    shutterCooldown = SHUTTER_COOLDOWN_SECONDS;
    captureDelayTimer = SHUTTER_LAG_SECONDS;
    windingReported = true;
    callbacks.onWindingChange?.(true);
    callbacks.onShutterPress?.();
    viewmodel.triggerShutter();
  };

  const setLanternOn = (on: boolean) => {
    if (lanternOn === on) return;
    lanternOn = on;
    viewmodel.setLanternOn(on);
    callbacks.onLanternChange?.(on);
  };

  const toggleLantern = () => {
    setLanternOn(!lanternOn);
  };

  const requestPointerLock = () => {
    try {
      const el = renderer.domElement;
      if (typeof el.focus === 'function') {
        el.focus({ preventScroll: true });
      }
      if (document.pointerLockElement !== el && typeof el.requestPointerLock === 'function') {
        const res = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // Iframe sandbox or post-Esc cooldown may reject; next click retries seamlessly
          });
        }
      }
    } catch {
      // Fallback drag-to-look stays active
    }
  };

  // --- Input Event Handlers ---
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (galleryOpen) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    if (!e.repeat) {
      if (e.code === 'KeyQ' && photoMode) {
        toggleFlash();
      }
      if (e.code === 'KeyF') {
        if (photoMode) toggleFlash();
        else toggleLantern();
      }
      if (e.code === 'KeyR') resetPosition();
      if (e.code === 'KeyC') crouchToggled = !crouchToggled;
      if (e.code === 'Space') jumpBufferTimer = JUMP_BUFFER_TIME;
      if (e.code === 'Escape' && photoMode && !pointerLocked) {
        setPhotoMode(false);
      }
    }
    keys.add(e.code);
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };

  const onBlur = () => {
    keys.clear();
    isDragging = false;
  };

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  const syncCursor = () => {
    if (galleryOpen) {
      renderer.domElement.style.cursor = 'default';
    } else if (pointerLocked || photoMode) {
      renderer.domElement.style.cursor = 'none';
    } else if (isDragging) {
      renderer.domElement.style.cursor = 'grabbing';
    } else {
      renderer.domElement.style.cursor = 'grab';
    }
  };

  const onPointerLockChange = () => {
    pointerLocked = document.pointerLockElement === renderer.domElement;
    syncCursor();
    callbacks.onLockChange?.(pointerLocked);
  };

  const onPointerLockError = () => {
    pointerLocked = false;
    syncCursor();
  };

  const onMouseMove = (e: MouseEvent) => {
    if (galleryOpen) return;
    const sens = photoMode ? 0.0019 : 0.0022;
    if (pointerLocked) {
      const dx = e.movementX || 0;
      const dy = e.movementY || 0;
      yaw -= dx * sens;
      pitch = THREE.MathUtils.clamp(pitch - dy * sens, -Math.PI * 0.46, Math.PI * 0.46);
      lookVelX = THREE.MathUtils.clamp(lookVelX + dx * 0.085, -2.4, 2.4);
      lookVelY = THREE.MathUtils.clamp(lookVelY + dy * 0.085, -2.4, 2.4);
    } else if (isDragging) {
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      dragDistance += Math.abs(dx) + Math.abs(dy);
      yaw -= dx * sens * 1.15;
      pitch = THREE.MathUtils.clamp(pitch - dy * sens * 1.15, -Math.PI * 0.46, Math.PI * 0.46);
      lookVelX = THREE.MathUtils.clamp(lookVelX + dx * 0.09, -2.4, 2.4);
      lookVelY = THREE.MathUtils.clamp(lookVelY + dy * 0.09, -2.4, 2.4);
    }
  };

  const onMouseDown = () => {
    if (galleryOpen || pointerLocked) return;
    requestPointerLock();
  };

  const onCanvasClick = () => {
    if (galleryOpen || pointerLocked) return;
    requestPointerLock();
  };

  const onPointerDown = (e: PointerEvent) => {
    if (galleryOpen) return;

    // Immediately lock the cursor on any click on the game screen
    if (!pointerLocked && (e.button === 0 || e.button === 2)) {
      requestPointerLock();
    }

    if (e.button === 2) {
      rmbDownX = e.clientX;
      rmbDownY = e.clientY;
      return;
    }
    if (e.button !== 0) return;

    // When pointer-locked inside photographer mode, shoot immediately on LMB press
    if (pointerLocked && photoMode) {
      shootPhoto();
      return;
    }

    isDragging = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    dragDistance = 0;
    syncCursor();
  };

  const onPointerUp = (e: PointerEvent) => {
    if (galleryOpen) return;
    if (e.button === 2) {
      const moved = Math.hypot(e.clientX - rmbDownX, e.clientY - rmbDownY);
      if (moved < 10) {
        togglePhotoMode();
        syncCursor();
      }
      return;
    }
    if (e.button !== 0) return;

    const wasClick = isDragging && dragDistance < 6 && !pointerLocked;
    isDragging = false;
    syncCursor();
    if (wasClick && photoMode) {
      shootPhoto();
    }
  };

  const onResize = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    viewmodelCamera.aspect = w / h;
    viewmodelCamera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
    callbacks.onContextLost?.(true);
  };

  const onContextRestored = () => {
    callbacks.onContextLost?.(false);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('resize', onResize);
  window.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  document.addEventListener('pointerlockerror', onPointerLockError);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('mousedown', onMouseDown);
  renderer.domElement.addEventListener('click', onCanvasClick);
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

  // Pre-compile shaders once on hardware GPUs
  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
    renderer.compile(viewmodelScene, viewmodelCamera);
  }

  // --- Animation Loop with Software-WebGL Pacing ---
  let disposed = false;
  let frameId = 0;
  let lastNow = performance.now();
  let elapsed = 0;

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  };

  const tick = () => {
    if (disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;
    elapsed += dt;

    // Optional keyboard turning (Q / E — Q switches Flash mode while in camera mode)
    if (keys.has('KeyQ') && !photoMode) {
      yaw += 1.9 * dt;
      lookVelX = THREE.MathUtils.damp(lookVelX, -0.45, 10, dt);
    }
    if (keys.has('KeyE')) {
      yaw -= 1.9 * dt;
      lookVelX = THREE.MathUtils.damp(lookVelX, 0.45, 10, dt);
    }

    // Input direction
    const moveF = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const moveR = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const hasMoveInput = moveF !== 0 || moveR !== 0;

    // Dual-mode stealth crouch: tap C to toggle, or hold Ctrl
    const holdCrouch = keys.has('ControlLeft') || keys.has('ControlRight');
    const ceilingY = testMap.sampleCeilingHeight(playerPos.x, playerPos.z, playerPos.y, PLAYER_RADIUS * 0.85);
    const forcedCrouch = ceilingY < playerPos.y + STAND_HEAD + 0.04;

    const shiftHeld = keys.has('ShiftLeft') || keys.has('ShiftRight');
    // Sprinting forward cleanly stands you back up from toggled crouch when headroom allows
    if (shiftHeld && moveF > 0 && !holdCrouch && !forcedCrouch) {
      crouchToggled = false;
    }

    const prevCrouching = isCrouching;
    isCrouching = crouchToggled || holdCrouch || forcedCrouch;
    // Subtle weighted knee settle when dropping into crouch
    if (isCrouching && !prevCrouching && isGrounded) {
      landingDip = Math.max(landingDip, 0.032);
    }

    // Progressive sprint momentum build (paused while looking through the viewfinder)
    const wantsSprint = shiftHeld && !isCrouching && !photoMode && moveF > 0;
    const sprintTarget = wantsSprint && isGrounded ? 1 : wantsSprint ? sprintMomentum * 0.92 : 0;
    sprintMomentum = THREE.MathUtils.damp(sprintMomentum, sprintTarget, wantsSprint ? 3.8 : 7.5, dt);

    // Grounded directional weighting (slower backing up & subtle strafe weight like Hunt / Amnesia)
    const fwdWeight = moveF < 0 ? 0.78 : 1.0;
    const strafeWeight = wantsSprint ? 0.72 : 0.88;

    _forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    _right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    _wishDir.set(0, 0, 0);
    if (moveF !== 0) _wishDir.addScaledVector(_forward, moveF * fwdWeight);
    if (moveR !== 0) _wishDir.addScaledVector(_right, moveR * strafeWeight);
    if (_wishDir.lengthSq() > 1) _wishDir.normalize();

    // Speed envelope: crouch, photographer steadiness, progressive sprint, landing recovery, slope resistance
    landingSlowTimer = Math.max(0, landingSlowTimer - dt);
    const landingSlowMult = landingSlowTimer > 0 ? THREE.MathUtils.lerp(1.0, 0.58, landingSlowTimer / 0.24) : 1.0;
    const baseSpeed = isCrouching
      ? CROUCH_SPEED
      : THREE.MathUtils.lerp(WALK_SPEED, SPRINT_SPEED, sprintMomentum);
    const photoSpeedMult = photoMode ? 0.58 : 1.0;
    const targetSpeed = baseSpeed * landingSlowMult * slopeFactor * photoSpeedMult;

    // Asymmetric grounded inertia: smooth weighty acceleration, slightly firmer foot-plant braking
    const targetVx = _wishDir.x * targetSpeed;
    const targetVz = _wishDir.z * targetSpeed;
    const accelLambda = isGrounded
      ? hasMoveInput
        ? isCrouching
          ? 8.5
          : wantsSprint
            ? 6.4
            : 7.8
        : 9.8
      : 2.6;
    velocity.x = THREE.MathUtils.damp(velocity.x, targetVx, accelLambda, dt);
    velocity.z = THREE.MathUtils.damp(velocity.z, targetVz, accelLambda, dt);

    // Coyote time + jump buffering for natural ledge/root hops
    if (isGrounded) {
      coyoteTimer = COYOTE_TIME;
    } else {
      coyoteTimer = Math.max(0, coyoteTimer - dt);
    }
    jumpBufferTimer = Math.max(0, jumpBufferTimer - dt);

    if (jumpBufferTimer > 0 && coyoteTimer > 0 && !forcedCrouch) {
      // Jumping stands you up out of toggle crouch if headroom is clear
      if (crouchToggled) {
        crouchToggled = false;
        isCrouching = holdCrouch;
      }
      velocity.y = JUMP_VELOCITY * (wantsSprint ? 1.03 : 0.98);
      isGrounded = false;
      coyoteTimer = 0;
      jumpBufferTimer = 0;
      cameraPitchOffset = THREE.MathUtils.clamp(cameraPitchOffset + 0.018, -0.05, 0.05);
    }

    // Gravity
    velocity.y -= GRAVITY * dt;

    // Integrate horizontal & resolve wall/pillar collisions
    const nextX = playerPos.x + velocity.x * dt;
    const nextZ = playerPos.z + velocity.z * dt;
    const headY = playerPos.y + (isCrouching ? CROUCH_HEAD : STAND_HEAD);
    const resolved = testMap.resolveHorizontal(nextX, nextZ, playerPos.y, headY, PLAYER_RADIUS);
    playerPos.x = resolved.x;
    playerPos.z = resolved.z;

    // Integrate vertical & sample walkable floor/ramps/stairs
    const prevGroundY = playerPos.y;
    playerPos.y += velocity.y * dt;
    const floorY = testMap.sampleFloorHeight(playerPos.x, playerPos.z, prevGroundY, PLAYER_RADIUS * 0.78);

    // Ceiling bump while jumping
    if (velocity.y > 0 && playerPos.y + (isCrouching ? CROUCH_HEAD : STAND_HEAD) > ceilingY) {
      playerPos.y = ceilingY - (isCrouching ? CROUCH_HEAD : STAND_HEAD);
      velocity.y = 0;
    }

    let landingKick = 0;
    if (playerPos.y <= floorY) {
      if (!isGrounded && velocity.y < -2.6) {
        landingKick = Math.min(1.0, Math.abs(velocity.y) / 9.5);
        landingDip = Math.min(0.145, landingKick * 0.115);
        landingRoll = (Math.random() - 0.5) * 0.022 * landingKick;
        cameraPitchOffset = -landingKick * 0.028;
        if (landingKick > 0.42) {
          landingSlowTimer = 0.24 * landingKick;
          sprintMomentum *= 0.45;
        }
      }
      // Smooth sudden stair-riser vertical snaps so climbing steps feels fluid
      const stepDelta = floorY - prevFloorY;
      if (isGrounded && Math.abs(stepDelta) > 0.04 && Math.abs(stepDelta) < 0.45) {
        visualStepOffset = THREE.MathUtils.clamp(visualStepOffset - stepDelta, -0.34, 0.34);
      }
      playerPos.y = floorY;
      velocity.y = 0;
      isGrounded = true;
    } else if (isGrounded && playerPos.y - floorY < 0.3 && velocity.y <= 0) {
      // Stick smoothly walking down ramps/steps with vertical smoothing
      const stepDelta = floorY - prevFloorY;
      if (Math.abs(stepDelta) > 0.04 && Math.abs(stepDelta) < 0.45) {
        visualStepOffset = THREE.MathUtils.clamp(visualStepOffset - stepDelta, -0.34, 0.34);
      }
      playerPos.y = floorY;
      velocity.y = 0;
    } else {
      isGrounded = false;
    }

    // Slope speed feedback (slightly tougher climbing uphill, easy downhill flow)
    const rawSlope = (floorY - prevFloorY) / Math.max(0.01, Math.hypot(velocity.x, velocity.z) * dt + 0.001);
    const targetSlopeFactor = isGrounded
      ? THREE.MathUtils.clamp(1.0 - rawSlope * 0.28, 0.84, 1.06)
      : 1.0;
    slopeFactor = THREE.MathUtils.damp(slopeFactor, targetSlopeFactor, 5.5, dt);
    prevFloorY = playerPos.y;

    // Eye height, stair smoothing, landing dip & pitch settle
    const targetEye = isCrouching ? CROUCH_EYE : STAND_EYE;
    const eyeLambda = isCrouching ? 6.8 : 5.8;
    eyeHeight = THREE.MathUtils.damp(eyeHeight, targetEye, eyeLambda, dt);
    visualStepOffset = THREE.MathUtils.damp(visualStepOffset, 0, 12.5, dt);
    landingDip = THREE.MathUtils.damp(landingDip, 0, 7.2, dt);
    landingRoll = THREE.MathUtils.damp(landingRoll, 0, 8.5, dt);
    cameraPitchOffset = THREE.MathUtils.damp(cameraPitchOffset, 0, 9.0, dt);

    // Smooth organic gait bob + subtle idle breathing (never snaps abruptly on accel/decel!)
    const horizSpeed = Math.hypot(velocity.x, velocity.z);
    const targetBobIntensity = isGrounded ? THREE.MathUtils.clamp(horizSpeed / WALK_SPEED, 0, 1.3) : 0;
    bobIntensity = THREE.MathUtils.damp(bobIntensity, targetBobIntensity, 5.5, dt);
    if (isGrounded && bobIntensity > 0.02) {
      const bobFreq = THREE.MathUtils.lerp(6.8, 10.2, sprintMomentum) * (isCrouching ? 0.72 : 1.0);
      bobPhase += dt * bobFreq * Math.min(1, bobIntensity * 1.15);
    }

    const breathFreq = isCrouching ? 1.1 : 1.35 + sprintMomentum * 0.65;
    breathPhase += dt * breathFreq;
    const breathAmp = isCrouching ? 0.0038 : 0.0062 + sprintMomentum * 0.004;
    const breathY = Math.sin(breathPhase) * breathAmp;
    const breathPitch = Math.cos(breathPhase * 0.95) * breathAmp * 0.35;

    // Dynamic FOV: widens softly on sprint, stays natural and unzoomed in photographer mode
    const baseTargetFov = photoMode
      ? 68
      : 68 + sprintMomentum * 5.0 - (isCrouching ? 1.5 : 0);
    const nextFov = THREE.MathUtils.damp(currentFov, baseTargetFov, 6, dt);
    if (Math.abs(nextFov - currentFov) > 0.02) {
      currentFov = nextFov;
      camera.fov = currentFov;
      camera.updateProjectionMatrix();
      viewmodelCamera.fov = currentFov;
      viewmodelCamera.updateProjectionMatrix();
    }

    // Apply grounded camera transform: silky velocity-weighted bob + lateral strafe lean
    _right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    const latSpeedNorm = THREE.MathUtils.clamp((velocity.x * _right.x + velocity.z * _right.z) / WALK_SPEED, -1.2, 1.2);
    const photoSteadyScale = photoMode ? 0.34 : 1.0;
    const crouchBobScale = (isCrouching ? 0.58 : 1.0) * photoSteadyScale;
    const headBobY = Math.sin(bobPhase * 2) * 0.022 * bobIntensity * crouchBobScale;
    const headBobX = Math.cos(bobPhase) * 0.01 * bobIntensity * crouchBobScale;
    const headBobRoll = Math.cos(bobPhase) * 0.0045 * bobIntensity * crouchBobScale;
    const targetRoll = THREE.MathUtils.clamp(-latSpeedNorm * 0.018 - lookVelX * 0.0075, -0.036, 0.036) * photoSteadyScale;
    cameraRoll = THREE.MathUtils.damp(cameraRoll, targetRoll, 5.2, dt);

    _euler.set(pitch + cameraPitchOffset + breathPitch, yaw, cameraRoll + headBobRoll + landingRoll, 'YXZ');
    camera.quaternion.setFromEuler(_euler);

    camera.position.set(
      playerPos.x + _right.x * headBobX,
      playerPos.y + eyeHeight + visualStepOffset - landingDip + headBobY + breathY,
      playerPos.z + _right.z * headBobX
    );

    // Smooth look velocity decay (slower decay lets hand springs breathe naturally!)
    lookVelX = THREE.MathUtils.damp(lookVelX, 0, 8.2, dt);
    lookVelY = THREE.MathUtils.damp(lookVelY, 0, 8.2, dt);

    // Update gravity-aligned dual-pivot swinging lantern & organic hands
    viewmodel.update({
      time: elapsed,
      delta: dt,
      moveSpeed: horizSpeed,
      maxWalkSpeed: WALK_SPEED,
      isGrounded,
      isSprinting: wantsSprint,
      isCrouching,
      bobPhase,
      lookVelX,
      lookVelY,
      landingKick,
      lanternOn,
      aspect: camera.aspect,
      worldPitch: pitch,
      worldCamera: camera,
      moveRight: moveR,
      sprintMomentum,
      landingSlow: landingSlowTimer > 0 ? landingSlowTimer / 0.24 : 0,
      photoMode,
    });

    // Update viewfinder visibility smoothly once the camera raises up to eye level
    const shouldShowViewfinder = photoMode && viewmodel.raiseBlend > 0.68;
    if (shouldShowViewfinder !== viewfinderVisible) {
      viewfinderVisible = shouldShowViewfinder;
      callbacks.onViewfinderVisibleChange?.(viewfinderVisible);
    }

    // Shutter-release lag timer: brief mechanical mirror-up delay before flash & exposure fire
    if (captureDelayTimer > 0) {
      captureDelayTimer -= dt;
      if (captureDelayTimer <= 0) {
        captureDelayTimer = 0;
        pendingCapture = true;
        if (flashEnabled) {
          flashLightPower = currentMood === 'bright' ? 14 : 46;
        }
        cameraPitchOffset = THREE.MathUtils.clamp(cameraPitchOffset + 0.015, -0.05, 0.05);
        callbacks.onShutterRelease?.();
      }
    }

    shutterCooldown = Math.max(0, shutterCooldown - dt);
    if (shutterCooldown === 0 && windingReported) {
      windingReported = false;
      callbacks.onWindingChange?.(false);
    }

    // Sync world-space lantern PointLight clamped cleanly outside walls, crates, ramps & floors
    _flameWorld.copy(viewmodel.flameLocalPosition).applyMatrix4(camera.matrixWorld);
    testMap.clampLightPosition(camera.position, _flameWorld, _clampedFlameWorld, 0.24);
    worldLanternLight.position.copy(_clampedFlameWorld);
    worldLanternLight.intensity = viewmodel.lanternIntensity;
    worldLanternLight.color.copy(viewmodel.lanternColor);

    // Sync transient hot-shoe flash light right in front of the camera lens
    if (flashLightPower > 0.05) {
      _flashPos.set(0, 0.06, -0.35).applyMatrix4(camera.matrixWorld);
      testMap.clampLightPosition(camera.position, _flashPos, cameraFlashLight.position, 0.16);
      cameraFlashLight.intensity = flashLightPower;
      flashLightPower = THREE.MathUtils.damp(flashLightPower, 0, 16, dt);
    } else {
      flashLightPower = 0;
      cameraFlashLight.intensity = 0;
    }

    // Throttled live focus distance raycast while in photographer mode
    if (photoMode) {
      focusTimer -= dt;
      if (focusTimer <= 0) {
        focusTimer = 0.12;
        _focusRaycaster.setFromCamera(_focusOrigin, camera);
        _focusHits.length = 0;
        _focusRaycaster.intersectObjects(testMap.group.children, true, _focusHits);
        const hit = _focusHits[0];
        focusDistance = hit && hit.distance < 48 ? hit.distance : null;
        emitTelemetry();
      }
    }

    // Sync directional key light direction inside viewmodelScene so hands match world lighting
    _invCamQuat.copy(camera.quaternion).invert();
    _vmKeyDir.copy(keyLight.position).normalize().applyQuaternion(_invCamQuat);
    vmKeyLight.position.copy(_vmKeyDir).multiplyScalar(5);

    // Subtle drift on atmospheric dust motes
    if (motes.visible) {
      const posAttr = moteGeo.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < moteCount; i++) {
        const s = moteSeeds[i];
        arr[i * 3 + 1] += Math.sin(elapsed * 0.45 + s) * 0.08 * dt;
        arr[i * 3] += Math.cos(elapsed * 0.25 + s * 1.3) * 0.05 * dt;
      }
      posAttr.needsUpdate = true;
    }

    // Keep sky dome centered on camera
    skyDome.position.copy(camera.position);
    stars.position.copy(camera.position);

    // Two-pass render: World pass -> (optional clean photo capture!) -> clear depth -> Viewmodel pass
    renderer.clear();
    renderer.render(scene, camera);

    if (pendingCapture) {
      pendingCapture = false;
      try {
        // Crop cleanly to the centered 1:1 square viewfinder window inside the semi-transparent bars
        const src = renderer.domElement;
        const srcW = src.width;
        const srcH = src.height;
        const targetAspect = 1;
        const srcAspect = srcW / Math.max(1, srcH);

        let cropW = srcW;
        let cropH = srcH;
        let cropX = 0;
        let cropY = 0;
        if (srcAspect > targetAspect) {
          cropW = srcH;
          cropX = Math.round((srcW - cropW) * 0.5);
        } else {
          cropH = srcW;
          cropY = Math.round((srcH - cropH) * 0.5);
        }

        let dataUrl: string;
        if (captureCtx) {
          const outW = Math.min(1080, cropW);
          const outH = outW;
          if (captureCanvas.width !== outW || captureCanvas.height !== outH) {
            captureCanvas.width = outW;
            captureCanvas.height = outH;
          }
          captureCtx.drawImage(src, cropX, cropY, cropW, cropH, 0, 0, outW, outH);
          dataUrl = captureCanvas.toDataURL('image/jpeg', 0.9);
        } else {
          dataUrl = src.toDataURL('image/jpeg', 0.9);
        }

        photoCounter += 1;
        const exp = MOOD_EXPOSURE[currentMood];
        const nowTime = new Date();
        const hh = String(nowTime.getHours()).padStart(2, '0');
        const mm = String(nowTime.getMinutes()).padStart(2, '0');
        const ss = String(nowTime.getSeconds()).padStart(2, '0');
        callbacks.onPhotoCaptured?.({
          id: `shot-${photoCounter}-${Date.now()}`,
          frameNumber: photoCounter,
          dataUrl,
          focalLength: FIXED_FOCAL_LENGTH,
          focusDistance,
          mood: currentMood,
          shutterSpeed: exp.shutter,
          aperture: exp.aperture,
          iso: exp.iso,
          capturedAt: `${hh}:${mm}:${ss}`,
        });
      } catch {
        // Ignore capture failure if canvas is tainted or context is lost
      }
    }

    // Hide the 3D viewmodel when looking fully through the optical viewfinder overlay
    if (!viewfinderVisible) {
      renderer.clearDepth();
      renderer.render(viewmodelScene, viewmodelCamera);
    }

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  };

  tick();

  return {
    setLanternOn,
    toggleLantern,
    setLightingMood: applyMood,
    setPhotoMode,
    togglePhotoMode,
    shootPhoto,
    setGalleryOpen,
    toggleFlash,
    resetPosition,
    requestPointerLock,
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);

      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('pointerlockerror', onPointerLockError);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      renderer.domElement.removeEventListener('click', onCanvasClick);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      viewmodel.dispose();
      testMap.dispose();
      textures.dispose();

      skyGeo.dispose();
      skyMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      moteGeo.dispose();
      moteMat.dispose();
      envTarget.dispose();

      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
