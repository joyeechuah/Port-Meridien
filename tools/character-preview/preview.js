import { createAppearanceCache } from "./appearance.js";

const body = /** @type {HTMLSelectElement} */ (document.getElementById("body"));
const shirt = /** @type {HTMLSelectElement} */ (document.getElementById("shirt"));
const motion = /** @type {HTMLSelectElement} */ (document.getElementById("motion"));
const close = /** @type {HTMLButtonElement} */ (document.getElementById("close"));
const reopen = /** @type {HTMLButtonElement} */ (document.getElementById("reopen"));
const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById("canvas"));
const slots = Array.from(document.querySelectorAll("select[data-slot]"), el => /** @type {HTMLSelectElement} */ (el));
const colorMenus = Array.from(document.querySelectorAll("select[data-color]"), el => /** @type {HTMLSelectElement} */ (el));
const view = /** @type {HTMLSelectElement} */ (document.getElementById("view"));
const status = document.getElementById("status");

function boot() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const loader = new THREE.GLTFLoader();
  const cache = createAppearanceCache(url => loader.loadAsync(url));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x263c41).convertSRGBToLinear();
  scene.add(new THREE.HemisphereLight(0xe9f6fc, 0x536262, 1.15));
  for (const [color, power, x, y, z] of [
    [0xffead3, 1.6, -2, 3, 4], [0xdbeafb, .74, 2, 2, 2], [0xc8eafd, 1.35, 1, 3, -3],
  ]) {
    const light = new THREE.DirectionalLight(color, power);
    light.position.set(x, y, z);
    scene.add(light);
  }
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.7, 64),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(0x395354).convertSRGBToLinear(), roughness: .95 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.012;
  scene.add(floor);

  const camera = new THREE.OrthographicCamera(-1.65, 1.65, 1.13, -1.13, .02, 100);
  camera.position.set(0, 1.44, 5.8);
  camera.lookAt(0, .9, 0);
  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const halfWidth = Math.max(1.12, 1.07 * width / height);
    const halfHeight = halfWidth * height / width;
    camera.left = -halfWidth;
    camera.right = halfWidth;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  });
  resize.observe(canvas);

  let character, reference, requestId = 0, outfitId = 0, ended = false, frameId = 0;
  function selectedSlots() {
    return Object.fromEntries(slots.map(slot => [slot.dataset.slot, slot.value]));
  }
  // Read from the menus each time: after a reload the browser may restore their choices without a change event.
  function selectedColors() {
    return Object.fromEntries(colorMenus.map(menu => [menu.dataset.color, menu.value]));
  }
  // Each slot's colour menu sits beside its style menu, and colours the foundation piece as well as a pack style.
  // Only the outerwear menu is off while no outerwear is worn; it keeps its choice for the next style.
  function syncColorMenus() {
    for (const menu of colorMenus) {
      const slot = slots.find(s => s.dataset.slot === menu.dataset.color);
      menu.disabled = !slot || (menu.dataset.color === "outer" && slot.value === "default");
    }
  }
  function setView(actor) {
    actor.root.rotation.y = {front: 0, "three-quarter": -.68, side: -Math.PI / 2, rear: Math.PI}[view.value];
  }
  function setStatus(actor, available) {
    status.textContent = actor.body === "prototype"
      ? "Foundation unavailable. Showing the humanoid prototype."
      : available ? "Ready" : "Modular pack unavailable. Showing the foundation.";
  }
  async function refreshOutfit() {
    if (!character) return;
    const actor = character, id = ++outfitId;
    syncColorMenus();
    const available = await actor.setOutfit(selectedSlots(), selectedColors());
    if (actor === character && id === outfitId) setStatus(actor, available);
  }
  const pending = new Set();
  function track(promise) {
    pending.add(promise);
    return promise.finally(() => pending.delete(promise));
  }
  async function showPreview() {
    const id = ++requestId;
    close.hidden = false;
    reopen.hidden = true;
    status.textContent = "Loading";
    const next = await cache.create({ body: body.value, shirt: shirt.value });
    if (ended || id !== requestId) {
      next?.dispose();
      return;
    }
    character?.dispose();
    character = next;
    if (!next) {
      status.textContent = "Preview assets unavailable.";
      return;
    }
    next.root.position.x = -.58;
    setView(next);
    next.setShirtPalette(shirt.value);
    next.play(motion.value);
    scene.add(next.root);
    await refreshOutfit();
  }
  const show = () => track(showPreview()).catch(() => { status.textContent = "Preview assets unavailable."; });
  void track(cache.create({ body: "masc" }).then(actor => {
    if (!actor) return;
    if (ended) { actor.dispose(); return; }
    reference = actor;
    reference.root.position.x = .58;
    setView(reference);
    scene.add(reference.root);
  })).catch(() => {});

  body.addEventListener("change", show);
  shirt.addEventListener("change", () => character?.setShirtPalette(shirt.value));
  motion.addEventListener("change", () => character?.play(motion.value));
  view.addEventListener("change", () => {
    if (character) setView(character);
    if (reference) setView(reference);
  });
  const updateOutfit = () => void track(refreshOutfit()).catch(() => {
    if (character && !ended) status.textContent = "Modular preview unavailable.";
  });
  for (const select of [...slots, ...colorMenus]) select.addEventListener("change", () => { syncColorMenus(); updateOutfit(); });
  syncColorMenus();
  close.addEventListener("click", () => {
    requestId++;
    character?.dispose();
    character = null;
    close.hidden = true;
    reopen.hidden = false;
    reopen.focus();
    status.textContent = reference ? "Preview closed. Reference still active." : "Preview closed.";
  });
  reopen.addEventListener("click", () => { body.focus(); void show(); });
  let last = performance.now();
  function draw(now) {
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    character?.update(dt);
    reference?.update(dt);
    renderer.render(scene, camera);
    frameId = requestAnimationFrame(draw);
  }
  frameId = requestAnimationFrame(draw);
  void show();

  window.addEventListener("pagehide", async () => {
    ended = true;
    cancelAnimationFrame(frameId);
    resize.disconnect();
    character?.dispose();
    reference?.dispose();
    await Promise.allSettled(pending);
    cache.dispose();
    floor.geometry.dispose();
    floor.material.dispose();
    renderer.dispose();
  }, { once: true });
}

try { boot(); }
catch { status.textContent = "WebGL preview unavailable."; }
