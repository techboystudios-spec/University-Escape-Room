import * as THREE from "three";
import "./style.css";
import gsap from "gsap";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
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

// Add renderer (WebGL failures fall back to the playable 2D campus map).
// Direct rendering with native MSAA avoids the extra full-screen render targets,
// blur passes and startup PMREM bake that caused stutter on ordinary laptops.
let renderer = null;
let webglFailed = false;
let webglContextLost = false;
let mode2D = false;
const isLowPowerDevice = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const enableShadows = !isLowPowerDevice;
const INITIAL_PIXEL_RATIO = Math.min(window.devicePixelRatio || 1, isLowPowerDevice ? 1 : 1.25);

try {
  renderer = new THREE.WebGLRenderer({
    antialias: !isLowPowerDevice,
    powerPreference: "high-performance",
    canvas: document.getElementById("webgl"),
  });
} catch (err) {
  webglFailed = true;
  console.error("WebGL initialization failed:", err);
}

if (renderer) {
  renderer.setPixelRatio(INITIAL_PIXEL_RATIO);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = enableShadows;
  renderer.shadowMap.autoUpdate = false; // Only re-render shadow map when the camera moves.
  renderer.shadowMap.needsUpdate = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    webglContextLost = true;
    showFallbackError("The browser lost its WebGL graphics context.");
  });
  renderer.domElement.addEventListener("webglcontextrestored", () => {
    webglContextLost = false;
    if (!mode2D) hideFallbackError();
    if (renderer) renderer.shadowMap.needsUpdate = true;
  });
}

// Raycaster for collision detection
const raycaster = new THREE.Raycaster();
const collisionObjects = []; // this array stores objects to check for collision
const collisionMeshSet = new Set();
// The campus perimeter wall spans thousands of spatial-grid cells, so it cannot
// live in the grid; it is raycast directly on every movement check instead.
const perimeterCollisionMeshes = [];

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

let item = 1;
let enterCampusReady = false;
let enterCampusBound = false;
let secondaryModelsStarted = false;
let loadWatchdog = null;

// ---------------------------------------------------------------------------
// WebGL / asset fallback. Both 3D and 2D share the exact same gameState,
// timer, scoring, evidence board and puzzle validation.
// ---------------------------------------------------------------------------
function showFallbackError(reason) {
  if (mode2D) return;
  const box = document.getElementById("fallbackError");
  if (!box) return;
  box.style.display = "flex";
  const heading = box.querySelector("h2");
  if (heading) heading.textContent = "3D Campus Unavailable - 2D Mode Ready";
  const desc = box.querySelector("#fallbackErrorInnerDiv > p");
  if (desc) desc.textContent = reason || "The 3D campus could not start on this device.";
  const mapBtn = document.getElementById("showBackupMap");
  if (mapBtn) mapBtn.textContent = "Play Mission in 2D Map";
  const loadingP = document.getElementById("loadingP");
  if (loadingP) loadingP.style.display = "none";
  const firstLoad = document.getElementById("firstLoad");
  if (firstLoad) firstLoad.style.display = "none";
}

function hideFallbackError() {
  const box = document.getElementById("fallbackError");
  if (box) box.style.display = "none";
}

function enter2DMode() {
  mode2D = true;
  webglFailed = false;
  webglContextLost = false;
  if (loadWatchdog) { clearTimeout(loadWatchdog); loadWatchdog = null; }
  hideFallbackError();
  const loadingP = document.getElementById("loadingP");
  if (loadingP) loadingP.style.display = "none";
  const mainmap = document.getElementById("Mainmap");
  if (mainmap) { mainmap.style.display = "block"; mainmap.style.zIndex = "2"; mainmap.style.backgroundColor = "#08101c"; }
  const hide2 = document.getElementById("hide2");
  if (hide2) hide2.style.display = "none";
  const briefing = document.querySelector(".page");
  if (briefing && !(typeof gameState !== "undefined" && gameState.started)) {
    briefing.style.display = "flex";
    briefing.style.zIndex = "30";
  }
  const minimap = document.getElementById("Minimap");
  if (minimap) minimap.style.display = "none";
  // 3D-only controls are not usable in 2D fallback mode.
  const controls = document.getElementById("controls");
  if (controls) controls.style.display = "none";
  const speed = document.querySelector(".speed");
  if (speed) speed.style.display = "none";
  const teleportBtn = document.getElementById("teleportBtn");
  if (teleportBtn) teleportBtn.style.display = "none";
  if (typeof clearPath === "function") clearPath();
  renderFullCampusMap();
  updateHUD();
}

const LM = new THREE.LoadingManager();
LM.onStart = function (url, itemsLoaded, itemsTotal) {
  if (itemsTotal > 0) item = itemsTotal;
  const loadingP = document.getElementById("loadingP");
  if (loadingP && !mode2D) loadingP.style.display = "block";
};
LM.onProgress = (_url, loaded, total) => {
  if (mode2D) return;
  const done = Number.isFinite(loaded) ? loaded : 0;
  const safeTotal = Math.max(Number.isFinite(total) ? total : 0, done, 1);
  const pct = Math.min(95, Math.max(5, Math.round((100 * done) / safeTotal)));
  const status =
    pct < 25
      ? "Loading assets..."
      : pct < 60
      ? "Preparing environment..."
      : pct < 90
      ? "Setting up buildings..."
      : "Almost ready...";
  const count = document.getElementById("count");
  if (count) count.innerText = status + " " + pct + "%";
};
LM.onError = () => {
  // Optional sub-assets must never block entry; a primary failure is handled by land2's onError.
};
LM.onLoad = function () {
  if (loadWatchdog) { clearTimeout(loadWatchdog); loadWatchdog = null; }
  revealEnterCampus(false);
};

// Secondary building models load only after the essential campus is ready, so they
// don't compete with land2.gltf for bandwidth or the DRACO decode workers.
const LM_SECONDARY = new THREE.LoadingManager();
LM_SECONDARY.onError = () => {};

function revealEnterCampus(timedOut) {
  if (enterCampusReady || webglFailed || mode2D) return;
  enterCampusReady = true;
  const firstLoad = document.getElementById("firstLoad");
  const secLoad = document.getElementById("secLoad");
  const afterLoad = document.getElementById("afterLoad");
  const loadingP = document.getElementById("loadingP");
  if (firstLoad) firstLoad.style.display = "none";
  if (loadingP) loadingP.style.display = "block";
  if (secLoad) secLoad.style.display = "block";
  if (afterLoad) afterLoad.style.display = "block";
  if (timedOut) {
    const count = document.getElementById("count");
    if (count) count.innerText = "Some assets are still loading - you may enter now";
    showAlert("Some decorative campus assets are still loading. Essential buildings and terminals are ready.", "info", 5000);
  }
  if (tl) tl.fromTo("#secLoad", { opacity: 0 }, { opacity: 1 });
  if (!enterCampusBound && secLoad) {
    enterCampusBound = true;
    secLoad.addEventListener("click", () => {
      if (secLoad.dataset.entered) return;
      secLoad.dataset.entered = "1";
      t3.fromTo("#loadingP", { display: "block" }, { display: "none" });
      t2.fromTo("#loadingP", { opacity: 1 }, { opacity: 0 });
      t3.fromTo("#secLoad", { display: "block" }, { display: "none" });
      startGame();
      // Defer heavy secondary buildings until after the player enters campus,
      // so the initial menu and DRACO decoders never compete for bandwidth.
      startSecondaryModels();
    });
  }
}

function startSecondaryModels() {
  if (secondaryModelsStarted || webglFailed || mode2D) return;
  secondaryModelsStarted = true;
  // Stagger secondary model loads to reduce startup/frame spikes (Phase 2 perf hardening).
  loadSecondaryModels();
}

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

function loadModelAsync(loader, path) {
  return new Promise((resolve) => {
    loader.load(
      assetUrl(path),
      (gltf) => resolve(gltf),
      undefined,
      (error) => {
        console.error('Secondary model failed:', path, error);
        resolve(null); // never block the rest of the queue
      }
    );
  });
}

// Sharpen oblique ground/road textures, tune window glass for the 2 AM look,
// and let solid building meshes cast shadows without turning foliage cards into
// rectangular shadow stamps.
const maxAnisotropy = renderer ? Math.min(renderer.capabilities.getMaxAnisotropy(), 8) : 1;
const upgradedMaterials = new Set();
function upgradeSceneMaterials(root) {
  root.traverse((child) => {
    if (!child.isMesh) return;
    const isFoliageCard = /oak|pine|tree1/i.test(child.name) || child.material?.alphaTest > 0 || child.material?.transparent;
    const isGround = /terrain|ground|road|land|plane/i.test(child.name);
    child.castShadow = enableShadows && !isFoliageCard && !isGround;
    child.receiveShadow = enableShadows;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const mat of mats) {
      if (!mat || upgradedMaterials.has(mat)) continue;
      upgradedMaterials.add(mat);
      for (const value of Object.values(mat)) {
        if (value && value.isTexture) {
          value.anisotropy = maxAnisotropy;
          if (!value.generateMipmaps && value.minFilter !== THREE.NearestFilter) value.generateMipmaps = true;
        }
      }
      if (mat.isMeshStandardMaterial && /window/i.test(mat.name)) {
        mat.emissive = new THREE.Color(0xffd7a1);
        mat.emissiveIntensity = 0.55;
        mat.roughness = Math.min(mat.roughness, 0.25);
        mat.metalness = Math.max(mat.metalness, 0.25);
        mat.needsUpdate = true;
      }
    }
  });
}

// ===========================================================================
// Real campus road: the glTF's road ("main_road") and ground ("mainland") use
// default-white materials that read as snow at night. Replace them with dark
// asphalt, concrete curbs/sidewalks and muted campus lawn, then build the road
// elements (lane paint, crosswalks, drains, manholes, speed humps, street lamps)
// directly from the road mesh geometry. All textures are procedural.
// ===========================================================================
function createCampusSurfaceTextures() {
  const size = 512;

  // --- Asphalt: dark charcoal with aggregate grain, wear patches, hairline cracks
  const asphaltCanvas = document.createElement('canvas');
  asphaltCanvas.width = asphaltCanvas.height = size;
  const actx = asphaltCanvas.getContext('2d');
  actx.fillStyle = '#2b2f35';
  actx.fillRect(0, 0, size, size);
  for (let i = 0; i < 160; i++) {
    const x = Math.random() * size, y = Math.random() * size, r = 8 + Math.random() * 46;
    actx.fillStyle = Math.random() < 0.55 ? 'rgba(14,16,20,0.11)' : 'rgba(88,94,102,0.07)';
    actx.beginPath(); actx.arc(x, y, r, 0, Math.PI * 2); actx.fill();
  }
  const img = actx.getImageData(0, 0, size, size);
  const data = img.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (Math.random() - 0.5) * 28;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
  }
  actx.putImageData(img, 0, 0);
  for (let i = 0; i < 2600; i++) {
    actx.fillStyle = Math.random() < 0.5 ? 'rgba(148,154,160,0.18)' : 'rgba(8,10,14,0.3)';
    actx.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 1.8, 1 + Math.random() * 1.8);
  }
  actx.strokeStyle = 'rgba(8,10,14,0.45)';
  actx.lineWidth = 1.1;
  for (let c = 0; c < 7; c++) {
    let x = Math.random() * size, y = Math.random() * size;
    actx.beginPath(); actx.moveTo(x, y);
    for (let s = 0; s < 7; s++) {
      x += (Math.random() - 0.5) * 34; y += (Math.random() - 0.5) * 34;
      actx.lineTo(x, y);
    }
    actx.stroke();
  }

  // --- Concrete pavers for sidewalks / walkways
  const paverCanvas = document.createElement('canvas');
  paverCanvas.width = paverCanvas.height = size;
  const pctx = paverCanvas.getContext('2d');
  pctx.fillStyle = '#585d5c';
  pctx.fillRect(0, 0, size, size);
  const cols = 8, rows = 8;
  const pw = size / cols, ph = size / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = 118 + Math.floor((Math.random() - 0.5) * 26);
      pctx.fillStyle = `rgb(${shade},${shade + 2},${shade})`;
      const offset = (r % 2) * pw * 0.5;
      pctx.fillRect(c * pw + offset + 2, r * ph + 2, pw - 4, ph - 4);
    }
  }
  const pimg = pctx.getImageData(0, 0, size, size);
  for (let i = 0; i < pimg.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 18;
    pimg.data[i] += n; pimg.data[i + 1] += n; pimg.data[i + 2] += n;
  }
  pctx.putImageData(pimg, 0, 0);

  // --- Muted campus lawn / earth (regular university grounds, not snow)
  const lawnCanvas = document.createElement('canvas');
  lawnCanvas.width = lawnCanvas.height = size;
  const lctx = lawnCanvas.getContext('2d');
  lctx.fillStyle = '#3b492f';
  lctx.fillRect(0, 0, size, size);
  const lawnTones = ['#445337', '#33412a', '#4d5839', '#5a583b', '#2d3826'];
  for (let i = 0; i < 420; i++) {
    lctx.fillStyle = lawnTones[Math.floor(Math.random() * lawnTones.length)];
    lctx.globalAlpha = 0.18 + Math.random() * 0.3;
    lctx.beginPath();
    lctx.ellipse(Math.random() * size, Math.random() * size, 6 + Math.random() * 28, 4 + Math.random() * 18, Math.random() * Math.PI, 0, Math.PI * 2);
    lctx.fill();
  }
  lctx.globalAlpha = 1;
  for (let i = 0; i < 4000; i++) {
    lctx.strokeStyle = Math.random() < 0.5 ? 'rgba(112,128,76,0.24)' : 'rgba(28,38,22,0.35)';
    lctx.lineWidth = 1;
    const x = Math.random() * size, y = Math.random() * size;
    lctx.beginPath(); lctx.moveTo(x, y); lctx.lineTo(x + (Math.random() - 0.5) * 4, y - 2 - Math.random() * 4); lctx.stroke();
  }

  // --- Worn dusty road paint (not glowing white)
  const paintCanvas = document.createElement('canvas');
  paintCanvas.width = paintCanvas.height = 128;
  const ptctx = paintCanvas.getContext('2d');
  ptctx.fillStyle = '#c6c6b8';
  ptctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    ptctx.fillStyle = Math.random() < 0.5 ? 'rgba(40,44,48,0.22)' : 'rgba(255,255,240,0.12)';
    ptctx.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }

  // --- Weathered poured concrete for the solid university boundary wall
  const concreteCanvas = document.createElement('canvas');
  concreteCanvas.width = concreteCanvas.height = size;
  const cctx = concreteCanvas.getContext('2d');
  cctx.fillStyle = '#878a85';
  cctx.fillRect(0, 0, size, size);
  const cimg = cctx.getImageData(0, 0, size, size);
  const cdata = cimg.data;
  for (let i = 0; i < cdata.length; i += 4) {
    const n = (Math.random() - 0.5) * 30;
    cdata[i] = Math.max(0, Math.min(255, cdata[i] + n));
    cdata[i + 1] = Math.max(0, Math.min(255, cdata[i + 1] + n));
    cdata[i + 2] = Math.max(0, Math.min(255, cdata[i + 2] + n));
  }
  cctx.putImageData(cimg, 0, 0);
  for (let i = 0; i < 160; i++) {
    cctx.fillStyle = Math.random() < 0.5 ? 'rgba(38,42,40,0.08)' : 'rgba(205,207,200,0.06)';
    cctx.beginPath();
    cctx.ellipse(Math.random() * size, Math.random() * size, 10 + Math.random() * 42, 6 + Math.random() * 24, Math.random() * Math.PI, 0, Math.PI * 2);
    cctx.fill();
  }
  // Faint formwork seams and tie holes give the boundary wall a concrete finish.
  cctx.strokeStyle = 'rgba(42,45,43,0.22)';
  cctx.lineWidth = 1.5;
  for (let y = 0; y < size; y += size / 4) {
    cctx.beginPath(); cctx.moveTo(0, y); cctx.lineTo(size, y); cctx.stroke();
  }
  for (let y = size / 8; y < size; y += size / 4) {
    for (let x = size / 8; x < size; x += size / 4) {
      cctx.fillStyle = 'rgba(36,39,37,0.28)';
      cctx.beginPath(); cctx.arc(x, y, 2.2, 0, Math.PI * 2); cctx.fill();
    }
  }

  const makeTex = (canvas, srgb) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = maxAnisotropy;
    return tex;
  };
  return {
    asphalt: makeTex(asphaltCanvas, true),
    asphaltBump: makeTex(asphaltCanvas, false),
    paver: makeTex(paverCanvas, true),
    paverBump: makeTex(paverCanvas, false),
    lawn: makeTex(lawnCanvas, true),
    paint: makeTex(paintCanvas, true),
    concrete: makeTex(concreteCanvas, true),
    concreteBump: makeTex(concreteCanvas, false),
  };
}

