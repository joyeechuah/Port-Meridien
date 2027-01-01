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
        rUp: 5, rUpHi: 3, steerEase: 18, expHi: 1.5, rMin0: 12, rMinV: 0.2,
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

function seaFixture() {
  const THREE = require("../vendor/three.min.js");
  const src = read("js/world.js");
  const camera = new THREE.PerspectiveCamera(58, 1.7, .2, 4400);
  camera.position.set(1010, 4, 20);
  camera.lookAt(1100, 2, 25);
  camera.rotateZ(.25);
  const ctx = {
    THREE, V3: THREE.Vector3, camera, sky: { position: camera.position.clone() },
    water: { visible: true }, scene: {}, state: "DRIVE", save: { gfx: 0 },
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

test("package.json and package-lock.json agree on engines.node >=20 and ROADMAP reflects vendored assets", () => {
  const pkg = JSON.parse(read("package.json"));
  const lock = JSON.parse(read("package-lock.json"));
  assert.equal(pkg.engines.node, ">=20");
  assert.equal(lock.packages[""].engines.node, pkg.engines.node);
  const rm = read("ROADMAP.md");
  assert.ok(!rm.includes("Loaded from Google Fonts and cdnjs"), "ROADMAP.md must not claim fonts/three.js are loaded from CDN");
});
