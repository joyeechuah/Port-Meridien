"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

function extractFunction(src, signature) {
  const start = src.indexOf(signature);
  assert.notEqual(start, -1, `Expected to find ${signature}`);
  const open = src.indexOf("{", start);
  let depth = 0;
  let inStr = null;
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (ch === "\\") { i++; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") { inStr = ch; continue; }
    if (ch === "/" && src[i + 1] === "/") {
      const nl = src.indexOf("\n", i);
      i = nl === -1 ? src.length : nl;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`Unclosed function body for ${signature}`);
}

test("shadow grid stays aligned to texels on hills for desktop and touch", () => {
  const src = read("js/main.js"), THREE = require("../vendor/three.min.js"), V = THREE.Vector3;
  const sun = new THREE.DirectionalLight(), focus = new V(), light = new V();
  const c = sun.shadow.camera;
  Object.assign(c, { left: -95, right: 95, bottom: -95, top: 95, near: 1, far: 700 });
  c.updateProjectionMatrix();
  const place = vm.runInNewContext(extractFunction(src, "function placeSun(") + ";placeSun", {
    sun, MOON: light, shadowRight: new V(), shadowUp: new V(),
    renderer: { shadowMap: { enabled: true } }, updateShadowTiles() {}
  });
  for (const n of [1024, 2048]) for (const y of [.25, 1]) {
    sun.shadow.mapSize.set(n, n);
    light.set(-.6, y, .42).normalize();
    let previous;
    for (let i = 0; i < 50; i++) {
      focus.set(-170 + i * .017, 48 + i * .006, 53 - i * .013);
      const saved = focus.clone();
      place(focus);
      assert.ok(focus.equals(saved));
      assert.ok(sun.target.position.distanceTo(focus) < 190 / n);
      assert.ok(sun.position.clone().sub(sun.target.position).normalize().distanceTo(light) < 1e-10);
      sun.updateMatrixWorld();
      sun.shadow.updateMatrices(sun);
      const point = new V(-160, 50, 56).applyMatrix4(sun.shadow.matrix).multiplyScalar(n);
      if (previous) for (const delta of [point.x - previous.x, point.y - previous.y])
        assert.ok(Math.abs(delta - Math.round(delta)) < 1e-7);
      previous = point;
    }
  }
});

test("shadow tiles keep intersecting casters and clear stale ones when the focus changes", () => {
  const src = read("js/world.js"), V = require("../vendor/three.min.js").Vector3;
  const batch = x => ({ visible: false, userData: { shadowBounds: { x, y: 0, z: 0, hx: 7, hy: 8, hz: 5 } } });
  const edge = batch(101), outside = batch(103), tile = { cx: 80, cz: 0, M: [edge, outside] };
  const update = vm.runInNewContext([
    extractFunction(src, "function shadowOverlap("), extractFunction(src, "function updateShadowTiles("), "updateShadowTiles"
  ].join("\n"), { STL: new Map([[1, tile]]), ST: 160 });
  const move = x => update(new V(x, 0, 0), new V(1, 0, 0), new V(0, 1, 0), 95, 95);
  move(0);
  assert.ok(edge.visible && !outside.visible);
  move(3);
  assert.ok(edge.visible && outside.visible);
  move(-600);
  assert.ok(!edge.visible && !outside.visible);
  move(3);
  assert.ok(edge.visible && outside.visible);
});

test("contact mask follows the axles, fades at all edges and is shared between cars", () => {
  const src = read("js/cars.js"), THREE = require("../vendor/three.min.js");
  const { contactGeometry, shadowMat } = vm.runInNewContext([
    src.match(/const smooth01=[^\n]+/)[0], "let shadowM=null;",
    extractFunction(src, "function contactGeometry("), extractFunction(src, "function shadowMat("),
    "({ contactGeometry, shadowMat })"
  ].join("\n"), { THREE });
  const mat = shadowMat(), { width, height, data } = mat.map.image;
  assert.equal(shadowMat(), mat);
  assert.ok(mat.transparent && !mat.depthWrite);
  const alpha = (u, v) => data[4 * (Math.round(v * (height - 1)) * width + Math.round(u * (width - 1))) + 3];
  for (const t of [0, .2, .5, .8, 1])
    for (const edge of [0, 1]) assert.equal(alpha(t, edge) + alpha(edge, t), 0);
  for (const [track, wb] of [[.72, 1.1], [.96, 1.65]]) {
    const { position, uv } = contactGeometry({ w: 2, wb }, { z0: -2, z1: 2.45 }, track).attributes;
    for (const i of [5, 6, 9, 10]) {
      assert.ok(Math.abs(Math.abs(position.getX(i)) - track) < 1e-6);
      assert.ok(Math.abs(Math.abs(position.getY(i)) - wb) < 1e-6);
      assert.ok(alpha(uv.getX(i), uv.getY(i)) > alpha(.5, .5));
    }
  }
});

test("adaptRes() clamps tab-return dt for backoff timers and frame() skips adaptRes on MAP/PAUSE/PHOTO", () => {
  const src = read("js/main.js");
  const adaptFn = extractFunction(src, "function adaptRes(dt)");
  const frameFn = extractFunction(src, "function frame(ts)");

  // 1) adaptRes(60) must clamp dt to 0.25 s for retry, raiseWait, sinceRaise, and elapsed
  const adaptCtx = {
    document: { hidden: false },
    PR_MIN: 1,
    PR_MAX: 2,
    prNow: 1.5,
    W: 1280,
    H: 720,
    renderer: { setPixelRatio() {}, setSize() {} },
    RES: { retry: 60, raiseWait: 30, sinceRaise: 0, frames: [], elapsed: 0, baseline: 0, previous: 1.5 },
  };
  vm.runInNewContext(`${adaptFn}\nadaptRes(60);`, adaptCtx);
  assert.equal(adaptCtx.RES.retry, 59.75);
  assert.equal(adaptCtx.RES.raiseWait, 29.75);
  assert.equal(adaptCtx.RES.sinceRaise, 0.25);
  assert.equal(adaptCtx.RES.elapsed, 0.25);

  // 2) frame() must skip adaptRes when state is MAP, PAUSE, or PHOTO, and run it in DRIVE
  const calls = [];
  const noop = () => {};
  const frameCtx = {
    requestAnimationFrame: noop,
    tabIdle: false,
    prevTs: 1000,
    pollPad: noop,
    state: "MAP",
    fittingScene: null,
    drawFitting: noop,
    resStill: noop,
    RES: { held: false },
    adaptRes: (raw) => calls.push({ state: frameCtx.state, raw }),
    perfStart: () => { throw new Error("__STOP_AFTER_ADAPT__"); },
  };
  vm.runInNewContext(frameFn, frameCtx);
  for (const st of ["MAP", "PAUSE", "PHOTO", "DRIVE"]) {
    frameCtx.state = st;
    frameCtx.prevTs = 1000;
    try {
      vm.runInNewContext("frame(1016);", frameCtx);
    } catch (err) {
      assert.equal(err.message, "__STOP_AFTER_ADAPT__");
    }
  }
  assert.deepEqual(calls.map((c) => c.state), ["DRIVE"]);
});

test("outdoor reflections follow the district and light while reusing the probe", () => {
  const src = read("js/cars.js");
  const three = require("../vendor/three.min.js");
  const targets = [];
  class Probe {
    fromScene(scene) {
      assert.equal(scene.children.length, 2);
      const target = { texture: {}, dispose() { this.disposed = true; } };
      targets.push(target);
      return target;
    }
  }
  let now = 0;
  const colour = () => ({ value: new three.Color() });
  const paint = {}, player = { x: 0, z: 0 };
  const ctx = {
    THREE: { ...three, PMREMGenerator: Probe }, renderer: {}, performance: { now: () => now },
    CAR_ENV: { mats: new Set([paint]) }, STUDIO_ENV: { on: false },
    activePlayer: () => player, inTown: (x, z) => x === 620 && z === -32,
    night: 0, sky: { material: new three.MeshBasicMaterial() },
    skyU: { top: colour(), hor: colour(), sunCol: colour(), sunVis: { value: 1 },
      sunDir: { value: new three.Vector3(0, 1, 0) } },
    hemi: { groundColor: new three.Color() }, scene: { fog: { color: new three.Color() } },
  };
  const update = vm.runInNewContext(
    extractFunction(src, "function carEnvScene(") + "\n" +
    extractFunction(src, "function updateCarEnv(") + "\nupdateCarEnv", ctx);
  update(true);
  const shell = ctx.CAR_ENV.ground.material;
  assert.equal(shell.uniforms.urban.value, 0);
  assert.equal(shell.uniforms.sunDir, ctx.skyU.sunDir);
  assert.match(shell.fragmentShader, /#include <encodings_fragment>/);
  Object.assign(player, { x: 620, z: -32 });
  now = 3999;
  update(false);
  assert.equal(targets.length, 1);
  now = 4000;
  update(false);
  assert.equal(shell.uniforms.urban.value, 1);
  assert.equal(paint.envMap, targets[1].texture);
  assert.equal(targets[0].disposed, true);
  now += 5000;
  update(false);
  assert.equal(targets.length, 2);
  ctx.STUDIO_ENV.on = true;
  const studio = paint.envMap = {};
  ctx.night = 1;
  update(false);
  assert.equal(shell.uniforms.dusk.value, 1);
  assert.equal(targets.length, 3);
  assert.equal(targets[1].disposed, true);
  assert.equal(paint.envMap, studio);
  const initialKey = ctx.CAR_ENV.key;
  for (let i = 0; i < 2; i++) {
    now += 4100;
    ctx.skyU.top.value.r += .035;
    update(false);
    assert.equal(targets.length, 3 + i);
  }
  assert.equal(ctx.CAR_ENV.pending, initialKey);
});

test("ghostModel() disposes unique contact-shadow geometry without disposing shared geometry", () => {
  const src = read("js/play.js");
  const ghostFn = extractFunction(src, "function ghostModel(id)");

  const shadowM = { id: "shadowM" };
  const sharedGeo = { disposed: 0, dispose() { this.disposed++; } };
  const uniqueShadowGeo = { disposed: 0, dispose() { this.disposed++; } };
  const bodyMat = {
    disposed: 0,
    clone() { return { cloned: true }; },
    dispose() { this.disposed++; },
  };
  const removed = [];
  const parent = { remove(o) { removed.push(o); } };
  const uniqueShadowMesh = { isMesh: true, castShadow: true, material: shadowM, geometry: uniqueShadowGeo, parent };
  const sharedShadowMesh = { isMesh: true, castShadow: true, material: shadowM, geometry: sharedGeo, parent };
  const bodyMesh = { isMesh: true, castShadow: true, material: bodyMat, geometry: sharedGeo, parent };
  const built = {
    q: 1,
    bodyM: bodyMat,
    tailM: bodyMat,
    inside: { visible: true },
    G: {
      visible: true,
      traverse(fn) {
        for (const o of [uniqueShadowMesh, sharedShadowMesh, bodyMesh]) fn(o);
      },
    },
  };
  const added = [];
  const ctx = {
    GH: { m: null, id: null, o: {} },
    carQ: () => 1,
    disposeHeroCar() {},
    carById: (id) => ({ id }),
    buildHeroCar: () => built,
    carShared: () => ({ G: new Set([sharedGeo]), M: new Set() }),
    shadowM,
    CAR_ENV: { mats: new Set(), tex: null },
    envMat() {},
    curCarEnv: () => null,
    scene: { add(g) { added.push(g); } },
  };
  const res = vm.runInNewContext(`${ghostFn}\nghostModel("golf");`, ctx);
  assert.equal(uniqueShadowGeo.disposed, 1, "unique contact-shadow geometry must be disposed");
  assert.equal(sharedGeo.disposed, 0, "shared geometry must never be disposed");
  assert.equal(bodyMat.disposed, 1, "cloned unique car material original must be disposed");
  assert.deepEqual(removed, [uniqueShadowMesh, sharedShadowMesh]);
  assert.equal(res.inside.visible, false);
  assert.equal(added[0], built.G);
});

test("stepPlayer() engages post-finish auto-braking when crossing the finish line in reverse", () => {
  const carsSrc = read("js/cars.js");
  const stepFn = extractFunction(carsSrc, "function stepPlayer(dt)");

  function runReverseFinish(evState) {
    const P = {
      x: 0, y: 5, ty: 5, z: 0, h: 0, r: 0, vx: 0, vz: -10, steer: 0, steerS: 0,
      thr: 0, brkT: 0, brkHold: false, air: false, onRoad: true,
      holdT: 0, holdDir: 0, turnRoom: null, aBrk: false, asSat: false,
      pitch: 0, roll: 0, dmg: 0, nr: null,
    };
    const ctx = {
      REVERSE_STOP: 0.03,
      P,
      ev: evState,
      FOOT: { stop: 0 },
      save: { assist: false, steer: 1, side: "L" },
      gps: { route: null },
      HD: {
        pBase: 6, pAcc: 10, latBase: 0.9, latGrip: 0.7, latLow: 0.25,
        csBrake: 12, csGrip: 0.85, csTurn: 16, csBand: 4, jIn: 2, jMin: 8, jR: 16,
        satLift: 2, thrUp0: 10, thrUp: 3, brk0: 6, brk1: 13, brkUp: 1, revMax: 12,
        offDrag: 2.5, offDragV: 0.05, steerV: 35, rBack: 8, rBackHi: 5, rCounter: 10,
        rUp: 5, rUpHi: 3, rUpTop: 5, topV: 70, steerEase: 18, expHi: 1.5, rMin0: 12, rMinV: 0.2,
        antMax: 25, antT: 0.4, yawResp: 14,
      },
      STEER_SENS: [0.8, 1, 1.2],
      curCar: () => ({ top: 200, acc: 0.6, grip: 0.7 }),
      nearestRoad: () => ({ d: 0, e: { half: 5 }, dx: 0, dz: 1, s: 0, side: 0 }),
      junctionAt: () => null,
      groundH: () => 5,
      surfH: () => 5,
      kB: () => false,
      kG: () => false,
      kH: () => false,
      slidingAcross: () => false,
      downforce: () => 1, // at 36 km/h there is none
      brakeUp: () => { if (!ctx.kB()) ctx.P.brkHold = false; },
      gasAmt: () => 0,
      gasAnalog: () => false,
      brakeIn: () => 0,
      damagePower: () => 1,
      clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
      lerp: (a, b, t) => a + (b - a) * t,
      smooth: (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); },
      fwdOf: (h) => ({ x: Math.sin(h), z: Math.cos(h) }),
      wrapA: (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2)),
      steerIn: () => 0,
      trackRoute: () => ({ d: 100, s: 0 }),
      edgePos: () => ({ dx: 0, dz: 1 }),
      pathLimit: () => 100,
      cornerLimit: () => ({ lim: 100, jD: 100, jN: null }),
      vCorner: () => 100,
      collidePlayer: () => {},
    };
    vm.runInNewContext(`${stepFn}\nfor (let i = 0; i < 30; i++) stepPlayer(1 / 60);`, ctx);
    return ctx.P.vz;
  }

  const vzFinish = runReverseFinish({ phase: "finish" });
  const vzCoast = runReverseFinish(null);
  assert.ok(Math.abs(vzFinish) < 1, `Expected finish auto-brake to stop reverse speed (<1 m/s), got ${vzFinish}`);
  assert.ok(Math.abs(vzCoast) > 8, `Expected coasting without finish auto-brake to stay >8 m/s, got ${vzCoast}`);
});