const surfaceTex = createCampusSurfaceTextures();

function applyWorldRepeat(mesh, textures, tileMeters = 7) {
  const uv = mesh.geometry && mesh.geometry.attributes.uv;
  if (!uv || uv.count === 0) return;
  const box = new THREE.Box3().setFromObject(mesh);
  const size = box.getSize(new THREE.Vector3());
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    if (u < minU) minU = u; if (u > maxU) maxU = u;
    if (v < minV) minV = v; if (v > maxV) maxV = v;
  }
  const repU = THREE.MathUtils.clamp((size.x / Math.max(0.001, maxU - minU)) / tileMeters, 0.4, 90);
  const repV = THREE.MathUtils.clamp((size.z / Math.max(0.001, maxV - minV)) / tileMeters, 0.4, 90);
  for (const tex of textures) tex.repeat.set(repU, repV);
}

function cloneTiled(baseTex, repU = 1, repV = 1) {
  const tex = baseTex.clone();
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repU, repV);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

// The glTF perimeter wall uses 0..1 UVs per face, which would stretch a tiled
// concrete texture unevenly across its very long sides. Rebuild UVs in world
// units so every face gets the same concrete scale.
function applyWorldConcreteUVs(mesh, tileMeters = 5) {
  let geo = mesh.geometry;
  if (geo.index) {
    geo = geo.toNonIndexed();
    mesh.geometry = geo;
  }
  const pos = geo.attributes.position;
  if (!pos) return;
  mesh.updateMatrixWorld(true);
  const uv = new Float32Array(pos.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i + 2 < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    b.fromBufferAttribute(pos, i + 1).applyMatrix4(mesh.matrixWorld);
    c.fromBufferAttribute(pos, i + 2).applyMatrix4(mesh.matrixWorld);
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
    const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    const nx = uy * vz - uz * vy;
    const nz = ux * vy - uy * vx;
    const useZ = Math.abs(nx) > Math.abs(nz);
    for (let k = 0; k < 3; k++) {
      const p = k === 0 ? a : k === 1 ? b : c;
      uv[(i + k) * 2] = (useZ ? p.z : p.x) / tileMeters;
      uv[(i + k) * 2 + 1] = p.y / tileMeters;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// Replace the boundary wall's fully transmissive glass material (Material.235,
// transmissionFactor = 1) with opaque, rough concrete.
function makeConcreteWallMaterial(mesh) {
  applyWorldConcreteUVs(mesh, 5);
  return new THREE.MeshStandardMaterial({
    map: cloneTiled(surfaceTex.concrete),
    bumpMap: cloneTiled(surfaceTex.concreteBump),
    bumpScale: 0.035,
    color: 0xb2b5ae,
    roughness: 0.94,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
}

const roadMat = {
  sidewalk: new THREE.MeshStandardMaterial({
    map: cloneTiled(surfaceTex.paver, 1, 1), bumpMap: cloneTiled(surfaceTex.paverBump, 1, 1),
    bumpScale: 0.015, color: 0x9fa39e, roughness: 0.9, metalness: 0.02,
  }),
  paint: new THREE.MeshStandardMaterial({
    map: surfaceTex.paint, color: 0xd6d5c8, roughness: 0.82, metalness: 0,
    side: THREE.DoubleSide,
  }),
  yellow: new THREE.MeshStandardMaterial({
    map: surfaceTex.paint, color: 0xd2a53f, roughness: 0.8, metalness: 0,
    side: THREE.DoubleSide,
  }),
  darkAsphalt: new THREE.MeshStandardMaterial({
    color: 0x23272d, roughness: 0.88, metalness: 0.02,
  }),
  iron: new THREE.MeshStandardMaterial({
    color: 0x262a30, roughness: 0.55, metalness: 0.65,
  }),
  pole: new THREE.MeshStandardMaterial({
    color: 0x1c2128, roughness: 0.5, metalness: 0.7,
  }),
  lampHead: new THREE.MeshStandardMaterial({
    color: 0xffe2b4, emissive: 0xffbe70, emissiveIntensity: 2.4, roughness: 0.3,
  }),
};

let campusRoadMesh = null;
let campusGroundMesh = null;
let campusRoadSegments = [];
let roadDetailsBuilt = false;
const streetLamps = [];
const streetLampLights = [];

const _surfaceRay = new THREE.Raycaster();
const _surfaceDown = new THREE.Vector3(0, -1, 0);
const _surfaceOrigin = new THREE.Vector3();
const _surfaceTargets = [];
function sampleRoadSurfaceY(x, z, fallback = -1.7, fallbackPos = null) {
  _surfaceTargets.length = 0;
  if (campusRoadMesh) _surfaceTargets.push(campusRoadMesh);
  if (campusGroundMesh) _surfaceTargets.push(campusGroundMesh);
  if (!_surfaceTargets.length) return fallback;
  _surfaceOrigin.set(x, 30, z);
  _surfaceRay.set(_surfaceOrigin, _surfaceDown);
  _surfaceRay.far = 60;
  const hits = _surfaceRay.intersectObjects(_surfaceTargets, false);
  if (hits.length) return hits[0].point.y;
  // Only scan road nodes when the raycast misses (avoids a per-frame O(n) scan).
  if (fallbackPos) return roadNodes.length ? roadNodes[findNearestNode(fallbackPos)].pos.y : fallback;
  return fallback;
}

function makeSurfaceMaterial(kind, mesh, tileMeters) {
  if (kind === 'asphalt') {
    const map = surfaceTex.asphalt.clone();
    const bump = surfaceTex.asphaltBump.clone();
    applyWorldRepeat(mesh, [map, bump], tileMeters);
    return new THREE.MeshStandardMaterial({
      map, bumpMap: bump, bumpScale: 0.03,
      color: 0xd2d6db, roughness: 0.88, metalness: 0.02, side: THREE.DoubleSide,
    });
  }
  if (kind === 'paver') {
    const map = surfaceTex.paver.clone();
    const bump = surfaceTex.paverBump.clone();
    applyWorldRepeat(mesh, [map, bump], tileMeters);
    return new THREE.MeshStandardMaterial({
      map, bumpMap: bump, bumpScale: 0.018,
      color: 0xa8aca7, roughness: 0.9, metalness: 0.02, side: THREE.DoubleSide,
    });
  }
  const map = surfaceTex.lawn.clone();
  applyWorldRepeat(mesh, [map], tileMeters);
  return new THREE.MeshStandardMaterial({
    map, color: 0xc9d4bc, roughness: 0.96, metalness: 0, side: THREE.DoubleSide,
  });
}

function splitRoadCurbGroups(roadMesh) {
  const geo = roadMesh.geometry;
  const pos = geo.attributes.position;
  const index = geo.index;
  if (!pos || !index) return;
  const triCount = Math.floor(index.count / 3);
  const top = [], rest = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3();
  for (let t = 0; t < triCount; t++) {
    const i0 = index.getX(t * 3), i1 = index.getX(t * 3 + 1), i2 = index.getX(t * 3 + 2);
    a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
    n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a)).normalize();
    (Math.abs(n.y) > 0.7 ? top : rest).push(i0, i1, i2);
  }
  // Top faces become asphalt; vertical risers + underside become concrete curbs.
  const ordered = new Uint32Array(top.length + rest.length);
  ordered.set(top, 0);
  ordered.set(rest, top.length);
  geo.setIndex(new THREE.BufferAttribute(ordered, 1));
  geo.clearGroups();
  geo.addGroup(0, top.length, 0);
  geo.addGroup(top.length, rest.length, 1);

  const asphaltMap = surfaceTex.asphalt.clone();
  const asphaltBump = surfaceTex.asphaltBump.clone();
  applyWorldRepeat(roadMesh, [asphaltMap, asphaltBump], 7);
  const asphalt = new THREE.MeshStandardMaterial({
    map: asphaltMap, bumpMap: asphaltBump, bumpScale: 0.03,
    color: 0xd2d6db, roughness: 0.88, metalness: 0.02, side: THREE.DoubleSide,
  });
  const curbMap = surfaceTex.paver.clone();
  const curbBump = surfaceTex.paverBump.clone();
  applyWorldRepeat(roadMesh, [curbMap, curbBump], 2.5);
  const curb = new THREE.MeshStandardMaterial({
    map: curbMap, bumpMap: curbBump, bumpScale: 0.015,
    color: 0x9a9d99, roughness: 0.9, metalness: 0.02, side: THREE.DoubleSide,
  });
  roadMesh.material = [asphalt, curb];
}

function replaceWhiteSnowMaterials(root) {
  root.updateMatrixWorld(true);
  root.traverse((child) => {
    if (!child.isMesh) return;
    const name = child.name.toLowerCase();
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    const isMainRoad = name === 'main_road';
    const isMainLand = name === 'mainland';

    // Map each primitive individually: e.g. Cube.011 mixes a white road strip
    // (Material.089) with gray walkway paving (walkway).
    const replacement = mats.map((m) => {
      const mn = (m && m.name) || '';
      if (isMainRoad || mn === 'Material.089' || name === 'main_road_strip') return 'asphalt';
      if (isMainLand || mn === 'Material.088' || mn === 'Material.118') return 'lawn';
      if (/^walkway/i.test(name) || mn === 'walkway') return 'paver';
      return null;
    });

    if (replacement.some(Boolean)) {
      const cache = new Map();
      if (isMainRoad) {
        campusRoadMesh = child;
        splitRoadCurbGroups(child);
      } else {
        child.material = mats.map((m, i) => {
          const kind = replacement[i];
          if (!kind) return m;
          if (!cache.has(kind)) cache.set(kind, makeSurfaceMaterial(kind, child, kind === 'lawn' ? 9 : 4));
          return cache.get(kind);
        });
      }
      if (isMainLand) {
        campusGroundMesh = child;
      }
      return;
    }

    // Neutralize any leftover pure-white emissive panels that read as snow.
    for (const mat of mats) {
      if (mat && mat.emissive && mat.emissive.r > 0.9 && mat.emissive.g > 0.9 && mat.emissive.b > 0.9) {
        mat.emissive.setHex(0x000000);
        mat.color.setHex(0x2a3442);
        mat.roughness = 0.75;
        mat.metalness = 0.1;
        mat.needsUpdate = true;
      }
    }
  });
}

// Analyze the road mesh's top triangles to recover real road ribbons
// (centerline, direction, width, elevation) for placing road furniture.
function extractRoadSegments(roadMesh) {
  const geo = roadMesh.geometry;
  const pos = geo.attributes.position;
  const index = geo.index;
  if (!pos || !index) return [];
  const triCount = Math.floor(index.count / 3);
  const topTris = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = index.getX(t * 3), i1 = index.getX(t * 3 + 1), i2 = index.getX(t * 3 + 2);
    a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
    n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a)).normalize();
    if (n.y > 0.7) topTris.push([i0, i1, i2]);
  }

  const edgeKey = (u, v) => (u < v ? u + '_' + v : v + '_' + u);
  const edgeMap = new Map();
  topTris.forEach((tri, ti) => {
    for (let e = 0; e < 3; e++) {
      const k = edgeKey(tri[e], tri[(e + 1) % 3]);
      let list = edgeMap.get(k);
      if (!list) { list = []; edgeMap.set(k, list); }
      list.push(ti);
    }
  });

  const used = new Set();
  const segments = [];
  for (const [k, list] of edgeMap) {
    if (list.length !== 2) continue;
    const t0 = list[0], t1 = list[1];
    if (used.has(t0) || used.has(t1)) continue;
    const verts = [];
    const seen = new Set();
    for (const vi of [...topTris[t0], ...topTris[t1]]) {
      if (!seen.has(vi)) { seen.add(vi); verts.push(vi); }
    }
    if (verts.length !== 4) continue;
    used.add(t0); used.add(t1);
    const pts = verts.map((vi) => new THREE.Vector3().fromBufferAttribute(pos, vi));
    const center = new THREE.Vector3();
    pts.forEach((p) => center.add(p));
    center.multiplyScalar(0.25);

    // Principal axis in XZ gives the road direction.
    let sxx = 0, szz = 0, sxz = 0;
    for (const p of pts) {
      const dx = p.x - center.x, dz = p.z - center.z;
      sxx += dx * dx; szz += dz * dz; sxz += dx * dz;
    }
    const angle = 0.5 * Math.atan2(2 * sxz, sxx - szz);
    const dir = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const right = new THREE.Vector3(-dir.z, 0, dir.x);
    let minP = Infinity, maxP = -Infinity, minR = Infinity, maxR = -Infinity;
    for (const p of pts) {
      const dx = p.x - center.x, dz = p.z - center.z;
      const along = dx * dir.x + dz * dir.z;
      const across = dx * right.x + dz * right.z;
      if (along < minP) minP = along; if (along > maxP) maxP = along;
      if (across < minR) minR = across; if (across > maxR) maxR = across;
    }
    const length = maxP - minP;
    const width = maxR - minR;
    if (length < 4 || width < 5 || width > 32) continue;
    const start = center.clone().addScaledVector(dir, minP);
    const end = center.clone().addScaledVector(dir, maxP);
    start.y = end.y = center.y;
    segments.push({ start, end, dir, right, length, width, y: center.y });
  }
  return segments;
}

