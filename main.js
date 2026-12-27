import * as THREE from "three";
import "./style.css";
import gsap from "gsap";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/Addons.js";
import Shepherd from "shepherd.js";
import "shepherd.js/dist/css/shepherd.css";

// Create the scene
const scene = new THREE.Scene();

// Add camera
const camera = new THREE.PerspectiveCamera(
  50,
  window.innerWidth / window.innerHeight,
  0.1,
  1500
);
camera.position.set(0.5, 0, 25);
scene.add(camera);

// Add renderer
const renderer = new THREE.WebGLRenderer({
  antialias: (window.devicePixelRatio || 1) <= 1,
  powerPreference: "high-performance",
  canvas: document.getElementById("webgl"),
});
const isLowPowerDevice = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isLowPowerDevice ? 1.25 : 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.45;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

// Raycaster for collision detection
const raycaster = new THREE.Raycaster();
const collisionObjects = []; // this array stores objects to check for collision
const collisionMeshSet = new Set();

function registerCollisionMesh(child) {
  if (!collisionMeshSet.has(child)) {
    collisionMeshSet.add(child);
    collisionObjects.push(child);
  }
}

// Three.js raycasts ignore object.visible, so filter out hidden LOD/interior meshes.
function isVisibleInScene(obj) {
  let cur = obj;
  while (cur) {
    if (cur.visible === false) return false;
    cur = cur.parent;
  }
  return true;
}

function firstVisibleHit(hits) {
  for (const hit of hits) {
    if (isVisibleInScene(hit.object)) return hit;
  }
  return null;
}

let tree;
// Load the GLTF model

let item;
const LM = new THREE.LoadingManager();
LM.onStart = function (url, itemsLoaded, itemsTotal) {
  item = itemsTotal;
  document.getElementById("loadingP").style.display = "block";
};
LM.onProgress = (Loaded, total) => {
  let count = total * 4;
  const status =
    count < 10
      ? "Loading assets..."
      : count < 30
      ? "Preparing environment..."
      : count < 75
      ? "Setting up buildings..."
      : "Almost ready...";
  document.getElementById("count").innerText = status + " " + count + "%";
  console.log(count);
};
LM.onLoad = function () {
  console.log(item);
  if (item >= 1) {
    document.getElementById("firstLoad").style.display = "none";
    document.getElementById("secLoad").style.display = "block";
    document.getElementById("afterLoad").style.display = "block";
    tl.fromTo("#secLoad", { opacity: 0 }, { opacity: 1 });

    let myStart = 0;
    document.getElementById("secLoad").addEventListener("click", () => {
      if (myStart < 1) {
        t3.fromTo("#loadingP", { display: "block" }, { display: "none" });
        t2.fromTo("#loadingP", { opacity: 1 }, { opacity: 0 });
        t3.fromTo("#secLoad", { display: "block" }, { display: "none" });
        startGame();
        myStart += 2;
      }
    });
  }
};
const ASSET_BASE = import.meta.env.BASE_URL || "/";
const assetUrl = (p) => `${ASSET_BASE}${String(p).replace(/^\/+/, "")}`;

// One shared DRACO decoder (local WASM, no external CDN dependency) with a
// bounded worker pool avoids spawning dozens of decoders during startup.
const sharedDracoLoader = new DRACOLoader();
sharedDracoLoader.setDecoderPath(assetUrl("draco/"));
sharedDracoLoader.setWorkerLimit(2);

const makeModelLoader = (manager) => {
  const gltfLoader = new GLTFLoader(manager);
  gltfLoader.setDRACOLoader(sharedDracoLoader);
  return gltfLoader;
};

const loader = makeModelLoader(LM);

let buildings = [];
let planeTrees = [];
let infoBlocks = [];
let hidePlaceholder = [];

let fb1Model;
loader.load(
  assetUrl("models/land2.gltf"),
  (gltf) => {
    sanitizeBrandingMeshes(gltf.scene);
    const model = gltf.scene;
    tree = model.getObjectByName("tree1");

    model.traverse((child) => {
      if (
        child.name.includes("Oak") ||
        child.name.includes("oak") ||
        child.name.includes("pine")
      ) {
        planeTrees.push(child);
      }
    });

    // Populate collisionObjects with scene objects
    model.traverse((child) => {
      if (child.name.includes("arr")) {
        child.visible = false;
      }

      if (child.isMesh) {
        registerCollisionMesh(child);
      }
    });

    //for my infoBlocks
    model.traverse((child) => {
      if (child.name.includes("Block")) {
        infoBlocks.push(child);
      }
      if (child.name.includes("placeHolder")) {
        hidePlaceholder.push(child);
      }
    });

    model.traverse((child) => {
      if (child.name.includes("node")) {
        // console.log(child.name, "and", child.position);
        child.visible = false;
      }
    });

    scene.add(model);
  },
  undefined,
  (error) => {
    console.error(error);
    // Show the 2D map as fallback
    handleModelLoadError();
    showMap();
    document.getElementById("Mainmap").style.display = "block";
  }
);

let fb1Inner;
const loader2 = makeModelLoader();

loader2.load(
  assetUrl("models/innerFb1.gltf"),
  (gltf) => {
    sanitizeBrandingMeshes(gltf.scene);
    const model = gltf.scene;
    model.visible = false;
    //fb1_innerStuff
    fb1Inner = model;

    scene.add(model);
  },
  undefined,
  (error) => {
    console.error(error);
  }
);

const loader3 = makeModelLoader();

let model1;
loader3.load(
  assetUrl("models/backBuildings.gltf"),
  (gltf) => {
    sanitizeBrandingMeshes(gltf.scene);
    model1 = gltf.scene;
    model1.visible = false;
    // Lab1;
    // Lab2;
    // Fsnlt;
    // Office;

    model1.traverse((child) => {
      if (child.isMesh) {
        registerCollisionMesh(child);
      }
    });

    scene.add(model1);
  },
  undefined,
  (error) => {
    console.error(error);
  }
);

const loader4 = makeModelLoader();

let model2;
loader4.load(
  assetUrl("models/backBuildingsOPTI.gltf"),
  (gltf) => {
    sanitizeBrandingMeshes(gltf.scene);
    model2 = gltf.scene;

    // Lab1OPTI;
    // Lab2OPTI;
    // FsnltOPTI;
    // OfficeOPTI;

    model2.traverse((child) => {
      if (child.isMesh) {
        registerCollisionMesh(child);
      }
    });

    scene.add(model2);
  },
  undefined,
  (error) => {
    console.error(error);
  }
);

const loader5 = makeModelLoader();

let model5;
loader5.load(
  assetUrl("models/secLoad.gltf"),
  (gltf) => {
    sanitizeBrandingMeshes(gltf.scene);
    model5 = gltf.scene;
    //library
    //fountainB
    //sugBuilds

    model5.traverse((child) => {
      if (child.isMesh) {
        registerCollisionMesh(child);
      }
    });

    scene.add(model5);
  },
  undefined,
  (error) => {
    console.error(error);
  }
);

const loader6 = makeModelLoader();
let model6;
loader6.load(
  assetUrl("models/thirdLoad.gltf"),
  (gltf) => {
    sanitizeBrandingMeshes(gltf.scene);
    model6 = gltf.scene;
    //BruceP
    //law
    //fb1

    model6.traverse((child) => {
      if (child.isMesh) {
        registerCollisionMesh(child);
      }

      if (child.name == "mainbuilding") {
        fb1Model = child;
      }
    });
    if (hidePlaceholder) {
      hidePlaceholder.forEach((element) => {
        if (element.name == "placeHolder003") {
          element.visible = false;
          //continue from here
        }
      });
    }

    scene.add(model6);
  },
  undefined,
  (error) => {
    console.error(error);
  }
);

const loader7 = makeModelLoader();
let model7;
loader7.load(
  assetUrl("models/fouthLoad.gltf"),
  (gltf) => {
    sanitizeBrandingMeshes(gltf.scene);
    model7 = gltf.scene;
    //fb3,fb2,lta,ltb,Sports

    model7.traverse((child) => {
      if (child.isMesh) {
        registerCollisionMesh(child);
      }
    });

    scene.add(model7);
    if (hidePlaceholder) {
      hidePlaceholder.forEach((element) => {
        element.visible = false;
      });
    }
  },
  undefined,
  (error) => {
    console.error(error);
  }
);

const loader8 = makeModelLoader();
let model8;
loader8.load(
  assetUrl("models/fifthLoad.gltf"),
  (gltf) => {
    sanitizeBrandingMeshes(gltf.scene);
    model8 = gltf.scene;
    //extras

    model8.traverse((child) => {
      if (child.isMesh) {
        registerCollisionMesh(child);
      }
    });

    scene.add(model8);
  },
  undefined,
  (error) => {
    console.error(error);
  }
);
// LOD switching by cached center distance (computing Box3.setFromObject every
// frame was a major CPU stutter near the back buildings).
const lodCenterCache = new WeakMap();
function getModelCenter(model) {
  let center = lodCenterCache.get(model);
  if (!center) {
    center = new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3());
    lodCenterCache.set(model, center);
  }
  return center;
}

function myLOD(threshold, highModel, lowModel) {
  if (!highModel || !lowModel) return;
  const center = getModelCenter(highModel);
  const distSq = camera.position.distanceToSquared(center);
  const thresholdSq = threshold * threshold;
  // Only update visibility when crossing the threshold (hysteresis avoids flicker).
  if (distSq < (thresholdSq * 0.92) && !highModel.visible) {
    highModel.visible = true;
    lowModel.visible = false;
  } else if (distSq > (thresholdSq * 1.08) && highModel.visible) {
    highModel.visible = false;
    lowModel.visible = true;
  }
}

// 2:00 AM night atmosphere: light fog + cool moonlight + soft fill (readable, not pitch-black)
scene.fog = new THREE.FogExp2(0x17284c, 0.0013);

const light = new THREE.DirectionalLight(0xbcd2f5, 1.25);
light.position.set(80, 140, 60);
light.castShadow = false; // shadow maps are disabled; avoid shadow bookkeeping
scene.add(light);

const nightHemiLight = new THREE.HemisphereLight(0x4a6696, 0x1d2a44, 1.0);
scene.add(nightHemiLight);

// Gentle base fill so shaded walls and roads remain legible at night
const nightFillLight = new THREE.AmbientLight(0x8fa8cc, 0.3);
scene.add(nightFillLight);

// Warm emergency glow pooled into 2 point lights positioned at the nearest
// mission entrances. Keeping the light count constant avoids shader recompiles
// and cuts per-fragment lighting cost across the whole campus.
const EMERGENCY_LIGHT_COUNT = 2;
const emergencyLights = [];
const emergencyEntries = [];
function createCampusEmergencyLights() {
  ['build1', 'build2', 'build9', 'build11', 'build15'].forEach((id) => {
    const entry = getEntranceForBuilding(id);
    if (entry) emergencyEntries.push(entry);
  });
  for (let i = 0; i < EMERGENCY_LIGHT_COUNT; i++) {
    const lamp = new THREE.PointLight(0xffc07a, 0, 46, 1.6);
    scene.add(lamp);
    emergencyLights.push(lamp);
  }
}

let _lastEmergencyLightTick = 0;
function updateEmergencyLights(now) {
  if (now - _lastEmergencyLightTick < 250 || emergencyLights.length === 0) return;
  _lastEmergencyLightTick = now;
  const ranked = emergencyEntries
    .map((entry) => ({
      entry,
      distSq: (camera.position.x - entry.x) ** 2 + (camera.position.z - entry.z) ** 2,
    }))
    .sort((a, b) => a.distSq - b.distSq);
  for (let i = 0; i < emergencyLights.length; i++) {
    const lamp = emergencyLights[i];
    const item = ranked[i];
    if (!item) {
      lamp.intensity = 0;
      continue;
    }
    const dist = Math.sqrt(item.distSq);
    const fade = Math.max(0, 1 - dist / 70);
    lamp.position.set(item.entry.x, 4.2, item.entry.z);
    lamp.intensity = 2.6 * fade * fade;
  }
}

// Add audio listener
const listener = new THREE.AudioListener();
camera.add(listener);

// Add ambience + walk SFX (no background music file on startup)
const audioLoader = new THREE.AudioLoader();
const walkSound = new THREE.Audio(listener);

audioLoader.load(assetUrl("D-soundz/walk.wav"), function (buffer) {
  walkSound.setBuffer(buffer);
  walkSound.setLoop(true);
  walkSound.setVolume(0.1);
});

let walking = false;

// Procedural cyber-ambience (replaces startup music): subtle night/server-room drone.
let ambienceEnabled = true;
const ambienceState = { playing: false, nodes: [], master: null, pulseTimer: null };

function stopAmbience() {
  ambienceState.playing = false;
  if (ambienceState.pulseTimer) {
    clearInterval(ambienceState.pulseTimer);
    ambienceState.pulseTimer = null;
  }
  stopNightSoundscape();
  ambienceState.nodes.forEach((node) => {
    try { if (node.stop) node.stop(); } catch (e) {}
    try { if (node.disconnect) node.disconnect(); } catch (e) {}
  });
  ambienceState.nodes = [];
  ambienceState.master = null;
  syncAudioToggleUI();
}

// ---------------------------------------------------------------------------
// 2:00 AM campus night soundscape (procedural Web Audio, no extra downloads).
// A soft breeze bed plus intermittent crickets, night-bird calls and leaf
// rustles. All layers sit under nightSoundState.master so the existing
// Ambience ON/OFF control silences them together with the cyber drone.
// ---------------------------------------------------------------------------
const nightSoundState = { master: null, noiseBuffer: null, timers: [], fadeTimer: null, lastMaster: null };

function nightRand(min, max) {
  return min + Math.random() * (max - min);
}

function getNightNoiseBuffer(ctx) {
  if (nightSoundState.noiseBuffer) return nightSoundState.noiseBuffer;
  const length = Math.floor(ctx.sampleRate * 4);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Pink-ish noise (Paul Kellet filter) sounds like real air/leaves, not hiss.
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
  }
  nightSoundState.noiseBuffer = buffer;
  return buffer;
}

function connectPanned(ctx, node, dest, pan = 0) {
  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, ctx.currentTime);
    node.connect(panner);
    panner.connect(dest);
  } else {
    node.connect(dest);
  }
}

function nightSchedule(nextFn, minMs, maxMs) {
  const id = setTimeout(() => {
    nightSoundState.timers = nightSoundState.timers.filter((t) => t !== id);
    if (!ambienceState.playing || !ambienceEnabled) return;
    nextFn();
    nightSchedule(nextFn, minMs, maxMs);
  }, nightRand(minMs, maxMs));
  nightSoundState.timers.push(id);
}

// Occasional gentle nocturnal bird calls: distant owl hoots, two-note
// whistles, and soft rapid trills, each panned somewhere across the campus.
function playNightBird(ctx, dest) {
  if (gameState.paused || gameState.ended) return;
  const t = ctx.currentTime + 0.05;
  const out = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(5200, t);
  out.connect(lp);
  connectPanned(ctx, lp, dest, nightRand(-0.85, 0.85));

  const phrase = Math.random();
  if (phrase < 0.22) {
    // Distant owl: two soft, low hoots.
    [[0, 430, 355, 0.38], [0.52, 390, 325, 0.45]].forEach(([delay, f0, f1, dur]) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, t + delay);
      osc.frequency.exponentialRampToValueAtTime(f1, t + delay + dur);
      g.gain.setValueAtTime(0.0001, t + delay);
      g.gain.exponentialRampToValueAtTime(0.032, t + delay + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
      osc.connect(g);
      g.connect(out);
      osc.start(t + delay);
      osc.stop(t + delay + dur + 0.03);
    });
  } else if (phrase < 0.62) {
    // Two- or three-note night bird whistle with slight vibrato.
    const notes = Math.random() < 0.5 ? 2 : 3;
    const base = nightRand(2100, 2900);
    for (let i = 0; i < notes; i++) {
      const start = t + i * nightRand(0.16, 0.24);
      const dur = nightRand(0.09, 0.15);
      const peak = base * nightRand(1.0, 1.35);
      const osc = ctx.createOscillator();
      const vib = ctx.createOscillator();
      const vibGain = ctx.createGain();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * 0.9, start);
      osc.frequency.exponentialRampToValueAtTime(peak, start + dur * 0.45);
      osc.frequency.exponentialRampToValueAtTime(base * 0.82, start + dur);
      vib.type = 'sine';
      vib.frequency.setValueAtTime(nightRand(24, 34), start);
      vibGain.gain.setValueAtTime(35, start);
      vib.connect(vibGain);
      vibGain.connect(osc.frequency);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.022, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(g);
      g.connect(out);
      osc.start(start);
      vib.start(start);
      osc.stop(start + dur + 0.02);
      vib.stop(start + dur + 0.02);
    }
  } else {
    // Soft rapid trill (small nocturnal songbird).
    const notes = 4 + Math.floor(Math.random() * 3);
    const base = nightRand(2800, 3600);
    for (let i = 0; i < notes; i++) {
      const start = t + i * 0.075;
      const dur = 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base + i * 130, start);
      osc.frequency.exponentialRampToValueAtTime(base + i * 130 + 260, start + dur * 0.5);
      osc.frequency.exponentialRampToValueAtTime(base + i * 130 - 90, start + dur);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.016, start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(g);
      g.connect(out);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    }
  }
}

// Distant cricket chirps: short bursts of amplitude-modulated high tones.
function playCricketChirp(ctx, dest) {
  if (gameState.paused || gameState.ended) return;
  const t = ctx.currentTime + 0.02;
  const freq = nightRand(3900, 4700);
  const pulses = 3 + Math.floor(Math.random() * 3);
  const out = ctx.createGain();
  out.gain.setValueAtTime(nightRand(0.004, 0.008), t);
  connectPanned(ctx, out, dest, nightRand(-0.9, 0.9));
  for (let i = 0; i < pulses; i++) {
    const start = t + i * 0.055;
    const dur = 0.028;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(0.85, start + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g);
    g.connect(out);
    osc.start(start);
    osc.stop(start + dur + 0.01);
  }
}

// Occasional soft breeze through trees/leaves.
function playNightRustle(ctx, dest) {
  if (gameState.paused || gameState.ended) return;
  const t = ctx.currentTime + 0.02;
  const dur = nightRand(0.6, 1.3);
  const src = ctx.createBufferSource();
  src.buffer = getNightNoiseBuffer(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(nightRand(700, 1300), t);
  bp.frequency.linearRampToValueAtTime(nightRand(1400, 2200), t + dur);
  bp.Q.setValueAtTime(1.2, t);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.012, t + dur * 0.4);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(bp);
  bp.connect(g);
  connectPanned(ctx, g, dest, nightRand(-0.8, 0.8));
  src.start(t, nightRand(0, 2));
  src.stop(t + dur + 0.02);
}

function startNightSoundscape(ctx) {
  if (nightSoundState.fadeTimer) {
    clearTimeout(nightSoundState.fadeTimer);
    nightSoundState.fadeTimer = null;
  }
  if (nightSoundState.lastMaster) {
    try { nightSoundState.lastMaster.disconnect(); } catch (e) {}
    nightSoundState.lastMaster = null;
  }
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, ctx.currentTime);
  master.gain.exponentialRampToValueAtTime(0.85, ctx.currentTime + 2.0);
  master.connect(ctx.destination);
  nightSoundState.master = master;

  // Continuous night breeze: pink noise shaped by a slowly drifting lowpass.
  const breeze = ctx.createBufferSource();
  breeze.buffer = getNightNoiseBuffer(ctx);
  breeze.loop = true;
  const breezeFilter = ctx.createBiquadFilter();
  breezeFilter.type = 'lowpass';
  breezeFilter.frequency.setValueAtTime(280, ctx.currentTime);
  breezeFilter.Q.setValueAtTime(0.5, ctx.currentTime);
  const breezeGain = ctx.createGain();
  breezeGain.gain.setValueAtTime(0.045, ctx.currentTime);
  const breezeLfo = ctx.createOscillator();
  const breezeLfoGain = ctx.createGain();
  breezeLfo.type = 'sine';
  breezeLfo.frequency.setValueAtTime(0.055, ctx.currentTime);
  breezeLfoGain.gain.setValueAtTime(0.02, ctx.currentTime);
  breezeLfo.connect(breezeLfoGain);
  breezeLfoGain.connect(breezeGain.gain);
  breeze.connect(breezeFilter);
  breezeFilter.connect(breezeGain);
  breezeGain.connect(master);
  breeze.start();
  breezeLfo.start();
  ambienceState.nodes.push(breeze, breezeFilter, breezeGain, breezeLfo, breezeLfoGain, master);

  nightSchedule(() => playCricketChirp(ctx, master), 650, 1800);
  nightSchedule(() => playNightBird(ctx, master), 3800, 10500);
  nightSchedule(() => playNightRustle(ctx, master), 9000, 19000);
}

function stopNightSoundscape() {
  nightSoundState.timers.forEach(clearTimeout);
  nightSoundState.timers = [];
  const ctx = audioCtx;
  const master = nightSoundState.master;
  nightSoundState.master = null;
  nightSoundState.lastMaster = master;
  if (!master || !ctx) return;
  try {
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.15);
  } catch (e) {}
  nightSoundState.fadeTimer = setTimeout(() => {
    try { master.disconnect(); } catch (e) {}
    nightSoundState.fadeTimer = null;
  }, 200);
}