test("songTick() does not schedule new loop iterations while fading out, and cleans up after P.end", () => {
  const src = read("js/media.js");
  const tickFn = extractFunction(src, "function songTick(n,now)");

  let created = 0;
  let stopped = 0;
  let disconnected = 0;
  const makeGain = () => ({
    gain: { value: 1, setValueCurveAtTime() {} },
    connect() {},
    disconnect() { disconnected++; },
  });
  const initSrc = { stop() { stopped++; } };
  const initGain = makeGain();
  const bus = { disconnect() { disconnected++; } };
  const tone = { disconnect() { disconnected++; } };

  const ctx = {
    FADE_IN: new Float32Array([0, 1]),
    FADE_OUT: new Float32Array([1, 0]),
    AC: {
      createBufferSource: () => { created++; return { buffer: null, connect() {}, start() {}, stop() { stopped++; } }; },
      createGain: makeGain,
    },
    SONGS: {
      coast: {
        buf: {}, offset: 0, L: 10, X: 1, idle: 0,
        p: { end: 12, next: 10.2, srcs: [{ src: initSrc, g: initGain }], bus, tone },
      },
    },
  };
  vm.runInNewContext(tickFn, ctx);

  // While fading out (P.end = 12, now = 10, P.next = 10.2 < now + 1), no new source is scheduled
  vm.runInNewContext('songTick("coast", 10);', ctx);
  assert.equal(created, 0, "must not create a new BufferSource while fading out");
  assert.equal(ctx.SONGS.coast.p.srcs.length, 1);

  // When not fading out (P.end = 0), loop scheduling works normally
  ctx.SONGS.coast.p.end = 0;
  vm.runInNewContext('songTick("coast", 10);', ctx);
  assert.equal(created, 1, "active track must schedule next loop source");
  assert.equal(ctx.SONGS.coast.p.srcs.length, 2);

  // After fade-out finishes (now > P.end), active sources are stopped and track cleared
  ctx.SONGS.coast.p.end = 12;
  vm.runInNewContext('songTick("coast", 12.1);', ctx);
  assert.equal(ctx.SONGS.coast.p, null);
  assert.equal(stopped, 2);
  assert.ok(disconnected >= 4);
});