// --- Geometry batches so all road furniture renders in a handful of draw calls
function makeBoxBatch() {
  return { geos: [] };
}
function pushBox(batch, w, h, d, x, y, z, yaw = 0, uvTile = 3) {
  const g = new THREE.BoxGeometry(w, h, d);
  const pos = g.attributes.position, uv = g.attributes.uv, nor = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(nor.getY(i)) > 0.5) {
      uv.setXY(i, (pos.getX(i) + x) / uvTile, (pos.getZ(i) + z) / uvTile);
    } else {
      uv.setXY(i, (pos.getX(i) + pos.getZ(i) + x + z) / uvTile, (pos.getY(i) + y) / uvTile);
    }
  }
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
    new THREE.Vector3(1, 1, 1)
  );
  g.applyMatrix4(m);
  batch.geos.push(g);
}
function makeFlatBatch() {
  return { positions: [], normals: [], uvs: [], indices: [] };
}
function pushFlatQuad(batch, c, dir, right, alongStart, alongEnd, acrossStart, acrossEnd, y) {
  const base = batch.positions.length / 3;
  const corners = [
    [alongStart, acrossStart], [alongEnd, acrossStart],
    [alongEnd, acrossEnd], [alongStart, acrossEnd],
  ];
  for (const [al, ac] of corners) {
    batch.positions.push(
      c.x + dir.x * al + right.x * ac,
      y,
      c.z + dir.z * al + right.z * ac
    );
    batch.normals.push(0, 1, 0);
    batch.uvs.push((c.x + dir.x * al + right.x * ac) / 2, (c.z + dir.z * al + right.z * ac) / 2);
  }
  batch.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}
function flatBatchToGeometry(batch) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(batch.normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(batch.uvs, 2));
  g.setIndex(batch.indices);
  return g;
}
function addBatchMesh(parent, batch, material, castShadow = false, receiveShadow = true) {
  if (!batch.geos || batch.geos.length === 0) return null;
  const geo = mergeGeometries(batch.geos, false);
  batch.geos.forEach((g) => g.dispose());
  if (!geo) return null;
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = enableShadows && castShadow;
  mesh.receiveShadow = enableShadows && receiveShadow;
  parent.add(mesh);
  return mesh;
}

function buildRoadSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 160;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1d3b2c';
  ctx.fillRect(0, 0, 256, 160);
  ctx.strokeStyle = '#dfe3d8';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 240, 144);
  ctx.fillStyle = '#eef0e6';
  ctx.font = 'bold 34px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CAMPUS', 128, 62);
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillText('SLOW • 20', 128, 110);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function buildCampusRoadDetails() {
  if (!campusRoadMesh || roadDetailsBuilt) return;
  roadDetailsBuilt = true;
  campusRoadSegments = extractRoadSegments(campusRoadMesh);
  if (!campusRoadSegments.length) return;

  const root = new THREE.Group();
  root.name = 'campusRoadDetails';
  scene.add(root);

  const whitePaint = makeFlatBatch();
  const yellowPaint = makeFlatBatch();
  const concrete = makeBoxBatch();
  const darkAsphalt = makeBoxBatch();
  const iron = makeBoxBatch();
  const poles = makeBoxBatch();
  const heads = makeBoxBatch();
  const haloPositions = [];
  const haloColors = [];

  let lampIndex = 0;
  let humpCount = 0;

  for (const seg of campusRoadSegments) {
    const { start, end, dir, right, length, width, y } = seg;
    const origin = start.clone().add(end).multiplyScalar(0.5);
    const yaw = Math.atan2(dir.z, dir.x);
    const halfW = width * 0.5;
    const trim = Math.min(1.5, length * 0.12);
    const paintY = y + 0.035;

    // Dashed center line + solid shoulder lines
    const dashPeriod = 8.0;
    for (let s = 2; s < length - 3; s += dashPeriod) {
      const dEnd = Math.min(s + 3.2, length - 1.5);
      pushFlatQuad(whitePaint, start, dir, right, s, dEnd, -0.11, 0.11, paintY);
    }
    for (const side of [-1, 1]) {
      const edge = side * (halfW - 0.85);
      pushFlatQuad(whitePaint, start, dir, right, trim, length - trim, edge - 0.07, edge + 0.07, paintY);
      // Concrete curb cap and a paved sidewalk strip outside the existing curb
      pushBox(concrete, length, 0.08, 0.4, origin.x + right.x * side * (halfW - 0.15), y + 0.04, origin.z + right.z * side * (halfW - 0.15), yaw, 3);
      pushBox(concrete, length, 0.06, 2.1, origin.x + right.x * side * (halfW + 1.25), y - 0.02, origin.z + right.z * side * (halfW + 1.25), yaw, 3);
    }

    // Crosswalk + stop line at the far end of major segments
    if (length > 16 && width > 8) {
      const cwStart = length - 4.6;
      for (let ac = -halfW + 1.1; ac < halfW - 1.1; ac += 1.35) {
        pushFlatQuad(whitePaint, start, dir, right, cwStart, cwStart + 3.0, ac, Math.min(ac + 0.72, halfW - 0.9), paintY);
      }
      pushFlatQuad(whitePaint, start, dir, right, cwStart - 1.5, cwStart - 1.15, -halfW + 0.9, halfW - 0.9, paintY);
    }

    // Speed hump on the longest / entrance-side road segment
    if (humpCount < 2 && length > 26) {
      const humpAt = length * 0.35;
      pushBox(darkAsphalt, 3.4, 0.24, width - 1.2,
        start.x + dir.x * humpAt, y + 0.1, start.z + dir.z * humpAt, yaw, 2);
      for (let ac = -halfW + 1.0; ac < halfW - 0.8; ac += 2.0) {
        pushFlatQuad(yellowPaint, start, dir, right, humpAt - 1.5, humpAt + 1.5, ac, ac + 0.95, y + 0.23);
      }
      humpCount++;
    }

    // Storm drains and manhole covers
    const drainSpacing = isLowPowerDevice ? 40 : 26;
    for (let s = 10; s < length - 6; s += drainSpacing) {
      const side = ((Math.floor(s / drainSpacing) + lampIndex) % 2) ? 1 : -1;
      const dx = start.x + dir.x * s + right.x * side * (halfW - 0.45);
      const dz = start.z + dir.z * s + right.z * side * (halfW - 0.45);
      pushBox(iron, 0.9, 0.06, 0.55, dx, y + 0.03, dz, yaw, 1);
      for (let b = -0.3; b <= 0.3; b += 0.15) {
        pushBox(iron, 0.06, 0.08, 0.5, dx + dir.x * b, y + 0.04, dz + dir.z * b, yaw, 1);
      }
    }
    for (let s = 18; s < length - 10; s += 44) {
      const dx = start.x + dir.x * s + right.x * (halfW * 0.42);
      const dz = start.z + dir.z * s + right.z * (halfW * 0.42);
      const cover = new THREE.CylinderGeometry(0.52, 0.52, 0.05, 12);
      cover.translate(dx, y + 0.025, dz);
      iron.geos.push(cover);
    }

    // Street lamps alternating sides with warm emissive heads + halos
    const lampSpacing = isLowPowerDevice ? 52 : 34;
    for (let s = 14, n = 0; s < length - 8; s += lampSpacing, n++) {
      const side = (n + lampIndex) % 2 ? 1 : -1;
      const px = start.x + dir.x * s + right.x * side * (halfW + 1.5);
      const pz = start.z + dir.z * s + right.z * side * (halfW + 1.5);
      const h = 7.2;
      pushBox(poles, 0.24, h, 0.24, px, y + h * 0.5, pz, yaw, 1);
      pushBox(poles, 0.16, 0.16, 2.4, px - right.x * side * 1.2, y + h - 0.15, pz - right.z * side * 1.2, yaw, 1);
      const hx = px - right.x * side * 2.2;
      const hz = pz - right.z * side * 2.2;
      pushBox(heads, 0.65, 0.18, 0.42, hx, y + h - 0.24, hz, yaw, 1);
      haloPositions.push(hx, y + h - 0.32, hz);
      haloColors.push(1.0, 0.74, 0.44);
      streetLamps.push(new THREE.Vector3(hx, y + h - 0.35, hz));
    }
    lampIndex++;
  }

  addBatchMesh(root, concrete, roadMat.sidewalk, false, true);
  addBatchMesh(root, darkAsphalt, roadMat.darkAsphalt, false, true);
  addBatchMesh(root, iron, roadMat.iron, false, true);
  addBatchMesh(root, poles, roadMat.pole, true, true);
  addBatchMesh(root, heads, roadMat.lampHead, false, false);

  const whiteGeo = flatBatchToGeometry(whitePaint);
  const whiteMesh = new THREE.Mesh(whiteGeo, roadMat.paint);
  whiteMesh.receiveShadow = enableShadows;
  root.add(whiteMesh);
  const yellowGeo = flatBatchToGeometry(yellowPaint);
  const yellowMesh = new THREE.Mesh(yellowGeo, roadMat.yellow);
  yellowMesh.receiveShadow = enableShadows;
  root.add(yellowMesh);

  if (haloPositions.length) {
    const haloGeo = new THREE.BufferGeometry();
    haloGeo.setAttribute('position', new THREE.Float32BufferAttribute(haloPositions, 3));
    haloGeo.setAttribute('color', new THREE.Float32BufferAttribute(haloColors, 3));
    const halos = new THREE.Points(haloGeo, new THREE.PointsMaterial({
      map: softDiscTexture, size: 5.5, sizeAttenuation: true,
      vertexColors: true, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
    }));
    root.add(halos);
  }

  // Two warm point lights track the closest street lamps, giving real light
  // pools on the asphalt without multiplying shader light counts.
  if (!isLowPowerDevice) {
    for (let i = 0; i < 2; i++) {
      const lamp = new THREE.PointLight(0xffc17a, 0, 42, 1.7);
      scene.add(lamp);
      streetLampLights.push(lamp);
    }
  }

  // Campus zone signs near the first few road segments
  if (campusRoadSegments.length) {
    const signTex = buildRoadSignTexture();
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7, metalness: 0.05 });
    const signBatch = makeBoxBatch();
    const signPost = makeBoxBatch();
    for (let i = 0; i < Math.min(3, campusRoadSegments.length); i++) {
      const seg = campusRoadSegments[i];
      const x = seg.start.x + seg.dir.x * 6 + seg.right.x * (seg.width * 0.5 + 2.2);
      const z = seg.start.z + seg.dir.z * 6 + seg.right.z * (seg.width * 0.5 + 2.2);
      const yaw = Math.atan2(seg.dir.z, seg.dir.x) + Math.PI * 0.5;
      pushBox(signPost, 0.12, 2.8, 0.12, x, seg.y + 1.4, z, yaw, 1);
      pushBox(signBatch, 1.7, 1.05, 0.08, x, seg.y + 2.65, z, yaw, 1);
    }
    addBatchMesh(root, signPost, roadMat.pole, true, true);
    addBatchMesh(root, signBatch, signMat, false, false);
  }
}

let _lastStreetLampTick = 0;
let _streetLampIndices = [-1, -1];
function updateStreetLampLights(now = performance.now()) {
  if (!streetLampLights.length || !streetLamps.length) return;
  if (now - _lastStreetLampTick < 180) return;
  _lastStreetLampTick = now;
  let d0 = Infinity, d1 = Infinity, i0 = -1, i1 = -1;
  const px = camera.position.x, py = camera.position.y, pz = camera.position.z;
  for (let i = 0; i < streetLamps.length; i++) {
    const lamp = streetLamps[i];
    const dx = lamp.x - px, dy = lamp.y - py, dz = lamp.z - pz;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < d0) { d1 = d0; i1 = i0; d0 = d; i0 = i; }
    else if (d < d1) { d1 = d; i1 = i; }
  }
  const idxs = [i0, i1];
  const dists = [d0, d1];
  for (let k = 0; k < streetLampLights.length; k++) {
    const idx = idxs[k] ?? -1;
    const lamp = streetLampLights[k];
    if (idx < 0 || dists[k] > 90 * 90) {
      if (lamp.intensity !== 0) lamp.intensity = 0;
      continue;
    }
    if (_streetLampIndices[k] !== idx || lamp.intensity === 0) {
      lamp.position.copy(streetLamps[idx]);
      lamp.intensity = 24;
      _streetLampIndices[k] = idx;
    }
  }
}

const loader = makeModelLoader(LM);

let buildings = [];
let planeTrees = [];
let infoBlocks = [];
let hidePlaceholder = [];

let fb1Model;
if (webglFailed) {
  showFallbackError("This browser or device cannot create a WebGL 3D context.");
} else {
loader.load(
  assetUrl("models/land2.gltf"),
  (gltf) => {
    // Visual upgrades are optional: a failure here must never reject the glTF
    // promise and trigger the 3D fallback for an otherwise valid campus model.
    try { sanitizeBrandingMeshes(gltf.scene); } catch (e) { console.warn("Branding cleanup skipped:", e); }
    try { replaceWhiteSnowMaterials(gltf.scene); } catch (e) { console.warn("Surface upgrade skipped:", e); }
    try { upgradeSceneMaterials(gltf.scene); } catch (e) { console.warn("Material upgrade skipped:", e); }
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
        if (child.name === "externalBoarder" || child.name === "externalBoarder.001") {
          model.updateMatrixWorld(true);
          child.material = makeConcreteWallMaterial(child);
          child.castShadow = enableShadows;
          child.receiveShadow = enableShadows;
          child.userData.isPerimeterWall = true;
          perimeterCollisionMeshes.push(child);
        }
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
    const detail = error && (error.message || error.target?.src || String(error));
    console.error("Essential campus model failed to load:", detail);
    if (loadWatchdog) { clearTimeout(loadWatchdog); loadWatchdog = null; }
    showFallbackError("The essential 3D campus model could not be loaded (" + detail + "). You can still play the full mission on the 2D campus map.");
  }
);
}