function startAmbience() {
  if (!ambienceEnabled || ambienceState.playing) {
    syncAudioToggleUI();
    return;
  }
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, ctx.currentTime);
  master.gain.exponentialRampToValueAtTime(0.055, ctx.currentTime + 1.2);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(520, ctx.currentTime);
  filter.Q.setValueAtTime(0.7, ctx.currentTime);

  master.connect(filter);
  filter.connect(ctx.destination);

  const makeOsc = (type, freq, gainValue, detune = 0) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    osc.detune.setValueAtTime(detune, ctx.currentTime);
    g.gain.setValueAtTime(gainValue, ctx.currentTime);
    osc.connect(g);
    g.connect(master);
    osc.start();
    ambienceState.nodes.push(osc, g);
  };

  // Low cyber drone + soft harmonic.
  makeOsc('sine', 55, 0.55, -4);      // A1 drone
  makeOsc('triangle', 110, 0.10, 5);   // subtle harmonic
  makeOsc('sine', 220, 0.018, 0);      // faint air

  // Slow LFO for gentle movement.
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  lfo.type = 'sine';
  lfo.frequency.setValueAtTime(0.08, ctx.currentTime);
  lfoGain.gain.setValueAtTime(35, ctx.currentTime);
  lfo.connect(lfoGain);
  lfoGain.connect(filter.frequency);
  lfo.start();
  ambienceState.nodes.push(lfo, lfoGain, filter);

  // Soft "terminal ping" pulses occasionally (very quiet, thematic).
  ambienceState.pulseTimer = setInterval(() => {
    if (!ambienceState.playing || !ambienceEnabled) return;
    if (gameState.paused || gameState.ended) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.exponentialRampToValueAtTime(660, t + 0.18);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.012, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.25);
  }, 12000);

  ambienceState.master = master;
  // Layer the 2:00 AM night soundscape (breeze, crickets, night birds, rustles).
  startNightSoundscape(ctx);
  ambienceState.playing = true;
  syncAudioToggleUI();
}

function toggleAmbience() {
  resumeAudioContext();
  ambienceEnabled = !ambienceEnabled;
  if (ambienceEnabled) {
    startAmbience();
    playSfx('unlock');
  } else {
    stopAmbience();
    playSfx('click');
  }
  syncAudioToggleUI();
}

// Window resize handler
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Sky Shader
const skyGeo = new THREE.SphereGeometry(1000, 32, 32);
const skyMat = new THREE.ShaderMaterial({
  uniforms: {
    topColor: { value: new THREE.Color(0x0b1636) },    // 2:00 AM night sky (lifted)
    bottomColor: { value: new THREE.Color(0x223763) },
    offset: { value: 33 },
    exponent: { value: 0.6 },
  },
  vertexShader: `
    varying vec3 vWorldPosition;
    void main() {
      vec4 worldPosition = modelMatrix * vec4(position, 1.0);
      vWorldPosition = worldPosition.xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform vec3 topColor;
    uniform vec3 bottomColor;
    uniform float offset;
    uniform float exponent;
    varying vec3 vWorldPosition;
    void main() {
      float h = normalize(vWorldPosition + offset).y;
      gl_FragColor = vec4(mix(bottomColor, topColor, max(pow(max(h, 0.0), exponent), 0.0)), 1.0);
    }
  `,
  side: THREE.BackSide,
});

const sky = new THREE.Mesh(skyGeo, skyMat);
scene.add(sky);

// Night sky stars + moon
const starPositions = [];
for (let i = 0; i < 700; i++) {
  const theta = Math.random() * Math.PI * 2;
  const phi = Math.acos(Math.random() * 0.85 + 0.15); // upper hemisphere
  const r = 850;
  starPositions.push(
    r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta)
  );
}
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
const stars = new THREE.Points(
  starGeo,
  new THREE.PointsMaterial({ color: 0xdce8ff, size: 2.0, sizeAttenuation: false, transparent: true, opacity: 0.8, fog: false })
);
scene.add(stars);

const moon = new THREE.Mesh(
  new THREE.SphereGeometry(22, 24, 24),
  new THREE.MeshBasicMaterial({ color: 0xf1f5ff, fog: false })
);
moon.position.set(320, 260, -620);
scene.add(moon);

const moonHalo = new THREE.Mesh(
  new THREE.CircleGeometry(48, 32),
  new THREE.MeshBasicMaterial({ color: 0x9db8e8, transparent: true, opacity: 0.16, side: THREE.DoubleSide, fog: false, depthWrite: false })
);
moonHalo.position.copy(moon.position).add(new THREE.Vector3(0, 0, -2));
moonHalo.lookAt(0, 0, 0);
scene.add(moonHalo);

// NUTECH logo billboards (3D branding)
const logoTexture = new THREE.TextureLoader().load(assetUrl("Logo-nutech.png"));
function addLogoBillboard(pos, width = 10, height = 10) {
  const mat = new THREE.MeshBasicMaterial({ map: logoTexture, transparent: true, side: THREE.DoubleSide });
  const geo = new THREE.PlaneGeometry(width, height);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(pos.x, pos.y, pos.z);
  mesh.userData.isLogoBillboard = true;
  scene.add(mesh);
  return mesh;
}

function addUniversityNameSign(pos, width = 18, height = 5.5, yRotation = null) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 320;
  const ctx = canvas.getContext("2d");

  const draw = (logoImg) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // background
    const grad = ctx.createLinearGradient(0, 0, 1024, 0);
    grad.addColorStop(0, "#0a2f24");
    grad.addColorStop(1, "#124a38");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 320);
    // border
    ctx.strokeStyle = "#7df2b2";
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, 1004, 300);
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, 976, 272);
    // logo plate
    ctx.fillStyle = "#ffffff";
    roundRect(ctx, 42, 62, 190, 196, 14, true, false);
    if (logoImg) {
      ctx.drawImage(logoImg, 52, 72, 170, 176);
    } else {
      ctx.fillStyle = "#0a2f24";
      ctx.font = "bold 44px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("NUTECH", 137, 160);
    }
    // text
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 58px Arial";
    ctx.fillText("NATIONAL UNIVERSITY OF", 260, 105);
    ctx.fillText("TECHNOLOGY", 260, 175);
    ctx.fillStyle = "#9fe3bf";
    ctx.font = "bold 34px Arial";
    ctx.fillText("NUTECH  |  I-12, Islamabad", 260, 248);
    tex.needsUpdate = true;
  };

  function roundRect(ctx2, x, y, w, h, r, fill, stroke) {
    ctx2.beginPath();
    ctx2.moveTo(x + r, y);
    ctx2.arcTo(x + w, y, x + w, y + h, r);
    ctx2.arcTo(x + w, y + h, x, y + h, r);
    ctx2.arcTo(x, y + h, x, y, r);
    ctx2.arcTo(x, y, x + w, y, r);
    ctx2.closePath();
    if (fill) ctx2.fill();
    if (stroke) ctx2.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  draw(null);

  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  mesh.position.set(pos.x, pos.y, pos.z);
  if (yRotation !== null) mesh.rotation.y = yRotation;
  mesh.userData.isLogoBillboard = yRotation === null; // face camera when no fixed rotation
  mesh.userData.isUniversitySign = true;
  scene.add(mesh);

  const img = new Image();
  img.onload = () => draw(img);
  img.src = assetUrl("Logo-nutech.png");
  return mesh;
}

const logoBillboards = [
  addLogoBillboard({ x: 115, y: 10, z: 195 }, 12, 12),   // Main Entrance
  addLogoBillboard({ x: -82, y: 12, z: -95 }, 12, 12),   // Dept. of CS & Cybersecurity (build15)
  addLogoBillboard({ x: -47, y: 14, z: -64 }, 12, 12),   // Faculty Building 1 (build3)
];

// Prominent 3D name signs (logo + full university name) for in-game visibility
// Placed at gate + every mission stage so old baked-in model names are overridden by NUTECH branding.
const universityNameSigns = [
  addUniversityNameSign({ x: 118, y: 9.5, z: 205 }, 24, 7.2, null),   // Main Gate / University entrance (most visible)
  addUniversityNameSign({ x: -13, y: 9.0, z: 62 }, 18, 5.5, null),    // Stage 1 - Fountain Block (build1)
  addUniversityNameSign({ x: 52, y: 9.0, z: 58 }, 16, 5.0, null),     // Stage 2 - General Library (build2)
  addUniversityNameSign({ x: -70, y: 9.0, z: 10 }, 16, 5.0, null),    // Stage 3 - E-Library (build9)
  addUniversityNameSign({ x: 2, y: 9.0, z: -66 }, 16, 5.0, null),     // Stage 4 - Science Lab 1 (build11)
  addUniversityNameSign({ x: -86, y: 9.0, z: -78 }, 18, 5.5, null),   // Stage 5 - Dept. of CS & Cybersecurity (build15)
  addUniversityNameSign({ x: 10, y: 8.5, z: -10 }, 14, 4.5, null),    // Central campus
];

// ===========================================================================
// Main-gate security checkpoint: a dozing guard slumped on a chair with a
// warm lantern burning beside him. Procedural low-poly geometry (no extra
// asset downloads, no shadow maps) so it fits the night performance budget.
// ===========================================================================
let gateGuardUpper = null;
let gateGuardHead = null;
let gateGuardZzz = null;
let gateLampLight = null;
let gateLampHalo = null;

function createGateGuard() {
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a313c, roughness: 0.72, metalness: 0.35 });
  const uniform = new THREE.MeshStandardMaterial({ color: 0x1b3050, roughness: 0.85 });
  const uniformDark = new THREE.MeshStandardMaterial({ color: 0x142338, roughness: 0.85 });
  const hiVis = new THREE.MeshStandardMaterial({
    color: 0xa9e463, emissive: 0x3c6b22, emissiveIntensity: 0.35, roughness: 0.6,
  });
  const skin = new THREE.MeshStandardMaterial({ color: 0xc99b74, roughness: 0.85 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x15191f, roughness: 0.9 });
  const badgeMat = new THREE.MeshStandardMaterial({ color: 0xd8c07a, roughness: 0.4, metalness: 0.6 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x261a12 });

  const box = (w, h, d, mat, x, y, z, parent) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  // Guard + chair sit just off the entrance road beside the gate sign.
  const guardGroup = new THREE.Group();
  guardGroup.position.set(119.0, 0, 207.5);
  guardGroup.rotation.y = 1.05; // face the incoming road / player spawn
  scene.add(guardGroup);

  // --- Chair (facing local +Z) ---
  const chair = new THREE.Group();
  guardGroup.add(chair);
  for (const lx of [-0.28, 0.28]) {
    for (const lz of [-0.27, 0.27]) {
      box(0.07, 0.52, 0.07, metal, lx, 0.26, lz, chair);
    }
  }
  const seat = box(0.66, 0.08, 0.62, metal, 0, 0.54, 0, chair);
  const chairBack = box(0.66, 0.84, 0.08, metal, 0, 0.98, -0.29, chair);
  chairBack.rotation.x = -0.08;
  for (const ax of [-0.32, 0.32]) {
    box(0.07, 0.06, 0.54, metal, ax, 0.80, 0.01, chair);
    box(0.05, 0.24, 0.05, metal, ax, 0.67, -0.22, chair);
    box(0.05, 0.24, 0.05, metal, ax, 0.67, 0.23, chair);
  }

  // --- Seated guard: legs resting forward, boots on ground ---
  const legMat = uniformDark;
  for (const lx of [-0.13, 0.13]) {
    box(0.17, 0.17, 0.50, legMat, lx, 0.66, 0.26, guardGroup);
    box(0.14, 0.48, 0.14, legMat, lx, 0.38, 0.48, guardGroup);
    box(0.17, 0.12, 0.28, bootMat, lx, 0.06, 0.54, guardGroup);
  }
  box(0.46, 0.16, 0.42, uniform, 0, 0.65, 0.01, guardGroup); // hips

  // Upper body slumps forward and slightly sideways while asleep.
  gateGuardUpper = new THREE.Group();
  gateGuardUpper.position.set(0, 0.72, 0);
  gateGuardUpper.rotation.set(0.22, -0.08, -0.10);
  guardGroup.add(gateGuardUpper);

  const torso = box(0.46, 0.60, 0.27, uniform, 0, 0.31, -0.02, gateGuardUpper);
  registerCollisionMesh(torso);
  box(0.48, 0.055, 0.29, hiVis, 0, 0.20, -0.02, gateGuardUpper);
  box(0.48, 0.055, 0.29, hiVis, 0, 0.40, -0.02, gateGuardUpper);
  box(0.09, 0.11, 0.02, badgeMat, 0.12, 0.43, 0.13, gateGuardUpper);

  // Arms draped over the chair armrests / lap.
  for (const ax of [-0.29, 0.29]) {
    box(0.13, 0.34, 0.14, uniform, ax, 0.36, 0.02, gateGuardUpper).rotation.x = 0.25;
    box(0.12, 0.12, 0.36, uniform, ax, 0.18, 0.21, gateGuardUpper).rotation.x = -0.15;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), skin);
    hand.position.set(ax, 0.15, 0.39);
    gateGuardUpper.add(hand);
  }

  // Head tilted back and to the side, cap slightly askew, eyes closed.
  gateGuardHead = new THREE.Group();
  gateGuardHead.position.set(0, 0.70, 0.03);
  gateGuardHead.rotation.set(-0.28, 0.12, 0.42);
  gateGuardUpper.add(gateGuardHead);
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.165, 12, 10), skin);
  gateGuardHead.add(headMesh);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.18, 0.10, 12), uniformDark);
  cap.position.y = 0.13;
  cap.rotation.z = 0.08;
  gateGuardHead.add(cap);
  box(0.28, 0.025, 0.17, uniformDark, 0, 0.085, 0.14, gateGuardHead); // cap brim
  box(0.05, 0.05, 0.015, badgeMat, 0, 0.14, 0.17, gateGuardHead);     // cap badge
  box(0.05, 0.012, 0.012, eyeMat, -0.055, 0.01, 0.158, gateGuardHead); // closed eyes
  box(0.05, 0.012, 0.012, eyeMat, 0.055, 0.01, 0.158, gateGuardHead);

  // Floating "Zzz" sleep cue above the guard.
  const zzzCanvas = document.createElement("canvas");
  zzzCanvas.width = 160;
  zzzCanvas.height = 120;
  const zctx = zzzCanvas.getContext("2d");
  zctx.clearRect(0, 0, 160, 120);
  zctx.fillStyle = "#b8f5d4";
  zctx.shadowColor = "#7df2b2";
  zctx.shadowBlur = 10;
  zctx.font = "bold 54px monospace";
  zctx.fillText("Z", 18, 70);
  zctx.font = "bold 38px monospace";
  zctx.fillText("z", 76, 48);
  zctx.font = "bold 26px monospace";
  zctx.fillText("z", 112, 28);
  const zzzTex = new THREE.CanvasTexture(zzzCanvas);
  zzzTex.colorSpace = THREE.SRGBColorSpace;
  gateGuardZzz = new THREE.Sprite(new THREE.SpriteMaterial({
    map: zzzTex, transparent: true, opacity: 0.85, depthWrite: false,
  }));
  gateGuardZzz.scale.set(1.25, 0.95, 1);
  gateGuardZzz.position.set(0.38, 2.0, 0.05);
  guardGroup.add(gateGuardZzz);

  // --- Lit gate lantern beside him ---
  const lampGroup = new THREE.Group();
  lampGroup.position.set(121.2, 0, 205.0);
  scene.add(lampGroup);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 0.16, 10), metal);
  base.position.y = 0.08;
  lampGroup.add(base);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 3.1, 8), metal);
  post.position.y = 1.63;
  lampGroup.add(post);
  registerCollisionMesh(post);

  const capPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.20, 0.08, 8), metal);
  capPlate.position.y = 3.22;
  lampGroup.add(capPlate);
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 0.42, 8),
    new THREE.MeshStandardMaterial({
      color: 0xffe2ad, emissive: 0xffb45c, emissiveIntensity: 2.4, roughness: 0.35,
    })
  );
  glass.position.y = 3.46;
  lampGroup.add(glass);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    box(0.025, 0.44, 0.025, metal, Math.cos(a) * 0.15, 3.46, Math.sin(a) * 0.15, lampGroup);
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.22, 8), metal);
  roof.position.y = 3.78;
  lampGroup.add(roof);

  // Warm additive halo so the lamp clearly reads as "on" from a distance.
  const glowCanvas = document.createElement("canvas");
  glowCanvas.width = glowCanvas.height = 128;
  const gctx = glowCanvas.getContext("2d");
  const grad = gctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,226,165,0.95)");
  grad.addColorStop(0.28, "rgba(255,180,92,0.42)");
  grad.addColorStop(1, "rgba(255,150,60,0)");
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, 128, 128);
  const glowTex = new THREE.CanvasTexture(glowCanvas);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  gateLampHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffc27a, transparent: true, opacity: 0.78,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  gateLampHalo.position.y = 3.46;
  gateLampHalo.scale.set(3.2, 3.2, 1);
  lampGroup.add(gateLampHalo);

  gateLampLight = new THREE.PointLight(0xffb86b, 3.2, 24, 1.8);
  gateLampLight.position.y = 3.4;
  lampGroup.add(gateLampLight);
}

function updateGateGuard(now) {
  if (!gateGuardUpper) return;
  // Slow breathing + slight head nod.
  const breath = Math.sin(now * 0.0016);
  gateGuardUpper.rotation.x = 0.22 + breath * 0.018;
  gateGuardUpper.position.y = 0.72 + breath * 0.008;
  gateGuardHead.rotation.z = 0.42 + Math.sin(now * 0.0009) * 0.035;
  if (gateGuardZzz) {
    gateGuardZzz.position.y = 2.0 + Math.sin(now * 0.0014) * 0.12;
    gateGuardZzz.material.opacity = 0.65 + (Math.sin(now * 0.0014) + 1) * 0.14;
  }
  // Gentle warm lantern flicker.
  if (gateLampLight) {
    gateLampLight.intensity = 3.2 + Math.sin(now * 0.0031) * 0.14 + Math.sin(now * 0.0117) * 0.05;
  }
  if (gateLampHalo) {
    gateLampHalo.material.opacity = 0.76 + Math.sin(now * 0.0031) * 0.05;
  }
}

createGateGuard();

// Hide baked-in branding from remote GLTF models (old university logos/names/signboards).
// The models are third-party hosted assets, so we sanitize them at load time.
function sanitizeBrandingMeshes(root) {
  if (!root) return;
  const namePatterns = [
    /otuoke/i,
    /otu\s*-?\s*oke/i,
    /federal/i,
    /fu\s*o/i,
    /\bfuo\b/i,
    /fuoBoard/i,
    /signboard/i,
    /signbooard/i,
    /fosSign/i,
    /foeSign/i,
    /old[-_ ]?university/i,
    /^postBoard(\.|$)/i,
    /fountainBoardBlock/i,
  ];
  const texPatterns = [/otuoke/i, /federal/i, /fu[-_ ]?o/i, /\bfuo\b/i, /old[-_ ]?logo/i, /old[-_ ]?uni/i];
  const toRemove = [];
  root.traverse((obj) => {
    const n = (obj.name || "").trim();
    let hide = !!n && namePatterns.some((re) => re.test(n));

    // Also hide meshes that use old branded textures (e.g. otuoke logo image).
    if (!hide && obj.isMesh) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      hide = mats.some((m) => {
        const tex = m && m.map;
        if (!tex) return false;
        const texName = (tex.name || "").toLowerCase();
        const imgSrc = ((tex.image && (tex.image.src || tex.image.currentSrc)) || "").toLowerCase();
        const imgName = imgSrc.split("/").pop().split("?")[0];
        return texPatterns.some((re) => re.test(texName) || re.test(imgSrc) || re.test(imgName));
      });
    }

    if (hide) {
      obj.visible = false;
      obj.raycast = () => {};
      // Mark for removal to fully eliminate baked-in branding graphics.
      if (obj !== root) toRemove.push(obj);
    }
  });

  // Remove after traverse to avoid mutation during traversal.
  toRemove.forEach((obj) => {
    if (obj.parent) obj.parent.remove(obj);
    if (obj.geometry) obj.geometry.dispose?.();
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((m) => {
      if (!m) return;
      if (m.map) m.map.dispose?.();
      m.dispose?.();
    });
  });
}

const blockInfo = {
  Fb1Block: {
    name: "Faculty Building 1",
    description: "Home to the Faculty of Science",
    facilities: [
      "Lecture rooms [101C,102C,103C,104C,101D,101F,102F,103F,104F]",
      "Computer lab",
      "Faculty Library",
      "Deans office",
      "Staff rooms",
      "Department of Biology,Environmetal Management & Toxicology",
      "Department of Biochemistry",
      "Department of Computer Science and Informatics & Cybersecurity",
      "Department of Physics and Geology",
      "Department of Chemistry",
      "Department of Microbiology",
      "Department of Mathematics & Statistics",
    ],
  },
  fb2Block: {
    name: "Faculty Building 2",
    description: "Home to the Faculty of Education",
    facilities: [
      "Department of Foundation Arts and Social Science Education",
      "Department of Business Education",
      "Department of Computer Science Education",
      "Department of Science Education",
      "Department of Social Science Education",
      "lecture rooms",
      "Staff rooms",
    ],
  },
  SportsBlock: {
    name: "Sports Hall",
    description:
      "Located behind LTA is a hall owned by the faculty of Humanities",
    facilities: ["An open lecture hall"],
  },
  ltbBlock: {
    name: "Lecturer Theater B (LTB)",
    description: "A lecture hall under the Faculty of Humanities",
    facilities: ["An open lecture hall"],
  },
  ltaBlock: {
    name: "Lecturer Theater A (LTA)",
    description: "A lecture hall under the Faculty of Humanities",
    facilities: ["Department of Theatre and Film Studies"],
  },
  fb3Block: {
    name: "Faculty Building 3",
    description: "Home to the Faculty of Social Science",
    facilities: [
      "Department of Library and Information Science",
      "Department of Sociology & Anthropology, Criminology & Security Studies and Social Work",
      "Department of Economics and Development Studies",
      "Department of Political Science & Public Administration",
      "Reading Rooms",
      "lecture rooms",
      "Staff room",
    ],
  },
  BpBlock: {
    name: "Bruce Powell Library (E - Library)",
    description: "University's Electronic library",
    facilities: [
      "Reading Rooms",
      "Offices",
      "Digital Lab",
      "Group Study Areas",
    ],
  },
  libraryBlock: {
    name: "General Library",
    description: "General Library",
    facilities: ["Group Study Areas"],
  },
  lab1Block: {
    name: "Lab 1",
    description:
      "The first science laboratory,home to 3 differnt departmental labs ",
    facilities: ["Biology lab", "Chemistry Lab", "Physics Lab"],
  },
  lab2Block: {
    name: "Lab 2",
    description: "The second laboratory,home to 3 different departmental labs ",
    facilities: ["Biochemistry Lab", "Physics Lab 2", "Group Study"],
  },
  officeBlock: {
    name: "New Office Building",
    description: "A building containing offices for lecturers",
    facilities: ["Multiple offices"],
  },
  fountainBoardBlock: {
    name: "Fountain Block",
    description: "A building containing lecture halls for the faculty of law",
    facilities: ["Lecture halls", "Offices"],
  },
  FSNLTBlock032: {
    name: "Faculty Of Science New Lecture Theater (FSNLT) ",
    description: "A new lecture hall for the faculty of science",
    facilities: ["Lecture hall", "Offices"],
  },
};
// Mouse control variables
let isMouseDown = false;
let previousMousePosition = { x: 0, y: 0 };

