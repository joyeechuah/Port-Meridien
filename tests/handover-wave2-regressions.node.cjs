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