let fb1Inner, model1, model2;
async function loadSecondaryModels() {
  const loader2 = makeModelLoader(LM_SECONDARY);
  const loader3 = makeModelLoader();
  const loader4 = makeModelLoader();
  const loader5 = makeModelLoader();
  const loader6 = makeModelLoader();
  const loader7 = makeModelLoader();
  const loader8 = makeModelLoader();

  const scheduleNext = (fn) => {
    if (mode2D || webglFailed) return;
    // Yield a frame between model ingests so input/render can stay responsive.
    setTimeout(() => { void fn(); }, 50);
  };

  const stepInner = async () => {
    const gltf = await loadModelAsync(loader2, "models/innerFb1.gltf");
    if (!gltf || mode2D) return;
    sanitizeBrandingMeshes(gltf.scene);
    upgradeSceneMaterials(gltf.scene);
    const model = gltf.scene;
    model.visible = false;
    //fb1_innerStuff
    fb1Inner = model;
    scene.add(model);
    scheduleNext(stepBackHigh);
  };

  const stepBackHigh = async () => {
    const gltf = await loadModelAsync(loader3, "models/backBuildings.gltf");
    if (!gltf || mode2D) return;
    sanitizeBrandingMeshes(gltf.scene);
    upgradeSceneMaterials(gltf.scene);
    model1 = gltf.scene;
    model1.visible = false;
    // Lab1; Lab2; Fsnlt; Office;
    model1.traverse((child) => {
      if (child.isMesh) registerCollisionMesh(child);
    });
    scene.add(model1);
    scheduleNext(stepBackOpti);
  };

  const stepBackOpti = async () => {
    const gltf = await loadModelAsync(loader4, "models/backBuildingsOPTI.gltf");
    if (!gltf || mode2D) return;
    sanitizeBrandingMeshes(gltf.scene);
    upgradeSceneMaterials(gltf.scene);
    model2 = gltf.scene;
    // Lab1OPTI; Lab2OPTI; FsnltOPTI; OfficeOPTI;
    model2.traverse((child) => {
      if (child.isMesh) registerCollisionMesh(child);
    });
    scene.add(model2);
    scheduleNext(stepSec);
  };

  const stepSec = async () => {
    const gltf = await loadModelAsync(loader5, "models/secLoad.gltf");
    if (!gltf || mode2D) return;
    sanitizeBrandingMeshes(gltf.scene);
    upgradeSceneMaterials(gltf.scene);
    const model5 = gltf.scene;
    //library, fountainB, sugBuilds
    model5.traverse((child) => {
      if (child.isMesh) registerCollisionMesh(child);
    });
    scene.add(model5);
    scheduleNext(stepThird);
  };

  const stepThird = async () => {
    const gltf = await loadModelAsync(loader6, "models/thirdLoad.gltf");
    if (!gltf || mode2D) return;
    sanitizeBrandingMeshes(gltf.scene);
    upgradeSceneMaterials(gltf.scene);
    const model6 = gltf.scene;
    //BruceP, law, fb1
    model6.traverse((child) => {
      if (child.isMesh) registerCollisionMesh(child);
      if (child.name == "mainbuilding") fb1Model = child;
    });
    if (hidePlaceholder) {
      hidePlaceholder.forEach((element) => {
        if (element.name == "placeHolder003") element.visible = false;
      });
    }
    scene.add(model6);
    scheduleNext(stepFourth);
  };

  const stepFourth = async () => {
    const gltf = await loadModelAsync(loader7, "models/fouthLoad.gltf");
    if (!gltf || mode2D) return;
    sanitizeBrandingMeshes(gltf.scene);
    upgradeSceneMaterials(gltf.scene);
    const model7 = gltf.scene;
    //fb3,fb2,lta,ltb,Sports
    model7.traverse((child) => {
      if (child.isMesh) registerCollisionMesh(child);
    });
    scene.add(model7);
    if (hidePlaceholder) {
      hidePlaceholder.forEach((element) => { element.visible = false; });
    }
    scheduleNext(stepFifth);
  };

  const stepFifth = async () => {
    const gltf = await loadModelAsync(loader8, "models/fifthLoad.gltf");
    if (!gltf || mode2D) return;
    sanitizeBrandingMeshes(gltf.scene);
    upgradeSceneMaterials(gltf.scene);
    const model8 = gltf.scene;
    //extras
    model8.traverse((child) => {
      if (child.isMesh) registerCollisionMesh(child);
    });
    scene.add(model8);
    // Refresh collision grid lazily on next movement check (builtFor count changed).
  };

  // Start chain.
  scheduleNext(stepInner);
} // end loadSecondaryModels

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

// 2:00 AM night atmosphere: fog + cool moonlight + soft fill (readable, not pitch-black)
const nightFogColor = 0x172a4f;
scene.fog = new THREE.FogExp2(nightFogColor, 0.00155);

const light = new THREE.DirectionalLight(0xc8dbff, 1.35);
light.position.set(90, 160, 70);
light.castShadow = enableShadows;
if (enableShadows) {
  // Smaller shadow map reduces GPU cost; still provides grounding shadows.
  light.shadow.mapSize.set(512, 512);
  light.shadow.camera.near = 20;
  light.shadow.camera.far = 320;
  light.shadow.camera.left = -90;
  light.shadow.camera.right = 90;
  light.shadow.camera.top = 90;
  light.shadow.camera.bottom = -90;
  light.shadow.bias = -0.0008;
  light.shadow.normalBias = 0.02;
}
scene.add(light);
scene.add(light.target);

const nightHemiLight = new THREE.HemisphereLight(0x6e8fc2, 0x1a2742, 0.75);
scene.add(nightHemiLight);

// Gentle base fill so shaded walls and roads remain legible at night
const nightFillLight = new THREE.AmbientLight(0x9bb4d8, 0.22);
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
  // Find the closest lights with one scalar scan instead of allocating/mapping/sorting.
  const px = camera.position.x, pz = camera.position.z;
  let bestIdx = -1, bestDistSq = Infinity;
  let secondIdx = -1, secondDistSq = Infinity;
  for (let j = 0; j < emergencyEntries.length; j++) {
    const e = emergencyEntries[j];
    const dx = e.x - px, dz = e.z - pz;
    const d = dx * dx + dz * dz;
    if (d < bestDistSq) { secondDistSq = bestDistSq; secondIdx = bestIdx; bestDistSq = d; bestIdx = j; }
    else if (d < secondDistSq) { secondDistSq = d; secondIdx = j; }
  }
  const picks = [bestIdx, secondIdx];
  const dists = [bestDistSq, secondDistSq];
  for (let i = 0; i < emergencyLights.length; i++) {
    const lamp = emergencyLights[i];
    const chosen = picks[i] ?? -1;
    if (chosen < 0) {
      lamp.intensity = 0;
      continue;
    }
    const entry = emergencyEntries[chosen];
    const fade = Math.max(0, 1 - Math.sqrt(dists[i]) / 70);
    lamp.position.set(entry.x, 4.2, entry.z);
    lamp.intensity = 2.6 * fade * fade;
  }
}

// Add audio listener
const listener = new THREE.AudioListener();
camera.add(listener);

// Add ambience + walk SFX (no background music file on startup)
const audioLoader = new THREE.AudioLoader();
const walkSound = new THREE.Audio(listener);

let walkSoundLoaded = false;
function loadWalkSound() {
  if (walkSoundLoaded) return;
  walkSoundLoaded = true;
  audioLoader.load(assetUrl("D-soundz/walk.wav"), function (buffer) {
    walkSound.setBuffer(buffer);
    walkSound.setLoop(true);
    walkSound.setVolume(0.1);
  }, undefined, () => { walkSoundLoaded = false; });
}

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
  const waitMs = (gameState.paused || gameState.ended) ? 1000 : nightRand(minMs, maxMs);
  const id = setTimeout(() => {
    nightSoundState.timers = nightSoundState.timers.filter((t) => t !== id);
    if (!ambienceState.playing || !ambienceEnabled) return;
    if (!gameState.paused && !gameState.ended) nextFn();
    nightSchedule(nextFn, minMs, maxMs);
  }, waitMs);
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
  loadWalkSound();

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
  ambienceState.nodes.push(master);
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

// Resize renderer only when needed (debounced below).
function applyRenderSize(pixelRatio) {
  if (!renderer) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (pixelRatio !== undefined && pixelRatio !== renderer.getPixelRatio()) {
    renderer.setPixelRatio(pixelRatio);
  }
  renderer.setSize(w, h);
}

// Window resize handler (debounced to avoid repeated render-target churn).
let _resizeTimer = null;
window.addEventListener("resize", () => {
  if (_resizeTimer) clearTimeout(_resizeTimer);
  _resizeTimer = setTimeout(() => { _resizeTimer = null; applyRenderSize(); }, 60);
});