// Mouse events
const onMouseDown = (event) => {
  if (isTypingTarget(event.target) || isPuzzleModalOpen() || isTwistOverlayOpen() || isPauseMenuOpen() || gameState.paused) return;
  isMouseDown = true;
  previousMousePosition = { x: event.clientX, y: event.clientY };

  clickCup(event);
};

const onMouseMove = (event) => {
  if (!isMouseDown || isPuzzleModalOpen() || isTwistOverlayOpen() || isPauseMenuOpen() || gameState.paused) return;

  const deltaX = event.clientX - previousMousePosition.x;

  // Rotate camera around Y-axis (yaw)
  camera.rotation.y -= deltaX * 0.002;

  // Restrict rotation around X-axis (pitch) to prevent looking up/down
  camera.rotation.x = Math.max(
    -Math.PI / 2,
    Math.min(Math.PI / 2, camera.rotation.x)
  );

  previousMousePosition = { x: event.clientX, y: event.clientY };
};

const onMouseUp = () => {
  isMouseDown = false;
};

document.addEventListener("mousedown", onMouseDown, false);
document.addEventListener("mousemove", onMouseMove, false);
document.addEventListener("mouseup", onMouseUp, false);

// Variables for touch control
let isTouching = false;
let touchStartPosition = { x: 0, y: 0 };

// Touch event handlers
const onTouchStart = (event) => {
  isTouching = true;
  // Record initial touch position
  touchStartPosition.x = event.touches[0].clientX;
  touchStartPosition.y = event.touches[0].clientY;
};

const onTouchMove = (event) => {
  if (!isTouching || isPuzzleModalOpen() || isTwistOverlayOpen() || isPauseMenuOpen() || gameState.paused) return;

  // Calculate the movement delta
  const deltaX = event.touches[0].clientX - touchStartPosition.x;
  const deltaY = event.touches[0].clientY - touchStartPosition.y;

  // Rotate camera
  camera.rotation.y -= deltaX * 0.002; // Yaw (horizontal rotation)
  // camera.rotation.x -= deltaY * 0.002; // Pitch (vertical rotation)

  // Clamp vertical rotation to prevent flipping
  camera.rotation.x = Math.max(
    -Math.PI / 2,
    Math.min(Math.PI / 2, camera.rotation.x)
  );

  // Update touch start position for the next move
  touchStartPosition.x = event.touches[0].clientX;
  // touchStartPosition.y = event.touches[0].clientY;
};

const onTouchEnd = () => {
  isTouching = false;
};

// Add touch event listeners
document.addEventListener("touchstart", onTouchStart, false);
document.addEventListener("touchmove", onTouchMove, false);
document.addEventListener("touchend", onTouchEnd, false);

// Movement variables
let movementSpeed = 0.8;
//created this to increase speed
let x = 1;
document.querySelector("#increaseSpeed").addEventListener("click", () => {
  if (movementSpeed < 2) {
    movementSpeed += 1.0;
    x++;
    document.querySelector("#increaseSpeed").innerText = "x" + x;
  } else {
    movementSpeed = 0.8;
    x = 1;
    document.querySelector("#increaseSpeed").innerText = "x" + x;
  }
  console.log(movementSpeed);
  // console.log(camera.rotation);
  // console.log(camera.position);
});
const keys = {};

// Keyboard controls
const onKeyDown = (event) => {
  if (isTypingTarget(event.target) || isPuzzleModalOpen() || isTwistOverlayOpen() || isPauseMenuOpen() || gameState.paused) return;
  keys[event.code] = true;
};

const onKeyUp = (event) => {
  if (isTypingTarget(event.target)) return;
  keys[event.code] = false;
};

// Spatial hash grid for collision raycasts. Raycasting the entire model list
// 3x per movement sub-step was the main cause of frame stutters in dense areas.
const COLLISION_BODY_RADIUS = 0.45;
const COLLISION_CELL = 24;
let collisionGrid = null;
let collisionGridBuiltFor = -1;
let collisionQueryId = 0;

function ensureCollisionGrid() {
  if (collisionGrid && collisionGridBuiltFor === collisionObjects.length) return collisionGrid;
  scene.updateMatrixWorld(true);
  const grid = new Map();
  for (let i = 0; i < collisionObjects.length; i++) {
    const mesh = collisionObjects[i];
    const box = new THREE.Box3().setFromObject(mesh);
    // Flat ground/road meshes at y~0 cannot block eye-height horizontal rays.
    if (box.isEmpty() || box.max.y < 0.4) continue;
    const minCx = Math.floor(box.min.x / COLLISION_CELL);
    const maxCx = Math.floor(box.max.x / COLLISION_CELL);
    const minCz = Math.floor(box.min.z / COLLISION_CELL);
    const maxCz = Math.floor(box.max.z / COLLISION_CELL);
    if ((maxCx - minCx + 1) * (maxCz - minCz + 1) > 144) continue;
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = cx + "," + cz;
        let bucket = grid.get(key);
        if (!bucket) { bucket = []; grid.set(key, bucket); }
        bucket.push(mesh);
      }
    }
  }
  collisionGrid = grid;
  collisionGridBuiltFor = collisionObjects.length;
  return grid;
}

function getCollisionCandidates(minX, maxX, minZ, maxZ) {
  const grid = ensureCollisionGrid();
  const stamp = ++collisionQueryId;
  const result = [];
  const minCx = Math.floor(minX / COLLISION_CELL);
  const maxCx = Math.floor(maxX / COLLISION_CELL);
  const minCz = Math.floor(minZ / COLLISION_CELL);
  const maxCz = Math.floor(maxZ / COLLISION_CELL);
  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      const bucket = grid.get(cx + "," + cz);
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const mesh = bucket[i];
        if (mesh._collisionStamp !== stamp) {
          mesh._collisionStamp = stamp;
          result.push(mesh);
        }
      }
    }
  }
  return result;
}

const _collisionDir = new THREE.Vector3();
const _collisionSide = new THREE.Vector3();
const _collisionOrigins = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

// Body-radius collision check (center + left/right shoulder rays)
const checkCollisions = (direction, step = movementSpeed) => {
  _collisionDir.copy(direction).normalize();
  _collisionSide.set(-_collisionDir.z, 0, _collisionDir.x).multiplyScalar(COLLISION_BODY_RADIUS);
  _collisionOrigins[0].copy(camera.position);
  _collisionOrigins[1].copy(camera.position).add(_collisionSide);
  _collisionOrigins[2].copy(camera.position).sub(_collisionSide);
  const maxDist = step + COLLISION_BODY_RADIUS;
  const reachX = Math.abs(_collisionDir.x) * maxDist + COLLISION_BODY_RADIUS + 1;
  const reachZ = Math.abs(_collisionDir.z) * maxDist + COLLISION_BODY_RADIUS + 1;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < 3; i++) {
    const o = _collisionOrigins[i];
    if (o.x < minX) minX = o.x;
    if (o.x > maxX) maxX = o.x;
    if (o.z < minZ) minZ = o.z;
    if (o.z > maxZ) maxZ = o.z;
  }
  const candidates = getCollisionCandidates(minX - reachX, maxX + reachX, minZ - reachZ, maxZ + reachZ);
  raycaster.near = 0;
  raycaster.far = maxDist;
  for (let i = 0; i < 3; i++) {
    raycaster.set(_collisionOrigins[i], _collisionDir);
    if (firstVisibleHit(raycaster.intersectObjects(candidates, false))) return true;
  }
  return false;
};

// Raycaster for detecting clicks
function clickCup(event) {
  // Only interact with 3D world when clicking the WebGL canvas, not HUD/UI buttons
  if (event.target && event.target.id !== 'webgl') return;
  // Prioritize the active stage terminal so clicking it always opens its puzzle
  if (gameState.started && !gameState.ended && !isPuzzleModalOpen()) {
    const current = getCurrentPuzzle();
    if (current) {
      updateInteractionPrompt();
      const activeBlock = getActivePuzzleBlockMesh();
      if (isTerminalInRange(activeBlock) || interactableBlockKey === current.blockKey) {
        openPuzzleForBlock(current.blockKey);
        return;
      }
    }
  }
  const clickRaycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  isMouseDown = true;
  // Convert mouse position to normalized device coordinates
  mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

  // Set the raycaster from the camera and mouse position
  clickRaycaster.setFromCamera(mouse, camera);

  // Check for intersections with buildings
  const intersects = clickRaycaster.intersectObjects(infoBlocks, true);

  if (intersects.length > 0) {
    const clickedBlock = intersects[0].object;
    // Find the parent object with the building name
    let blockParent = clickedBlock;
    while (blockParent && !blockInfo[blockParent.name]) {
      blockParent = blockParent.parent;
    }

    if (blockParent && blockInfo[blockParent.name]) {
      showBlockInfo(blockParent.name);
    }
  }
}

// touch
let moveForward;
let moveBackward;

document.getElementById("up").addEventListener("touchstart", () => {
  moveForward = true;
  walking = true;
});
document.getElementById("up").addEventListener("touchend", () => {
  moveForward = false;
  walking = false;
});
document.getElementById("down").addEventListener("touchstart", () => {
  moveBackward = true;
  walking = true;
});
document.getElementById("down").addEventListener("touchend", () => {
  moveBackward = false;
  walking = false;
});

// Add these variables near the top with other variable declarations
const lerpFactor = 0.5; // Controls smoothness of movement (0 = no smoothing, 1 = instant)
const targetPosition = new THREE.Vector3();

// Update movement based on keyboard inputs (reuse scratch vectors to avoid GC churn)
const _moveDir = new THREE.Vector3();
const _moveUnit = new THREE.Vector3();
const updateMovement = () => {
  if (
    (typeof isPuzzleModalOpen === "function" && isPuzzleModalOpen()) ||
    (typeof isTwistOverlayOpen === "function" && isTwistOverlayOpen()) ||
    (typeof isPauseMenuOpen === "function" && isPauseMenuOpen()) ||
    gameState.paused ||
    gameState.ended
  ) {
    walking = false;
    return;
  }
  const forward = !!(keys["ArrowUp"] || keys["KeyW"] || moveForward);
  const backward = !!(keys["ArrowDown"] || keys["KeyS"] || moveBackward);
  const left = !!(keys["ArrowLeft"] || keys["KeyA"]);
  const right = !!(keys["ArrowRight"] || keys["KeyD"]);
  walking = forward || backward || left || right;

  const sin = Math.sin(camera.rotation.y);
  const cos = Math.cos(camera.rotation.y);
  // Camera forward is -Z; yaw rotates (x, z) -> (x*cos + z*sin, -x*sin + z*cos)
  const applyMove = (localX, localZ) => {
    _moveDir.set(localX * cos + localZ * sin, 0, -localX * sin + localZ * cos);
    _moveUnit.copy(_moveDir).normalize();
    const steps = Math.max(1, Math.ceil(movementSpeed / 0.55));
    const stepLen = movementSpeed / steps;
    for (let i = 0; i < steps; i++) {
      if (checkCollisions(_moveUnit, stepLen)) return;
      targetPosition.addScaledVector(_moveUnit, stepLen);
    }
  };

  targetPosition.copy(camera.position);
  if (forward) applyMove(0, -1);
  if (backward) applyMove(0, 1);
  if (left) applyMove(-1, 0);
  if (right) applyMove(1, 0);

  camera.position.lerp(targetPosition, lerpFactor);
  if (!isTeleporting) camera.position.y = 1.5; // keep eye height consistent
};

// Add event listeners for keyboard
document.addEventListener("keydown", onKeyDown, false);
document.addEventListener("keyup", onKeyUp, false);

// Distance threshold for destination reaching
const DESTINATION_THRESHOLD = 10;

function hasReachedDestination() {
  if (!currentDestination || !destinationCoords[currentDestination])
    return false;
  const entry = getEntranceForBuilding(currentDestination);
  const destination = new THREE.Vector3(entry.x, 1.5, entry.z);
  return camera.position.distanceTo(destination) < DESTINATION_THRESHOLD;
}

// Animation loop (performance-tuned: throttle non-critical work, avoid per-frame allocations)
const _fb1InnerPos = new THREE.Vector3(-47.17, 0, -63.87);
let _lastUiTick = 0;
let _lastBillboardTick = 0;
let _lastFrameTime = performance.now();
let _frameAvgMs = 16.7;
let _lastQualityChange = 0;
const MAX_PIXEL_RATIO = renderer.getPixelRatio();
const MIN_PIXEL_RATIO = 0.85;