test("guestHangOut() returns false without mutating state while CL.applying is true", () => {
  const src = read("js/life.js");
  const hangFn = extractFunction(src, "function guestHangOut()");

  let persisted = 0;
  let relUpdates = 0;
  const ctx = {
    GUEST: { who: { id: 1, name: "Ines", trait: "cheerful" }, done: false },
    GUEST_LINES: { cheerful: "Great seeing you" },
    RIDE_AT: 20,
    state: "GARAGE",
    tabIdle: false,
    CL: { applying: true },
    save: { home: {} },
    rel: () => ({ f: 40, n: 1 }),
    relSet: () => { relUpdates++; },
    needsAdd() {},
    skillAward() {},
    feel() {},
    guestSync() {},
    persist: () => { persisted++; },
    restSync() {},
    toast() {},
    homeComfort: () => 50,
    homeLift: () => 1.2,
  };
  vm.runInNewContext(hangFn, ctx);

  const blocked = vm.runInNewContext("guestHangOut();", ctx);
  assert.equal(blocked, false);
  assert.equal(ctx.GUEST.done, false);
  assert.equal(relUpdates, 0);
  assert.equal(persisted, 0);

  ctx.CL.applying = false;
  const allowed = vm.runInNewContext("guestHangOut();", ctx);
  assert.equal(allowed, true);
  assert.equal(ctx.GUEST.done, true);
  assert.equal(relUpdates, 1);
  assert.equal(persisted, 1);
});