// Sky Shader (night gradient + horizon haze matched to fog)
const skyGeo = new THREE.SphereGeometry(1000, 32, 32);
const skyMat = new THREE.ShaderMaterial({
  uniforms: {
    topColor: { value: new THREE.Color(0x07122e) },
    midColor: { value: new THREE.Color(0x1a2f5c) },
    horizonColor: { value: new THREE.Color(0x2a3f66) },
    fogColor: { value: new THREE.Color(nightFogColor) },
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
    uniform vec3 midColor;
    uniform vec3 horizonColor;
    uniform vec3 fogColor;
    varying vec3 vWorldPosition;
    void main() {
      float h = normalize(vWorldPosition).y;
      vec3 high = mix(midColor, topColor, smoothstep(0.0, 0.65, h));
      vec3 col = mix(horizonColor, high, smoothstep(-0.05, 0.25, h));
      col = mix(fogColor, col, smoothstep(-0.15, 0.12, h));
      gl_FragColor = vec4(col, 1.0);
    }
  `,
  side: THREE.BackSide,
  fog: false,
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
  new THREE.PointsMaterial({ color: 0xe6efff, size: isLowPowerDevice ? 1.4 : 1.8, sizeAttenuation: false, transparent: true, opacity: 0.9, fog: false })
);
scene.add(stars);

// Realistic moon: a single billboard with a painted lunar disc (limb darkening,
// faint maria and craters) and a smooth radial glow fading to transparent.
// A bare THREE.Sprite renders as a hard-edged square and a flat CircleGeometry
// halo has a visible rim; this removes both artifacts.
const moonCanvas = document.createElement("canvas");
moonCanvas.width = moonCanvas.height = 512;
const mctx = moonCanvas.getContext("2d");
const mCx = 256, mCy = 256, mR = 92;

const moonGlowGrad = mctx.createRadialGradient(mCx, mCy, mR * 0.8, mCx, mCy, 250);
moonGlowGrad.addColorStop(0, "rgba(198, 218, 255, 0.28)");
moonGlowGrad.addColorStop(0.22, "rgba(170, 200, 255, 0.13)");
moonGlowGrad.addColorStop(0.55, "rgba(140, 180, 255, 0.04)");
moonGlowGrad.addColorStop(1, "rgba(120, 160, 255, 0)");
mctx.fillStyle = moonGlowGrad;
mctx.fillRect(0, 0, 512, 512);

mctx.save();
mctx.beginPath();
mctx.arc(mCx, mCy, mR, 0, Math.PI * 2);
mctx.clip();
const moonSurface = mctx.createRadialGradient(mCx - 22, mCy - 20, 8, mCx, mCy, mR * 1.12);
moonSurface.addColorStop(0, "#fbfcff");
moonSurface.addColorStop(0.55, "#e9eef8");
moonSurface.addColorStop(0.85, "#cdd8ea");
moonSurface.addColorStop(1, "#a9bad2");
mctx.fillStyle = moonSurface;
mctx.fillRect(mCx - mR, mCy - mR, mR * 2, mR * 2);

// Deterministic maria (dark plains) and craters keep the moon detailed but subtle.
let moonSeed = 1337;
const moonRand = () => { moonSeed = (moonSeed * 1664525 + 1013904223) >>> 0; return moonSeed / 4294967296; };
for (let i = 0; i < 26; i++) {
  const a = moonRand() * Math.PI * 2;
  const d = Math.sqrt(moonRand()) * mR * 0.85;
  const x = mCx + Math.cos(a) * d, y = mCy + Math.sin(a) * d;
  const r = 8 + moonRand() * 30;
  const patch = mctx.createRadialGradient(x, y, 0, x, y, r);
  patch.addColorStop(0, `rgba(92, 108, 136, ${(0.05 + moonRand() * 0.09).toFixed(3)})`);
  patch.addColorStop(1, "rgba(92, 108, 136, 0)");
  mctx.fillStyle = patch;
  mctx.beginPath(); mctx.arc(x, y, r, 0, Math.PI * 2); mctx.fill();
}
for (let i = 0; i < 48; i++) {
  const a = moonRand() * Math.PI * 2;
  const d = Math.sqrt(moonRand()) * mR * 0.9;
  const x = mCx + Math.cos(a) * d, y = mCy + Math.sin(a) * d;
  const r = 1.5 + moonRand() * 5;
  mctx.strokeStyle = `rgba(255, 255, 255, ${(0.12 + moonRand() * 0.14).toFixed(3)})`;
  mctx.lineWidth = 1;
  mctx.beginPath(); mctx.arc(x, y, r, 0, Math.PI * 2); mctx.stroke();
  mctx.fillStyle = `rgba(80, 96, 124, ${(0.05 + moonRand() * 0.08).toFixed(3)})`;
  mctx.beginPath(); mctx.arc(x + 0.6, y + 0.6, r * 0.8, 0, Math.PI * 2); mctx.fill();
}
mctx.restore();

const moonRim = mctx.createRadialGradient(mCx, mCy, mR - 4, mCx, mCy, mR + 3);
moonRim.addColorStop(0, "rgba(235, 242, 255, 0)");
moonRim.addColorStop(0.6, "rgba(235, 242, 255, 0.22)");
moonRim.addColorStop(1, "rgba(200, 220, 255, 0)");
mctx.fillStyle = moonRim;
mctx.beginPath(); mctx.arc(mCx, mCy, mR + 3, 0, Math.PI * 2); mctx.fill();

const moonTexture = new THREE.CanvasTexture(moonCanvas);
moonTexture.colorSpace = THREE.SRGBColorSpace;
const moon = new THREE.Sprite(
  new THREE.SpriteMaterial({ map: moonTexture, transparent: true, depthWrite: false, fog: false })
);
moon.position.set(320, 260, -620);
moon.scale.set(150, 150, 1);
scene.add(moon);

// Soft radial sprite texture reused for the player contact shadow and night motes.
const softDiscCanvas = document.createElement('canvas');
softDiscCanvas.width = softDiscCanvas.height = 128;
const softDiscCtx = softDiscCanvas.getContext('2d');
const discGrad = softDiscCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
discGrad.addColorStop(0, 'rgba(255,255,255,1)');
discGrad.addColorStop(0.45, 'rgba(255,255,255,0.55)');
discGrad.addColorStop(1, 'rgba(255,255,255,0)');
softDiscCtx.fillStyle = discGrad;
softDiscCtx.fillRect(0, 0, 128, 128);
const softDiscTexture = new THREE.CanvasTexture(softDiscCanvas);

// Grounding contact shadow beneath the player (cheap even with shadows off on low-power).
const playerShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(2.4, 2.4),
  new THREE.MeshBasicMaterial({
    map: softDiscTexture,
    color: 0x050b16,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  })
);
playerShadow.rotation.x = -Math.PI / 2;
playerShadow.renderOrder = 1;
scene.add(playerShadow);
let _lastShadowX = Infinity, _lastShadowZ = Infinity, _lastGroundY = -1.7;

// Drifting night motes around the player for depth/atmosphere (single draw call).
const moteCount = isLowPowerDevice ? 90 : 180;
const motePositions = new Float32Array(moteCount * 3);
const moteSpeeds = new Float32Array(moteCount);
for (let i = 0; i < moteCount; i++) {
  motePositions[i * 3] = (Math.random() - 0.5) * 90;
  motePositions[i * 3 + 1] = 0.6 + Math.random() * 9;
  motePositions[i * 3 + 2] = (Math.random() - 0.5) * 90;
  moteSpeeds[i] = 0.15 + Math.random() * 0.35;
}
const moteGeo = new THREE.BufferGeometry();
moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
const motes = new THREE.Points(
  moteGeo,
  new THREE.PointsMaterial({
    map: softDiscTexture,
    color: 0xbcd8ff,
    size: 0.28,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: true,
  })
);
scene.add(motes);
let _lastMoteTick = 0;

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
  // Only begin a camera drag from the 3D canvas, never from HUD buttons,
  // the minimap, search results or overlay controls.
  if (event.target && event.target.id !== "webgl") return;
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
  // Only touches that begin on the 3D canvas rotate the camera; HUD buttons,
  // the minimap and on-screen movement pads keep their own touch behavior.
  if (!event.touches || !event.touches[0] || event.target.id !== "webgl") {
    isTouching = false;
    return;
  }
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

// Cache each mesh's AABB alongside the grid so collision rays can reject distant
// high-poly meshes with a cheap box test before any triangle-level raycast.
const collisionBoxByMesh = new Map();
const collisionCellKey = (cx, cz) => ((cx + 32768) << 16) | (cz + 32768);

function ensureCollisionGrid() {
  if (collisionGrid && collisionGridBuiltFor === collisionObjects.length) return collisionGrid;
  scene.updateMatrixWorld(true);
  const grid = new Map();
  collisionBoxByMesh.clear();
  for (let i = 0; i < collisionObjects.length; i++) {
    const mesh = collisionObjects[i];
    const box = new THREE.Box3().setFromObject(mesh);
    // Flat ground/road meshes at y~0 cannot block eye-height horizontal rays.
    if (box.isEmpty() || box.max.y < 0.4) continue;
    const minCx = Math.floor(box.min.x / COLLISION_CELL);
    const maxCx = Math.floor(box.max.x / COLLISION_CELL);
    const minCz = Math.floor(box.min.z / COLLISION_CELL);
    const maxCz = Math.floor(box.max.z / COLLISION_CELL);
    if ((maxCx - minCx + 1) * (maxCz - minCz + 1) > 144) {
      // Oversized meshes stay out of the grid, but perimeter walls still need
      // their cached AABB for the direct raycast pass in checkCollisions.
      if (mesh.userData.isPerimeterWall) collisionBoxByMesh.set(mesh, box);
      continue;
    }
    collisionBoxByMesh.set(mesh, box);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = collisionCellKey(cx, cz);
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
      const bucket = grid.get(collisionCellKey(cx, cz));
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
const _aabbRay = new THREE.Ray();
const _aabbHit = new THREE.Vector3();
const _filteredCandidates = [];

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
  const maxReachSq = (maxDist + 2) * (maxDist + 2);
  for (let i = 0; i < 3; i++) {
    const origin = _collisionOrigins[i];
    _aabbRay.set(origin, _collisionDir);
    _filteredCandidates.length = 0;
    for (let j = 0; j < candidates.length; j++) {
      const mesh = candidates[j];
      const box = collisionBoxByMesh.get(mesh);
      if (box) {
        if (!_aabbRay.intersectBox(box, _aabbHit)) continue;
        // When the ray starts inside a large mesh's AABB, intersectBox returns
        // its far exit point, which can be much farther than maxDist even when
        // nearby geometry is right in front of the player.
        if (!box.containsPoint(origin) && origin.distanceToSquared(_aabbHit) > maxReachSq) continue;
      }
      _filteredCandidates.push(mesh);
    }
    // Always include the campus perimeter wall, which is too large for the grid.
    for (let j = 0; j < perimeterCollisionMeshes.length; j++) {
      const wall = perimeterCollisionMeshes[j];
      const box = collisionBoxByMesh.get(wall);
      if (box && !_aabbRay.intersectBox(box, _aabbHit)) continue;
      _filteredCandidates.push(wall);
    }
    if (!_filteredCandidates.length) continue;
    raycaster.set(origin, _collisionDir);
    if (firstVisibleHit(raycaster.intersectObjects(_filteredCandidates, false))) return true;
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

// Hard campus perimeter (exact centerline of the externalBoarder wall, in x/z
// world units, including both short corner segments). Used as a containment
// guard so no one can slip outside through a gate gap, a wall seam, or a
// teleport, even if the wall mesh raycast is bypassed.
const CAMPUS_BOUNDARY = [
  [-8.35, 495.65], [134.75, 292.85], [175.45, 234.15], [240.8, 145.65],
  [330.35, 37.25], [409.05, -53.75], [571.1, -194.25], [573.05, -196.5],
  [282.7, -467.95], [76.9, -670.8], [38.35, -709.75], [34.25, -713.8],
  [-88.45, -606.6], [-456.95, -255.6], [-761.35, 134.6],
];
// Wall half-thickness is at most ~3.4 units; keep the player's whole body on
// the inner side of the concrete surface, never inside or beyond it.
const CAMPUS_BOUNDARY_MARGIN = 3.9;
const CAMPUS_INTERIOR = [72.5, -124.8];

function isWithinCampusBoundary(x, z, margin = CAMPUS_BOUNDARY_MARGIN) {
  let inside = false;
  for (let i = 0, j = CAMPUS_BOUNDARY.length - 1; i < CAMPUS_BOUNDARY.length; j = i++) {
    const xi = CAMPUS_BOUNDARY[i][0], zi = CAMPUS_BOUNDARY[i][1];
    const xj = CAMPUS_BOUNDARY[j][0], zj = CAMPUS_BOUNDARY[j][1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  if (!inside) return false;
  for (let i = 0; i < CAMPUS_BOUNDARY.length; i++) {
    const a = CAMPUS_BOUNDARY[i], b = CAMPUS_BOUNDARY[(i + 1) % CAMPUS_BOUNDARY.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
    const px = a[0] + t * dx, pz = a[1] + t * dz;
    if ((x - px) ** 2 + (z - pz) ** 2 < margin * margin) return false;
  }
  return true;
}

function clampToCampusBoundary(pos, margin = CAMPUS_BOUNDARY_MARGIN) {
  if (isWithinCampusBoundary(pos.x, pos.z, margin)) return false;
  // Binary search along the segment toward the campus interior for the last
  // valid point, keeping the player on the inside of the boundary wall.
  let lo = 0, hi = 1;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) * 0.5;
    const x = pos.x + (CAMPUS_INTERIOR[0] - pos.x) * mid;
    const z = pos.z + (CAMPUS_INTERIOR[1] - pos.z) * mid;
    if (isWithinCampusBoundary(x, z, margin)) hi = mid;
    else lo = mid;
  }
  pos.x += (CAMPUS_INTERIOR[0] - pos.x) * hi;
  pos.z += (CAMPUS_INTERIOR[1] - pos.z) * hi;
  return true;
}

// Update movement based on keyboard inputs (reuse scratch vectors to avoid GC churn)
const _moveDir = new THREE.Vector3();
const updateMovement = (dt = 0.016) => {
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
  // Frame-rate independence: scale distance and smoothing by elapsed time so
  // 30 FPS, 60 FPS and 144 FPS laptops move at the same real-world speed.
  const frameScale = Math.min(2.5, Math.max(0.25, dt * 60));
  const frameSpeed = movementSpeed * frameScale;

  // Combine all held directional keys into one normalized vector and one collision
  // pass per frame (diagonals no longer double the raycast work or run 1.4x faster).
  const localX = (right ? 1 : 0) - (left ? 1 : 0);
  const localZ = (backward ? 1 : 0) - (forward ? 1 : 0);
  targetPosition.copy(camera.position);
  if (localX !== 0 || localZ !== 0) {
    _moveDir.set(localX * cos + localZ * sin, 0, -localX * sin + localZ * cos).normalize();
    const steps = Math.max(1, Math.ceil(frameSpeed / 0.9));
    const stepLen = frameSpeed / steps;
    for (let i = 0; i < steps; i++) {
      const nextX = targetPosition.x + _moveDir.x * stepLen;
      const nextZ = targetPosition.z + _moveDir.z * stepLen;
      if (!isWithinCampusBoundary(nextX, nextZ) || checkCollisions(_moveDir, stepLen)) break;
      targetPosition.addScaledVector(_moveDir, stepLen);
    }
  }

  camera.position.lerp(targetPosition, 1 - Math.pow(1 - lerpFactor, frameScale));
  clampToCampusBoundary(camera.position);
  clampToCampusBoundary(targetPosition);
  if (!isTeleporting) {
    // Subtle walking head-bob and breathing, kept tiny to avoid motion sickness.
    if (walking) headBobTime += dt * 9.5;
    const bob = walking ? Math.sin(headBobTime) * 0.028 : 0;
    const sway = walking ? Math.cos(headBobTime * 0.5) * 0.008 : Math.sin(performance.now() * 0.0011) * 0.004;
    camera.position.y = 1.5 + bob;
    camera.rotation.z = sway;
    camera.fov += ((walking ? 52 : 50) - camera.fov) * Math.min(1, dt * 4);
    camera.updateProjectionMatrix();
  }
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
  if (!entry) return false;
  const dx = camera.position.x - entry.x;
  const dy = camera.position.y - 1.5;
  const dz = camera.position.z - entry.z;
  return dx * dx + dy * dy + dz * dz < DESTINATION_THRESHOLD * DESTINATION_THRESHOLD;
}

// Animation loop (performance-tuned: throttle non-critical work, avoid per-frame allocations)
const _fb1InnerPos = new THREE.Vector3(-47.17, 0, -63.87);
const _pauseMenuEl = document.getElementById('pauseMenu');
const _puzzleModalEl = document.getElementById('puzzleModal');
const _twistOverlayEl = document.getElementById('twistOverlay');
const _winScreenEl = document.getElementById('winScreen');
const _briefingPageEl = document.getElementById('page1');
const _loadingPEl = document.getElementById('loadingP');
let _lastUiTick = 0;
let _lastBillboardTick = 0;
let _lastFrameTime = performance.now();
let _frameAvgMs = 16.7;
let _lastQualityChange = 0;
const MAX_PIXEL_RATIO = renderer ? renderer.getPixelRatio() : 1;
const MIN_PIXEL_RATIO = 0.75;
let headBobTime = 0;

// Adaptive quality: lower render scale first, then shed expensive effects only
// when frames remain slow, and restore them gently when performance recovers.
let _slowSince = 0;
let _fastSince = 0;
let _reducedEffects = false;
function setReducedEffects(reduced) {
  _reducedEffects = reduced;
  if (renderer) {
    renderer.shadowMap.enabled = enableShadows && !reduced;
    renderer.shadowMap.needsUpdate = true;
  }
}
function updateAdaptiveQuality(now, frameMs) {
  if (!renderer) return;
  if (frameMs > 1000) { _frameAvgMs = 16.7; return; } // ignore tab-switch / loading stalls
  _frameAvgMs = _frameAvgMs * 0.9 + Math.min(frameMs, 200) * 0.1;
  if (now - _lastQualityChange < 2000) return;
  const ratio = renderer.getPixelRatio();
  if (_frameAvgMs > 30 && ratio > MIN_PIXEL_RATIO) {
    applyRenderSize(Math.max(MIN_PIXEL_RATIO, +(ratio - 0.15).toFixed(2)));
    _frameAvgMs = 20;
    _lastQualityChange = now;
    return;
  }
  if (_frameAvgMs > 34 && ratio <= MIN_PIXEL_RATIO) {
    if (!_slowSince) _slowSince = now;
    else if (now - _slowSince > 4000 && !_reducedEffects) { setReducedEffects(true); _slowSince = 0; }
  } else { _slowSince = 0; }
  if (_reducedEffects && _frameAvgMs < 20) {
    if (!_fastSince) _fastSince = now;
    else if (now - _fastSince > 6000) { setReducedEffects(false); _fastSince = 0; }
  } else { _fastSince = 0; }
  if (_frameAvgMs < 17 && ratio < MAX_PIXEL_RATIO) {
    applyRenderSize(Math.min(MAX_PIXEL_RATIO, +(ratio + 0.1).toFixed(2)));
    _lastQualityChange = now;
  }
}

let _shadowX = NaN;
let _shadowZ = NaN;
let _lastShadowUpdate = 0;
let _lastFb1Tick = 0;
let _rafId = 0;
const animate = () => {
  _rafId = requestAnimationFrame(animate);
  if (document.hidden || webglFailed || webglContextLost) {
    _lastFrameTime = performance.now();
    return; // Suspend heavy work while the tab is hidden or WebGL is unavailable.
  }
  const now = performance.now();
  const frameMs = now - _lastFrameTime;
  if (renderer) updateAdaptiveQuality(now, frameMs);
  const dt = Math.min(0.05, Math.max(0, frameMs / 1000));
  _lastFrameTime = now;

  if (mode2D) {
    // 2D mode uses the same game state, timer, HUD and map with no 3D rendering.
    if (now - _lastUiTick > 200) { update2DModeUI(); _lastUiTick = now; }
    return;
  }

  // When a full-screen UI overlay is active (pause/puzzle/twist/debrief), skip
  // expensive 3D rendering to reduce stutter/load. Game timer/state remain unchanged.
  // Cached element references avoid 5+ DOM lookups every frame.
  const overlayBlocksRender =
    (_pauseMenuEl && _pauseMenuEl.style.display === 'flex') ||
    (_puzzleModalEl && _puzzleModalEl.style.display === 'flex') ||
    (_twistOverlayEl && _twistOverlayEl.style.display === 'flex') ||
    (_winScreenEl && _winScreenEl.style.display === 'flex') ||
    (_briefingPageEl && _briefingPageEl.style.display !== 'none') ||
    (_loadingPEl && _loadingPEl.style.display !== 'none');
  if (overlayBlocksRender) {
    if (now - _lastUiTick > 200) { updateObjectiveDistanceUI(); _lastUiTick = now; }
    return;
  }

  if (model1 && model2) myLOD(250, model1, model2);
  if (campusRoadMesh && !roadDetailsBuilt) buildCampusRoadDetails();
  // Keep shadow detail near the player, but only redraw the shadow map on movement.
  if (enableShadows && renderer && renderer.shadowMap.enabled) {
    const moved = Math.hypot(camera.position.x - _shadowX, camera.position.z - _shadowZ);
    if (moved > 1.5 || now - _lastShadowUpdate > 400) {
      _shadowX = camera.position.x;
      _shadowZ = camera.position.z;
      _lastShadowUpdate = now;
      light.target.position.set(camera.position.x, 0, camera.position.z);
      light.position.set(camera.position.x + 90, 160, camera.position.z - 70);
      light.target.updateMatrixWorld();
      renderer.shadowMap.needsUpdate = true;
    }
  }
  updateEmergencyLights(now);
  updateStreetLampLights(now);
  if (pathLine) {
    pathCoreMat.uniforms.uTime.value = now * 0.001;
    pathChevronMat.opacity = 0.58 + 0.22 * Math.sin(now * 0.003);
  }
  updateGateGuard(now);
  updateCampusCat(now, dt);
  updateMinimap(now);

  // Contact shadow + slow drifting motes follow the camera.
  if (Math.hypot(camera.position.x - _lastShadowX, camera.position.z - _lastShadowZ) > 0.35) {
    _lastShadowX = camera.position.x;
    _lastShadowZ = camera.position.z;
    _lastGroundY = sampleRoadSurfaceY(camera.position.x, camera.position.z, -1.7, camera.position);
  }
  playerShadow.position.set(camera.position.x, _lastGroundY + 0.045, camera.position.z);
  const shadowPulse = 1 - (camera.position.y - 1.5) * 0.08;
  playerShadow.scale.setScalar(Math.max(0.75, shadowPulse));
  if (now - _lastMoteTick > 80) {
    const moteDt = Math.min(0.16, (now - _lastMoteTick) / 1000);
    const px = camera.position.x, pz = camera.position.z;
    const drift = Math.sin(now * 0.0007) * moteDt * 0.12;
    const posAttr = moteGeo.attributes.position;
    const arr = posAttr.array;
    for (let i = 0; i < moteCount; i++) {
      const k = i * 3;
      arr[k] += moteSpeeds[i] * moteDt * 1.8;
      arr[k + 1] += drift;
      if (arr[k] - px > 45) arr[k] -= 90;
      if (arr[k] - px < -45) arr[k] += 90;
      if (arr[k + 2] - pz > 45) arr[k + 2] -= 90;
      if (arr[k + 2] - pz < -45) arr[k + 2] += 90;
      if (arr[k + 1] > 10) arr[k + 1] = 0.6;
      if (arr[k + 1] < 0.5) arr[k + 1] = 9;
    }
    posAttr.needsUpdate = true;
    _lastMoteTick = now;
  }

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

  // Dedicated throttle: _lastUiTick refreshes every 150ms, so this needs its own timer.
  if (fb1Model && fb1Inner && (now - _lastFb1Tick > 250)) {
    fb1Inner.visible = camera.position.distanceToSquared(_fb1InnerPos) < (150 * 150);
    _lastFb1Tick = now;
  }

  // Check if we've reached the destination (road-side entrance)
  if (hasReachedDestination()) {
    clearPath();
    document.getElementById("teleportBtn").style.display = "none";
    document.getElementById("destination").innerHTML =
      "Successfully arrived at " + locationName;

    t6.fromTo("#guideLine", { opacity: 1 }, { opacity: 0 });

    currentDestination = null;
  } else if (currentDestination && camera.position.distanceToSquared(lastPathCameraPos) > 45 * 45) {
    // Redraw only after a meaningful distance; rebuilding TubeGeometry/ArrowHelpers
    // every 16m caused GPU resource churn while walking.
    drawPathToDestination(currentDestination);
  }

  if (walking) {
    if (walkSound.buffer && !walkSound.isPlaying) walkSound.play();
  } else if (walkSound.isPlaying) {
    walkSound.pause();
  }
  updateMovement(dt);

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

  if (renderer) renderer.render(scene, camera);
};

requestAnimationFrame(animate);

// Suspend input and reset timing when the player leaves the tab, preventing
// stuck keys and movement jumps on return.
document.addEventListener("visibilitychange", () => {
  _lastFrameTime = performance.now();
  _frameAvgMs = 16.7;
  _lastMoteTick = _lastBillboardTick = _lastUiTick = _lastMinimapTick = performance.now();
  if (document.hidden) {
    clearAllMovement();
    Object.keys(keys).forEach((k) => { keys[k] = false; });
    moveForward = moveBackward = false;
    if (walkSound.isPlaying) walkSound.pause();
  }
});
window.addEventListener("blur", () => {
  clearAllMovement();
  Object.keys(keys).forEach((k) => { keys[k] = false; });
  moveForward = moveBackward = false;
});

// Watchdog: if any essential sub-asset stalls, never leave the player stuck on 0%.
loadWatchdog = setTimeout(() => {
  loadWatchdog = null;
  if (!enterCampusReady && !webglFailed && !mode2D) revealEnterCampus(true);
}, isLowPowerDevice ? 35000 : 22000);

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

  if (mode2D) {
    const loc2d = locations.find((loc) => loc.id === buildingId);
    const dest2d = document.getElementById("destination");
    if (dest2d) {
      dest2d.innerHTML = wasLocked
        ? "2D Mode: Mission locked. Click the highlighted terminal for " + getPuzzleLocationName(current) + "."
        : "2D Mode: Click the highlighted terminal for " + (loc2d ? loc2d.name : getPuzzleLocationName(current)) + ".";
    }
    update2DModeUI();
    return;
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

// Interactive puzzle UI state (per active stage). This is UI-only; validation
// still uses the same puzzle.validate(...) and gameState as the source of truth.
let puzzleUi = { stage: null, selected: null, evidence: {}, hashSelection: null, logs: {}, port: null };

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function syncPuzzleAnswerInput(value) {
  const input = document.getElementById('puzzleAnswer');
  if (!input) return;
  input.value = value || '';
}

const PUZZLE_UI = {
  fountainBoardBlock: {
    type: 'phishing',
    options: [
      { value: 'SPEARPHISHING', label: 'Spear-Phishing', sub: 'Spoofed sender + urgent credential lure' },
      { value: 'BRUTEFORCE', label: 'Brute Force', sub: 'Repeated password guessing attempts' },
      { value: 'DDoS', label: 'DDoS', sub: 'Traffic flood to disrupt service' },
    ],
    checklist: [
      { id: 'spoofed', label: 'Sender domain is spoofed (not @nutech.edu.pk)' },
      { id: 'urgency', label: 'Message uses urgency / pressure' },
      { id: 'harvest', label: 'Credentials were entered into a fake link' },
    ],
  },
  libraryBlock: {
    type: 'caesar',
    cipher: 'QXWHFK',
    shift: 3,
  },
  BpBlock: {
    type: 'hash',
    files: [
      { label: 'File A', hash: '8b21', status: 'Altered copy (size changed)' },
      { label: 'File B', hash: 'a9f4', status: 'Registrar original (signed)' },
      { label: 'File C', hash: '7c09', status: 'Unknown copy' },
    ],
  },
  lab1Block: {
    type: 'sql',
    options: ["' OR '1'='1", "'; DROP TABLE users; --", "admin123"],
  },
  Fb1Block: {
    type: 'firewall',
    ports: [
      { port: '22', service: 'SSH', risk: 'Admin access' },
      { port: '443', service: 'HTTPS', risk: 'Encrypted exfiltration tunnel' },
      { port: '53', service: 'DNS', risk: 'Name lookup' },
      { port: '8080', service: 'Alt HTTP', risk: 'Dev service' },
    ],
  },
  // Backward-compatible alias (older builds used CsBlock key for Stage 5 UI)
  CsBlock: {
    type: 'firewall',
    ports: [
      { port: '22', service: 'SSH', risk: 'Admin access' },
      { port: '443', service: 'HTTPS', risk: 'Encrypted exfiltration tunnel' },
      { port: '53', service: 'DNS', risk: 'Name lookup' },
      { port: '8080', service: 'Alt HTTP', risk: 'Dev service' },
    ],
  },
};

function resetPuzzleUi(stage) {
  puzzleUi = { stage, selected: null, evidence: {}, hashSelection: null, logs: {}, port: null };
}

function renderPuzzleInteraction(puzzle, solved) {
  const host = document.getElementById('puzzleInteraction');
  const input = document.getElementById('puzzleAnswer');
  if (!host) return;
  const cfg = PUZZLE_UI[puzzle.blockKey];
  if (!cfg) {
    host.innerHTML = '';
    if (input) { input.readOnly = false; input.style.display = ''; }
    return;
  }
  if (puzzleUi.stage !== puzzle.stage) resetPuzzleUi(puzzle.stage);
  if (solved) {
    puzzleUi.selected = puzzle.answer;
    if (cfg.type === 'hash') puzzleUi.hashSelection = String(puzzle.answer).toLowerCase();
    if (cfg.type === 'firewall') puzzleUi.port = String(puzzle.answer);
  }
  const disabled = solved ? 'disabled' : '';

  if (cfg.type === 'phishing') {
    host.innerHTML = `
      <p class="pui-label">Select the attack type (or type the answer below)</p>
      <div class="pui-choice-grid">
        ${cfg.options.map(o => `
          <button type="button" class="pui-choice ${puzzleUi.selected === o.value ? 'selected' : ''}" data-action="phish-choice" data-value="${escapeHtml(o.value)}" ${disabled}>
            <span class="pui-choice-title">${escapeHtml(o.label)}</span>
            <span class="pui-choice-sub">${escapeHtml(o.sub)}</span>
          </button>`).join('')}
      </div>
      <p class="pui-label">Evidence checklist (investigation notes)</p>
      <div class="pui-checklist">
        ${cfg.checklist.map(c => `
          <label class="pui-check"><input type="checkbox" data-action="phish-evidence" data-id="${escapeHtml(c.id)}" ${puzzleUi.evidence[c.id] ? 'checked' : ''} ${disabled}> <span>${escapeHtml(c.label)}</span></label>`).join('')}
      </div>`;
    if (input) { input.readOnly = !!solved; input.style.display = ''; input.placeholder = 'Type answer or click an option above'; }
    syncPuzzleAnswerInput(puzzleUi.selected || (solved ? puzzle.answer : (input ? input.value : '')));
  } else if (cfg.type === 'caesar') {
    const letters = cfg.cipher.split('');
    const dec = letters.map(ch => {
      const code = ch.charCodeAt(0);
      if (code < 65 || code > 90) return ch;
      return String.fromCharCode(((code - 65 - cfg.shift + 26) % 26) + 65);
    }).join('');
    host.innerHTML = `
      <p class="pui-label">Caesar decoder wheel (shift -${cfg.shift})</p>
      <div class="pui-caesar">
        ${letters.map((ch, i) => `
          <div class="pui-caesar-col">
            <span class="pui-caesar-cipher">${escapeHtml(ch)}</span>
            <span class="pui-caesar-arrow">↓ -${cfg.shift}</span>
            <span class="pui-caesar-plain">${escapeHtml(dec[i])}</span>
          </div>`).join('')}
      </div>
      <div class="pui-row">
        <button type="button" class="ghost-btn pui-inline-btn" data-action="apply-caesar" ${disabled}><i class="fa-solid fa-wand-magic-sparkles"></i> Apply decoded result</button>
        <span class="pui-note">Decoded result: <b>${escapeHtml(dec)}</b></span>
      </div>`;
    if (input) { input.readOnly = false; input.style.display = ''; input.placeholder = 'Decode and enter the passphrase'; }
    if (puzzleUi.selected) syncPuzzleAnswerInput(puzzleUi.selected);
    else if (solved) syncPuzzleAnswerInput(puzzle.answer);
  } else if (cfg.type === 'hash') {
    host.innerHTML = `
      <p class="pui-label">Compare file hashes, select the authentic record, or type its prefix</p>
      <div class="pui-hash-list">
        ${cfg.files.map(f => {
          const isMatch = f.hash.toLowerCase() === String(puzzle.answer).toLowerCase();
          const selected = (puzzleUi.hashSelection || '').toLowerCase() === f.hash.toLowerCase();
          return `
          <button type="button" class="pui-hash ${selected ? 'selected' : ''} ${solved && isMatch ? 'match' : ''}" data-action="hash-select" data-hash="${escapeHtml(f.hash)}" ${disabled}>
            <span class="pui-hash-file">${escapeHtml(f.label)}</span>
            <span class="pui-hash-value">SHA-256 prefix: ${escapeHtml(f.hash.toUpperCase())}</span>
            <span class="pui-hash-status">${escapeHtml(f.status)}</span>
          </button>`;
        }).join('')}
      </div>
      <p class="pui-note">Target authentic hash prefix: <b>${escapeHtml(String(puzzle.answer).toUpperCase())}</b> (from evidence log)</p>`;
    if (input) { input.readOnly = !!solved; input.style.display = ''; input.placeholder = 'Type hash prefix or select a file above'; }
    syncPuzzleAnswerInput(puzzleUi.hashSelection ? puzzleUi.hashSelection.toUpperCase() : (solved ? puzzle.answer : (input ? input.value : '')));
  } else if (cfg.type === 'sql') {
    host.innerHTML = `
      <p class="pui-label">SQL login console (simulation) - choose or type a payload</p>
      <div class="pui-sql">
        <div class="pui-sql-line"><span class="pui-sql-k">QUERY</span><code>SELECT * FROM users WHERE user='admin' AND pass='<span id="puiSqlPass">${escapeHtml(puzzleUi.selected || '...')}</span>';</code></div>
        <div class="pui-choice-grid">
          ${cfg.options.map(o => `
            <button type="button" class="pui-choice ${puzzleUi.selected === o ? 'selected' : ''}" data-action="sql-choice" data-value="${escapeHtml(o)}" ${disabled}>
              <span class="pui-choice-title"><code>${escapeHtml(o)}</code></span>
              <span class="pui-choice-sub">${o.includes("OR '1'='1") ? 'Boolean tautology injection' : (o.includes('DROP') ? 'Destructive payload (not login bypass)' : 'Normal credential guess')}</span>
            </button>`).join('')}
        </div>
        <p class="pui-note">Pick the payload that makes the WHERE clause always true.</p>
      </div>`;
    if (input) { input.readOnly = !!solved; input.style.display = ''; input.placeholder = 'Type SQL payload or choose one above'; }
    syncPuzzleAnswerInput(puzzleUi.selected || (solved ? puzzle.answer : (input ? input.value : '')));
  } else if (cfg.type === 'firewall') {
    host.innerHTML = `
      <p class="pui-label">Firewall rule panel - select or type the port to block</p>
      <div class="pui-firewall">
        ${cfg.ports.map(p => `
          <label class="pui-port ${puzzleUi.port === p.port ? 'selected' : ''}">
            <input type="radio" name="fwPort" data-action="port-choice" data-port="${escapeHtml(p.port)}" ${puzzleUi.port === p.port ? 'checked' : ''} ${disabled}>
            <span class="pui-port-main"><b>${escapeHtml(p.port)}</b> / ${escapeHtml(p.service)}</span>
            <span class="pui-port-sub">${escapeHtml(p.risk)}</span>
          </label>`).join('')}
      </div>
      <div class="pui-row">
        <button type="button" class="ghost-btn pui-inline-btn danger" data-action="apply-port" ${disabled}><i class="fa-solid fa-shield-halved"></i> Apply block rule</button>
        <span class="pui-note">Target: rogue upload over HTTPS.</span>
      </div>`;
    if (input) { input.readOnly = !!solved; input.style.display = ''; input.placeholder = 'Type port number or select a rule above'; }
    syncPuzzleAnswerInput(puzzleUi.port || (solved ? String(puzzle.answer) : (input ? input.value : '')));
  }
}

function handlePuzzleInteractionClick(e) {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const modal = document.getElementById('puzzleModal');
  if (!modal || modal.style.display === 'none' || modal.dataset.review === 'true') return;
  const blockKey = modal.dataset.blockKey;
  const puzzle = blockKey ? puzzleForBlock(blockKey) : getCurrentPuzzle();
  if (!puzzle || gameState.solved.has(puzzle.id)) return;
  const action = el.dataset.action;

  if (action === 'phish-choice') {
    puzzleUi.selected = el.dataset.value;
    syncPuzzleAnswerInput(puzzleUi.selected);
    renderPuzzleInteraction(puzzle, false);
  } else if (action === 'apply-caesar') {
    puzzleUi.selected = 'NUTECH';
    syncPuzzleAnswerInput('NUTECH');
    renderPuzzleInteraction(puzzle, false);
  } else if (action === 'hash-select') {
    puzzleUi.hashSelection = el.dataset.hash;
    syncPuzzleAnswerInput(String(el.dataset.hash).toUpperCase());
    renderPuzzleInteraction(puzzle, false);
  } else if (action === 'sql-choice') {
    puzzleUi.selected = el.dataset.value;
    syncPuzzleAnswerInput(puzzleUi.selected);
    renderPuzzleInteraction(puzzle, false);
  } else if (action === 'apply-port') {
    if (puzzleUi.port) { syncPuzzleAnswerInput(puzzleUi.port); }
    renderPuzzleInteraction(puzzle, false);
  }
}

function handlePuzzleInteractionChange(e) {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const modal = document.getElementById('puzzleModal');
  if (!modal || modal.style.display === 'none' || modal.dataset.review === 'true') return;
  const blockKey = modal.dataset.blockKey;
  const puzzle = blockKey ? puzzleForBlock(blockKey) : getCurrentPuzzle();
  if (!puzzle || gameState.solved.has(puzzle.id)) return;
  const action = el.dataset.action;
  if (action === 'phish-evidence') {
    puzzleUi.evidence[el.dataset.id] = !!el.checked;
  } else if (action === 'port-choice') {
    puzzleUi.port = el.dataset.port;
    syncPuzzleAnswerInput(puzzleUi.port);
    renderPuzzleInteraction(puzzle, false);
  }
}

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

let _lastObjectiveText = '';
function setObjective(text) {
  const el = document.getElementById('hudObjective');
  if (el && text !== _lastObjectiveText) {
    el.textContent = text;
    _lastObjectiveText = text;
  }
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
  const dx = camera.position.x - entry.x;
  const dy = camera.position.y - 1.5;
  const dz = camera.position.z - entry.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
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
  if (mode2D) {
    el.textContent = '2D Map Mode';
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
    if (pauseBtn._lastPaused !== paused) {
      pauseBtn._lastPaused = paused;
      pauseBtn.innerHTML = paused ? '<i class="fa-solid fa-play"></i> Resume' : '<i class="fa-solid fa-pause"></i> Pause';
    }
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
      if (mode2D) {
        setObjective('Stage ' + current.stage + '/5: Click the highlighted terminal on the 2D campus map: ' + loc + '.');
      } else {
        const d = getDistanceToCurrentObjective();
        const distText = d == null ? '' : (' (' + Math.max(0, Math.round(d)) + 'm away)');
        setObjective('Stage ' + current.stage + '/5: Go to ' + loc + distText + '. When close, press E or click the glowing terminal/info block.');
      }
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
let objectiveApproach = null;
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
  ctx.font = 'bold 28px monospace';
  ctx.fillText('NUTECH SOC // STAGE ' + puzzle.stage, 28, 56);
  ctx.fillStyle = '#9fd6ff';
  ctx.font = 'bold 20px monospace';
  ctx.fillText((getPuzzleLocationName(puzzle) || 'CAMPUS TERMINAL').toUpperCase().slice(0, 34), 28, 90);
  ctx.font = '22px monospace';
  ctx.fillStyle = '#b8f5d4';
  ctx.fillText('STATUS: TERMINAL ONLINE', 28, 140);
  ctx.fillText('EVIDENCE LOG: READY', 28, 176);
  ctx.fillStyle = '#ffd38a';
  ctx.font = 'bold 26px monospace';
  ctx.fillText('> PRESS [E] TO INVESTIGATE', 28, 250);
  ctx.fillStyle = 'rgba(125,242,178,0.12)';
  ctx.fillRect(28, 272, 456, 10);
  const screenTex = new THREE.CanvasTexture(canvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.56, 1.06),
    new THREE.MeshBasicMaterial({ map: screenTex, color: new THREE.Color(1.25, 1.25, 1.25), fog: false })
  );
  screen.position.set(0, 2.15, 0.11);

  const rim = new THREE.Mesh(
    new THREE.BoxGeometry(1.92, 1.42, 0.06),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 1.45, 0.95), transparent: true, opacity: 0.42, fog: false })
  );
  rim.position.set(0, 2.15, -0.02);

  const terminalGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: softDiscTexture,
      color: 0x7df2b2,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  terminalGlow.position.set(0, 2.15, -0.1);
  terminalGlow.scale.set(3.4, 2.6, 1);

  group.add(pedestal, frame, rim, terminalGlow, screen);
  pedestal.castShadow = enableShadows;
  pedestal.receiveShadow = enableShadows;
  frame.castShadow = enableShadows;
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

  // Short glowing connector from the road-side objective marker to the exact
  // terminal the player must interact with (the terminal sits a few metres
  // inside the building entrance, past where the red route ribbon ends).
  objectiveApproach = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({
      color: 0x7df2b2, transparent: true, opacity: 0.55,
      depthWrite: false, fog: false,
    })
  );
  objectiveApproach.name = 'objectiveApproach';
  objectiveApproach.renderOrder = 2;
  objectiveApproach.visible = false;
  scene.add(objectiveApproach);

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
  terminalBeacon.userData.halo = halo; // avoid recursive getObjectByName every frame
  const termLight = new THREE.PointLight(0x7df2b2, 3.0, 26, 1.4);
  terminalBeacon.add(core, halo, termLight);
  terminalBeacon.visible = false;
  scene.add(terminalBeacon);
}

const _approachFrom = new THREE.Vector3();
const _approachTo = new THREE.Vector3();
function updateObjectiveApproach(entry, puzzle) {
  if (!objectiveApproach) return;
  const blockObj = getActivePuzzleBlockMesh();
  if (!blockObj) { objectiveApproach.visible = false; return; }
  const bounds = getBlockBounds(blockObj);
  if (bounds.isEmpty()) blockObj.getWorldPosition(_approachTo);
  else bounds.getCenter(_approachTo);
  _approachFrom.set(entry.x, 0.35, entry.z);
  _approachTo.y = 0.35;
  const dist = _approachFrom.distanceTo(_approachTo);
  if (dist < 1 || dist > 30) { objectiveApproach.visible = false; return; }
  if (objectiveApproach.geometry) objectiveApproach.geometry.dispose();
  objectiveApproach.geometry = new THREE.TubeGeometry(
    new THREE.LineCurve3(_approachFrom.clone(), _approachTo.clone()),
    1, 0.16, 6, false
  );
  objectiveApproach.visible = true;
}

function setObjectiveMarkerForPuzzle(puzzle) {
  if (!puzzle) { clearObjectiveMarker(); return; }
  const entry = getEntranceForBuilding(puzzle.id);
  if (!entry) return;
  ensureObjectiveMarker();
  updateObjectiveApproach(entry, puzzle);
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
  if (objectiveApproach) objectiveApproach.visible = false;
  if (objectiveLight) objectiveLight.visible = false;
  if (objectiveLabel) objectiveLabel.visible = false;
  if (terminalBeacon) terminalBeacon.visible = false;
  if (terminalLabel) terminalLabel.visible = false;
}
let activeMarkerStage = null;
let terminalAnchorStage = null;
const _terminalAnchor = new THREE.Vector3();
function updateObjectiveMarker() {
  if (mode2D) { update2DModeUI(); return; }
  const current = getCurrentPuzzle();
  if (!gameState.started || gameState.ended || !current) {
    clearObjectiveMarker();
    activeMarkerStage = null;
    return;
  }
  if (activeMarkerStage !== current.stage || !objectiveMarker) {
    setObjectiveMarkerForPuzzle(current);
    activeMarkerStage = current.stage;
    terminalAnchorStage = null;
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
  if (objectiveApproach && objectiveApproach.visible) {
    objectiveApproach.material.opacity = 0.4 + (Math.sin(t * 2) + 1) * 0.14;
  }
  if (objectiveLight && objectiveLight.visible) {
    objectiveLight.intensity = 2.0 + (Math.sin(t * 2) + 1) * 0.8;
  }
  if (objectiveLabel && objectiveLabel.visible) {
    objectiveLabel.position.y = 12 + Math.sin(t * 1.4) * 0.5;
  }

  // Emissive-style beacon on the active stage's terminal/info block.
  // Cache the anchor per stage to avoid scene traversal + bounds lookups every frame.
  if (terminalBeacon) {
    let anchor = terminalAnchorStage === current.stage ? _terminalAnchor : null;
    if (!anchor) {
      const blockObj = getActivePuzzleBlockMesh();
      anchor = blockObj ? _terminalAnchor : null;
      if (anchor) {
        const bounds = getBlockBounds(blockObj);
        if (bounds.isEmpty()) {
          blockObj.getWorldPosition(anchor);
          anchor.y += 2;
        } else {
          bounds.getCenter(anchor);
          anchor.y = Math.max(bounds.max.y + 1.5, anchor.y + 2);
        }
        terminalAnchorStage = current.stage;
      }
    }
    if (anchor) {
      terminalBeacon.position.copy(anchor);
      terminalBeacon.visible = true;
      const halo = terminalBeacon.userData.halo;
      if (halo) {
        halo.rotation.x = Math.PI / 2;
        halo.rotation.z += 0.02;
        const s = 1 + (Math.sin(t * 3) + 1) * 0.18;
        halo.scale.set(s, s, s);
      }
      if (!terminalLabel || terminalLabel.userData.stage !== current.stage) {
        if (terminalLabel) {
          scene.remove(terminalLabel);
          if (terminalLabel.material.map) terminalLabel.material.map.dispose();
          terminalLabel.material.dispose();
        }
        terminalLabel = makeLabelSprite('STAGE ' + current.stage + ' TERMINAL', '#ffd38a');
        terminalLabel.userData.stage = current.stage;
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
const _terminalRay = new THREE.Raycaster();
_terminalRay.camera = camera; // Required for Sprite raycasting against stage terminal labels.
const _terminalClosest = new THREE.Vector3();
const _terminalDir = new THREE.Vector3();
const _terminalTargets = [null];
function isTerminalInRange(blockObj) {
  if (!blockObj) return false;
  const box = getBlockBounds(blockObj);
  if (box.isEmpty()) return false;
  const closest = box.clampPoint(camera.position, _terminalClosest);
  const dist = camera.position.distanceTo(closest);
  if (dist > INTERACT_RANGE) return false;

  const dir = _terminalDir.copy(closest).sub(camera.position);
  const len = dir.length();
  if (len < 0.05) return true;
  dir.divideScalar(len);
  _terminalRay.set(camera.position, dir);
  _terminalRay.near = 0.1;
  _terminalRay.far = len + 2;
  _terminalTargets[0] = blockObj;
  const hit = firstVisibleHit(_terminalRay.intersectObjects(_terminalTargets, true));
  if (!hit) return false;
  // Ensure no other building/object is closer along the sight line (spatial grid query).
  const candidates = getCollisionCandidates(
    Math.min(camera.position.x, closest.x) - 2,
    Math.max(camera.position.x, closest.x) + 2,
    Math.min(camera.position.z, closest.z) - 2,
    Math.max(camera.position.z, closest.z) + 2
  );
  const occluder = firstVisibleHit(_terminalRay.intersectObjects(candidates, false));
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

// 2D fallback keeps the identical mission state: highlight the active hotspot
// and offer the same investigation prompt without any 3D rendering.
function update2DModeUI() {
  const current = gameState.started && !gameState.ended ? getCurrentPuzzle() : null;
  const prompt = document.getElementById('interactPrompt');
  document.querySelectorAll('.hotspot').forEach((hs) => {
    const target = HOTSPOT_TARGETS[hs.dataset.building];
    const id = typeof target === 'string' ? target : null;
    const puzzle = id ? puzzles.find(p => p.id === id) : null;
    hs.classList.toggle('active-mission', !!(current && puzzle && puzzle.id === current.id));
    hs.classList.toggle('solved-mission', !!(puzzle && gameState.solved.has(puzzle.id)));
  });
  if (prompt) {
    if (!current || isPuzzleModalOpen() || isTwistOverlayOpen() || isPauseMenuOpen()) {
      prompt.style.display = 'none';
      prompt.textContent = '';
    } else {
      const html = '<span class="keycap">E</span> INVESTIGATE &mdash; Stage ' + current.stage +
        ': ' + getPuzzleLocationName(current) + ' (click highlighted terminal on 2D map)';
      if (lastInteractPrompt !== html) { prompt.innerHTML = html; lastInteractPrompt = html; }
      prompt.style.display = 'block';
    }
  }
}

function updateInteractionPrompt() {
  if (mode2D) { update2DModeUI(); return; }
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
    const html = '<span class="keycap">E</span> INVESTIGATE &mdash; Stage ' + current.stage +
      ': ' + getPuzzleLocationName(current) + ' (or click terminal)';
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
  if (mode2D) { openPuzzleForBlock(current.blockKey); return true; }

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
    updateHUD(); // includes the live distance readout via updateObjectiveDistanceUI()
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
  resetPuzzleUi(null); // clear any selections/answers carried over from a previous run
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
  if (dest && first) {
    dest.innerHTML = mode2D
      ? 'Mission started. In 2D mode, click the highlighted terminal for ' + getPuzzleLocationName(first) + ' (Stage 1).'
      : 'Mission started. Follow the red line/marker to ' + getPuzzleLocationName(first) + ' (Stage 1). Press E near the glowing terminal to investigate.';
  }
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
  if (answer) { answer.value = ''; answer.disabled = true; answer.readOnly = false; answer.style.display = ''; answer.placeholder = 'Evidence read-only'; }
  const submitBtn = document.getElementById('puzzleSubmit');
  if (submitBtn) submitBtn.disabled = true;
  const hintBtn = document.getElementById('puzzleHintBtn');
  if (hintBtn) { hintBtn.disabled = true; hintBtn.innerHTML = '<i class="fa-regular fa-lightbulb"></i> Review mode'; }
  const pui = document.getElementById('puzzleInteraction');
  if (pui) pui.innerHTML = '<p class="pui-note">Review mode: evidence is read-only. Reopen the active terminal to interact.</p>';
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
  answer.readOnly = false;
  answer.style.display = '';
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

  renderPuzzleInteraction(puzzle, !!solved);

  const modal = document.getElementById('puzzleModal');
  modal.dataset.review = '';
  modal.style.display = 'flex';
  modal.dataset.blockKey = blockKey;
  gameState.paused = true; // pause timer while solving
  gameState.pauseReason = 'modal';
  clearAllMovement();
  updateHUD();
  playSfx('unlock');
  if (!solved) focusPuzzleAnswer();
}

// Keep keyboard input reliably directed to the answer field whenever a puzzle
// terminal is opened (browsers can drop a single delayed focus call).
function focusPuzzleAnswer() {
  const answer = document.getElementById('puzzleAnswer');
  const modal = document.getElementById('puzzleModal');
  if (!answer || !modal || !isPuzzleModalOpen()) return;
  if (answer.disabled || answer.readOnly || modal.dataset.review === 'true') return;
  const doFocus = () => {
    if (isPuzzleModalOpen() && !answer.disabled && !answer.readOnly) {
      answer.focus({ preventScroll: true });
    }
  };
  doFocus();
  requestAnimationFrame(doFocus);
  setTimeout(doFocus, 60);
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
  if (submitBtn) submitBtn.addEventListener('click', () => { playSfx('click'); submitPuzzleAnswer(); });
  if (hintBtn) hintBtn.addEventListener('click', () => { playSfx('click'); showPuzzleHint(); });
  if (answer) answer.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitPuzzleAnswer(); });
  const puiHost = document.getElementById('puzzleInteraction');
  if (puiHost) {
    puiHost.addEventListener('click', handlePuzzleInteractionClick);
    puiHost.addEventListener('change', handlePuzzleInteractionChange);
  }
  if (modal) {
    modal.addEventListener('click', (e) => { if (e.target.id === 'puzzleModal') closePuzzleModal(); });
    // Clicking plain text inside the terminal keeps keyboard focus on the answer box.
    modal.addEventListener('pointerdown', (e) => {
      if (!isPuzzleModalOpen() || modal.dataset.review === 'true') return;
      if (isTypingTarget(e.target) || e.target.closest('button, label, a, select')) return;
      focusPuzzleAnswer();
    });
  }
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
    let redirectedToAnswer = false;
    // If the player starts typing while focus is elsewhere in the puzzle modal,
    // redirect it into the answer field so codes can always be entered.
    if (isPuzzleModalOpen() && !isTypingTarget(e.target) &&
        !e.ctrlKey && !e.metaKey && !e.altKey &&
        !(e.target instanceof HTMLButtonElement)) {
      const answer = document.getElementById('puzzleAnswer');
      if (answer && !answer.disabled && !answer.readOnly &&
          (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Enter')) {
        focusPuzzleAnswer();
        redirectedToAnswer = true;
      }
    }
    // Prevent player movement when paused or evidence review is open
    if (isGameplayPaused() && !isTypingTarget(e.target) && !redirectedToAnswer) {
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
  if (mode2D || gameState.paused || isPuzzleModalOpen() || isTwistOverlayOpen() || isPauseMenuOpen()) return;
  if (currentDestination && destinationCoords[currentDestination]) {
    clearAllMovement();
    Object.keys(keys).forEach((k) => { keys[k] = false; });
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
  const n = nodes.length;
  const openSet = [startIdx];
  const inOpen = new Uint8Array(n);
  const closed = new Uint8Array(n);
  const cameFrom = new Int32Array(n).fill(-1);
  const gScore = new Float64Array(n).fill(Infinity);
  const fScore = new Float64Array(n).fill(Infinity);

  inOpen[startIdx] = 1;
  gScore[startIdx] = 0;
  fScore[startIdx] = nodes[startIdx].pos.distanceTo(nodes[endIdx].pos);

  while (openSet.length > 0) {
    // Linear min scan avoids a reduce closure + splice per iteration.
    let bestPos = 0;
    let bestScore = fScore[openSet[0]];
    for (let i = 1; i < openSet.length; i++) {
      const s = fScore[openSet[i]];
      if (s < bestScore) { bestScore = s; bestPos = i; }
    }
    let current = openSet[bestPos];
    openSet[bestPos] = openSet[openSet.length - 1];
    openSet.pop();
    inOpen[current] = 0;
    closed[current] = 1;

    if (current === endIdx) {
      const path = [current];
      while (cameFrom[current] !== -1) {
        current = cameFrom[current];
        path.push(current);
      }
      return path.reverse();
    }

    const neighbors = nodes[current].neighbors;
    for (let i = 0; i < neighbors.length; i++) {
      const neighbor = neighbors[i];
      if (closed[neighbor]) continue;
      const tentative = gScore[current] + nodes[current].pos.distanceTo(nodes[neighbor].pos);
      if (tentative < gScore[neighbor]) {
        cameFrom[neighbor] = current;
        gScore[neighbor] = tentative;
        fScore[neighbor] = tentative + nodes[neighbor].pos.distanceTo(nodes[endIdx].pos);
        if (!inOpen[neighbor]) {
          inOpen[neighbor] = 1;
          openSet.push(neighbor);
        }
      }
    }
  }
  // No path found
  console.log("path not found");
  return [];
}

// Animated cyber-forensic route guide: a glowing ribbon with flowing energy
// pulses, a soft outer aura and evenly spaced directional chevrons. Materials
// and the chevron instance buffer are shared so redraws create no GPU churn.
let pathLine = null;
let pathGlow = null;
let pathChevrons = null;
const MAX_PATH_CHEVRONS = 64;
const _chevronDummy = new THREE.Object3D();
const _chevronQuat = new THREE.Quaternion();
const _chevronForward = new THREE.Vector3(0, 0, 1);
let lastPathCameraPos = new THREE.Vector3(Infinity, Infinity, Infinity);

const pathCoreMat = new THREE.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
    uRepeat: { value: 12 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform float uRepeat;
    varying vec2 vUv;
    void main() {
      float flow = fract(vUv.x * uRepeat - uTime * 0.7);
      float pulse = smoothstep(0.0, 0.08, flow) * (1.0 - smoothstep(0.12, 0.42, flow));
      float base = 0.5 + 0.12 * sin(vUv.x * uRepeat * 6.2831 - uTime * 3.0);
      vec3 warm = vec3(1.0, 0.28, 0.38);
      vec3 bright = vec3(1.0, 0.88, 0.62);
      vec3 col = mix(warm, bright, pulse);
      float alpha = (base + pulse * 0.5) * (0.82 + 0.18 * sin(vUv.y * 6.2831));
      gl_FragColor = vec4(col * (0.9 + pulse * 0.9), clamp(alpha, 0.0, 1.0));
    }
  `,
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
  fog: false,
});

const pathAuraMat = new THREE.MeshBasicMaterial({
  color: 0xff4757,
  transparent: true,
  opacity: 0.1,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  fog: false,
});

const pathChevronMat = new THREE.MeshBasicMaterial({
  color: 0xffd89a,
  transparent: true,
  opacity: 0.8,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
  fog: false,
});

function makePathChevronGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 1.0);
  shape.lineTo(1.05, -0.25);
  shape.lineTo(0.62, -0.25);
  shape.lineTo(0, 0.4);
  shape.lineTo(-0.62, -0.25);
  shape.lineTo(-1.05, -0.25);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(Math.PI / 2); // Point the chevron along +Z so lookAt/quaternion aligns it to the route.
  return geo;
}