// Adaptive resolution: smoothly lowers render scale when frames get heavy.
function updateAdaptiveQuality(now, frameMs) {
  if (frameMs > 120) return; // ignore tab-switch / loading spikes
  _frameAvgMs = _frameAvgMs * 0.92 + frameMs * 0.08;
  if (now - _lastQualityChange < 2000) return;
  const ratio = renderer.getPixelRatio();
  if (_frameAvgMs > 30 && ratio > MIN_PIXEL_RATIO) {
    renderer.setPixelRatio(Math.max(MIN_PIXEL_RATIO, ratio - 0.2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    _frameAvgMs = 20;
    _lastQualityChange = now;
  } else if (_frameAvgMs < 17 && ratio < MAX_PIXEL_RATIO) {
    renderer.setPixelRatio(Math.min(MAX_PIXEL_RATIO, ratio + 0.15));
    renderer.setSize(window.innerWidth, window.innerHeight);
    _lastQualityChange = now;
  }
}

const animate = () => {
  requestAnimationFrame(animate);
  const now = performance.now();
  const frameMs = now - _lastFrameTime;
  updateAdaptiveQuality(now, frameMs);
  const dt = Math.min(0.05, Math.max(0, frameMs / 1000));
  _lastFrameTime = now;

  if (model1 && model2) myLOD(250, model1, model2);
  updateEmergencyLights(now);
  updateGateGuard(now);
  updateCampusCat(now, dt);
  updateMinimap(now);

  // Keep foliage cards and signs facing the camera (~15fps is enough)
  if (now - _lastBillboardTick > 66) {
    if (tree) {
      tree.quaternion.copy(camera.quaternion);
      for (let i = 0; i < planeTrees.length; i++) {
        planeTrees[i].quaternion.copy(camera.quaternion);
      }
    }
    for (let i = 0; i < logoBillboards.length; i++) {
      logoBillboards[i].lookAt(camera.position);
    }
    for (let i = 0; i < universityNameSigns.length; i++) {
      const s = universityNameSigns[i];
      if (s.userData.isLogoBillboard) s.lookAt(camera.position);
    }
    _lastBillboardTick = now;
  }

  if (fb1Model && fb1Inner && (now - _lastUiTick > 200)) {
    fb1Inner.visible = camera.position.distanceToSquared(_fb1InnerPos) < (150 * 150);
  }

  // Check if we've reached the destination (road-side entrance)
  if (hasReachedDestination()) {
    clearPath();
    document.getElementById("teleportBtn").style.display = "none";
    document.getElementById("destination").innerHTML =
      "Successfully arrived at " + locationName;

    t6.fromTo("#guideLine", { opacity: 1 }, { opacity: 0 });

    currentDestination = null;
  } else if (currentDestination && camera.position.distanceToSquared(lastPathCameraPos) > 16 * 16) {
    // Redraw only after the player has moved a meaningful distance
    drawPathToDestination(currentDestination);
  }

  if (walking) {
    if (walkSound.buffer && !walkSound.isPlaying) walkSound.play();
  } else if (walkSound.isPlaying) {
    walkSound.pause();
  }
  updateMovement();

  // Marker animation is cheap; throttle raycasts/DOM prompt work.
  if (typeof updateObjectiveMarker === "function") updateObjectiveMarker();
  if (now - _lastUiTick > 150) {
    if (typeof updateInteractionPrompt === "function") updateInteractionPrompt();

    // Live HUD hint when player reaches the active objective (PC)
    if (gameState.started && !gameState.ended && !isPuzzleModalOpen() && !isPauseMenuOpen() && !isTwistOverlayOpen()) {
      const current = getCurrentPuzzle();
      if (current && interactableBlockKey === current.blockKey) {
        setObjective("Objective reached: " + getPuzzleLocationName(current) + ". Press E or click the glowing terminal to open the puzzle.");
      }
    }
    _lastUiTick = now;
  }

  renderer.render(scene, camera);
};

requestAnimationFrame(animate);

//my gsap stuff
const tl = gsap.timeline({ defaults: { duration: 1 } });
const t2 = gsap.timeline({ defaults: { duration: 2 } });
const t3 = gsap.timeline({ defaults: { duration: 1 } });
const t4 = gsap.timeline({ defaults: { duration: 50 } });
const t5 = gsap.timeline({ defaults: { duration: 10 } });
const t6 = gsap.timeline({ defaults: { duration: 20 } });

t4.fromTo(".title", { opacity: 1 }, { opacity: 0 });
t2.fromTo("#df", { display: "flex" }, { display: "none" });
t5.fromTo("#controls", { opacity: 0.02 }, { opacity: 1 });
tl.fromTo("nav", { y: "-100%" }, { y: "0%" });

// tl.fromTo("canvas#webgl", { y: "100%" }, { y: "0%" });

function closeHam() {
  const bar = document.getElementById("sideBar");
  if (bar) bar.style.display = "none";
}

function openHam() {
  const bar = document.getElementById("sideBar");
  if (bar) bar.style.display = "block";
}

document.getElementById("openInfobox").addEventListener("click", () => {
  openHam();
});
document.getElementById("hide").addEventListener("click", () => {
  closeHam();
});

// Hide sidebar when clicking outside
document.getElementById("webgl").addEventListener("click", () => {
  closeHam();
});

document.getElementById("guideLine").style.opacity = 0;

// Initialize Shepherd.js tour with modal enabled
const tour = new Shepherd.Tour({
  defaultStepOptions: {
    cancelIcon: { enabled: true },
    classes: "shadow-md bg-purple-dark",
    scrollTo: { behavior: "smooth", block: "center" },
  },
  useModalOverlay: true, // Enable modal overlay for dimming background
});

tour.addStep({
  id: "moveForward",
  text: `<div style="text-align: left; padding-bottom: 40px;">
    <h3 style="margin-bottom: 8px; color: #4CAF50;">Navigation Controls</h3>
    <p>These controls allow you to navigate through the campus environment:</p>
    <ul style="margin-top: 8px; padding-left: 20px;">
      <li>â†‘ Forward movement</li>
      <li>â†“ Backward movement</li>
    </ul>
    <p style="margin-top: 8px; font-style: italic;">You can also use W/S keys on desktop.</p>
  </div>`,
  attachTo: { element: "#controls", on: "top" },
  buttons: [
    { text: "Next", action: tour.next, classes: "shepherd-button-primary" },
  ],
});

tour.addStep({
  id: "increaseSpeed",
  text: `<div style="text-align: left; padding-bottom: 40px;">
    <h3 style="margin-bottom: 8px; color: #4CAF50;">Movement Speed</h3>
    <p>Adjust your navigation speed using this control:</p>
    <ul style="margin-top: 8px; padding-left: 20px;">
      <li>x1: Standard walking pace</li>
      <li>x2: Doubled movement speed</li>
      <li>x3: Tripled movement speed</li>
    </ul>
  </div>`,
  attachTo: { element: "#increaseSpeed", on: "top" },
  buttons: [
    { text: "Next", action: tour.next, classes: "shepherd-button-primary" },
  ],
});

tour.addStep({
  id: "swipeControl",
  text: `<div style="text-align: left; padding-bottom: 40px;">
    <h3 style="margin-bottom: 8px; color: #4CAF50;">View Control</h3>
    <p>Control your viewing perspective:</p>
    <ul style="margin-top: 8px; padding-left: 20px;">
      <li>Mobile: Swipe left/right to rotate view</li>
      <li>Desktop: Click and drag to look around</li>
    </ul>
  </div>`,
  attachTo: { element: ".title1", on: "top" },
  buttons: [
    { text: "Next", action: tour.next, classes: "shepherd-button-primary" },
  ],
});

tour.addStep({
  id: "searchBar",
  text: `<div style="text-align: left; padding-bottom: 40px;">
    <h3 style="margin-bottom: 8px; color: #4CAF50;">Location Search</h3>
    <p>Quickly locate campus facilities:</p>
    <ul style="margin-top: 8px; padding-left: 20px;">
      <li>Type facility name to search</li>
      <li>Select from suggested locations</li>
      <li>Follow the guidance system to your destination</li>
    </ul>
  </div>`,
  attachTo: { element: "#search", on: "bottom" },
  buttons: [
    { text: "Next", action: tour.next, classes: "shepherd-button-primary" },
  ],
});

tour.addStep({
  id: "muteButton",
  text: `<div style="text-align: left; padding-bottom: 40px;">
    <h3 style="margin-bottom: 8px; color: #4CAF50;">Audio Controls</h3>
    <p>Manage the 2:00 AM night soundscape:</p>
    <ul style="margin-top: 8px; padding-left: 20px;">
      <li>Night birds, crickets, breeze &amp; subtle cyber drone</li>
      <li>Toggle ambience or walking/SFX independently</li>
    </ul>
  </div>`,
  attachTo: { element: "#mute", on: "top" },
  buttons: [
    { text: "Next", action: tour.next, classes: "shepherd-button-primary" },
  ],
});

tour.addStep({
  id: "smallMap",
  text: `<div style="text-align: left; padding-bottom: 40px;">
    <h3 style="margin-bottom: 8px; color: #4CAF50;">Campus Overview</h3>
    <p>Live minimap and interactive campus map:</p>
    <ul style="margin-top: 8px; padding-left: 20px;">
      <li>Your live position and heading appear on the minimap</li>
      <li>The highlighted label shows which building you are at</li>
      <li>Click the minimap to expand the full campus map</li>
    </ul>
  </div>`,
  attachTo: { element: "#Minimap", on: "left" },
  buttons: [
    { text: "Next", action: tour.next, classes: "shepherd-button-primary" },
  ],
});

tour.addStep({
  id: "missionHud",
  text: `<div style="text-align: left; padding-bottom: 40px;">
    <h3 style="margin-bottom: 8px; color: #4CAF50;">Mission HUD</h3>
    <p>Track your BreachQuest progress here:</p>
    <ul style="margin-top: 8px; padding-left: 20px;">
      <li><b>Stage / Time / Score</b> updates live</li>
      <li><b>Objective</b> tells you exactly where to go next</li>
      <li><b>Evidence</b> opens the clue board (timer pauses while solving a puzzle)</li>
    </ul>
  </div>`,
  attachTo: { element: "#missionHUD", on: "bottom" },
  buttons: [{ text: "Next", action: tour.next, classes: "shepherd-button-primary" }],
});

tour.addStep({
  id: "optionsMenu",
  text: `<div style="text-align: left; padding-bottom: 40px;">
    <h3 style="margin-bottom: 8px; color: #4CAF50;">Mission Menu</h3>
    <p>Use this menu to navigate and replay help:</p>
    <ul style="margin-top: 8px; padding-left: 20px;">
      <li>Jump to campus locations</li>
      <li>Open <b>Help?</b> to replay this guide</li>
      <li>Use the map and red path/marker to reach objectives</li>
    </ul>
  </div>`,
  attachTo: { element: "#openInfobox", on: "bottom" },
  buttons: [
    { text: "Start Playing", action: tour.complete, classes: "shepherd-button-primary" },
  ],
});

let cam = 0;

const startGame = () => {
  document.getElementById("winScreen").style.display = "none";
  if (cam < 1) {
    camera.position.set(129.51935367399008, 1.5, 215.2423418651085);
    camera.rotateY(0.966);
  }
  // No autoplay music. Start subtle procedural ambience after user enters campus.
  startAmbience();
  syncAudioToggleUI();
  cam = cam + 2;

  // Show briefing (mission starts when START MISSION is clicked)
  document.querySelector(".page").style.display = "block";
};

// START MISSION button (briefing)
document.querySelector("#close").addEventListener("click", () => {
  document.querySelector(".page").style.display = "none";
  resumeAudioContext();
  startMission();
});

const searchInput = document.getElementById("search");
const searchResults = document.getElementById("searchResults");

const locations = [
  { name: "Fountain Block", id: "build1" },
  { name: "General Library", id: "build2" },
  { name: "Faculty building 1 (FB1)", id: "build3" },
  { name: "Faculty building 2 (FB2)", id: "build4" },
  { name: "Faculty building 3 (FB3)", id: "build5" },
  { name: "Lecture Theater A (LTA)", id: "build6" },
  { name: "Lecture Theater B (LTB)", id: "build7" },
  { name: "Law Block", id: "build8" },
  { name: "E - library", id: "build9" },
  { name: "Sports Hall", id: "build10" },
  { name: "Science Lab 1", id: "build11" },
  { name: "Science Lab 2", id: "build12" },
  { name: "Faculty of Science New Lecture Theater(FSNLT)", id: "build13" },
  { name: "Office", id: "build14" },
  {
    name: "Department of Computer Science, Informatics and Cybersecurity",
    id: "build15",
  },
];

// Replace all individual building click handlers with this single function
function handleBuildingClick(buildingId, options = {}) {
  const { force = false } = options;
  const requestedId = buildingId;
  const current = getCurrentPuzzle();
  const missionLocked = gameState.started && !gameState.ended && current;
  const wasLocked = missionLocked && !force && buildingId !== current.id;

  // During an active mission, keep navigation locked to the current objective.
  if (wasLocked) {
    const loc = locations.find((l) => l.id === buildingId);
    const name = loc ? loc.name : "that location";
    showAlert("Locked. Current objective: " + getPuzzleLocationName(current) + " (" + current.title + ")", "warning", 2500);
    playSfx("wrong");
    // Re-point guidance to the actual objective.
    buildingId = current.id;
  }

  t2.fromTo("#guideLine", { opacity: 0 }, { opacity: 1 });

  // Set current destination for teleport/path functionality
  currentDestination = buildingId;
  const teleportBtn = document.getElementById("teleportBtn");
  if (teleportBtn) teleportBtn.style.display = "block";

  // Set locationName and guidance text based on the resolved buildingId
  const location = locations.find((loc) => loc.id === buildingId);
  if (location) locationName = location.name;
  const dest = document.getElementById("destination");
  if (dest) {
    dest.innerHTML = wasLocked
      ? "Mission locked. Follow the red line to " + getPuzzleLocationName(current) + "."
      : "Follow the red line to " + (location ? location.name : getPuzzleLocationName(current)) + ".";
  }

  // Draw path immediately for responsive PC feedback
  drawPathToDestination(buildingId);
}

// Add event listeners for all buildings
locations.forEach((location) => {
  const el = document.getElementById(location.id);
  if (!el) return;
  el.addEventListener("click", () => {
    handleBuildingClick(location.id);
    closeHam();
  });
});

// (Removed dead #hideArrow listener that referenced undefined arr1-arr14)

document.querySelectorAll(".faculty-select").forEach((select) => {
  select.addEventListener("change", (e) => {
    const buildingId = e.target.value;
    if (buildingId) {
      handleBuildingClick(buildingId);
      e.target.value = "";
      closeHam();
    }
  });
});
const destinationCoords = {
  build1: { x: -12.868520314978962, y: 15, z: 77.55245680362862, rotation: 0 }, // Added height for jump animation
  build2: { x: 47.192234231659384, y: 15, z: 70.40406525863308, rotation: Math.PI },
  build3: { x: -47.17031503375442, y: 15, z: -63.8748550838866, rotation: 0 },
  build4: { x: 150.35568227034673, y: 15, z: -264.2443476394264, rotation: Math.PI / 4 },
  build5: {
    x: 228.1825306514591,
    y: 15,
    z: -166.98867224111018,
    rotation: -Math.PI / 2,
  },
  build6: { x: 231.344275521457, y: 15, z: -201.95784966033233, rotation: 0 },
  build7: { x: 278.1415942196171, y: 15, z: -237.99686966175256, rotation: 0 },
  build8: { x: 52.93147999999998, y: 15, z: -24.04754300000007, rotation: 0 },
  build9: {
    x: 115.25785612342554,
    y: 15,
    z: -18.447510527181613,
    rotation: -Math.PI / 2,
  },
  build10: {
    x: 220.89502624844852,
    y: 15,
    z: -306.4280208848895,
    rotation: Math.PI,
  },
  build11: {
    x: -184.74403591201354,
    y: 15,
    z: -202.54655193475568,
    rotation: 0.76,
  },
  build12: {
    x: -46.77522111673861,
    y: 15,
    z: -357.94955908091265,
    rotation: -0.2840000000000001,
  },
  build13: {
    x: -130.69091466889734,
    y: 15,
    z: -282.3153640159885,
    rotation: 0.838,
  },
  build14: {
    x: -94.34001894213276,
    y: 15,
    z: -344.05192645638726,
    rotation: 0.766,
  },
  build15: {
    x: -82.75685189209702,
    y: 15,
    z: -94.967813124229,
    rotation: 2.0140000000000016,
  },
};

// Road-side approach point for each building: the nearest road node, offset
// away from the building so the player lands OUTSIDE, facing the entrance.
const entranceCache = new Map();
function getEntranceForBuilding(buildingId) {
  if (entranceCache.has(buildingId)) return entranceCache.get(buildingId);
  const coords = destinationCoords[buildingId];
  if (!coords) return null;
  const center = new THREE.Vector3(coords.x, 0, coords.z);
  const node = roadNodes[findNearestNode(center)];
  const toCenter = center.clone().sub(node.pos).setY(0);
  const dist = toCenter.length();
  const dir = dist > 0.01 ? toCenter.clone().divideScalar(dist) : new THREE.Vector3(0, 0, 1);
  let pos = new THREE.Vector3(node.pos.x, 1.5, node.pos.z);
  // If the road node is too close to the building center, step back onto the road.
  if (dist < 12) pos.addScaledVector(dir, -(12 - dist));
  // Camera forward is -Z, so yaw that points from pos toward center.
  const face = new THREE.Vector3().subVectors(center, pos).setY(0);
  const rotation = face.lengthSq() > 0.001
    ? Math.atan2(-face.x, -face.z)
    : coords.rotation;
  const result = { x: pos.x, y: 1.5, z: pos.z, rotation };
  entranceCache.set(buildingId, result);
  return result;
}

// =============================
// BREACHQUEST GAME STATE & LOGIC
// =============================
const GAME_TOTAL_SECONDS = 15 * 60; // 15:00
let gameState = {
  active: false,
  stageIndex: 0, // 0-based into puzzles
  score: 0,
  timeLeft: GAME_TOTAL_SECONDS,
  timerId: null,
  agentName: "Agent",
  solved: new Set(),
  hintUsed: new Set(),
  attemptsByStage: {},
  started: false,
  ended: false,
  paused: false,
  pauseReason: null, // "manual" | "modal" | "twist" | "debrief"
  twistShown: false,
};

let objectiveMarker = null;
let objectiveMarkerRing = null;
let interactableBlockKey = null;
let lastInteractPrompt = "";
let lastObjectiveDistance = null;
let sfxEnabled = true;
let sfxVolume = 0.35;
let audioCtx = null;
let lastHudSecond = null;

const puzzles = [
  {
    stage: 1,
    id: "build1",
    blockKey: "fountainBoardBlock",
    title: "Stage 1 - Fountain Block",
    topic: "CIA Triad (Confidentiality) & Spear-Phishing",
    story: "Suspect cs_student_26 claims a fake IT Support email stole their password. The SOC log shows a spoofed reset link was clicked from a look-alike NUTECH domain. Confirm the attack type to recover the trail.",
    clue: "Leaked Log:\n  User: cs_student_26\n  Action: CLICKED password reset link\n  From: it-supprt@nut3ch.edu (spoofed sender)\n  Result: credentials harvested at 23:42:19\n\nQuestion: What type of targeted email attack is this? (one word)",
    hint: "Starts with SPEAR...",
    format: "Answer format: one word (letters only).",
    answer: "SPEARPHISHING",
    validate: (v) => v.replace(/[^a-z]/gi,'').toUpperCase() === "SPEARPHISHING",
    success: "Correct. Spear-phishing stole the credentials (Confidentiality breached). A torn note points to the General Library.",
    defense: "Verify sender domains, don't click urgent reset links, and use MFA.",
    nextId: "build2",
  },
  {
    stage: 2,
    id: "build2",
    blockKey: "libraryBlock",
    title: "Stage 2 - General Library",
    topic: "Classical Cryptography (Caesar Cipher +3)",
    story: "A torn draft note was found near a study desk. The thief hid an encrypted passphrase to the exam archive. Decrypt it to follow the trail.",
    clue: "Ciphertext: Q  X  W  H  F  K\n\nRule: Caesar cipher, shift each letter BACK by 3.\n(Example: D -> A, E -> B, F -> C)",
    hint: "Q ? N, X ? U, W ? T ...",
    format: "Answer format: 6-letter word (decrypted plaintext).",
    answer: "NUTECH",
    validate: (v) => v.trim().toUpperCase() === "NUTECH",
    success: "Correct. The passphrase is NUTECH. The decrypted note reveals two exam-file versions in the E-Library.",
    defense: "Classical ciphers are weak; use modern cryptography and key management.",
    nextId: "build9",
  },
  {
    stage: 3,
    id: "build9",
    blockKey: "BpBlock",
    title: "Stage 3 - E-Library",
    topic: "Hashing & Message Integrity (SHA-256)",
    story: "Two versions of CS290_Final.pdf exist - one was altered to frame the student. Verify the authentic file using the expected SHA-256 prefix.",
    clue: "Expected SHA-256 Prefix: A9F4\n\nFile A: 8B21...  (size changed, modified 00:22:14)\nFile B: A9F4...  (registrar original, signed)\nFile C: 7C09...  (unknown copy)\n\nEnter the valid 4-character prefix for the authentic file.",
    hint: "Match the expected 4-character checksum exactly.",
    format: "Answer format: 4 characters (hex prefix, e.g. A9F4).",
    answer: "A9F4",
    validate: (v) => v.trim().toUpperCase() === "A9F4",
    success: "Correct. File B (A9F4) is authentic; the others were tampered. TWIST: the student was framed - the real culprit is still uploading the paper!",
    defense: "Use cryptographic hashes/signatures to verify file integrity before trust.",
    nextId: "build11",
  },
  {
    stage: 4,
    id: "build11",
    blockKey: "lab1Block",
    title: "Stage 4 - Science Lab 1",
    topic: "Database Security & SQL Injection (Auth Bypass)",
    story: "Lab access logs on a shared PC show the exam archive login was bypassed. Identify the classic SQL injection payload used.",
    clue: "Vulnerable query:\nSELECT * FROM users WHERE user='$u' AND pass='$p';\n\nLab log shows pass input: ' OR '1'='1\n\nEnter the classic tautology payload (with quotes) that forces TRUE.",
    hint: "Format: ' OR '1'='1",
    format: "Answer format: SQL payload with quotes (example style: ' OR '1'='1).",
    answer: "' OR '1'='1",
    validate: (v) => {
      const n = v.trim().toLowerCase().replace(/\s+/g,' ');
      return n === "' or '1'='1" || n === "' or 1=1 --" || n === "'or'1'='1" || n === "' or '1'='1' --" || n === "\" or \"1\"=\"1";
    },
    success: "Correct. The SQL injection bypassed authentication. Logs show the attacker is exfiltrating from the Dept. of CS & Cybersecurity server room.",
    defense: "Use parameterized queries, input validation, and least-privilege DB accounts.",
    nextId: "build15",
  },
  {
    stage: 5,
    id: "build15",
    blockKey: "Fb1Block",
    title: "Stage 5 - Dept. of CS & Cybersecurity",
    topic: "Network Security (Firewall Rules & Secure Ports)",
    story: "Final confrontation at the server room. The rogue upload is active over HTTPS. Block the exfiltration by identifying the correct secure port to close/control.",
    clue: "Live Network Monitor:\n  Process: exam_sync.exe (spoofed)\n  Dest: 185.73.x.x : 443\n  Protocol: HTTPS (TLS 1.2)\n  Status: UPLOADING 85%\n\nQuestion: Which standard TCP port number does HTTPS use?",
    hint: "HTTP is 80; HTTPS is a 3-digit port in the 400s.",
    format: "Answer format: port number only (e.g. 443).",
    answer: "443",
    validate: (v) => v.trim() === "443",
    success: "Correct. Port 443 (HTTPS) blocked for the rogue process. Exfiltration stopped, wiper neutralized, original paper secured.",
    defense: "Use egress firewall rules, monitoring, and incident containment on critical ports/services.",
    nextId: null,
  },
];

function getCurrentPuzzle() { return puzzles[gameState.stageIndex] || null; }
function puzzleForBlock(blockKey) { return puzzles.find(p => p.blockKey === blockKey); }

function formatTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0');
}

function setObjective(text) {
  const el = document.getElementById('hudObjective');
  if (el) el.textContent = text;
}

function isPuzzleModalOpen() {
  const modal = document.getElementById('puzzleModal');
  return !!(modal && modal.style.display === 'flex');
}

function isTwistOverlayOpen() {
  const overlay = document.getElementById('twistOverlay');
  return !!(overlay && overlay.style.display === 'flex');
}

function isTypingTarget(target) {
  if (!target) return false;
  const tag = (target.tagName || '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

function getPuzzleLocationName(puzzle) {
  const loc = locations.find(l => l.id === puzzle.id);
  return loc ? loc.name : (puzzle ? puzzle.title : 'objective');
}

function getDistanceToCurrentObjective() {
  const current = getCurrentPuzzle();
  if (!current) return null;
  const entry = getEntranceForBuilding(current.id);
  if (!entry) return null;
  return camera.position.distanceTo(new THREE.Vector3(entry.x, 1.5, entry.z));
}

function isPauseMenuOpen() {
  const menu = document.getElementById('pauseMenu');
  return !!(menu && menu.style.display === 'flex');
}

function isGameplayPaused() {
  return !!gameState.paused;
}

function updateEvidenceBoard() {
  puzzles.forEach((p) => {
    const li = document.querySelector('[data-evidence="' + p.stage + '"]');
    if (!li) return;
    const solved = gameState.solved.has(p.id);
    const current = getCurrentPuzzle();
    const active = current && current.id === p.id && gameState.started && !gameState.ended;
    li.classList.toggle('solved', solved);
    li.classList.toggle('active', !!active);
    li.classList.toggle('locked', !solved && !active);
    const action = li.querySelector('.ev-action');
    if (action) action.textContent = solved ? 'REVIEW' : (active ? 'ACTIVE' : 'LOCKED');
    li.setAttribute('aria-disabled', (!solved && !active) ? 'true' : 'false');
    li.title = solved ? 'Click to review this evidence' : (active ? 'Current objective' : 'Locked until reached');
  });
}

function updateObjectiveDistanceUI() {
  const el = document.getElementById('hudDistance');
  if (!el) return;
  if (!gameState.started || gameState.ended) {
    el.textContent = 'Distance: --';
    el.classList.remove('near','far');
    return;
  }
  const d = getDistanceToCurrentObjective();
  if (d == null) {
    el.textContent = 'Distance: --';
    el.classList.remove('near','far');
    return;
  }
  const meters = Math.max(0, Math.round(d));
  el.textContent = 'Distance: ' + meters + 'm';
  el.classList.toggle('near', meters <= 35);
  el.classList.toggle('far', meters > 35);
}

function updateHUD() {
  const stageEl = document.getElementById('hudStage');
  const timerEl = document.getElementById('hudTimer');
  const scoreEl = document.getElementById('hudScore');
  const pauseBtn = document.getElementById('pauseBtn');
  if (stageEl) stageEl.textContent = Math.min(gameState.solved.size, 5) + ' / 5';
  if (timerEl) {
    timerEl.textContent = formatTime(gameState.timeLeft);
    timerEl.classList.toggle('danger', gameState.timeLeft <= 120);
  }
  if (scoreEl) scoreEl.textContent = String(gameState.score);
  if (pauseBtn) {
    const paused = isPauseMenuOpen() || (gameState.paused && gameState.pauseReason === 'manual');
    pauseBtn.innerHTML = paused ? '<i class="fa-solid fa-play"></i> Resume' : '<i class="fa-solid fa-pause"></i> Pause';
    pauseBtn.setAttribute('aria-expanded', String(isPauseMenuOpen()));
    pauseBtn.disabled = !gameState.started || gameState.ended;
  }
  updateEvidenceBoard();
  updateObjectiveDistanceUI();
  updateMissionLocationHighlights();

  if (!gameState.started) {
    setObjective('Read the briefing and press START MISSION.');
  } else if (gameState.ended) {
    setObjective(gameState.solved.size === 5 ? 'Mission complete. Review the debrief and evidence board.' : 'Mission failed. Press Play Again to retry.');
  } else {
    const current = getCurrentPuzzle();
    if (current) {
      const loc = getPuzzleLocationName(current);
      const d = getDistanceToCurrentObjective();
      const distText = d == null ? '' : (' (' + Math.max(0, Math.round(d)) + 'm away)');
      setObjective('Stage ' + current.stage + '/5: Go to ' + loc + distText + '. When close, press E or click the glowing terminal/info block.');
    } else {
      setObjective('All stages complete.');
    }
  }
}

function ensureAudioCtx() {
  if (audioCtx) return audioCtx;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  audioCtx = new Ctx();
  return audioCtx;
}

function resumeAudioContext() {
  const ctx = ensureAudioCtx();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

function playSfx(name) {
  if (!sfxEnabled) return;
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    // try to resume opportunistically (will work after user gesture)
    ctx.resume().catch(() => {});
  }
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.connect(ctx.destination);
  master.gain.setValueAtTime(0.0001, now);

  const tone = (freq, start, dur, type = 'sine', vol = 1, slideTo = null) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + start + dur);
    gain.gain.setValueAtTime(0.0001, now + start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, sfxVolume * vol), now + start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now + start);
    osc.stop(now + start + dur + 0.02);
  };

  const noise = (start, dur, vol = 0.2) => {
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(sfxVolume * vol, now + start);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
    src.connect(gain);
    gain.connect(master);
    src.start(now + start);
    src.stop(now + start + dur + 0.02);
  };

  switch (name) {
    case 'correct':
      tone(660, 0, 0.12, 'sine', 0.9);
      tone(880, 0.1, 0.16, 'sine', 0.9);
      tone(1320, 0.22, 0.22, 'triangle', 0.5);
      break;
    case 'wrong':
      tone(220, 0, 0.16, 'square', 0.25);
      tone(150, 0.12, 0.22, 'square', 0.22);
      break;
    case 'unlock':
      tone(523.25, 0, 0.1, 'sine', 0.7);
      tone(783.99, 0.09, 0.18, 'sine', 0.7);
      break;
    case 'alert':
      tone(520, 0, 0.12, 'triangle', 0.5);
      tone(390, 0.14, 0.18, 'triangle', 0.45);
      break;
    case 'twist':
      tone(180, 0, 0.28, 'sawtooth', 0.18);
      tone(120, 0.18, 0.35, 'sawtooth', 0.16);
      noise(0, 0.2, 0.08);
      break;
    case 'tick':
      tone(900, 0, 0.035, 'square', 0.08);
      break;
    case 'complete':
      tone(523.25, 0, 0.12, 'sine', 0.8);
      tone(659.25, 0.1, 0.12, 'sine', 0.8);
      tone(783.99, 0.2, 0.18, 'sine', 0.8);
      tone(1046.5, 0.32, 0.28, 'triangle', 0.45);
      break;
    case 'fail':
      tone(220, 0, 0.25, 'sawtooth', 0.18);
      tone(165, 0.2, 0.25, 'sawtooth', 0.18);
      tone(110, 0.4, 0.4, 'sawtooth', 0.16);
      break;
    case 'click':
      tone(700, 0, 0.04, 'sine', 0.2);
      break;
    default:
      tone(440, 0, 0.08, 'sine', 0.2);
  }
}