test("street lamps share a depth-tested halo batch that switches off by day", () => {
  const THREE = require("../vendor/three.min.js");
  const src = read("js/world.js");
  const { buildLampHalos, setLampGlow } = vm.runInNewContext(
    extractFunction(src, "function buildLampHalos(") + "\n" +
    extractFunction(src, "function setLampGlow(") + "\n({buildLampHalos,setLampGlow})", { THREE });
  const lamps = [{ x: 1, y: 6, z: -3 }, { x: 8, y: 7, z: 11 }];
  const halo = buildLampHalos(lamps);
  assert.equal(halo.geometry.index.count, 12);
  assert.equal(halo.geometry.attributes.position.count, 8);
  assert.equal(halo.geometry.attributes.position.getX(4), 8);
  assert.equal(halo.material.depthTest, true);
  assert.equal(halo.material.depthWrite, false);
  assert.equal(halo.material.blending, THREE.AdditiveBlending);
  const bulb = new THREE.MeshBasicMaterial();
  setLampGlow(bulb, halo, 0.5);
  const dusk = halo.material.uniforms.strength.value;
  assert.ok(dusk > 0);
  setLampGlow(bulb, halo, 1);
  assert.ok(halo.visible && halo.material.uniforms.strength.value > dusk);
  assert.ok(bulb.color.r > 1 && bulb.color.r > bulb.color.b);
  setLampGlow(bulb, halo, 0);
  assert.equal(halo.visible, false);
  assert.equal(halo.material.uniforms.strength.value, 0);
});