const pathChevronGeo = makePathChevronGeometry();

function clearPath() {
  if (pathLine) {
    scene.remove(pathLine);
    pathLine.geometry.dispose();
    pathLine = null;
  }
  if (pathGlow) {
    scene.remove(pathGlow);
    pathGlow.geometry.dispose();
    pathGlow = null;
  }
  if (pathChevrons) pathChevrons.visible = false;
  lastPathCameraPos.set(Infinity, Infinity, Infinity);
}

function findNearestNode(position) {
  let minDistSq = Infinity;
  let nearest = 0;
  const px = position.x, pz = position.z;
  for (let i = 0; i < roadNodes.length; i++) {
    const p = roadNodes[i].pos;
    const dx = p.x - px, dz = p.z - pz;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDistSq) {
      minDistSq = distSq;
      nearest = i;
    }
  }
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
      // Follow the road/ground surface so paws and contact shadow stay grounded.
      // Resample at 10 Hz instead of raycasting every single frame.
      if (now - (r.lastGroundTick || 0) > 100) {
        r.lastGroundTick = now;
        r.groundY = sampleRoadSurfaceY(catRoot.position.x, catRoot.position.z, -1.7, catRoot.position);
      }
      if (r.groundY !== undefined) {
        catRoot.position.y += (r.groundY - catRoot.position.y) * Math.min(1, dt * 5);
      }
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
  if (mode2D) return;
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

  // Smooth glowing route ribbon with flowing pulses + a soft additive aura.
  const curve = new THREE.CatmullRomCurve3(pathPoints, false, "catmullrom", 0.15);
  const curveLength = Math.max(1, curve.getLength());
  const tubularSegments = Math.max(32, Math.min(400, Math.round(curveLength * 1.2)));
  pathCoreMat.uniforms.uRepeat.value = Math.max(5, curveLength / 9);

  const coreGeo = new THREE.TubeGeometry(curve, tubularSegments, 0.2, 8, false);
  pathLine = new THREE.Mesh(coreGeo, pathCoreMat);
  pathLine.renderOrder = 2;
  scene.add(pathLine);

  const auraGeo = new THREE.TubeGeometry(curve, tubularSegments, 0.55, 8, false);
  pathGlow = new THREE.Mesh(auraGeo, pathAuraMat);
  pathGlow.renderOrder = 1;
  scene.add(pathGlow);

  // Evenly spaced glowing chevrons follow the curve's tangent for clear direction.
  const chevronCount = Math.min(MAX_PATH_CHEVRONS, Math.max(1, Math.floor(curveLength / 9)));
  if (!pathChevrons) {
    pathChevrons = new THREE.InstancedMesh(pathChevronGeo, pathChevronMat, MAX_PATH_CHEVRONS);
    pathChevrons.frustumCulled = false;
    pathChevrons.renderOrder = 3;
    scene.add(pathChevrons);
  }
  pathChevrons.count = chevronCount;
  for (let i = 0; i < chevronCount; i++) {
    const t = (i + 0.5) / chevronCount;
    const pos = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    _chevronQuat.setFromUnitVectors(_chevronForward, tan);
    _chevronDummy.position.set(pos.x, 0.48, pos.z);
    _chevronDummy.quaternion.copy(_chevronQuat);
    _chevronDummy.scale.set(1.0, 1, 1.25);
    _chevronDummy.updateMatrix();
    pathChevrons.setMatrixAt(i, _chevronDummy.matrix);
  }
  pathChevrons.instanceMatrix.needsUpdate = true;
  pathChevrons.visible = true;
}