function syncAudioToggleUI() {
  const musicMuteBtn = document.getElementById('mute');
  const musicUnmuteBtn = document.getElementById('unMute');
  const pauseMuteToggle = document.getElementById('pauseMuteToggle');
  const isOn = ambienceEnabled && ambienceState.playing;
  if (musicMuteBtn && musicUnmuteBtn) {
    musicMuteBtn.style.display = isOn ? 'block' : 'none';
    musicUnmuteBtn.style.display = isOn ? 'none' : 'block';
  }
  if (pauseMuteToggle) {
    pauseMuteToggle.innerHTML = isOn
      ? '<i class="fa-solid fa-volume-xmark"></i> Ambience: OFF'
      : '<i class="fa-solid fa-headphones"></i> Ambience: ON';
  }
}

function showAlert(message, type = 'info', duration = 6000) {
  const el = document.getElementById('alertBanner');
  if (!el) return;
  el.textContent = message;
  el.className = 'alert-banner show ' + type;
  clearTimeout(el._hideTimer);
  el._hideTimer = setTimeout(() => { el.classList.remove('show'); }, duration);
  if (type === 'danger') playSfx('alert');
  else if (type === 'warning') playSfx('alert');
  else if (type === 'success') playSfx('unlock');
  else playSfx('click');
}

function clearAllMovement() {
  Object.keys(keys).forEach(k => keys[k] = false);
  walking = false;
  moveForward = false;
  moveBackward = false;
}

function showTwistOverlay(text) {
  const overlay = document.getElementById('twistOverlay');
  const t = document.getElementById('twistText');
  if (!overlay || !t) return;
  t.textContent = text;
  overlay.style.display = 'flex';
  gameState.paused = true;
  gameState.pauseReason = 'twist';
  clearAllMovement();
  playSfx('twist');
}
function hideTwistOverlay() {
  const overlay = document.getElementById('twistOverlay');
  if (overlay) overlay.style.display = 'none';
  // only unpause if puzzle modal isn't open
  gameState.paused = isPuzzleModalOpen();
  gameState.pauseReason = isPuzzleModalOpen() ? 'modal' : null;
  updateHUD();
}

let objectiveBeam = null;
let objectiveLight = null;
let objectiveLabel = null;
let terminalBeacon = null;
let terminalLabel = null;
let terminalLabelStage = null;
const generatedTerminals = new Map();

// Canvas-based floating text label for objective / terminal
function makeLabelSprite(text, color = '#7df2b2') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(4, 12, 24, 0.82)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(6, 12, 500, 104, 18);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = 'bold 42px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  sprite.scale.set(16, 4, 1);
  return sprite;
}

// Stage 1's original "fountainBoardBlock" signboard was purged with the old
// branding, and the other baked info-block signboards sit on roads away from
// their buildings. Generate a glowing forensic terminal directly IN FRONT OF
// each mission building (just outside its facade, facing the road-side
// approach). No buildings, roads, or map geometry are moved.
function createStageTerminal(puzzle) {
  if (generatedTerminals.has(puzzle.blockKey)) return generatedTerminals.get(puzzle.blockKey);
  const entry = getEntranceForBuilding(puzzle.id);
  const coords = destinationCoords[puzzle.id];
  if (!entry || !coords) return null;

  // Road-side entrance -> building center points at the building's front.
  const dx = coords.x - entry.x;
  const dz = coords.z - entry.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;

  // Stand just off the road, directly in front of the building: 4m from the
  // entrance toward the building (10m for wide plazas like the Fountain Block).
  // Terminals never sit on road segments or paths between buildings.
  const fromEntrance = Math.min(10, Math.max(4, len - 12));
  const x = entry.x + ux * fromEntrance;
  const z = entry.z + uz * fromEntrance;

  const group = new THREE.Group();
  group.name = puzzle.blockKey;

  const pedestal = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 1.6, 0.55),
    new THREE.MeshStandardMaterial({ color: 0x16273d, metalness: 0.45, roughness: 0.5 })
  );
  pedestal.position.y = 0.8;

  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 1.3, 0.2),
    new THREE.MeshStandardMaterial({ color: 0x0b1624, metalness: 0.35, roughness: 0.4 })
  );
  frame.position.y = 2.15;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#05131f';
  ctx.fillRect(0, 0, 512, 320);
  ctx.strokeStyle = '#7df2b2';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 304);
  ctx.fillStyle = '#7df2b2';
  ctx.font = 'bold 30px monospace';
  ctx.fillText('NUTECH SOC // STAGE ' + puzzle.stage, 28, 62);
  ctx.font = '24px monospace';
  ctx.fillStyle = '#b8f5d4';
  ctx.fillText('TERMINAL ONLINE', 28, 125);
  ctx.fillText('EVIDENCE LOG READY', 28, 165);
  ctx.fillStyle = '#ffd38a';
  ctx.font = 'bold 26px monospace';
  ctx.fillText('> PRESS [E] TO OPEN', 28, 245);
  const screenTex = new THREE.CanvasTexture(canvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.56, 1.06),
    new THREE.MeshBasicMaterial({ map: screenTex, fog: false })
  );
  screen.position.set(0, 2.15, 0.11);

  const rim = new THREE.Mesh(
    new THREE.BoxGeometry(1.92, 1.42, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x7df2b2, transparent: true, opacity: 0.35, fog: false })
  );
  rim.position.set(0, 2.15, -0.02);

  group.add(pedestal, frame, rim, screen);
  group.position.set(x, 0, z);
  // Screen plane faces local +Z; aim it back toward the road-side entrance.
  group.rotation.y = Math.atan2(entry.x - x, entry.z - z);
  scene.add(group);
  infoBlocks.push(group);
  generatedTerminals.set(puzzle.blockKey, group);
  return group;
}

function ensureObjectiveMarker() {
  if (objectiveMarker && objectiveMarkerRing) return;
  const geo = new THREE.CylinderGeometry(1.4, 1.4, 10, 24, 1, true);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x00ff88, transparent: true, opacity: 0.28,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  objectiveMarker = new THREE.Mesh(geo, mat);
  objectiveMarker.name = 'objectiveMarker';
  scene.add(objectiveMarker);

  const ringGeo = new THREE.RingGeometry(1.1, 2.4, 36);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, fog: false });
  objectiveMarkerRing = new THREE.Mesh(ringGeo, ringMat);
  objectiveMarkerRing.rotation.x = -Math.PI / 2;
  objectiveMarkerRing.name = 'objectiveMarkerRing';
  scene.add(objectiveMarkerRing);

  const beamGeo = new THREE.CylinderGeometry(0.25, 2.2, 26, 24, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x7df2b2, transparent: true, opacity: 0.14,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  objectiveBeam = new THREE.Mesh(beamGeo, beamMat);
  objectiveBeam.name = 'objectiveBeam';
  scene.add(objectiveBeam);

  objectiveLight = new THREE.PointLight(0x7df2b2, 2.5, 30, 1.5);
  scene.add(objectiveLight);

  // Active terminal beacon (separate from the entrance objective marker)
  terminalBeacon = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0x7df2b2, fog: false })
  );
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(1.1, 0.08, 8, 32),
    new THREE.MeshBasicMaterial({ color: 0x7df2b2, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
  );
  halo.name = 'terminalHalo';
  const termLight = new THREE.PointLight(0x7df2b2, 3.0, 26, 1.4);
  terminalBeacon.add(core, halo, termLight);
  terminalBeacon.visible = false;
  scene.add(terminalBeacon);
}

function setObjectiveMarkerForPuzzle(puzzle) {
  if (!puzzle) { clearObjectiveMarker(); return; }
  const entry = getEntranceForBuilding(puzzle.id);
  if (!entry) return;
  ensureObjectiveMarker();
  objectiveMarker.position.set(entry.x, 5, entry.z);
  objectiveMarker.visible = true;
  objectiveMarkerRing.position.set(entry.x, 0.45, entry.z);
  objectiveMarkerRing.visible = true;
  objectiveBeam.position.set(entry.x, 13, entry.z);
  objectiveBeam.visible = true;
  objectiveLight.position.set(entry.x, 4, entry.z);
  objectiveLight.visible = true;

  if (!objectiveLabel || terminalLabelStage !== puzzle.stage) {
    if (objectiveLabel) {
      scene.remove(objectiveLabel);
      if (objectiveLabel.material.map) objectiveLabel.material.map.dispose();
      objectiveLabel.material.dispose();
    }
    objectiveLabel = makeLabelSprite('STAGE ' + puzzle.stage + '  \u2192  ' + getPuzzleLocationName(puzzle), '#7df2b2');
    scene.add(objectiveLabel);
    terminalLabelStage = puzzle.stage;
  }
  objectiveLabel.position.set(entry.x, 12, entry.z);
  objectiveLabel.visible = true;
}
function clearObjectiveMarker() {
  if (objectiveMarker) objectiveMarker.visible = false;
  if (objectiveMarkerRing) objectiveMarkerRing.visible = false;
  if (objectiveBeam) objectiveBeam.visible = false;
  if (objectiveLight) objectiveLight.visible = false;
  if (objectiveLabel) objectiveLabel.visible = false;
  if (terminalBeacon) terminalBeacon.visible = false;
  if (terminalLabel) terminalLabel.visible = false;
}
let activeMarkerStage = null;
const _terminalAnchor = new THREE.Vector3();
function updateObjectiveMarker() {
  const current = getCurrentPuzzle();
  if (!gameState.started || gameState.ended || !current) {
    clearObjectiveMarker();
    activeMarkerStage = null;
    return;
  }
  if (activeMarkerStage !== current.stage || !objectiveMarker) {
    setObjectiveMarkerForPuzzle(current);
    activeMarkerStage = current.stage;
  }
  const t = performance.now() * 0.003;
  if (objectiveMarker && objectiveMarker.visible) {
    objectiveMarker.material.opacity = 0.18 + (Math.sin(t) + 1) * 0.08;
    objectiveMarker.position.y = 5 + Math.sin(t * 1.5) * 0.6;
    objectiveMarker.rotation.y += 0.01;
  }
  if (objectiveMarkerRing && objectiveMarkerRing.visible) {
    const s = 1 + (Math.sin(t * 2) + 1) * 0.12;
    objectiveMarkerRing.scale.set(s, s, s);
    objectiveMarkerRing.material.opacity = 0.45 + (Math.sin(t * 2) + 1) * 0.22;
  }
  if (objectiveBeam && objectiveBeam.visible) {
    objectiveBeam.material.opacity = 0.09 + (Math.sin(t * 1.2) + 1) * 0.05;
    objectiveBeam.rotation.y += 0.005;
  }
  if (objectiveLight && objectiveLight.visible) {
    objectiveLight.intensity = 2.0 + (Math.sin(t * 2) + 1) * 0.8;
  }
  if (objectiveLabel && objectiveLabel.visible) {
    objectiveLabel.position.y = 12 + Math.sin(t * 1.4) * 0.5;
  }

  // Emissive-style beacon on the active stage's terminal/info block
  const blockObj = getActivePuzzleBlockMesh();
  if (terminalBeacon) {
    if (blockObj) {
      const bounds = getBlockBounds(blockObj);
      const anchor = _terminalAnchor;
      if (bounds.isEmpty()) {
        blockObj.getWorldPosition(anchor);
        anchor.y += 2;
      } else {
        bounds.getCenter(anchor);
        anchor.y = Math.max(bounds.max.y + 1.5, anchor.y + 2);
      }
      terminalBeacon.position.copy(anchor);
      terminalBeacon.visible = true;
      const halo = terminalBeacon.getObjectByName('terminalHalo');
      if (halo) {
        halo.rotation.x = Math.PI / 2;
        halo.rotation.z += 0.02;
        const s = 1 + (Math.sin(t * 3) + 1) * 0.18;
        halo.scale.set(s, s, s);
      }
      const labelText = 'STAGE ' + current.stage + ' TERMINAL';
      if (!terminalLabel || terminalLabel.userData.text !== labelText) {
        if (terminalLabel) {
          scene.remove(terminalLabel);
          if (terminalLabel.material.map) terminalLabel.material.map.dispose();
          terminalLabel.material.dispose();
        }
        terminalLabel = makeLabelSprite(labelText, '#ffd38a');
        terminalLabel.userData.text = labelText;
        scene.add(terminalLabel);
      }
      terminalLabel.position.set(anchor.x, anchor.y + 4.5, anchor.z);
      terminalLabel.visible = true;
    } else {
      terminalBeacon.visible = false;
      if (terminalLabel) terminalLabel.visible = false;
    }
  }
}

let activeBlockCacheKey = null;
let activeBlockCacheObjs = [];

function getActivePuzzleBlockMesh() {
  const current = getCurrentPuzzle();
  if (!current || !gameState.started || gameState.ended) return null;
  if (activeBlockCacheKey !== current.blockKey) {
    activeBlockCacheObjs = [];
    // All five stages use their front-of-building terminal (the baked signboard
    // meshes sit on roads, away from the buildings they describe).
    const generated = createStageTerminal(current);
    if (generated) {
      activeBlockCacheObjs.push(generated);
    } else {
      scene.traverse((obj) => {
        if (obj.name === current.blockKey) activeBlockCacheObjs.push(obj);
      });
    }
    activeBlockCacheKey = current.blockKey;
  }
  return activeBlockCacheObjs.find(isVisibleInScene) || activeBlockCacheObjs[0] || null;
}
function getWorldPosition(obj) {
  const v = new THREE.Vector3();
  obj.getWorldPosition(v);
  return v;
}

const INTERACT_RANGE = 14;
const blockBoundsCache = new Map();
function getBlockBounds(blockObj) {
  const cached = blockBoundsCache.get(blockObj);
  if (cached && !cached.isEmpty()) return cached;
  const box = new THREE.Box3().setFromObject(blockObj);
  blockBoundsCache.set(blockObj, box);
  return box;
}

// True only when the player is close to the active terminal AND has a clear line of sight.
function isTerminalInRange(blockObj) {
  if (!blockObj) return false;
  const box = getBlockBounds(blockObj);
  if (box.isEmpty()) return false;
  const closest = box.clampPoint(camera.position, new THREE.Vector3());
  const dist = camera.position.distanceTo(closest);
  if (dist > INTERACT_RANGE) return false;

  const dir = closest.clone().sub(camera.position);
  const len = dir.length();
  if (len < 0.05) return true;
  dir.divideScalar(len);
  const ray = new THREE.Raycaster(camera.position, dir, 0.1, len + 2);
  const hit = firstVisibleHit(ray.intersectObjects([blockObj], true));
  if (!hit) return false;
  // Ensure no other building/object is closer along the sight line (spatial grid query).
  const candidates = getCollisionCandidates(
    Math.min(camera.position.x, closest.x) - 2,
    Math.max(camera.position.x, closest.x) + 2,
    Math.min(camera.position.z, closest.z) - 2,
    Math.max(camera.position.z, closest.z) + 2
  );
  const occluder = firstVisibleHit(ray.intersectObjects(candidates, false));
  if (occluder && occluder.distance < hit.distance - 0.6) {
    let o = occluder.object;
    while (o) {
      if (o === blockObj) return true;
      o = o.parent;
    }
    return false;
  }
  return true;
}

function updateInteractionPrompt() {
  const prompt = document.getElementById('interactPrompt');
  if (!prompt) return;
  if (!gameState.started || gameState.ended || isPuzzleModalOpen() || isTwistOverlayOpen() || isPauseMenuOpen()) {
    prompt.style.display = 'none';
    prompt.textContent = '';
    interactableBlockKey = null;
    lastInteractPrompt = '';
    return;
  }
  const current = getCurrentPuzzle();
  if (!current) { prompt.style.display = 'none'; interactableBlockKey = null; lastInteractPrompt = ''; return; }

  // Quick distance gate before expensive bounds/raycast checks
  const entryQuick = getEntranceForBuilding(current.id);
  if (entryQuick) {
    const dx = camera.position.x - entryQuick.x;
    const dz = camera.position.z - entryQuick.z;
    if ((dx*dx + dz*dz) > (40 * 40)) {
      interactableBlockKey = null;
      if (prompt.style.display !== 'none') prompt.style.display = 'none';
      lastInteractPrompt = '';
      return;
    }
  }

  const blockObj = getActivePuzzleBlockMesh();
  let canInteract = isTerminalInRange(blockObj);
  if (!canInteract && entryQuick) {
    // Fallback when the player is at the road-side entrance.
    const dx = camera.position.x - entryQuick.x;
    const dz = camera.position.z - entryQuick.z;
    canInteract = (dx * dx + dz * dz) <= (12 * 12);
  }

  if (canInteract) {
    interactableBlockKey = current.blockKey;
    const html = '<span class="keycap">E</span> / Click: Open Stage ' + current.stage + ' terminal (' + getPuzzleLocationName(current) + ')';
    if (lastInteractPrompt !== html) {
      prompt.innerHTML = html;
      lastInteractPrompt = html;
    }
    prompt.style.display = 'block';
  } else {
    interactableBlockKey = null;
    prompt.style.display = 'none';
    lastInteractPrompt = '';
  }
}

function tryInteract() {
  if (!gameState.started || gameState.ended || isPuzzleModalOpen() || isTwistOverlayOpen() || isPauseMenuOpen()) return false;
  const current = getCurrentPuzzle();
  if (!current) return false;

  // Active stage terminal takes priority over generic building info blocks.
  updateInteractionPrompt();
  const blockObj = getActivePuzzleBlockMesh();
  if (isTerminalInRange(blockObj) || interactableBlockKey === current.blockKey) {
    openPuzzleForBlock(current.blockKey);
    return true;
  }

  const centerRay = new THREE.Raycaster();
  centerRay.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hits = centerRay.intersectObjects(infoBlocks, true);
  if (hits.length > 0 && hits[0].distance < 45) {
    let blockParent = hits[0].object;
    while (blockParent && !blockInfo[blockParent.name]) blockParent = blockParent.parent;
    if (blockParent && blockInfo[blockParent.name]) {
      showBlockInfo(blockParent.name);
      return true;
    }
  }
  return false;
}

function stopTimer() {
  if (gameState.timerId) { clearInterval(gameState.timerId); gameState.timerId = null; }
}

function startTimer() {
  stopTimer();
  gameState.timerId = setInterval(() => {
    if (!gameState.active || gameState.ended || gameState.paused) return;
    gameState.timeLeft -= 1;
    // Backup twist trigger (in case player hasn't solved Stage 3 yet)
    if (!gameState.twistShown && gameState.timeLeft === 7 * 60 + 30) {
      gameState.twistShown = true;
      showAlert("TWIST: cs_student_26 was framed. The real culprit is uploading the exam paper right now!", "warning", 8000);
      showTwistOverlay("Evidence suggests cs_student_26 was phished and hijacked. The real attacker is still exfiltrating the CS290 paper. Secure the remaining stages before the upload completes.");
    }
    if (gameState.timeLeft === 2 * 60) {
      showAlert("FINAL WARNING: Upload 85% complete - reach the Cybersecurity server room now!", "danger", 8000);
    }
    // Subtle countdown tick under 2 minutes (every second in final 10s, every 5s before)
    if (gameState.timeLeft <= 120 && gameState.timeLeft > 0) {
      if (gameState.timeLeft <= 10 || gameState.timeLeft % 5 === 0) playSfx('tick');
    }
    if (gameState.timeLeft <= 0) {
      gameState.timeLeft = 0;
      updateHUD();
      endGame(false);
      return;
    }
    updateHUD();
    // Live distance readout in HUD while exploring
    updateObjectiveDistanceUI();
  }, 1000);
}

function startMission() {
  const nameInput = document.getElementById('agentNameInput');
  const name = (nameInput && nameInput.value.trim()) ? nameInput.value.trim() : 'Agent';
  stopTimer();
  const pauseMenu = document.getElementById('pauseMenu');
  if (pauseMenu) { pauseMenu.style.display = 'none'; pauseMenu.setAttribute('aria-hidden','true'); }
  const twistOverlay = document.getElementById('twistOverlay');
  if (twistOverlay) twistOverlay.style.display = 'none';
  const puzzleModal = document.getElementById('puzzleModal');
  if (puzzleModal) puzzleModal.style.display = 'none';
  const winScreen = document.getElementById('winScreen');
  if (winScreen) winScreen.style.display = 'none';
  const evidencePanel = document.getElementById('evidencePanel');
  if (evidencePanel) {
    evidencePanel.style.display = 'none';
    const evidenceToggle = document.getElementById('evidenceToggle');
    if (evidenceToggle) evidenceToggle.setAttribute('aria-expanded','false');
  }
  clearAllMovement();
  // Reset player to the campus entrance spawn (fixes Play Again starting mid-campus)
  isTeleporting = false;
  gsap.killTweensOf(camera.position);
  gsap.killTweensOf(camera.rotation);
  camera.position.set(129.51935367399008, 1.5, 215.2423418651085);
  camera.rotation.set(0, 0.966, 0);
  clearPath();
  gameState.active = true;
  gameState.started = true;
  gameState.ended = false;
  gameState.paused = false;
  gameState.pauseReason = null;
  gameState.stageIndex = 0;
  gameState.score = 0;
  gameState.timeLeft = GAME_TOTAL_SECONDS;
  gameState.agentName = name;
  gameState.solved = new Set();
  gameState.hintUsed = new Set();
  gameState.attemptsByStage = {};
  gameState.twistShown = false;
  lastHudSecond = null;
  lastObjectiveDistance = null;
  updateHUD();
  updateObjectiveMarker();
  showAlert("2:00 AM INTRUSION DETECTED - Track cs_student_26 starting at Fountain Block.", "danger", 7000);
  startTimer();
  // Auto-route to Stage 1 (forced so mission-lock doesn't block initial routing)
  handleBuildingClick('build1', { force: true });
  const first = getCurrentPuzzle();
  const dest = document.getElementById('destination');
  if (dest && first) dest.innerHTML = 'Mission started. Follow the red line/marker to ' + getPuzzleLocationName(first) + ' (Stage 1). Press E near the glowing terminal to investigate.';
}