test("braking stands out at night and releasing restores the running lights", () => {
  const THREE = require("../vendor/three.min.js");
  const src = read("js/screens.js");
  const setLights = vm.runInNewContext("(" + extractFunction(src, "function setRearLights(") + ")");
  const tail = new THREE.MeshBasicMaterial();
  setLights(tail, 0, false);
  const day = tail.color.r;
  setLights(tail, 1, false);
  const running = tail.color.clone();
  assert.ok(running.r > day);
  setLights(tail, 1, true);
  assert.ok(tail.color.r > 3 * running.r && tail.color.g < 0.1);
  setLights(tail, 1, false);
  assert.ok(tail.color.equals(running));
});

test("the combined view renders reflections first and never blurs a photo export", () => {
  const calls = [];
  const ctx = {
    state: "DRIVE", scene: {}, camera: {},
    updateSeaMirror: force => calls.push(force ? "fresh" : "mirror"),
    renderer: { render: () => calls.push("world") },
    drawSpeedBlur: () => calls.push("blur"),
  };
  const render = vm.runInNewContext(
    extractFunction(read("js/main.js"), "function renderGameView(") + "\nrenderGameView", ctx);
  render();
  assert.deepEqual(calls.splice(0), ["mirror", "world", "blur"]);
  ctx.state = "PHOTO";
  render(true);
  assert.deepEqual(calls.splice(0), ["fresh", "world"]);
  ctx.state = "MAP";
  render();
  assert.deepEqual(calls, []);
});

test("paused reflections stay cached until the camera, lighting or export changes", () => {
  const c = seaFixture();
  let count = 0, now = 10;
  c.performance.now = () => now;
  c.renderer.render = () => count++;
  c.updateSeaMirror();
  c.state = "PAUSE";
  for (let i = 0; i < 60; i++) {
    now += 100;
    c.updateSeaMirror();
  }
  assert.equal(count, 1);
  assert.ok(c.seaMirror.weight.value > 0);
  c.CAR_ENV.t++;
  c.updateSeaMirror();
  c.camera.rotateZ(.2);
  c.updateSeaMirror();
  c.camera.fov += 10;
  c.camera.updateProjectionMatrix();
  c.updateSeaMirror();
  assert.equal(count, 4);
  c.state = "PHOTO";
  c.camera.fov += .01;
  c.camera.updateProjectionMatrix();
  c.updateSeaMirror();
  assert.equal(count, 4);
  c.updateSeaMirror(true);
  assert.equal(count, 5);
  now += 100;
  c.updateSeaMirror();
  assert.equal(count, 6);
});