document.getElementById("feedbackBtn").addEventListener("click", () => {
  window.open("https://forms.gle/LuDZELiSFmm4wQXNA", "_blank");
});

//deleting this

let mapHotspotsBound = false;
function showMap() {
  if (mapHotspotsBound) return;
  mapHotspotsBound = true;
  document.querySelectorAll(".hotspot").forEach((hotspot) => {
    hotspot.addEventListener("click", (e) => {
      const buildingName = e.target.dataset.building;
      showBuildingInfo(buildingName);
    });
  });
}

function showBuildingInfo(buildingName) {
  // In 2D fallback mode the map hotspots are the mission terminals.
  if (mode2D) {
    const target = HOTSPOT_TARGETS[buildingName];
    const id = typeof target === 'string' ? target : null;
    const puzzle = id ? puzzles.find(p => p.id === id) : null;
    if (puzzle && gameState.started && !gameState.ended) {
      const current = getCurrentPuzzle();
      if (puzzle.id === current?.id || gameState.solved.has(puzzle.id)) {
        openPuzzleForBlock(puzzle.blockKey);
        return;
      }
      showAlert('Locked. Current objective: ' + (current ? getPuzzleLocationName(current) : 'mission complete'), 'warning', 3000);
      playSfx('wrong');
      return;
    }
    if (puzzle && !gameState.started) {
      showAlert('Read the briefing and press START MISSION to begin.', 'info', 3500);
      return;
    }
  }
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
      name: "Department of Computer Science, Informatics and Cybersecurity",
      description:
        "After-hours SOC terminal for the Department of Computer Science, Informatics and Cybersecurity. Stage 5 forensic terminal location.",
    },
    // Add your building info
  };

  const building = buildingData[buildingName];
  if (!building || !infoPanel) return;
  infoPanel.innerHTML = `
    <h4>${building.name}</h4>
    <p>${building.description}</p>
  `;
}
showMap();