function setGameplayPaused(paused, reason) {
  if (!gameState.started || gameState.ended) return;
  gameState.paused = !!paused;
  gameState.pauseReason = paused ? reason : null;
  if (paused) clearAllMovement();
  updateHUD();
}

function openPauseMenu() {
  if (!gameState.started || gameState.ended) return;
  const menu = document.getElementById('pauseMenu');
  if (!menu || isPuzzleModalOpen() || isTwistOverlayOpen()) return;
  resumeAudioContext();
  menu.style.display = 'flex';
  menu.setAttribute('aria-hidden', 'false');
  setGameplayPaused(true, 'manual');
  playSfx('click');
}

function closePauseMenu() {
  const menu = document.getElementById('pauseMenu');
  if (menu) {
    menu.style.display = 'none';
    menu.setAttribute('aria-hidden', 'true');
  }
  setGameplayPaused(false, null);
  playSfx('click');
}

function updateMissionLocationHighlights() {
  const current = getCurrentPuzzle();
  const activeId = (gameState.started && !gameState.ended && current) ? current.id : null;
  document.querySelectorAll('.sideBar ul li[id^="build"]').forEach((li) => {
    li.classList.toggle('active-mission', activeId === li.id);
  });
  document.querySelectorAll('.faculty-select option[id^="build"]').forEach((opt) => {
    opt.classList.toggle('active-mission', activeId === opt.id);
  });
  document.querySelectorAll('.search-results p').forEach((p) => {
    p.classList.toggle('active-mission', activeId === p.dataset.buildingId);
  });
}

function reviewEvidence(stage) {
  const puzzle = puzzles.find(p => p.stage === Number(stage));
  if (!puzzle) return;
  const current = getCurrentPuzzle();
  if (!gameState.solved.has(puzzle.id) && !(current && current.id === puzzle.id)) {
    playSfx('wrong');
    showAlert('Evidence locked. Solve Stage ' + puzzle.stage + ' first.', 'warning', 3000);
    return;
  }
  const modal = document.getElementById('puzzleModal');
  if (!modal) return;
  gameState.paused = true;
  gameState.pauseReason = 'modal';
  clearAllMovement();
  document.getElementById('puzzleStage').textContent = 'EVIDENCE REVIEW - STAGE ' + puzzle.stage;
  document.getElementById('puzzleTitle').textContent = puzzle.title;
  document.getElementById('puzzleTopic').textContent = puzzle.topic;
  document.getElementById('puzzleStory').textContent = gameState.solved.has(puzzle.id)
    ? puzzle.success
    : 'Active clue - close this review and interact with the glowing terminal to submit your answer.';
  document.getElementById('puzzleClue').textContent = puzzle.clue + (gameState.solved.has(puzzle.id) && puzzle.defense ? '\n\n[DEFENSE]\n' + puzzle.defense : '');
  const fmt = document.getElementById('puzzleFormat');
  if (fmt) fmt.textContent = gameState.solved.has(puzzle.id) ? 'Status: EVIDENCE SECURED' : 'Status: ACTIVE INVESTIGATION';
  const attemptsEl = document.getElementById('puzzleAttempts');
  if (attemptsEl) attemptsEl.textContent = 'Attempts: ' + (gameState.attemptsByStage[puzzle.stage] || 0);
  const hintEl = document.getElementById('puzzleHint');
  if (hintEl) {
    if (gameState.solved.has(puzzle.id) && puzzle.hint) {
      hintEl.textContent = 'Hint: ' + puzzle.hint;
      hintEl.style.display = 'block';
    } else {
      hintEl.style.display = 'none';
      hintEl.textContent = '';
    }
  }
  const feedback = document.getElementById('puzzleFeedback');
  if (feedback) { feedback.textContent = ''; feedback.className = 'feedback'; }
  const answer = document.getElementById('puzzleAnswer');
  if (answer) { answer.value = ''; answer.disabled = true; answer.placeholder = 'Evidence read-only'; }
  const submitBtn = document.getElementById('puzzleSubmit');
  if (submitBtn) submitBtn.disabled = true;
  const hintBtn = document.getElementById('puzzleHintBtn');
  if (hintBtn) { hintBtn.disabled = true; hintBtn.innerHTML = '<i class="fa-regular fa-lightbulb"></i> Review mode'; }
  modal.dataset.blockKey = puzzle.blockKey;
  modal.dataset.review = 'true';
  modal.style.display = 'flex';
  updateHUD();
  playSfx('unlock');
}

function openPuzzleForBlock(blockKey) {
  const puzzle = puzzleForBlock(blockKey);
  if (!puzzle) { showPlainBlockInfo(blockKey); return; }
  if (!gameState.started) {
    showAlert('Read the briefing and press START MISSION to begin.', 'info', 3500);
    showPlainBlockInfo(blockKey);
    return;
  }
  if (gameState.ended) return;

  const solved = gameState.solved.has(puzzle.id);
  const current = getCurrentPuzzle();
  const isCurrent = current && current.id === puzzle.id;
  if (!isCurrent && !solved) {
    playSfx('wrong');
    showAlert('Locked. Current objective: ' + (current ? (getPuzzleLocationName(current) + ' - ' + current.title) : 'mission complete'), 'warning', 3500);
    return;
  }

  // Populate modal
  document.getElementById('puzzleStage').textContent = 'STAGE ' + puzzle.stage + ' / 5';
  document.getElementById('puzzleTitle').textContent = puzzle.title;
  document.getElementById('puzzleTopic').textContent = puzzle.topic;
  document.getElementById('puzzleStory').textContent = puzzle.story;
  document.getElementById('puzzleClue').textContent = puzzle.clue;
  const fmt = document.getElementById('puzzleFormat');
  if (fmt) fmt.textContent = puzzle.format || '';
  const attemptsEl = document.getElementById('puzzleAttempts');
  if (attemptsEl) attemptsEl.textContent = 'Attempts: ' + (gameState.attemptsByStage[puzzle.stage] || 0);
  const hintEl = document.getElementById('puzzleHint');
  hintEl.style.display = 'none';
  hintEl.textContent = puzzle.hint;
  const feedback = document.getElementById('puzzleFeedback');
  feedback.textContent = '';
  feedback.className = 'feedback';
  const answer = document.getElementById('puzzleAnswer');
  answer.value = '';
  answer.disabled = !!solved;
  answer.placeholder = 'Type answer here...';
  document.getElementById('puzzleSubmit').disabled = !!solved;
  const hintBtn = document.getElementById('puzzleHintBtn');
  hintBtn.disabled = !!solved || gameState.hintUsed.has(puzzle.id);
  hintBtn.innerHTML = gameState.hintUsed.has(puzzle.id)
    ? '<i class="fa-regular fa-lightbulb"></i> Hint used'
    : '<i class="fa-regular fa-lightbulb"></i> Show Hint (-20 pts)';

  if (solved) {
    feedback.textContent = 'Already solved. ' + puzzle.success + (puzzle.defense ? '\n\nDefense: ' + puzzle.defense : '');
    feedback.className = 'feedback success';
  }

  const modal = document.getElementById('puzzleModal');
  modal.dataset.review = '';
  modal.style.display = 'flex';
  modal.dataset.blockKey = blockKey;
  gameState.paused = true; // pause timer while solving
  gameState.pauseReason = 'modal';
  clearAllMovement();
  updateHUD();
  playSfx('unlock');
  if (!solved) setTimeout(() => answer.focus(), 50);
}

function closePuzzleModal() {
  const modal = document.getElementById('puzzleModal');
  if (modal) {
    modal.style.display = 'none';
    modal.dataset.review = '';
    const answer = document.getElementById('puzzleAnswer');
    if (answer) answer.placeholder = 'Type answer here...';
  }
  // keep timer paused if a twist cut-in or pause menu is still on screen
  gameState.paused = isTwistOverlayOpen() || isPauseMenuOpen();
  gameState.pauseReason = isTwistOverlayOpen() ? 'twist' : (isPauseMenuOpen() ? 'manual' : null);
  updateHUD();
}

function showPuzzleHint() {
  const modal = document.getElementById('puzzleModal');
  const blockKey = modal ? modal.dataset.blockKey : null;
  const puzzle = blockKey ? puzzleForBlock(blockKey) : getCurrentPuzzle();
  if (!puzzle || gameState.solved.has(puzzle.id)) return;
  if (!gameState.hintUsed.has(puzzle.id)) {
    gameState.hintUsed.add(puzzle.id);
    gameState.score = Math.max(0, gameState.score - 20);
    updateHUD();
  }
  const hintEl = document.getElementById('puzzleHint');
  hintEl.textContent = 'Hint: ' + puzzle.hint;
  hintEl.style.display = 'block';
  const btn = document.getElementById('puzzleHintBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-regular fa-lightbulb"></i> Hint used (-20 pts)';
}

function submitPuzzleAnswer() {
  const modal = document.getElementById('puzzleModal');
  if (modal && modal.dataset.review === 'true') return;
  const blockKey = modal ? modal.dataset.blockKey : null;
  const puzzle = blockKey ? puzzleForBlock(blockKey) : getCurrentPuzzle();
  if (!puzzle || gameState.ended) return;
  if (gameState.solved.has(puzzle.id)) return;
  const current = getCurrentPuzzle();
  if (!current || current.id !== puzzle.id) return;

  const input = document.getElementById('puzzleAnswer');
  const feedback = document.getElementById('puzzleFeedback');
  const attemptsEl = document.getElementById('puzzleAttempts');
  const raw = (input.value || '').trim();
  if (!raw) {
    feedback.textContent = 'Enter an answer first.';
    feedback.className = 'feedback error';
    playSfx('wrong');
    return;
  }
  gameState.attemptsByStage[puzzle.stage] = (gameState.attemptsByStage[puzzle.stage] || 0) + 1;
  if (attemptsEl) attemptsEl.textContent = 'Attempts: ' + gameState.attemptsByStage[puzzle.stage];

  if (puzzle.validate(raw)) {
    gameState.solved.add(puzzle.id);
    gameState.score += 100;
    feedback.textContent = 'STAGE SECURED - +100 pts\n\n' + puzzle.success + (puzzle.defense ? '\n\nDefense: ' + puzzle.defense : '');
    feedback.className = 'feedback success';
    input.disabled = true;
    document.getElementById('puzzleSubmit').disabled = true;
    document.getElementById('puzzleHintBtn').disabled = true;
    updateHUD();
    updateObjectiveMarker();
    playSfx('complete');

    // Advance stage
    const nextIndex = puzzles.findIndex(p => p.id === puzzle.id) + 1;
    gameState.stageIndex = nextIndex;

    // Trigger twist alert on stage 3 solve (primary reveal)
    if (puzzle.stage === 3) {
      setTimeout(() => {
        if (gameState.ended || gameState.twistShown) return;
        gameState.twistShown = true;
        showAlert("TWIST CONFIRMED: cs_student_26 was framed. The real leak is still active - get to Science Lab 1!", "warning", 8000);
        showTwistOverlay("Hash mismatch proves the file was tampered to frame cs_student_26. The hijacked account is being used as cover while the real attacker uploads the paper. Next: trace the SQL injection source in Science Lab 1.");
      }, 700);
    }

    if (puzzle.nextId) {
      const nextPuzzle = puzzles[nextIndex];
      setTimeout(() => {
        closePuzzleModal();
        if (nextPuzzle) {
          handleBuildingClick(puzzle.nextId);
          const dest = document.getElementById('destination');
          if (dest) dest.innerHTML = 'Next objective: Follow the red line/marker to ' + getPuzzleLocationName(nextPuzzle) + '.';
          showAlert('Next objective: ' + nextPuzzle.title, 'info', 5000);
          updateObjectiveMarker();
          updateHUD();
        }
      }, 2200);
    } else {
      setTimeout(() => {
        closePuzzleModal();
        endGame(true);
      }, 1800);
    }
  } else {
    feedback.textContent = 'Incorrect. Review the clue and answer format, then try again.';
    feedback.className = 'feedback error';
    playSfx('wrong');
  }
}

function endGame(won) {
  if (gameState.ended) return;
  gameState.ended = true;
  gameState.active = false;
  gameState.paused = true;
  gameState.pauseReason = 'debrief';
  stopTimer();
  clearAllMovement();
  clearObjectiveMarker();
  // Clear navigation/path UI
  clearPath();
  currentDestination = null;
  const teleportBtn = document.getElementById('teleportBtn');
  if (teleportBtn) teleportBtn.style.display = 'none';
  const guideLine = document.getElementById('guideLine');
  if (guideLine) guideLine.style.opacity = 0;
  const interactPrompt = document.getElementById('interactPrompt');
  if (interactPrompt) { interactPrompt.style.display = 'none'; interactPrompt.textContent = ''; }
  interactableBlockKey = null;
  const pauseMenu = document.getElementById('pauseMenu');
  if (pauseMenu) { pauseMenu.style.display = 'none'; pauseMenu.setAttribute('aria-hidden','true'); }
  const puzzleModal = document.getElementById('puzzleModal');
  if (puzzleModal) { puzzleModal.style.display = 'none'; puzzleModal.dataset.review = ''; }
  const twistOverlay = document.getElementById('twistOverlay');
  if (twistOverlay) twistOverlay.style.display = 'none';
  updateHUD();

  const winScreen = document.getElementById('winScreen');
  const status = document.getElementById('debriefStatus');
  const sub = document.getElementById('debriefSub');
  const agentEl = document.getElementById('winAgent');
  const scoreEl = document.getElementById('winScore');
  const timeEl = document.getElementById('winTime');
  const textEl = document.getElementById('winText');

  const solvedCount = gameState.solved.size;
  const hintCount = gameState.hintUsed.size;
  const timeBonus = won ? Math.floor(gameState.timeLeft / 10) : 0;
  const finalScore = gameState.score + timeBonus;
  gameState.score = finalScore;

  if (won) {
    playSfx('complete');
    status.textContent = 'PAPER SECURED - CASE CLOSED';
    status.className = 'win';
    sub.textContent = "NUTECH Incident Response - Mission Debrief";
    textEl.innerHTML =
      '<b>Outcome:</b> Exfiltration blocked on port 443. The wiper was neutralized and the original CS290_Final.pdf (SHA-256 A9F4...) was verified intact. cs_student_26 was cleared.<br><br>' +
      '<b>Evidence recovered:</b> ' + solvedCount + '/5 clues. Hints used: ' + hintCount + '. Time bonus: +' + timeBonus + '.<br><br>' +
      '<b>CIA Triad restored:</b> Confidentiality (phishing contained), Integrity (hash verified), Availability (leak/wiper stopped).<br><br>' +
      '<b>Defenses learned:</b> phishing awareness + MFA, Caesar is weak (use modern crypto), hash verification, parameterized SQL queries, and egress firewall control on sensitive ports.<br><br>' +
      '<b>Tip:</b> Open <i>Evidence</i> from the HUD after restarting to review every clue and defense.';
    showAlert('MISSION COMPLETE: Paper secured. Case closed.', 'success', 8000);
  } else {
    playSfx('fail');
    status.textContent = 'BREACH FAILED - PAPER LEAKED';
    status.className = 'win fail';
    sub.textContent = "NUTECH Incident Response - Incident Report";
    textEl.innerHTML =
      '<b>Outcome:</b> Time expired. The CS290 final exam was leaked/wiped before containment.<br><br>' +
      '<b>Progress:</b> ' + solvedCount + '/5 stages solved. Hints used: ' + hintCount + '.<br><br>' +
      '<b>CIA Triad lesson:</b> Confidentiality failed via phishing, Integrity was attacked via tampered file, Availability was threatened by leak/wiper. Strong controls: MFA, hashing, secure coding, and network egress rules.';
    showAlert('MISSION FAILED: The exam paper was leaked.', 'danger', 8000);
  }

  agentEl.textContent = gameState.agentName || 'Agent';
  scoreEl.textContent = String(gameState.score);
  timeEl.textContent = formatTime(gameState.timeLeft);
  winScreen.style.display = 'flex';
  updateHUD();
}

// Wire puzzle modal buttons (guarded for safety)
function bindPuzzleUI() {
  const closeBtn = document.getElementById('puzzleClose');
  const submitBtn = document.getElementById('puzzleSubmit');
  const hintBtn = document.getElementById('puzzleHintBtn');
  const answer = document.getElementById('puzzleAnswer');
  const modal = document.getElementById('puzzleModal');
  const retry = document.getElementById('retry');
  const evidenceToggle = document.getElementById('evidenceToggle');
  const evidencePanel = document.getElementById('evidencePanel');
  const evidenceList = document.getElementById('evidenceList');
  const twistClose = document.getElementById('twistClose');
  const pauseBtn = document.getElementById('pauseBtn');
  const pauseClose = document.getElementById('pauseClose');
  const pauseMenu = document.getElementById('pauseMenu');
  const resumeMission = document.getElementById('resumeMission');
  const restartMission = document.getElementById('restartMission');
  const pauseMuteToggle = document.getElementById('pauseMuteToggle');
  const pauseSfxToggle = document.getElementById('pauseSfxToggle');
  const musicMuteBtn = document.getElementById('mute');
  const musicUnmuteBtn = document.getElementById('unMute');

  const syncMusicButtons = syncAudioToggleUI;
  const syncSfxButton = () => {
    if (pauseSfxToggle) {
      pauseSfxToggle.innerHTML = sfxEnabled
        ? '<i class="fa-solid fa-bell"></i> SFX: ON'
        : '<i class="fa-solid fa-bell-slash"></i> SFX: OFF';
    }
  };

  if (musicMuteBtn) musicMuteBtn.addEventListener('click', toggleAmbience);
  if (musicUnmuteBtn) musicUnmuteBtn.addEventListener('click', toggleAmbience);

  if (closeBtn) closeBtn.addEventListener('click', () => { playSfx('click'); closePuzzleModal(); });
  if (submitBtn) submitBtn.addEventListener('click', submitPuzzleAnswer);
  if (hintBtn) hintBtn.addEventListener('click', () => { playSfx('click'); showPuzzleHint(); });
  if (answer) answer.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitPuzzleAnswer(); });
  if (modal) modal.addEventListener('click', (e) => { if (e.target.id === 'puzzleModal') closePuzzleModal(); });
  if (retry) retry.addEventListener('click', () => { playSfx('click'); startMission(); });
  if (evidenceToggle && evidencePanel) {
    evidenceToggle.addEventListener('click', () => {
      const open = evidencePanel.style.display !== 'none';
      evidencePanel.style.display = open ? 'none' : 'block';
      evidenceToggle.setAttribute('aria-expanded', String(!open));
      playSfx('click');
    });
  }
  if (evidenceList) {
    evidenceList.querySelectorAll('[data-evidence]').forEach((li) => {
      const activate = () => reviewEvidence(li.getAttribute('data-evidence'));
      li.addEventListener('click', activate);
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); } });
    });
  }
  if (twistClose) twistClose.addEventListener('click', () => { playSfx('click'); hideTwistOverlay(); });
  if (pauseBtn) pauseBtn.addEventListener('click', () => {
    if (isPauseMenuOpen()) closePauseMenu(); else openPauseMenu();
  });
  if (pauseClose) pauseClose.addEventListener('click', closePauseMenu);
  if (pauseMenu) pauseMenu.addEventListener('click', (e) => { if (e.target.id === 'pauseMenu') closePauseMenu(); });
  if (resumeMission) resumeMission.addEventListener('click', closePauseMenu);
  if (restartMission) restartMission.addEventListener('click', () => { playSfx('click'); startMission(); });
  if (pauseMuteToggle) pauseMuteToggle.addEventListener('click', toggleAmbience);
  if (pauseSfxToggle) pauseSfxToggle.addEventListener('click', () => {
    sfxEnabled = !sfxEnabled;
    syncSfxButton();
    if (sfxEnabled) playSfx('click');
  });
  syncMusicButtons();
  syncSfxButton();

  window.addEventListener('keydown', (e) => {
    // Prevent player movement when paused or evidence review is open
    if (isGameplayPaused() && !isTypingTarget(e.target)) {
      const blocked = ['w','a','s','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '];
      if (blocked.includes(e.key)) e.preventDefault();
    }
    if (e.key === 'Escape') {
      if (isTwistOverlayOpen()) { hideTwistOverlay(); return; }
      if (isPuzzleModalOpen()) { closePuzzleModal(); return; }
      if (isPauseMenuOpen()) { closePauseMenu(); return; }
      if (gameState.started && !gameState.ended) { openPauseMenu(); return; }
    }
    if ((e.key === 'p' || e.key === 'P') && !isTypingTarget(e.target) && gameState.started && !gameState.ended && !isPuzzleModalOpen() && !isTwistOverlayOpen()) {
      if (isPauseMenuOpen()) closePauseMenu(); else openPauseMenu();
      return;
    }
    if ((e.key === 'e' || e.key === 'E') && !isTypingTarget(e.target) && !isPuzzleModalOpen() && !isTwistOverlayOpen() && !isPauseMenuOpen()) {
      tryInteract();
    }
  });
}

// bind after DOM is ready enough (script is module at end of body)
bindPuzzleUI();
updateHUD();
updateObjectiveMarker();

function showPlainBlockInfo(blockName) {
  // original plain info box for non-puzzle buildings
  const info = blockInfo[blockName];
  if (!info) return;
  const existingBox = document.getElementById("buildingInfoBox");
  if (existingBox) existingBox.remove();
  const infoBox = document.createElement("div");
  infoBox.id = "buildingInfoBox";
  const facilities = (info.facilities || []).map((f) => '<li>' + f + '</li>').join('');
  infoBox.innerHTML =
    '<div class="info-content">' +
      '<h2>' + info.name + '</h2>' +
      '<p>' + info.description + '</p>' +
      '<h3>Includes:</h3>' +
      '<ul>' + facilities + '</ul>' +
      '<button onclick="this.parentElement.parentElement.remove()">hide</button>' +
    '</div>';
  document.body.appendChild(infoBox);
}