function seaFixture() {
  const THREE = require("../vendor/three.min.js");
  const src = read("js/world.js");
  const camera = new THREE.PerspectiveCamera(58, 1.7, .2, 4400);
  camera.position.set(1010, 4, 20);
  camera.lookAt(1100, 2, 25);
  camera.rotateZ(.25);
  const ctx = {
    THREE, V3: THREE.Vector3, camera, sky: { position: camera.position.clone() },
    CAR_ENV: { t: 0 }, water: { visible: true }, scene: {}, state: "DRIVE", save: { gfx: 0 },
    isTouch: false, prNow: 1, PR_MAX: 1, coastR: () => 1050, smooth: () => 0,
    performance: { now: () => 100 }, renderer: {
      shadowMap: { enabled: true }, toneMapping: THREE.ACESFilmicToneMapping,
      clippingPlanes: [], target: null, getRenderTarget() { return this.target; },
      setRenderTarget(t) { this.target = t; }, render() {},
    },
  };
  const code = src.slice(src.indexOf("const SEA_LAYER="), src.indexOf("function seaReflectionShader("));
  return Object.assign(ctx, vm.runInNewContext(code +
    "\n({seaMirror,updateSeaMirror,seaTerrain,SEA_LAYER})", ctx));
}

test("sea camera reflects a rolled view and clips the submerged half of the hull", () => {
  const { camera, seaMirror: r, updateSeaMirror, THREE, SEA_LAYER } = seaFixture();
  updateSeaMirror();
  assert.equal(r.eye.layers.mask, 1 << SEA_LAYER);
  assert.equal(r.eye.position.y, -camera.position.y);
  assert.equal(camera.position.y, 4);
  assert.ok(r.clip[0].distanceToPoint(new THREE.Vector3(0, -1, 0)) < 0);
  assert.ok(r.clip[0].distanceToPoint(new THREE.Vector3(0, 1, 0)) > 0);
  camera.updateMatrixWorld();
  const point = new THREE.Vector3(1030, 0, 23);
  const real = point.clone().project(camera), mirrored = point.clone().applyMatrix4(r.vp.value);
  assert.ok(Math.abs(mirrored.x + real.x * .82) < 1e-6);
  assert.ok(Math.abs(mirrored.y - real.y * .82) < 1e-6);
});

test("sea captures respect quality, reuse the target, and release it on Smooth", () => {
  const c = seaFixture();
  let draws = 0, disposed = false;
  c.renderer.render = () => draws++;
  c.isTouch = true;
  c.updateSeaMirror();
  assert.equal(c.seaMirror.target, null);
  c.save.gfx = 1;
  c.camera.position.x = 0;
  c.updateSeaMirror();
  assert.equal(draws, 0);
  c.camera.position.x = 1010;
  c.updateSeaMirror();
  const rt = c.seaMirror.target;
  assert.equal(rt.width, 256);
  rt.addEventListener("dispose", () => { disposed = true; });
  c.updateSeaMirror();
  assert.equal(draws, 1);
  c.camera.position.x += 30;
  c.updateSeaMirror();
  assert.equal(draws, 2);
  assert.equal(c.seaMirror.target, rt);
  c.save.gfx = 2;
  c.updateSeaMirror();
  assert.ok(disposed);
  assert.equal(c.seaMirror.map.value, null);
  assert.equal(c.seaMirror.weight.value, 0);
});

test("a failed sea pass restores the previous target, sky, lighting and clipping", () => {
  const c = seaFixture(), renderer = c.renderer, planes = renderer.clippingPlanes;
  const prior = renderer.target = {};
  renderer.render = () => { throw new Error("capture interrupted"); };
  assert.throws(c.updateSeaMirror, /capture interrupted/);
  assert.equal(renderer.target, prior);
  assert.equal(renderer.clippingPlanes, planes);
  assert.equal(renderer.toneMapping, c.THREE.ACESFilmicToneMapping);
  assert.equal(renderer.shadowMap.enabled, true);
  assert.ok(c.sky.position.equals(c.camera.position));
});