// Function to handle model loading errors (delegates to the shared fallback UI)
function handleModelLoadError() {
  showFallbackError("The 3D campus could not be loaded. You can still play the full mission on the 2D campus map.");
}

document.getElementById("showBackupMap").addEventListener("click", () => {
  enter2DMode();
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

const _destinationEntries = Object.entries(destinationCoords);
const _locationNames = {};
locations.forEach((l) => { _locationNames[l.id] = l.name; });

function getCurrentBuilding() {
  const px = camera.position.x, pz = camera.position.z;
  let bestId = null, bestDistSq = Infinity;
  for (let i = 0; i < _destinationEntries.length; i++) {
    const [id, c] = _destinationEntries[i];
    const dx = px - c.x, dz = pz - c.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) { bestDistSq = dSq; bestId = id; }
  }
  const gx = px - 118, gz = pz - 205;
  const gateDistSq = gx * gx + gz * gz;
  if (gateDistSq < 30 * 30 && gateDistSq < bestDistSq) {
    return { id: "main-gate", name: "Main Gate", dist: Math.sqrt(gateDistSq) };
  }
  return { id: bestId, name: _locationNames[bestId] || bestId, dist: Math.sqrt(bestDistSq) };
}

function formatLocationLabel(cur) {
  if (cur.dist <= 26) return "At " + cur.name;
  if (cur.dist <= 55) return "Near " + cur.name + " (" + Math.round(cur.dist) + "m)";
  return "Nearest: " + cur.name + " (" + Math.round(cur.dist) + "m)";
}

// Static map layers (grid, roads, gate, north marker) are drawn once per canvas
// and blitted each tick; only dynamic player/cat/objective elements are redrawn.
const _staticMapLayers = new WeakMap();
function getStaticMapLayer(canvas, detailed, transform) {
  const cached = _staticMapLayers.get(canvas);
  if (cached && cached.detailed === detailed) return cached.layer;
  const { P } = transform;
  const layer = document.createElement("canvas");
  layer.width = canvas.width;
  layer.height = canvas.height;
  const ctx = layer.getContext("2d");
  const w = layer.width, h = layer.height;

  ctx.fillStyle = "#0b1423";
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(125,242,178,0.06)";
  ctx.lineWidth = 1;
  const gridStep = detailed ? 50 : 36;
  ctx.beginPath();
  for (let gx = 0; gx < w; gx += gridStep) { ctx.moveTo(gx, 0); ctx.lineTo(gx, h); }
  for (let gy = 0; gy < h; gy += gridStep) { ctx.moveTo(0, gy); ctx.lineTo(w, gy); }
  ctx.stroke();

  ctx.strokeStyle = "#2b3d55";
  ctx.lineWidth = detailed ? 5 : 2.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < roadNodes.length; i++) {
    const node = roadNodes[i];
    const a = P(node.pos.x, node.pos.z);
    for (let k = 0; k < node.neighbors.length; k++) {
      const ni = node.neighbors[k];
      if (ni <= i) continue;
      const b = P(roadNodes[ni].pos.x, roadNodes[ni].pos.z);
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    }
  }
  ctx.stroke();

  const gate = P(118, 205);
  ctx.fillStyle = "#5fa8ff";
  ctx.fillRect(gate.x - (detailed ? 7 : 3), gate.y - (detailed ? 7 : 3), detailed ? 14 : 6, detailed ? 14 : 6);
  if (detailed) {
    ctx.fillStyle = "#b8d8ff";
    ctx.font = "bold 11px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("MAIN GATE", gate.x, gate.y + 20);
  }
  ctx.fillStyle = "#7df2b2";
  ctx.font = "bold 12px monospace";
  ctx.textAlign = "center";
  ctx.fillText("N", detailed ? 20 : 12, detailed ? 24 : 16);

  _staticMapLayers.set(canvas, { detailed, layer });
  return layer;
}

function drawCampusMap(canvas, detailed = false, hereOverride = null) {
  const ctx = canvas.getContext("2d");
  const transform = getMapTransform(canvas.width, canvas.height);
  const { P } = transform;
  ctx.drawImage(getStaticMapLayer(canvas, detailed, transform), 0, 0);

  const here = hereOverride || getCurrentBuilding();
  const objective = typeof getCurrentPuzzle === "function" ? getCurrentPuzzle() : null;

  // Building footprints.
  for (let i = 0; i < _destinationEntries.length; i++) {
    const [id, c] = _destinationEntries[i];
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
    if (isObjective && gameState.started && !gameState.ended) {
      ctx.fillStyle = "#ff6b6b";
      ctx.font = "bold " + (detailed ? 11 : 9) + "px monospace";
      ctx.textAlign = "center";
      ctx.fillText("S" + objective.stage, p.x, p.y - r - 5);
    }
    if (detailed) {
      ctx.fillStyle = isHere ? "#b8f5d4" : "#b8c9dc";
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      const name = _locationNames[id] || id;
      ctx.fillText(name.length > 22 ? name.slice(0, 20) + "…" : name, p.x, p.y + r + 13);
    }
  }

  // Dashed bearing from the player to the active objective entrance.
  if (objective && gameState.started && !gameState.ended && typeof getEntranceForBuilding === "function") {
    const entry = getEntranceForBuilding(objective.id);
    if (entry) {
      const op = P(entry.x, entry.z);
      const player = P(camera.position.x, camera.position.z);
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = "rgba(255, 107, 107, 0.75)";
      ctx.lineWidth = detailed ? 2 : 1.5;
      ctx.beginPath(); ctx.moveTo(player.x, player.y); ctx.lineTo(op.x, op.y); ctx.stroke();
      ctx.restore();
    }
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
}

function updateMinimap(now) {
  if (now - _lastMinimapTick < 160) return;
  _lastMinimapTick = now;
  const canvas = document.getElementById("minimapCanvas");
  if (!canvas) return;
  const here = getCurrentBuilding();
  drawCampusMap(canvas, false, here);
  const label = formatLocationLabel(here);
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




