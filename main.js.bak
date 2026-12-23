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
  antialias: true,
  canvas: document.getElementById("webgl"),
});
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

// Raycaster for collision detection
const raycaster = new THREE.Raycaster();
const collisionObjects = []; // this array stores objects to check for collision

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
const loader = new GLTFLoader(LM);

//problem with draco loader is it requires internet connectivity sometimes
const dloader = new DRACOLoader();
dloader.setDecoderPath(
  "https://www.gstatic.com/draco/versioned/decoders/1.5.7/"
);
dloader.setDecoderConfig({ type: "js" });
loader.setDRACOLoader(dloader);

let buildings = [];
let planeTrees = [];
let infoBlocks = [];
let hidePlaceholder = [];

let fb1Model;
loader.load(
  "https://pub-b31e982753184189b0f63c0ce212b73f.r2.dev/glt/land2.gltf",
  (gltf) => {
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
        collisionObjects.push(child);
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

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const boxMat = new THREE.MeshBasicMaterial({ color: 0x00aeff });
const bxMesh = new THREE.Mesh(boxGeo, boxMat);

bxMesh.position.set(-111.98368296678544, 1.5, -129.63845771195528);
scene.add(bxMesh);

let fb1Inner;
const loader2 = new GLTFLoader();
const dloader2 = new DRACOLoader();
dloader2.setDecoderPath(
  "https://www.gstatic.com/draco/versioned/decoders/1.5.7/"
);
dloader2.setDecoderConfig({ type: "js" });
loader2.setDRACOLoader(dloader2);

loader2.load(
  "https://pub-b31e982753184189b0f63c0ce212b73f.r2.dev/glt/innerFb1.gltf",
  (gltf) => {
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

const loader3 = new GLTFLoader();
const dloader3 = new DRACOLoader();
dloader3.setDecoderPath(
  "https://www.gstatic.com/draco/versioned/decoders/1.5.7/"
);
dloader3.setDecoderConfig({ type: "js" });
loader3.setDRACOLoader(dloader3);

let model1;
loader3.load(
  "https://pub-b31e982753184189b0f63c0ce212b73f.r2.dev/glt/backBuildings.gltf",
  (gltf) => {
    model1 = gltf.scene;
    model1.visible = false;
    // Lab1;
    // Lab2;
    // Fsnlt;
    // Office;

    model1.traverse((child) => {
      if (child.isMesh) {
        collisionObjects.push(child);
      }
    });

    scene.add(model1);
  },
  undefined,
  (error) => {
    console.error(error);
  }
);

const loader4 = new GLTFLoader();
const dloader4 = new DRACOLoader();
dloader4.setDecoderPath(
  "https://www.gstatic.com/draco/versioned/decoders/1.5.7/"
);
dloader4.setDecoderConfig({ type: "js" });
loader4.setDRACOLoader(dloader4);

let model2;
loader4.load(
  "https://pub-b31e982753184189b0f63c0ce212b73f.r2.dev/glt/backBuildingsOPTI.gltf",
  (gltf) => {
    model2 = gltf.scene;

    // Lab1OPTI;
    // Lab2OPTI;
    // FsnltOPTI;
    // OfficeOPTI;

    model2.traverse((child) => {
      if (child.isMesh) {
        collisionObjects.push(child);
      }
    });

    scene.add(model2);
  },
  undefined,
  (error) => {
    console.error(error);
  }
);

const loader5 = new GLTFLoader();
const dloader5 = new DRACOLoader();
dloader5.setDecoderPath(
  "https://www.gstatic.com/draco/versioned/decoders/1.5.7/"
);
dloader5.setDecoderConfig({ type: "js" });
loader5.setDRACOLoader(dloader5);

let model5;
loader5.load(
  "https://pub-b31e982753184189b0f63c0ce212b73f.r2.dev/glt/secLoad.gltf",
  (gltf) => {
    model5 = gltf.scene;
    //library
    //fountainB
    //sugBuilds

    model5.traverse((child) => {
      if (child.isMesh) {
        collisionObjects.push(child);
      }
    });

    scene.add(model5);
  },
  undefined,
  (error) => {
    console.error(error);
  }
);

const loader6 = new GLTFLoader();
const dloader6 = new DRACOLoader();
dloader6.setDecoderPath(
  "https://www.gstatic.com/draco/versioned/decoders/1.5.7/"
);
dloader6.setDecoderConfig({ type: "js" });
loader6.setDRACOLoader(dloader6);
let model6;
loader6.load(
  "https://pub-b31e982753184189b0f63c0ce212b73f.r2.dev/glt/thirdLoad.gltf",
  (gltf) => {
    model6 = gltf.scene;
    //BruceP
    //law
    //fb1

    model6.traverse((child) => {
      if (child.isMesh) {
        collisionObjects.push(child);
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

const loader7 = new GLTFLoader();
const dloader7 = new DRACOLoader();
dloader7.setDecoderPath(
  "https://www.gstatic.com/draco/versioned/decoders/1.5.7/"
);
dloader7.setDecoderConfig({ type: "js" });
loader7.setDRACOLoader(dloader7);
let model7;
loader7.load(
  "https://pub-b31e982753184189b0f63c0ce212b73f.r2.dev/glt/fouthLoad.gltf",
  (gltf) => {
    model7 = gltf.scene;
    //fb3,fb2,lta,ltb,Sports

    model7.traverse((child) => {
      if (child.isMesh) {
        collisionObjects.push(child);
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

const loader8 = new GLTFLoader();
const dloader8 = new DRACOLoader();
dloader8.setDecoderPath(
  "https://www.gstatic.com/draco/versioned/decoders/1.5.7/"
);
dloader8.setDecoderConfig({ type: "js" });
loader8.setDRACOLoader(dloader8);
let model8;
loader8.load(
  "https://pub-b31e982753184189b0f63c0ce212b73f.r2.dev/glt/fifthLoad.gltf",
  (gltf) => {
    model8 = gltf.scene;
    //extras

    model8.traverse((child) => {
      if (child.isMesh) {
        collisionObjects.push(child);
      }
    });

    scene.add(model8);
  },
  undefined,
  (error) => {
    console.error(error);
  }
);
//for my LOD i cameup with this to improve performance a bit object
// change based of distance from the camera
function myLOD(threshold, highModel, lowModel) {
  // Set up LOD parameters after model is loaded

  const center = new THREE.Vector3();
  const box = new THREE.Box3().setFromObject(highModel);
  box.getCenter(center);

  if (highModel && lowModel && center) {
    const distance = camera.position.distanceTo(center);

    // Only update visibility when crossing the threshold
    if (distance < threshold && highModel.visible === false) {
      highModel.visible = true;
      lowModel.visible = false;
      console.log("Switching to detailed model");
    } else if (distance >= threshold && lowModel.visible === false) {
      highModel.visible = false;
      lowModel.visible = true;
      console.log("Switching to optimized model");
    }
  }
}

// Add basic light
const light = new THREE.DirectionalLight(0xadd8e6, 1.3);
light.position.set(5, 20, 10);
scene.add(light);

// Add ambient light
const dayAmbientLight = new THREE.AmbientLight(0xffffff, 0.5);
scene.add(dayAmbientLight);

// Add audio listener
const listener = new THREE.AudioListener();
camera.add(listener);

// Add background music
const audioLoader = new THREE.AudioLoader();
const backgroundMusic = new THREE.Audio(listener);
const walkSound = new THREE.Audio(listener);

audioLoader.load("D-soundz/backGround2.mp3", (buffer) => {
  backgroundMusic.setBuffer(buffer);
  backgroundMusic.setLoop(true);
  backgroundMusic.setVolume(0.2);
  console.log("sound playing");
});

audioLoader.load("/D-soundz/walk.wav", function (buffer) {
  walkSound.setBuffer(buffer);
  walkSound.setLoop(true);
  walkSound.setVolume(0.1);
});

let walking = false;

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
    topColor: { value: new THREE.Color(0x0077ff) },
    bottomColor: { value: new THREE.Color(0xffffff) },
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
  isMouseDown = true;
  previousMousePosition = { x: event.clientX, y: event.clientY };

  clickCup(event);
};

const onMouseMove = (event) => {
  if (!isMouseDown) return;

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
  if (!isTouching) return;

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
  keys[event.code] = true;
  walking = true;
};

const onKeyUp = (event) => {
  keys[event.code] = false;
  walking = false;
};

// Check for collisions and move the camera accordingly
const checkCollisions = (direction) => {
  raycaster.set(camera.position, direction);
  const intersects = raycaster.intersectObjects(collisionObjects, true);

  if (intersects.length > 0 && intersects[0].distance < movementSpeed) {
    return true;
  }
  return false;
};

// Raycaster for detecting clicks
function clickCup(event) {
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

// Update movement based on keyboard inputs
const updateMovement = () => {
  const tempDirection = new THREE.Vector3();

  // Store current position as target before calculating new position
  targetPosition.copy(camera.position);

  if (keys["ArrowUp"] || keys["KeyW"] || moveForward) {
    tempDirection
      .set(0, 0, -1)
      .applyMatrix4(new THREE.Matrix4().makeRotationY(camera.rotation.y));
    if (!checkCollisions(tempDirection)) {
      targetPosition.add(tempDirection.multiplyScalar(movementSpeed));
    }
  }
  if (keys["ArrowDown"] || keys["KeyS"] || moveBackward) {
    tempDirection
      .set(0, 0, 1)
      .applyMatrix4(new THREE.Matrix4().makeRotationY(camera.rotation.y));
    if (!checkCollisions(tempDirection)) {
      targetPosition.add(tempDirection.multiplyScalar(movementSpeed));
    }
  }
  if (keys["ArrowLeft"] || keys["KeyA"]) {
    tempDirection
      .set(-1, 0, 0)
      .applyMatrix4(new THREE.Matrix4().makeRotationY(camera.rotation.y));
    if (!checkCollisions(tempDirection)) {
      targetPosition.add(tempDirection.multiplyScalar(movementSpeed));
    }
  }
  if (keys["ArrowRight"] || keys["KeyD"]) {
    tempDirection
      .set(1, 0, 0)
      .applyMatrix4(new THREE.Matrix4().makeRotationY(camera.rotation.y));
    if (!checkCollisions(tempDirection)) {
      targetPosition.add(tempDirection.multiplyScalar(movementSpeed));
    }
  }

  // Smoothly move camera towards target position
  camera.position.lerp(targetPosition, lerpFactor);
};

// Add event listeners for keyboard
document.addEventListener("keydown", onKeyDown, false);
document.addEventListener("keyup", onKeyUp, false);

// Distance threshold for destination reaching
const DESTINATION_THRESHOLD = 10;

function hasReachedDestination() {
  if (!currentDestination || !destinationCoords[currentDestination])
    return false;
  const coords = destinationCoords[currentDestination];
  const destination = new THREE.Vector3(coords.x, 1.5, coords.z);
  return camera.position.distanceTo(destination) < DESTINATION_THRESHOLD;
}

// Animation loop
const animate = () => {
  requestAnimationFrame(animate);
  if (model1 && model2) {
    myLOD(250, model1, model2);
  }

  if (fb1Model && fb1Inner) {
    myLOD(150, fb1Inner, bxMesh);
  }

  // console.log(camera.rotation);
  if (tree) {
    tree.quaternion.copy(camera.quaternion);
  }
  // console.log(camera.position);
  if (tree) {
    planeTrees.forEach((tree) => {
      tree.quaternion.copy(camera.quaternion);
    });

    // Check if we've reached the destination
    if (hasReachedDestination()) {
      // Remove the path and arrows
      if (pathLine) {
        scene.remove(pathLine);
        pathLine.geometry.dispose();
        pathLine.material.dispose();
        pathLine = null;
      }
      pathArrows.forEach((arrow) => {
        scene.remove(arrow);
      });
      pathArrows = [];
      document.getElementById("teleportBtn").style.display = "none";
      document.getElementById("hideArrow").style.display = "none";
      document.getElementById("destination").innerHTML =
        "Successfully arrived at " + locationName;

      t6.fromTo("#guideLine", { opacity: 1 }, { opacity: 0 });

      // Reset the current destination
      currentDestination = null;
    } else if (currentDestination) {
      // Only draw the path if we haven't reached the destination yet
      drawPathToDestination(currentDestination);
    }
    if (walking) {
      if (!walkSound.isPlaying) {
        walkSound.play();
      }
    } else {
      if (walkSound.isPlaying) {
        walkSound.pause();
      }
    }
    updateMovement();
    renderer.render(scene, camera);
  }
};

animate();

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

document.getElementById("openInfobox").addEventListener("click", () => {
  let bar = document.getElementById("sideBar");
  bar.style.display = "block";
});
document.getElementById("hide").addEventListener("click", () => {
  let bar = document.getElementById("sideBar");
  bar.style.display = "none";
});

// Hide sidebar when clicking outside
document.getElementById("webgl").addEventListener("click", () => {
  let bar = document.getElementById("sideBar");
  bar.style.display = "none";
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
      <li>↑ Forward movement</li>
      <li>↓ Backward movement</li>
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
    <p>Manage the ambient sound experience:</p>
    <ul style="margin-top: 8px; padding-left: 20px;">
      <li>Toggle background music</li>
      <li>Control environmental audio</li>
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
    <p>Access the interactive campus map:</p>
    <ul style="margin-top: 8px; padding-left: 20px;">
      <li>View complete west campus layout</li>
      <li>Locate buildings and facilities</li>
      <li>Get more info about specific locations</li>
    </ul>
  </div>`,
  attachTo: { element: "#smallMap", on: "top" },
  buttons: [
    { text: "Next", action: tour.next, classes: "shepherd-button-primary" },
  ],
});

tour.addStep({
  id: "optionsMenu",
  text: `<div style="text-align: left; padding-bottom: 40px;">
    <h3 style="margin-bottom: 8px; color: #4CAF50;">Additional Options</h3>
    <p>Access additional features and settings:</p>
    <ul style="margin-top: 8px; padding-left: 20px;">
      <li>View list of campus facilities</li>
      <li>Access help resources</li>
      <li>Give feedback on your tour experience</li>
    </ul>
  </div>`,
  attachTo: { element: "#openInfobox", on: "bottom" },
  buttons: [
    {
      text: "Begin Tour",
      action: tour.complete,
      classes: "shepherd-button-primary",
    },
  ],
});

let cam = 0;
const startGame = () => {
  document.getElementById("winScreen").style.display = "none";
  if (cam < 1) {
    camera.position.set(129.51935367399008, 1.5, 215.2423418651085);
    camera.rotateY(0.966);
  }
  backgroundMusic.play();
  cam = cam + 2;
  //should prvrnt miss orientation on start if start clciked multiple times

  //to mute sound
  const mute = document.querySelector("#mute");
  document.querySelector("#mute").addEventListener("click", () => {
    backgroundMusic.pause();
    mute.style.display = "none";
    unMute.style.display = "block";
  });
  tour.start();

  //to unmute
  const unMute = document.querySelector("#unMute");
  document.querySelector("#unMute").addEventListener("click", () => {
    backgroundMusic.play();
    unMute.style.display = "none";
    mute.style.display = "block";
  });
};

document.querySelector("#close").addEventListener("click", () => {
  document.querySelector(".page").style.display = "none";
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
function handleBuildingClick(buildingId) {
  t2.fromTo("#guideLine", { opacity: 0 }, { opacity: 1 });

  // Show only the selected building's arrow
  const arrowNumber = parseInt(buildingId.replace("build", ""));
  // arrows[arrowNumber - 1].visible = true;

  // Set current destination for teleport functionality
  currentDestination = buildingId;
  document.getElementById("teleportBtn").style.display = "block";
  // document.getElementById("hideArrow").style.display = "block";

  // Set locationName based on buildingId
  const location = locations.find((loc) => loc.id === buildingId);
  if (location) {
    locationName = location.name;
  }
}

// Add event listeners for all buildings
locations.forEach((location) => {
  document.getElementById(location.id).addEventListener("click", () => {
    handleBuildingClick(location.id);
    document.getElementById("destination").innerHTML =
      "Follow the red line to " + location.name;
  });
});

// For the hide arrow button
document.getElementById("hideArrow").addEventListener("click", () => {
  document.getElementById("hideArrow").style.display = "none";

  t2.fromTo("#guideLine", { opacity: 1 }, { opacity: 0 });
  const arrows = [
    arr1,
    arr2,
    arr3,
    arr4,
    arr5,
    arr6,
    arr7,
    arr8,
    arr9,
    arr10,
    arr11,
    arr12,
    arr13,
    arr14,
  ];
  arrows.forEach((arrow) => (arrow.visible = false));
});

document.querySelectorAll(".faculty-select").forEach((select) => {
  select.addEventListener("change", (e) => {
    const buildingId = e.target.value;
    if (buildingId) {
      // Trigger the same action as clicking the original building item
      document.getElementById(buildingId).click();
      // Reset the select
      e.target.value = "";
    }
  });
});
const destinationCoords = {
  build1: { x: -12.868520314978962, y: 15, z: 77.55245680362862, rotation: 0 }, // Added height for jump animation
  build2: { x: 47.192234231659384, y: 15, z: 70.40406525863308, rotation: 180 },
  build3: { x: -47.17031503375442, y: 15, z: -63.8748550838866, rotation: 0 },
  build4: { x: 150.35568227034673, y: 15, z: -264.2443476394264, rotation: 45 },
  build5: {
    x: 228.1825306514591,
    y: 15,
    z: -166.98867224111018,
    rotation: -90,
  },
  build6: { x: 231.344275521457, y: 15, z: -201.95784966033233, rotation: 0 },
  build7: { x: 278.1415942196171, y: 15, z: -237.99686966175256, rotation: 0 },
  build8: { x: 52.93147999999998, y: 15, z: -24.04754300000007, rotation: 0 },
  build9: {
    x: 115.25785612342554,
    y: 15,
    z: -18.447510527181613,
    rotation: -90,
  },
  build10: {
    x: 220.89502624844852,
    y: 15,
    z: -306.4280208848895,
    rotation: 180,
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

let currentDestination = null;

// Add teleport function
function teleportToDestination() {
  if (currentDestination && destinationCoords[currentDestination]) {
    const coords = destinationCoords[currentDestination];

    // Create a GSAP timeline for the teleport animation
    const teleportTimeline = gsap.timeline();

    // First jump up
    teleportTimeline.to(camera.position, {
      y: coords.y,
      duration: 0.5,
      ease: "power2.out",
    });

    // Then move to destination
    teleportTimeline.to(
      camera.position,
      {
        x: coords.x,
        z: coords.z,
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
        // Hide the teleport button and arrows after landing
        document.getElementById("teleportBtn").style.display = "none";
        document.getElementById("hideArrow").style.display = "none";
        buildings.forEach((arrow) => (arrow.visible = false));
        currentDestination = null;
        t2.fromTo("#guideLine", { opacity: 1 }, { opacity: 0 });
      },
    });

    // Rotate camera smoothly
    gsap.to(camera.rotation, {
      y: coords.rotation,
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
      resultItem.textContent = location.name;
      resultItem.addEventListener("click", () => {
        document.getElementById(location.id).click(); // this click() triggers the already given eventlistner of the selected item
        searchResults.style.display = "none";
        searchInput.value = "";
        currentDestination = location.id;
        document.getElementById("teleportBtn").style.display = "block";
        document.getElementById("destination").innerHTML =
          "Follow the red line to " + location.name;
        locationName = location.name;
        // document.getElementById("hideArrow").style.display = "block";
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

document.getElementById("Minimap").addEventListener("click", () => {
  let map1 = document.getElementById("Mainmap");
  map1.style.display = "block";
});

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
  const info = blockInfo[blockName];
  if (!info) return;

  // Remove existing info box if present
  const existingBox = document.getElementById("buildingInfoBox");
  if (existingBox) {
    existingBox.remove();
  }

  // Create info box
  const infoBox = document.createElement("div");
  infoBox.id = "buildingInfoBox";
  infoBox.innerHTML = `
        <div class="info-content">
            <h2>${info.name}</h2>
            <p>${info.description}</p>
            <h3>Includes:</h3>
            <ul>
                ${info.facilities.map((f) => `<li>${f}</li>`).join("")}
            </ul>
            <button onclick="this.parentElement.parentElement.remove()">hide</button>
        </div>
    `;
  document.body.appendChild(infoBox);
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
function drawPathToDestination(destinationId) {
  // Remove old path and arrows
  if (pathLine) {
    scene.remove(pathLine);
    pathLine.geometry.dispose();
    pathLine.material.dispose();
    pathLine = null;
  }
  pathArrows.forEach((arrow) => scene.remove(arrow));
  pathArrows = [];

  // Get destination vector
  const coords = destinationCoords[destinationId];
  if (!coords) return;
  const destinationVec3 = new THREE.Vector3(coords.x, coords.y, coords.z);

  // Find nearest nodes
  const startIdx = findNearestNode(camera.position);
  const endIdx = findNearestNode(destinationVec3);

  // Get path indices (make sure astar is implemented)
  const pathIndices = astar(roadNodes, startIdx, endIdx);
  if (!pathIndices || pathIndices.length < 2) return;
  const pathPoints = pathIndices.map((i) => roadNodes[i].pos);

  // Draw path line
  const pathGeometry = new THREE.BufferGeometry().setFromPoints(pathPoints);
  const pathMaterial = new THREE.LineBasicMaterial({
    color: 0xff0000,
  });
  pathLine = new THREE.Line(pathGeometry, pathMaterial);
  scene.add(pathLine);

  // Draw arrows
  for (let i = 1; i < pathPoints.length; i++) {
    const from = pathPoints[i - 1];
    const to = pathPoints[i];
    const direction = to.clone().sub(from).normalize();
    const length = from.distanceTo(to) * 0.7;
    const arrow = new THREE.ArrowHelper(
      direction,
      from,
      length,
      0xff0000,
      2,
      1
    );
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
        "The primary gateway to Federal University Otuoke, welcoming students, faculty, and visitors to our prestigious campus. This entrance serves as the main access point and security checkpoint.",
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
});

//glory be to God!!