let currentDestination = null;
let isTeleporting = false;

// Add teleport function (lands at the road-side entrance, facing the building)
function teleportToDestination() {
  if (currentDestination && destinationCoords[currentDestination]) {
    isTeleporting = true;
    const entry = getEntranceForBuilding(currentDestination);
    const startY = Math.max(camera.position.y + 12, 15);

    // Create a GSAP timeline for the teleport animation
    const teleportTimeline = gsap.timeline();

    // First jump up
    teleportTimeline.to(camera.position, {
      y: startY,
      duration: 0.5,
      ease: "power2.out",
    });

    // Then move to the building entrance (outside, on the road)
    teleportTimeline.to(
      camera.position,
      {
        x: entry.x,
        z: entry.z,
        duration: 0.7,
        ease: "power1.inOut",
      },
      "-=0.3"
    );

    // Finally land down
    teleportTimeline.to(camera.position, {
      y: 1.5,
      duration: 0.5,
      ease: "bounce.out",
      onComplete: () => {
        // Hide the teleport button and path after landing
        document.getElementById("teleportBtn").style.display = "none";
        clearPath();
        currentDestination = null;
        isTeleporting = false;
        t2.fromTo("#guideLine", { opacity: 1 }, { opacity: 0 });
      },
    });

    // Rotate camera smoothly to face the building
    gsap.to(camera.rotation, {
      y: entry.rotation,
      x: 0,
      duration: 1,
      ease: "power2.inOut",
    });
  }
}
let locationName = null;

// Show search results when the search bar is clicked
searchInput.addEventListener("input", () => {
  const query = searchInput.value.toLowerCase();
  searchResults.innerHTML = ""; // Clear previous results

  if (query) {
    const filteredLocations = locations.filter((location) =>
      location.name.toLowerCase().includes(query)
    );

    filteredLocations.forEach((location) => {
      const resultItem = document.createElement("p");
      resultItem.className = 'search-result-item';
      resultItem.textContent = location.name;
      resultItem.dataset.buildingId = location.id;
      const current = getCurrentPuzzle();
      if (current && current.id === location.id) resultItem.classList.add("active-mission");
      resultItem.addEventListener("click", () => {
        // Single navigation path: honors mission lock and entrance routing.
        handleBuildingClick(location.id);
        closeHam();
        searchResults.style.display = "none";
        searchInput.value = "";
      });
      searchResults.appendChild(resultItem);
    });

    searchResults.style.display = "block"; // Show results
  } else {
    searchResults.style.display = "none"; // Hide results if query is empty
  }
});

// Hide search results when clicking outside
document.addEventListener("click", (event) => {
  if (
    !searchInput.contains(event.target) &&
    !searchResults.contains(event.target)
  ) {
    searchResults.style.display = "none";
  }
});

// Add teleport button event listener
document
  .getElementById("teleportBtn")
  .addEventListener("click", teleportToDestination);

document.getElementById("Minimap").addEventListener("click", openFullCampusMap);

document.getElementById("hide2").addEventListener("click", () => {
  let map1 = document.getElementById("Mainmap");
  map1.style.display = "none";
});

let guide = document.getElementById("takeGuide");

guide.addEventListener("click", () => {
  tour.start();
  document.querySelector(".page").style.display = "block";

  let bar = document.getElementById("sideBar");
  bar.style.display = "none";
});

function showBlockInfo(blockName) {
  // If this block is part of the BreachQuest mission, open the puzzle modal instead
  if (typeof puzzleForBlock === 'function' && puzzleForBlock(blockName)) {
    openPuzzleForBlock(blockName);
    return;
  }
  showPlainBlockInfo(blockName);
}

const roadNodes = [
  {
    //0
    pos: new THREE.Vector3(
      86.13827514648438,
      -0.19475722312927246,
      190.65670776367188
    ),
    neighbors: [1],
  },
  {
    //1
    pos: new THREE.Vector3(
      -31.849929809570312,
      -0.19475722312927246,
      136.39669799804688
    ),
    neighbors: [0, 2, 27],
  },
  {
    //2
    pos: new THREE.Vector3(
      18.404308319091797,
      -0.19475722312927246,
      70.11937713623047
    ),
    neighbors: [1, 3, 4, 5],
  },
  {
    //3
    pos: new THREE.Vector3(
      -13.64187240600586,
      -0.19475722312927246,
      55.55293273925781
    ),
    neighbors: [2],
  },

  {
    //4
    pos: new THREE.Vector3(
      50.95784378051758,
      -0.19475722312927246,
      75.62260437011719
    ),
    neighbors: [2],
  },

  {
    //5
    pos: new THREE.Vector3(
      55.7293586730957,
      -0.19475722312927246,
      28.328582763671875
    ),
    neighbors: [2, 6, 7, 8, 9, 10],
  },
  {
    //6
    pos: new THREE.Vector3(
      -45.09917068481445,
      -0.19475722312927246,
      -64.29598999023438
    ),
    neighbors: [5, 15, 25, 28],
  },
  {
    //7
    pos: new THREE.Vector3(
      67.90635681152344,
      -0.19475722312927246,
      -27.353240966796875
    ),
    neighbors: [5],
  },
  {
    //8
    pos: new THREE.Vector3(
      39.261451721191406,
      -0.19475722312927246,
      -43.20258331298828
    ),
    neighbors: [5],
  },

  {
    //9
    pos: new THREE.Vector3(
      114.12548828125,
      -0.19475722312927246,
      -8.845088958740234
    ),
    neighbors: [5],
  },

  {
    //10
    pos: new THREE.Vector3(
      146.8916778564453,
      -0.19475722312927246,
      -88.7811508178711
    ),
    neighbors: [5, 11, 12, 15],
  },
  {
    //11
    pos: new THREE.Vector3(
      240.94622802734375,
      -0.19475722312927246,
      -162.2012939453125
    ),
    neighbors: [10, 12],
  },
  {
    //12
    pos: new THREE.Vector3(
      232.30857849121094,
      -0.19475722312927246,
      -214.50714111328125
    ),
    neighbors: [10, 11, 13, 16],
  },
  {
    //13
    pos: new THREE.Vector3(
      284.61444091796875,
      -0.19475722312927246,
      -235.62142944335938
    ),
    neighbors: [12, 14],
  },

  {
    //14
    pos: new THREE.Vector3(
      274.05731201171875,
      -0.19475722312927246,
      -244.7389678955078
    ),
    neighbors: [13, 19],
  },
  {
    //15
    pos: new THREE.Vector3(
      42.75984191894531,
      -0.19475722312927246,
      -175.63766479492188
    ),
    neighbors: [6, 10, 16, 20],
  },
  {
    //16
    pos: new THREE.Vector3(
      134.89492797851562,
      -0.19475722312927246,
      -271.1318359375
    ),
    neighbors: [12, 15, 17],
  },
  {
    //17
    pos: new THREE.Vector3(
      222.711181640625,
      -0.19475722312927246,
      -296.0850830078125
    ),
    neighbors: [16, 18],
  },
  {
    //18
    pos: new THREE.Vector3(
      244.30532836914062,
      -0.19475722312927246,
      -320.07861328125
    ),
    neighbors: [17, 19],
  },
  {
    //19
    pos: new THREE.Vector3(
      293.7319641113281,
      -0.19475722312927246,
      -271.1318359375
    ),
    neighbors: [14, 18],
  },
  {
    //20
    pos: new THREE.Vector3(
      -43.59690856933594,
      -0.19475722312927246,
      -258.27752685546875
    ),
    neighbors: [15, 21, 22, 23, 24],
  },
  {
    //21
    pos: new THREE.Vector3(-133.8125, -0.19475722312927246, -286.5898742675781),
    neighbors: [20, 22],
  },
  {
    //22
    pos: new THREE.Vector3(
      -191.87680053710938,
      -0.19475722312927246,
      -211.250244140625
    ),
    neighbors: [20, 21, 26],
  },
  {
    //23
    pos: new THREE.Vector3(
      -98.781982421875,
      -0.19475722312927246,
      -346.0937805175781
    ),
    neighbors: [20],
  },
  {
    //24
    pos: new THREE.Vector3(
      -47.43587112426758,
      -0.19475722312927246,
      -375.8457336425781
    ),
    neighbors: [20],
  },
  {
    //25
    pos: new THREE.Vector3(
      -108.42086029052734,
      -0.19475722312927246,
      10.027511596679688
    ),
    neighbors: [6, 26, 27],
  },
  {
    //26
    pos: new THREE.Vector3(
      -238.99664306640625,
      -0.19475722312927246,
      -133.7745361328125
    ),
    neighbors: [22, 25],
  },

  {
    //27
    pos: new THREE.Vector3(
      -107.8965072631836,
      -0.19475722312927246,
      107.20812225341797
    ),
    neighbors: [1, 25],
  },
  {
    //28
    pos: new THREE.Vector3(
      -80.61630625208923,
      -0.19475722312927246,
      -100.45694188013903
    ),
    neighbors: [6],
  },
  // ...add more nodes for the road network
];

function astar(nodes, startIdx, endIdx) {
  const openSet = [startIdx];
  const cameFrom = {};
  const gScore = Array(nodes.length).fill(Infinity);
  const fScore = Array(nodes.length).fill(Infinity);

  gScore[startIdx] = 0;
  fScore[startIdx] = nodes[startIdx].pos.distanceTo(nodes[endIdx].pos);

  while (openSet.length > 0) {
    // Get node in openSet with lowest fScore
    let current = openSet.reduce((a, b) => (fScore[a] < fScore[b] ? a : b));

    if (current === endIdx) {
      // Reconstruct path
      const path = [current];
      while (cameFrom[current] !== undefined) {
        current = cameFrom[current];
        path.push(current);
      }
      return path.reverse();
    }

    openSet.splice(openSet.indexOf(current), 1);

    for (const neighbor of nodes[current].neighbors) {
      const tentative_gScore =
        gScore[current] + nodes[current].pos.distanceTo(nodes[neighbor].pos);
      if (tentative_gScore < gScore[neighbor]) {
        cameFrom[neighbor] = current;
        gScore[neighbor] = tentative_gScore;
        fScore[neighbor] =
          gScore[neighbor] + nodes[neighbor].pos.distanceTo(nodes[endIdx].pos);
        if (!openSet.includes(neighbor)) {
          openSet.push(neighbor);
        }
      }
    }
  }
  // No path found
  console.log("path not found");
  return [];
}

let pathLine = null;
let pathArrows = [];
let lastPathCameraPos = new THREE.Vector3(Infinity, Infinity, Infinity);

function clearPath() {
  if (pathLine) {
    scene.remove(pathLine);
    if (pathLine.geometry) pathLine.geometry.dispose();
    if (pathLine.material) pathLine.material.dispose();
    pathLine = null;
  }
  pathArrows.forEach((arrow) => {
    scene.remove(arrow);
    if (arrow.line) {
      arrow.line.geometry?.dispose();
      arrow.line.material?.dispose();
    }
    if (arrow.cone) {
      arrow.cone.geometry?.dispose();
      arrow.cone.material?.dispose();
    }
  });
  pathArrows = [];
  lastPathCameraPos.set(Infinity, Infinity, Infinity);
}

function findNearestNode(position) {
  let minDist = Infinity;
  let nearest = 0;
  roadNodes.forEach((node, i) => {
    const dist = node.pos.distanceTo(position);
    if (dist < minDist) {
      minDist = dist;
      nearest = i;
    }
  });
  return nearest;
}

createCampusEmergencyLights();

// ===========================================================================
// Roaming campus cat: procedural tabby with fur grain/stripes, articulated
// legs, a flowing ringed tail, a smooth bounding gallop, resting/sitting
// poses, and road-graph roaming so it explores the whole campus naturally.
// ===========================================================================
let catRoot = null, catBodyPivot = null, catFrontBody = null, catRearBody = null;
let catHead = null, catShadow = null;
const catLegs = [];
const catTail = [];
const catRoam = {
  path: [], targetSpeed: 5.2, speed: 0, yaw: 0, gait: 0,
  runBlend: 1, mode: 'run', idleUntil: 0,
};

function makeCatFurTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#a3927c';
  ctx.fillRect(0, 0, 256, 256);
  // Fine directional fur strokes.
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.strokeStyle = Math.random() > 0.5
      ? `rgba(228,212,188,${(0.04 + Math.random() * 0.09).toFixed(3)})`
      : `rgba(58,47,38,${(0.04 + Math.random() * 0.10).toFixed(3)})`;
    ctx.lineWidth = 0.7 + Math.random() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 3, y + 4 + Math.random() * 9);
    ctx.stroke();
  }
  // Mackerel tabby stripes.
  ctx.lineCap = 'round';
  for (let s = 0; s < 8; s++) {
    const x = 12 + s * 32 + (Math.random() - 0.5) * 8;
    ctx.strokeStyle = `rgba(58,46,36,${(0.42 + Math.random() * 0.20).toFixed(3)})`;
    ctx.lineWidth = 6 + Math.random() * 5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x - 10, 85, x + 12, 170, x - 4, 256);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeCatShadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function pickCatDestination() {
  const start = findNearestNode(catRoot.position);
  let end = Math.floor(Math.random() * roadNodes.length);
  if (end === start) end = (end + 1) % roadNodes.length;
  const route = astar(roadNodes, start, end) || [start, end];
  // Slight roadside jitter keeps the cat off the exact path centerline.
  catRoam.path = route.slice(1).map((idx, i) => {
    const p = roadNodes[idx].pos;
    const jitter = i === route.length - 1 ? 0.4 : 1.1;
    return new THREE.Vector3(
      p.x + (Math.random() - 0.5) * 2 * jitter,
      0,
      p.z + (Math.random() - 0.5) * 2 * jitter
    );
  });
  catRoam.targetSpeed = 4.2 + Math.random() * 2.1;
  catRoam.mode = 'run';
}

function createCampusCat() {
  const furTex = makeCatFurTexture();
  const fur = new THREE.MeshStandardMaterial({
    map: furTex, bumpMap: furTex, bumpScale: 0.012, roughness: 0.92,
  });
  const cream = new THREE.MeshStandardMaterial({ color: 0xe6d7c1, roughness: 0.92 });
  const darkFur = new THREE.MeshStandardMaterial({ color: 0x4a3c31, roughness: 0.9 });
  const pink = new THREE.MeshStandardMaterial({ color: 0xd98e92, roughness: 0.65 });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x9cc84e, emissive: 0x354d18, emissiveIntensity: 0.45, roughness: 0.12,
  });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0c1008 });
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const whiskerMat = new THREE.LineBasicMaterial({ color: 0xe9e3d6, transparent: true, opacity: 0.75 });

  const ellipsoid = (rx, ry, rz, mat, x, y, z, parent) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mat);
    m.scale.set(rx, ry, rz);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  catRoot = new THREE.Group();
  const startPos = roadNodes[0].pos; // main-gate road
  catRoot.position.set(startPos.x + 3, 0, startPos.z - 2);
  catRoam.yaw = Math.PI * 0.75;
  catRoot.rotation.y = catRoam.yaw;
  scene.add(catRoot);

  catShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.72),
    new THREE.MeshBasicMaterial({ map: makeCatShadowTexture(), transparent: true, opacity: 0.5, depthWrite: false })
  );
  catShadow.rotation.x = -Math.PI / 2;
  catShadow.position.y = 0.015;
  catRoot.add(catShadow);

  catBodyPivot = new THREE.Group();
  catBodyPivot.position.y = 0.40;
  catRoot.add(catBodyPivot);

  // Continuous torso with separate flexing front/rear halves for spine motion.
  ellipsoid(0.13, 0.13, 0.27, fur, 0, 0, 0, catBodyPivot);
  catRearBody = new THREE.Group();
  catRearBody.position.z = -0.17;
  catBodyPivot.add(catRearBody);
  ellipsoid(0.14, 0.14, 0.22, fur, 0, 0, 0, catRearBody);
  ellipsoid(0.10, 0.085, 0.17, cream, 0, -0.09, -0.02, catRearBody);

  catFrontBody = new THREE.Group();
  catFrontBody.position.z = 0.16;
  catBodyPivot.add(catFrontBody);
  ellipsoid(0.135, 0.14, 0.23, fur, 0, 0, 0, catFrontBody);
  ellipsoid(0.095, 0.095, 0.16, cream, 0, -0.075, 0.09, catFrontBody);

  // Neck, head, muzzle, eyes, ears and whiskers.
  const neck = new THREE.Group();
  neck.position.set(0, 0.11, 0.21);
  catFrontBody.add(neck);
  ellipsoid(0.085, 0.085, 0.10, fur, 0, 0, 0, neck);
  catHead = new THREE.Group();
  catHead.position.set(0, 0.07, 0.10);
  neck.add(catHead);
  ellipsoid(0.115, 0.105, 0.115, fur, 0, 0, 0, catHead);
  ellipsoid(0.058, 0.045, 0.055, cream, 0, -0.035, 0.095, catHead);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.022, 3), pink);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, -0.025, 0.15);
  catHead.add(nose);

  for (const sx of [-1, 1]) {
    ellipsoid(0.028, 0.026, 0.014, eyeMat, sx * 0.052, 0.018, 0.098, catHead);
    ellipsoid(0.008, 0.021, 0.008, pupilMat, sx * 0.052, 0.018, 0.110, catHead);
    ellipsoid(0.006, 0.006, 0.004, shineMat, sx * 0.052 - 0.006, 0.026, 0.113, catHead);
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.105, 4), fur);
    ear.position.set(sx * 0.075, 0.125, -0.01);
    ear.rotation.set(0, Math.PI / 4, -sx * 0.18);
    catHead.add(ear);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.030, 0.068, 4), pink);
    inner.position.set(sx * 0.075, 0.12, 0.018);
    inner.rotation.set(0, Math.PI / 4, -sx * 0.18);
    catHead.add(inner);
  }
  const wpts = [];
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const y = -0.028 + i * 0.018;
      wpts.push(sx * 0.045, y, 0.125, sx * 0.17, y + (i - 1) * 0.02, 0.10);
    }
  }
  const wgeo = new THREE.BufferGeometry();
  wgeo.setAttribute('position', new THREE.Float32BufferAttribute(wpts, 3));
  catHead.add(new THREE.LineSegments(wgeo, whiskerMat));

  // Four articulated legs (shoulder/hip + knee/hock + paw).
  const makeLeg = (parent, x, z, isFront, phase) => {
    const hip = new THREE.Group();
    hip.position.set(x, -0.06, z);
    parent.add(hip);
    const upper = new THREE.Mesh(
      new THREE.CylinderGeometry(isFront ? 0.042 : 0.055, 0.036, 0.19, 8), fur);
    upper.position.y = -0.095;
    hip.add(upper);
    const knee = new THREE.Group();
    knee.position.y = -0.185;
    hip.add(knee);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.025, 0.16, 8), fur);
    lower.position.y = -0.08;
    knee.add(lower);
    ellipsoid(0.042, 0.026, 0.055, cream, 0, -0.165, 0.025, knee);
    catLegs.push({ hip, knee, isFront, phase });
  };
  makeLeg(catFrontBody, -0.095, 0.14, true, 0.00);
  makeLeg(catFrontBody,  0.095, 0.14, true, 0.16);
  makeLeg(catRearBody,  -0.10, -0.13, false, 0.52);
  makeLeg(catRearBody,   0.10, -0.13, false, 0.68);

  // Seven-segment ringed tail for a smooth, flowing counterbalance.
  let tailParent = catRearBody;
  for (let i = 0; i < 7; i++) {
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? 0.05 : 0, i === 0 ? -0.22 : -0.075);
    tailParent.add(seg);
    const r = 0.036 - i * 0.0035;
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r * 0.92, 0.08, 7),
      i % 2 === 0 ? fur : darkFur
    );
    mesh.rotation.x = Math.PI / 2;
    mesh.position.z = -0.04;
    seg.add(mesh);
    catTail.push(seg);
    tailParent = seg;
  }
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), darkFur);
  tip.position.z = -0.08;
  tailParent.add(tip);

  pickCatDestination();
}