test("the reflection grid covers the final partial tile without changing the terrain", () => {
  const c = seaFixture();
  for (const n of [190, 256]) {
    const g = new c.THREE.PlaneGeometry(2800, 2800, n, n);
    g.setAttribute("color", g.attributes.normal);
    const mesh = c.seaTerrain(g, n);
    assert.equal(mesh.geometry.attributes.position, g.attributes.position);
    assert.equal(mesh.layers.test(c.camera.layers), false);
    assert.equal(g.index.count, 6 * n * n);
    assert.equal(mesh.geometry.index.count, 6 * Math.ceil(n / 4) ** 2);
    assert.equal(Math.max(...mesh.geometry.index.array), g.attributes.position.count - 1);
  }
});

function blurFixture(touch = false) {
  const src = read("js/screens.js");
  const THREE = require("../vendor/three.min.js");
  const button = { setAttribute() {} };
  const preference = { matches: false };
  const settings = new Map();
  const ctx = {
    THREE, V3: THREE.Vector3, SAVE_KEY: "game", isTouch: touch,
    localStorage: { getItem: k => settings.get(k), setItem: (k, v) => settings.set(k, v) },
    matchMedia: () => preference, $: () => button, save: { gfx: 0 }, prNow: 1, PR_MAX: 1,
    FOOT: { on: false }, BOAT: { on: false }, state: "DRIVE", lookingBehind: false,
    camMode: 0, pc: { G: new THREE.Group(), under: { c: [[-1,2],[1,2],[1,-2],[-1,-2]] } },
    P: { vx: 0, vz: -55 }, speedF: () => 55, clamp: (x,a,b) => Math.min(b,Math.max(a,x)),
    camera: new THREE.PerspectiveCamera(60, 16/9, .25, 4000),
    renderer: {
      domElement: { width: 1280, height: 720 }, info: { autoReset: true }, autoClear: true,
      copies: 0, copyFramebufferToTexture() { this.copies++; }, render() {},
    },
  };
  ctx.camera.position.set(0, 3, 8);
  ctx.camera.updateMatrixWorld();
  const code = src.slice(src.indexOf("const blurPreference="), src.indexOf("function syncPause("));
  const api = vm.runInNewContext(code +
    "\n({drawSpeedBlur,speedBlurStrength,syncBlurButton,pass:()=>blurPass})", ctx);
  return Object.assign(ctx, api, { button, preference, settings });
}

test("speed blur ramps up smoothly, keeps the projected car sharp and reuses the frame", () => {
  const c = blurFixture();
  assert.equal(c.speedBlurStrength(-35), 0);
  assert.equal(c.speedBlurStrength(22), 0);
  assert.equal(c.speedBlurStrength(40), .5);
  assert.equal(c.speedBlurStrength(80), 1);
  c.drawSpeedBlur();
  const u = c.pass().uniforms, frame = u.frameMap.value;
  assert.ok(u.guard.value.x < .5 && u.guard.value.z > .5);
  assert.equal(u.focus.value.x, .5);
  c.P.vx = 10;
  c.drawSpeedBlur();
  assert.ok(u.focus.value.x > .5);
  assert.equal(u.frameMap.value, frame);
  let released = false;
  frame.addEventListener("dispose", () => { released = true; });
  c.renderer.domElement.width = 920;
  c.drawSpeedBlur();
  assert.ok(released);
  assert.equal(u.frameMap.value.image.width, 920);
  c.renderer.render = () => { throw new Error("interrupted"); };
  assert.throws(c.drawSpeedBlur, /interrupted/);
  assert.ok(c.renderer.autoClear && c.renderer.info.autoReset);
});

test("no screen capture outside fast forward driving or when the frame budget drops", () => {
  const c = blurFixture();
  for (const state of ["PAUSE","PHOTO","REPLAY","GARAGE","MAP"]) {
    c.state = state;
    c.drawSpeedBlur();
  }
  c.state = "DRIVE";
  c.camMode = 3;
  c.drawSpeedBlur();
  c.camMode = 0;
  c.lookingBehind = true;
  c.drawSpeedBlur();
  c.lookingBehind = false;
  c.prNow = .75;
  c.drawSpeedBlur();
  c.prNow = 1;
  c.FOOT.on = true;
  c.drawSpeedBlur();
  c.FOOT.on = false;
  c.BOAT.on = true;
  c.drawSpeedBlur();
  c.BOAT.on = false;
  c.speedF = () => 12;
  c.drawSpeedBlur();
  assert.equal(c.renderer.copies, 0);
  assert.equal(c.pass(), null);
});