function updateCampusCat(now, dt) {
  if (!catRoot || dt <= 0) return;
  const r = catRoam;
  const target = r.path[0];

  if (r.mode === 'idle') {
    catRoot.rotation.z *= Math.max(0, 1 - dt * 5);
    r.speed *= Math.max(0, 1 - dt * 6);
    if (now >= r.idleUntil) pickCatDestination();
  } else if (target) {
    const dx = target.x - catRoot.position.x;
    const dz = target.z - catRoot.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1.4) {
      r.path.shift();
      if (r.path.length === 0) {
        r.mode = 'idle';
        r.idleUntil = now + 1200 + Math.random() * 2400;
      } else if (Math.random() < 0.07) {
        // Short mid-route pause to look around / sniff.
        r.mode = 'idle';
        r.idleUntil = now + 500 + Math.random() * 700;
      }
    } else {
      const desiredYaw = Math.atan2(dx, dz);
      const yawDiff = Math.atan2(Math.sin(desiredYaw - r.yaw), Math.cos(desiredYaw - r.yaw));
      r.yaw += yawDiff * Math.min(1, dt * 7.5);
      catRoot.rotation.y = r.yaw;
      catRoot.rotation.z = THREE.MathUtils.clamp(-yawDiff * 1.4, -0.22, 0.22);

      const turnFactor = Math.max(0.55, 1 - Math.abs(yawDiff) * 0.65);
      r.speed += (r.targetSpeed * turnFactor - r.speed) * Math.min(1, dt * 3.2);
      const step = Math.min(dist, r.speed * dt);
      catRoot.position.x += (dx / dist) * step;
      catRoot.position.z += (dz / dist) * step;
      // Follow the slight road dip so paws and contact shadow stay grounded.
      const groundY = roadNodes[findNearestNode(catRoot.position)].pos.y;
      catRoot.position.y += (groundY - catRoot.position.y) * Math.min(1, dt * 5);
      r.gait = (r.gait + dt * (1.8 + r.speed * 0.75)) % 1;
    }
  }

  // Smoothly blend between bounding gallop and a relaxed sitting pose.
  const wantBlend = r.mode === 'run' && r.speed > 0.4 ? 1 : 0;
  r.runBlend += (wantBlend - r.runBlend) * Math.min(1, dt * 4.5);
  const b = r.runBlend;
  const g = r.gait * Math.PI * 2;

  const bob = Math.abs(Math.sin(g)) * 0.055 * b + Math.sin(now * 0.0022) * 0.005 * (1 - b);
  catBodyPivot.position.y = 0.36 + 0.04 * b + bob;
  const arch = Math.sin(g) * 0.10 * b;
  catBodyPivot.rotation.x = arch - (1 - b) * 0.30;
  catFrontBody.rotation.x = -arch * 0.45;
  catRearBody.rotation.x = arch * 0.35;

  catHead.rotation.x = -arch * 0.65 + (1 - b) * 0.05;
  catHead.rotation.y = (1 - b) * Math.sin(now * 0.0011) * 0.35;
  catHead.rotation.z = (1 - b) * Math.sin(now * 0.0008) * 0.08;

  for (const leg of catLegs) {
    const s = Math.sin(((r.gait + leg.phase) % 1) * Math.PI * 2);
    const runHip = 0.68 * s;
    const runKnee = 0.08 + 0.95 * Math.max(0, -s);
    const sitHip = leg.isFront ? 0.04 : -0.85;
    const sitKnee = leg.isFront ? 0.06 : 1.45;
    leg.hip.rotation.x = sitHip + (runHip - sitHip) * b;
    leg.knee.rotation.x = sitKnee + (runKnee - sitKnee) * b;
  }

  catTail.forEach((seg, i) => {
    const wave = Math.sin(now * 0.0045 - i * 0.55 + r.gait * Math.PI * 2 * 0.5);
    const baseLift = i === 0 ? 0.35 + 0.35 * b : 0.06 * b;
    seg.rotation.x = baseLift + wave * (0.05 + 0.09 * b);
    seg.rotation.y = Math.sin(now * 0.0026 - i * 0.45) * (0.10 + 0.06 * (1 - b));
  });

  catShadow.material.opacity = Math.max(0.18, 0.52 - bob * 2.2);
  catShadow.scale.setScalar(1 + bob * 0.8);
}

createCampusCat();

function drawPathToDestination(destinationId) {
  clearPath();
  const entry = getEntranceForBuilding(destinationId);
  if (!entry) return;
  lastPathCameraPos.copy(camera.position);

  const startIdx = findNearestNode(camera.position);
  const entranceVec = new THREE.Vector3(entry.x, 0, entry.z);
  const endIdx = findNearestNode(entranceVec);

  let pathIndices = astar(roadNodes, startIdx, endIdx) || [];
  // Path follows road nodes, then finishes with the "last mile" to the entrance.
  const pathPoints = pathIndices.map((i) => new THREE.Vector3(roadNodes[i].pos.x, 0.35, roadNodes[i].pos.z));
  if (pathPoints.length === 0) {
    pathPoints.push(new THREE.Vector3(camera.position.x, 0.35, camera.position.z));
  }
  const finalPoint = new THREE.Vector3(entry.x, 0.35, entry.z);
  const last = pathPoints[pathPoints.length - 1];
  if (last.distanceTo(finalPoint) > 1.5) pathPoints.push(finalPoint);
  if (pathPoints.length < 2) return;

  // Glowing raised route ribbon (WebGL line widths are clamped to 1px).
  const curve = new THREE.CatmullRomCurve3(pathPoints, false, "catmullrom", 0.15);
  const tubeGeo = new THREE.TubeGeometry(curve, Math.max(24, pathPoints.length * 10), 0.24, 6, false);
  const tubeMat = new THREE.MeshBasicMaterial({
    color: 0xff3b3b,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
  });
  pathLine = new THREE.Mesh(tubeGeo, tubeMat);
  pathLine.renderOrder = 2;
  scene.add(pathLine);

  // Direction chevrons along the route
  for (let i = 1; i < pathPoints.length; i++) {
    const from = pathPoints[i - 1];
    const to = pathPoints[i];
    const direction = to.clone().sub(from).normalize();
    const length = from.distanceTo(to) * 0.7;
    const arrow = new THREE.ArrowHelper(direction, from, length, 0xff6b6b, 2.2, 1.2);
    scene.add(arrow);
    pathArrows.push(arrow);
  }
}

document.getElementById("feedbackBtn").addEventListener("click", () => {
  window.open("https://forms.gle/LuDZELiSFmm4wQXNA", "_blank");
});

//deleting this

function showMap() {
  document.querySelectorAll(".hotspot").forEach((hotspot) => {
    hotspot.addEventListener("click", (e) => {
      const buildingName = e.target.dataset.building;
      showBuildingInfo(buildingName);
    });
  });
}

function showBuildingInfo(buildingName) {
  const infoPanel = document.getElementById("building-info");
  const buildingData = {
    "main-gate": {
      name: "Main Entrance",
      description:
        "The primary gateway to National University of Technology (NUTECH), I-12 Islamabad, welcoming students, faculty, and visitors to the campus. This entrance serves as the main access point and security checkpoint.",
    },
    "fountain-Block": {
      name: "Fountain Block",
      description:
        "A state-of-the-art academic facility primarily serving the Faculty of Law. The building features modern lecture halls, faculty offices, and administrative spaces, centered around an iconic fountain that symbolizes the flow of knowledge.",
    },
    "gen-Lib": {
      name: "General Library",
      description:
        "Our central academic resource center houses an extensive collection of books, journals, research publications, and digital resources. The facility provides quiet study areas, research spaces, and comprehensive educational materials across all disciplines.",
    },
    "FB-1": {
      name: "Faculty Building 1 - Faculty of Science",
      description:
        "The premier hub for scientific education and research, housing multiple specialized departments including Biology, Chemistry, Physics, Computer Science, and Mathematics. Features modern computer laboratories, a dedicated faculty library, administrative offices, and state-of-the-art research facilities. Home to the Dean's office and departmental staff rooms.",
    },
    "FB-2": {
      name: "Faculty Building 2 - Faculty of Education",
      description:
        "A comprehensive educational facility dedicated to teacher training and educational research. Houses specialized departments including Foundation Arts, Business Education, Computer Science Education, and Social Science Education. Features modern lecture rooms, faculty offices, and educational technology resources.",
    },
    "FB-3": {
      name: "Faculty Building 3 - Faculty of Social Sciences",
      description:
        "Center for social science studies and research, featuring departments of Library Science, Sociology, Economics, and Political Science. Equipped with reading rooms, lecture halls, research spaces, and faculty offices. Hosts specialized programs in Criminology, Security Studies, and Development Studies.",
    },
    "LT-A": {
      name: "Lecture Theatre A",
      description:
        "A specialized auditorium primarily serving the Faculty of Humanities, with particular focus on Theatre and Film Studies. Features advanced audiovisual equipment and performance spaces.",
    },
    "LT-B": {
      name: "Lecture Theatre B",
      description:
        "A versatile, open-concept lecture hall under the Faculty of Humanities, designed to accommodate large-scale academic events and interdisciplinary lectures.",
    },
    "law-Block": {
      name: "Law Complex",
      description:
        "A distinguished two-building complex serving the Faculty of Law, comprising an administrative wing and a specialized law library. Features moot courts, research facilities, and comprehensive legal resources.",
    },
    "e-lib": {
      name: "Bruce Powell E-Library",
      description:
        "A modern digital learning center providing access to extensive online resources, electronic databases, and digital publications. Features computer workstations and collaborative digital learning spaces.",
    },
    "sp-Hall": {
      name: "Sports Hall",
      description:
        "A multi-purpose athletic facility managed by the Faculty of Humanities, supporting both recreational and competitive sports activities. Located conveniently behind Lecture Theatre A.",
    },
    "SL-1": {
      name: "Science Laboratory Complex 1",
      description:
        "Primary science research facility housing three specialized laboratories: Advanced Biology Research Lab, Analytical Chemistry Lab, and Physics Experimentation Lab. Equipped with modern scientific instruments and research equipment.",
    },
    "SL-2": {
      name: "Science Laboratory Complex 2",
      description:
        "Secondary research facility featuring specialized Biochemistry Laboratory, Advanced Physics Research Lab, and dedicated group study areas. Designed for both independent and collaborative scientific research.",
    },
    "FS-NLT": {
      name: "Faculty of Science New Lecture Theather",
      description:
        "A new lecture hall for the faculty of science containig a massive hall and some offices",
    },
    "new-Of": {
      name: "New Offices",
      description: "A building containing offices for lecturers",
    },
    "sug-B": {
      name: "Sug Block",
      description:
        "These block of buildings contain some Administrative offices and  the student union government office",
    },
    // Add your building info
  };

  const building = buildingData[buildingName];
  infoPanel.innerHTML = `
    <h4>${building.name}</h4>
    <p>${building.description}</p>
  `;
}
showMap();

// Function to handle model loading errors
function handleModelLoadError() {
  // Hide loading screen
  document.getElementById("firstLoad").style.display = "none";
  // Show error message
  document.getElementById("fallbackError").style.display = "block";
  // Show 2D map as fallback
  document.getElementById("Mainmap").style.display = "block";
}

document.getElementById("showBackupMap").addEventListener("click", () => {
  document.getElementById("Mainmap").style.display = "block";
  document.getElementById("Mainmap").style.zIndex = "1000";
  document.getElementById("fallbackError").style.display = "none";
  document.getElementById("Mainmap").style.backgroundColor = "black";
  document.getElementById("hide2").style.display = "none";
  renderFullCampusMap();
});

// ===========================================================================
// Live campus minimap (always visible on the right) + full interactive map.
// Driven by the real road graph and building coordinates, so the player's
// position, heading, current building and active objective stay accurate.
// ===========================================================================
const HOTSPOT_TARGETS = {
  "main-gate": [118, 205],
  "fountain-Block": "build1",
  "gen-Lib": "build2",
  "FB-1": "build3",
  "FB-2": "build4",
  "FB-3": "build5",
  "LT-A": "build6",
  "LT-B": "build7",
  "law-Block": "build8",
  "e-lib": "build9",
  "sp-Hall": "build10",
  "SL-1": "build11",
  "SL-2": "build12",
  "FS-NLT": "build13",
  "new-Of": "build14",
  "sug-B": "build15",
};

let mapBounds = null;
let _lastMinimapTick = 0;
let lastLocationLabel = "";

function ensureMapBounds() {
  if (mapBounds) return mapBounds;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const include = (x, z) => {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  };
  roadNodes.forEach((n) => include(n.pos.x, n.pos.z));
  Object.values(destinationCoords).forEach((c) => include(c.x, c.z));
  include(118, 205); // main gate
  mapBounds = { minX: minX - 25, maxX: maxX + 25, minZ: minZ - 25, maxZ: maxZ + 25 };
  return mapBounds;
}

function getMapTransform(w, h) {
  const b = ensureMapBounds();
  const pad = 18;
  const scale = Math.min((w - pad * 2) / (b.maxX - b.minX), (h - pad * 2) / (b.maxZ - b.minZ));
  return {
    scale,
    offX: (w - (b.maxX - b.minX) * scale) / 2,
    offY: (h - (b.maxZ - b.minZ) * scale) / 2,
    P: (x, z) => ({
      x: (w - (b.maxX - b.minX) * scale) / 2 + (x - b.minX) * scale,
      y: (h - (b.maxZ - b.minZ) * scale) / 2 + (z - b.minZ) * scale,
    }),
  };
}

function getCurrentBuilding() {
  let best = null, bestDist = Infinity;
  Object.entries(destinationCoords).forEach(([id, c]) => {
    const d = Math.hypot(camera.position.x - c.x, camera.position.z - c.z);
    if (d < bestDist) { bestDist = d; best = { id, dist: d }; }
  });
  const gateDist = Math.hypot(camera.position.x - 118, camera.position.z - 205);
  if (gateDist < 30 && gateDist < bestDist) {
    return { id: "main-gate", name: "Main Gate", dist: gateDist };
  }
  const entry = locations.find((l) => l.id === best.id);
  return { id: best.id, name: entry ? entry.name : best.id, dist: bestDist };
}

function formatLocationLabel(cur) {
  if (cur.dist <= 26) return "At " + cur.name;
  if (cur.dist <= 55) return "Near " + cur.name + " (" + Math.round(cur.dist) + "m)";
  return "Nearest: " + cur.name + " (" + Math.round(cur.dist) + "m)";
}

function drawCampusMap(canvas, detailed = false) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width, h = canvas.height;
  const { P } = getMapTransform(w, h);

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#0b1423";
  ctx.fillRect(0, 0, w, h);

  // Subtle night grid.
  ctx.strokeStyle = "rgba(125,242,178,0.06)";
  ctx.lineWidth = 1;
  const gridStep = detailed ? 50 : 36;
  for (let gx = 0; gx < w; gx += gridStep) {
    ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
  }
  for (let gy = 0; gy < h; gy += gridStep) {
    ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
  }

  // Campus road graph.
  ctx.strokeStyle = "#2b3d55";
  ctx.lineWidth = detailed ? 5 : 2.5;
  ctx.lineCap = "round";
  roadNodes.forEach((node, i) => {
    const a = P(node.pos.x, node.pos.z);
    node.neighbors.forEach((ni) => {
      if (ni <= i) return;
      const b = P(roadNodes[ni].pos.x, roadNodes[ni].pos.z);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    });
  });

  const here = getCurrentBuilding();
  const objective = typeof getCurrentPuzzle === "function" ? getCurrentPuzzle() : null;
  const nameById = {};
  locations.forEach((l) => { nameById[l.id] = l.name; });

  // Building footprints.
  Object.entries(destinationCoords).forEach(([id, c]) => {
    const p = P(c.x, c.z);
    const r = detailed ? 10 : 4.5;
    const isHere = here.id === id;
    const isObjective = objective && objective.id === id;
    if (isObjective) {
      ctx.strokeStyle = "#ff6b6b";
      ctx.lineWidth = detailed ? 2.5 : 1.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.2, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = isHere ? "#7df2b2" : "#1d314b";
    ctx.strokeStyle = isHere ? "#ffffff" : "#4a6a8e";
    ctx.lineWidth = isHere ? 2 : 1;
    ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
    ctx.strokeRect(p.x - r, p.y - r, r * 2, r * 2);
    if (detailed) {
      ctx.fillStyle = isHere ? "#b8f5d4" : "#b8c9dc";
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      const name = nameById[id] || id;
      ctx.fillText(name.length > 22 ? name.slice(0, 20) + "…" : name, p.x, p.y + r + 13);
    }
  });

  // Main gate marker.
  const gate = P(118, 205);
  ctx.fillStyle = "#5fa8ff";
  ctx.fillRect(gate.x - (detailed ? 7 : 3), gate.y - (detailed ? 7 : 3), detailed ? 14 : 6, detailed ? 14 : 6);
  if (detailed) {
    ctx.fillStyle = "#b8d8ff";
    ctx.font = "bold 11px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("MAIN GATE", gate.x, gate.y + 20);
  }

  // Roaming cat (small warm dot).
  if (catRoot) {
    const cp = P(catRoot.position.x, catRoot.position.z);
    ctx.fillStyle = "#ffbe7a";
    ctx.beginPath(); ctx.arc(cp.x, cp.y, detailed ? 4 : 2, 0, Math.PI * 2); ctx.fill();
  }

  // Player: view cone + heading arrow (north = -Z, yaw 0 faces up).
  const pp = P(camera.position.x, camera.position.z);
  ctx.save();
  ctx.translate(pp.x, pp.y);
  ctx.rotate(-camera.rotation.y);
  ctx.fillStyle = "rgba(125,242,178,0.18)";
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(-14, -32); ctx.lineTo(14, -32); ctx.closePath();
  ctx.fill();
  const s = detailed ? 1.5 : 1;
  ctx.fillStyle = "#7df2b2";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = detailed ? 1.8 : 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -10 * s); ctx.lineTo(6 * s, 7 * s);
  ctx.lineTo(0, 3 * s); ctx.lineTo(-6 * s, 7 * s);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();

  // North marker.
  ctx.fillStyle = "#7df2b2";
  ctx.font = "bold 12px monospace";
  ctx.textAlign = "center";
  ctx.fillText("N", detailed ? 20 : 12, detailed ? 24 : 16);
}

function updateMinimap(now) {
  if (now - _lastMinimapTick < 100) return;
  _lastMinimapTick = now;
  const canvas = document.getElementById("minimapCanvas");
  if (!canvas) return;
  drawCampusMap(canvas, false);
  const label = formatLocationLabel(getCurrentBuilding());
  if (label !== lastLocationLabel) {
    lastLocationLabel = label;
    const el = document.getElementById("minimapLocation");
    if (el) el.textContent = label;
  }
}

function renderFullCampusMap() {
  const canvas = document.getElementById("mainmapCanvas");
  if (!canvas) return;
  drawCampusMap(canvas, true);
  const { P } = getMapTransform(canvas.width, canvas.height);
  Object.entries(HOTSPOT_TARGETS).forEach(([key, target]) => {
    const el = document.getElementById(key);
    if (!el) return;
    const coords = typeof target === "string" ? destinationCoords[target] : { x: target[0], z: target[1] };
    if (!coords) return;
    const p = P(coords.x, coords.z);
    el.style.left = (p.x + 5) + "px";
    el.style.top = (p.y + 5) + "px";
  });
}

function openFullCampusMap() {
  renderFullCampusMap();
  document.getElementById("Mainmap").style.display = "block";
}

// ===========================================================================
// Rector portrait display boards placed throughout the campus (main gate,
// central quad, libraries, lecture/faculty blocks, labs and offices).
// One shared canvas texture + shared geometries keeps the cost minimal.
// ===========================================================================
function createRectorPortraitTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 768;
  const ctx = canvas.getContext("2d");

  const draw = (img) => {
    const grad = ctx.createLinearGradient(0, 0, 0, 768);
    grad.addColorStop(0, "#0a2f24");
    grad.addColorStop(1, "#124a38");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 768);
    ctx.strokeStyle = "#d8c07a";
    ctx.lineWidth = 14;
    ctx.strokeRect(10, 10, 492, 748);
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 2;
    ctx.strokeRect(26, 26, 460, 716);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f3e0a8";
    ctx.font = "bold 24px Arial";
    ctx.fillText("NATIONAL UNIVERSITY OF TECHNOLOGY", 256, 58);

    ctx.fillStyle = "#081b14";
    ctx.fillRect(56, 96, 400, 528);
    if (img) {
      // 384x512 source scaled to an exact 3:4 portrait (384x512).
      ctx.drawImage(img, 64, 104, 384, 512);
    } else {
      ctx.fillStyle = "#9fe3bf";
      ctx.font = "bold 42px Arial";
      ctx.fillText("RECTOR", 256, 360);
    }
    ctx.strokeStyle = "#d8c07a";
    ctx.lineWidth = 4;
    ctx.strokeRect(60, 100, 392, 520);

    ctx.fillStyle = "#f3e0a8";
    ctx.font = "bold 38px Arial";
    ctx.fillText("HON'BLE RECTOR", 256, 668);
    ctx.fillStyle = "#9fe3bf";
    ctx.font = "bold 20px Arial";
    ctx.fillText("NUTECH  |  I-12, Islamabad", 256, 714);
    tex.needsUpdate = true;
  };

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  draw(null);
  const img = new Image();
  img.onload = () => draw(img);
  img.src = assetUrl("rector.jpeg");
  return tex;
}

function createRectorPortraits() {
  const tex = createRectorPortraitTexture();
  const photoMat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xb99a5b, roughness: 0.45, metalness: 0.55 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x23313e, roughness: 0.7, metalness: 0.35 });

  const postGeo = new THREE.BoxGeometry(0.14, 1.35, 0.14);
  const baseGeo = new THREE.BoxGeometry(0.56, 0.10, 0.46);
  const frameGeo = new THREE.BoxGeometry(1.16, 1.72, 0.09);
  const photoGeo = new THREE.PlaneGeometry(1.06, 1.62);

  const makeStand = (x, z, faceX, faceZ) => {
    const stand = new THREE.Group();
    stand.position.set(x, 0, z);
    stand.rotation.y = Math.atan2(faceX - x, faceZ - z);
    scene.add(stand);

    const base = new THREE.Mesh(baseGeo, postMat);
    base.position.y = 0.05;
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.y = 0.72;
    const frame = new THREE.Mesh(frameGeo, frameMat);
    frame.position.y = 2.05;
    registerCollisionMesh(frame);

    const front = new THREE.Mesh(photoGeo, photoMat);
    front.position.set(0, 2.05, 0.048);
    const back = new THREE.Mesh(photoGeo, photoMat);
    back.position.set(0, 2.05, -0.048);
    back.rotation.y = Math.PI;
    stand.add(base, post, frame, front, back);
  };

  // Gate + central campus (prominent, immediately visible on arrival).
  makeStand(114.5, 202.5, 129.5, 215.2);
  makeStand(13.5, -5.5, 10, 4);

  // One portrait near the approach to each major building around campus.
  const portraitBuildings = [
    "build1", "build2", "build3", "build6", "build8",
    "build9", "build10", "build11", "build14", "build15",
  ];
  portraitBuildings.forEach((id) => {
    const entry = getEntranceForBuilding(id);
    const c = destinationCoords[id];
    if (!entry || !c) return;
    // Approach direction from the road point toward the building center.
    let dx = c.x - entry.x;
    let dz = c.z - entry.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    // Stand 3.2m to the side of the approach, clear of the road and doorway.
    const sx = entry.x - dz * 3.2;
    const sz = entry.z + dx * 3.2;
    makeStand(sx, sz, entry.x, entry.z);
  });
}

createRectorPortraits();

//glory be to God!!