test("touch requires opt-in and reduced motion or Smooth overrides the saved choice", () => {
  const c = blurFixture(true);
  c.drawSpeedBlur();
  assert.equal(c.renderer.copies, 0);
  c.button.onclick();
  assert.equal(c.settings.get("game:speed-blur"), "on");
  c.drawSpeedBlur();
  assert.equal(c.renderer.copies, 1);
  c.preference.matches = true;
  c.syncBlurButton();
  assert.ok(c.button.disabled);
  c.drawSpeedBlur();
  assert.equal(c.pass(), null);
  c.preference.matches = false;
  c.save.gfx = 2;
  c.drawSpeedBlur();
  assert.equal(c.renderer.copies, 1);
  c.save.gfx = 1;
  c.syncBlurButton();
  assert.equal(c.button.disabled, false);
  c.drawSpeedBlur();
  assert.equal(c.renderer.copies, 2);
});

test("package.json and package-lock.json agree on engines.node >=20 and ROADMAP reflects vendored assets", () => {
  const pkg = JSON.parse(read("package.json"));
  const lock = JSON.parse(read("package-lock.json"));
  assert.equal(pkg.engines.node, ">=20");
  assert.equal(lock.packages[""].engines.node, pkg.engines.node);
  const rm = read("ROADMAP.md");
  assert.ok(!rm.includes("Loaded from Google Fonts and cdnjs"), "ROADMAP.md must not claim fonts/three.js are loaded from CDN");
});

test("paint uses a masked coat and resets finish properties on the same car", () => {
  const src = read("js/cars.js"), THREE = require("../vendor/three.min.js");
  const { paintMat, applyFinish } = vm.runInNewContext([
    src.slice(src.indexOf("const FINISH="), src.indexOf("function applyFinish(")),
    extractFunction(src, "function paintMat("), extractFunction(src, "function applyFinish("),
    "({ paintMat, applyFinish })"
  ].join("\n"), { THREE, envMat: m => m });
  const maps = { col: new THREE.Texture(), rm: new THREE.Texture() };
  const m = paintMat(null, true, 0xffaa00, maps);
  assert.equal(m.clearcoatMap, maps.rm);
  applyFinish(m, 0);
  const metallic = m.clearcoatRoughness;
  applyFinish(m, 1);
  assert.ok(m.clearcoatRoughness < metallic);
  applyFinish(m, 3);
  assert.ok(m.sheen && m.sheen.isColor);
  applyFinish(m, 2);
  assert.equal(m.sheen, null);
  assert.equal(m.clearcoat, 0);
  applyFinish(m, 0);
  assert.equal(m.clearcoatRoughness, metallic);
  const lite = paintMat(null, false, 0xffaa00, maps);
  applyFinish(lite, 3);
  assert.equal(lite.clearcoatMap, undefined);
  assert.equal(lite.roughnessMap, maps.rm);
  assert.equal(lite.metalnessMap, maps.rm);
});

test("changing a rim colour updates the stationary and spinning wheels together", () => {
  const src = read("js/cars.js");
  const change = vm.runInNewContext(extractFunction(src, "function modsInPlace(") + ";modsInPlace",
    { MOD_REBUILD: [], CAR_GLB: { models: {} } });
  const Mt = { rims: [{}, {}], spinning: [{}, {}] };
  const rimMeshes = [{}, {}], wheels = Array.from({ length: 4 }, () => ({ userData: { blur: {} } }));
  const car = { mods: { rimC: 0 }, refs: { Mt, rimMeshes }, glass: {}, wheels };
  for (const rimC of [1, 0]) {
    assert.equal(change(car, { rimC }), true);
    for (const mesh of rimMeshes) assert.equal(mesh.material, Mt.rims[rimC]);
    for (const w of wheels) assert.equal(w.userData.blur.material, Mt.spinning[rimC]);
  }
});

test("grass leaves taper to tips inside the alpha cutout at both extremes of the seed", () => {
  const src = read("js/world.js"), THREE = require("../vendor/three.min.js");
  for (const seed of [0, .999]) {
    const curves = [];
    const pen = {
      createLinearGradient: () => ({ addColorStop() {} }),
      beginPath() {}, moveTo() {}, ellipse() {}, fill() {}, stroke() {},
      quadraticCurveTo: (...args) => curves.push(args)
    };
    const canvas = { getContext: () => pen };
    const tex = vm.runInNewContext(extractFunction(src, "function grassTex(") + ";grassTex()",
      { THREE, document: { createElement: () => canvas }, rnd: () => seed, TAU: Math.PI * 2 });
    assert.equal(tex.image, canvas);
    assert.ok(curves.length > 0);
    for (let i = 0; i < curves.length; i += 2) {
      const [, , x, y] = curves[i];
      assert.ok(x > 0 && x < canvas.width && y > 0 && y < canvas.height);
      assert.equal(curves[i + 1][3], canvas.height);
    }
  }
});
