// On foot: getting out of the car, walking and running, not walking through things or into the sea, and getting
// back in. The game stays in the DRIVE state; the car stays where it was left.
const { test, expect } = require("./support/game");

async function parked(game, opts) {
  await game.open(opts);
  await game.driveOut();
  await game.park();
}
const foot = (game) =>
  game.eval(() => {
    const T = __T,
      F = T.FOOT,
      P = T.P;
    return {
      on: F.on,
      x: F.x,
      z: F.z,
      h: F.h,
      v: F.v,
      seen: !!F.m && F.m.G.visible,
      fromCar: Math.hypot(F.x - P.x, F.z - P.z),
      car: [P.x, P.z, Math.hypot(P.vx, P.vz)],
      state: T.state,
      prompt: document.getElementById("prompt").classList.contains("hide") ? null : document.getElementById("promptTxt").textContent,
    };
  });

// Capture before and after each scripted interval in one browser task.
// Separate evaluate() calls let real animation frames move the walker during the measurement.
const footMove = (game, n, held = {}) =>
  game.eval(
    ([n, held]) => {
      const T = __T, F = T.FOOT, P = T.P;
      const snap = () => ({ x: F.x, z: F.z, h: F.h, car: [P.x, P.z, Math.hypot(P.vx, P.vz)] });
      for (const k in held) T.keys[k] = held[k];
      const before = snap();
      for (let i = 0; i < n; i++) T.driveUpdate(1 / 60);
      for (const k in held) T.keys[k] = false;
      return { before, after: snap() };
    },
    [n, held]
  );

test.describe("on foot", () => {
  test("Space runs while held and returns to walking when released", async ({ game }) => {
    await parked(game);
    await game.key("f");
    const distance = ({ before, after }) => Math.hypot(after.x - before.x, after.z - before.z);
    expect(distance(await footMove(game, 120, { w: true, " ": true }))).toBeGreaterThan(8.5);
    expect(distance(await footMove(game, 120, { w: true }))).toBeLessThan(4.5);
  });

  test("F gets out beside the car; the car stays put while you walk, run, turn and step back", async ({ game, page }) => {
    await parked(game);
    await game.key("f");
    const a = await foot(game);
    expect([a.on, a.seen, a.state]).toEqual([true, true, "DRIVE"]);
    // standing beside the door, clear of the car's body
    expect(a.fromCar).toBeGreaterThan(1.2);
    expect(a.fromCar).toBeLessThan(2.6);
    await expect(page.locator("#speedo")).toBeHidden();
    await expect(page.locator("#chFoot")).toBeHidden();
    await expect(page.locator("#footStick")).toBeHidden();
    // 2 s walking: about 1.9 m/s, and the car hasn't moved
    const walk = await footMove(game, 120, { w: true });
    const walked = Math.hypot(walk.after.x - walk.before.x, walk.after.z - walk.before.z);
    expect(walked).toBeGreaterThan(3);
    expect(walked).toBeLessThan(4.2);
    expect(walk.after.car).toEqual([a.car[0], a.car[1], 0]);
    // 2 s running (Shift): measure only the simulated interval.
    const run = await footMove(game, 120, { w: true, shift: true });
    expect(Math.hypot(run.after.x - run.before.x, run.after.z - run.before.z)).toBeGreaterThan(8.5);
    // Steering turns; the brake steps back. Neither assertion includes idle browser frames.
    const turn = await footMove(game, 30, { d: true });
    expect(Math.abs(turn.after.h - turn.before.h)).toBeGreaterThan(0.8);
    await footMove(game, 20);
    const reverse = await footMove(game, 60, { s: true });
    const back = (reverse.after.x - reverse.before.x) * Math.sin(reverse.after.h) + (reverse.after.z - reverse.before.z) * Math.cos(reverse.after.h);
    expect(back).toBeLessThan(-0.8);
    expect(back).toBeGreaterThan(-1.4);
  });

  test("the get-in prompt and action are available immediately on exit, without an intervening frame", async ({ game }) => {
    await parked(game);
    const r = await game.eval(() => {
      const T = __T;
      const exited = T.footExit();
      const prompt = document.getElementById("prompt");
      const visible = !prompt.classList.contains("hide");
      const label = document.getElementById("promptTxt").textContent;
      // The real prompt action must already be installed, not just the DOM text.
      const actionReady = typeof T.promptAct === "function";
      if (actionReady) T.promptAct();
      return { exited, visible, label, actionReady, backInCar: !T.FOOT.on };
    });
    expect(r.exited).toBe(true);
    expect(r.visible).toBe(true);
    expect(r.label).toMatch(/^Get in · /);
    expect([r.actionReady, r.backInCar]).toEqual([true, true]);
  });

  test("GET OUT while the car rolls stops it first, up to 60 km/h; faster, or in a race, you stay in", async ({ game }) => {
    await parked(game);
    // at about 40 km/h, with W still held: the car brakes itself to a stop, then you're out (Jo Yee's video, 24 Nov
    // 2026: at 11 km/h it said "Stop the car first" and did nothing)
    const r = await game.eval(() => {
      const T = __T,
        P = T.P;
      for (let i = 0; i < 90; i++) {
        T.keys.w = true;
        T.driveUpdate(1 / 60);
      }
      const kmh = T.kphNow(),
        now = T.footExit();
      let t = 0;
      for (; t < 6 && !T.FOOT.on; t += 1 / 60) T.driveUpdate(1 / 60);
      T.keys.w = false;
      return { kmh, now, out: T.FOOT.on, t, stop: T.FOOT.stop };
    });
    expect(r.kmh, "km/h when GET OUT was pressed").toBeGreaterThan(20);
    expect(r.kmh).toBeLessThan(60);
    expect(r.now, "not out at once").toBe(false);
    expect(r.out, "out once stopped").toBe(true);
    expect(r.t, "seconds to stop and get out").toBeLessThan(3);
    expect(r.stop).toBe(0);
    await game.eval(() => __T.footEnter());
    // faster than 60 km/h it only says so, and the car drives on
    const f = await game.eval(() => {
      const T = __T;
      for (let i = 0; i < 900 && T.kphNow() < 75; i++) {
        T.keys.w = true;
        T.driveUpdate(1 / 60);
      }
      const now = T.footExit(),
        stop = T.FOOT.stop;
      for (let i = 0; i < 120; i++) T.driveUpdate(1 / 60);
      T.keys.w = false;
      return { now, stop, out: T.FOOT.on, kmh: T.kphNow() };
    });
    expect(f).toEqual({ now: false, stop: 0, out: false, kmh: expect.any(Number) });
    expect(f.kmh).toBeGreaterThan(60);
    await game.park();
    await game.eval(() => __T.startEvent(__T.EVENTS.find((E) => E.type === "race")));
    expect(await game.eval(() => __T.footExit())).toBe(false);
    await game.eval(() => __T.endEvent());
    await game.park();
    expect(await game.eval(() => __T.footExit())).toBe(true);
  });

  test("the camera never dips into a car beside you: turning on the spot, it rises over the roof", async ({ game }) => {
    await parked(game);
    const r = await game.eval(() => {
      const T = __T,
        P = T.P,
        F = T.FOOT,
        cam = T.camera,
        cs = Math.cos(P.h),
        sn = Math.sin(P.h);
      T.footExit();
      // stand against the car's side, level with its back wheels, and turn round twice
      F.x = P.x + cs * 1.35 - Math.sin(P.h) * 1.2;
      F.z = P.z - sn * 1.35 - Math.cos(P.h) * 1.2;
      let over = 0,
        worst = 9;
      for (let i = 0; i < 400; i++) {
        T.keys.a = true;
        T.driveUpdate(1 / 60);
        const dx = cam.position.x - P.x,
          dz = cam.position.z - P.z,
          lx = Math.abs(dx * cs - dz * sn),
          lz = Math.abs(dx * sn + dz * cs);
        if (lx < 0.95 && lz < 2.3) {
          over++;
          worst = Math.min(worst, cam.position.y - P.y);
        }
      }
      T.keys.a = false;
      return { over, worst: +worst.toFixed(2) };
    });
    expect(r.over, "frames with the camera over the car").toBeGreaterThan(10);
    // a car's roof is 1.3 to 1.9 m up; the camera used to pass through it at about 2 m (Jo Yee's video, 24 Nov 2026)
    expect(r.worst, "lowest the camera came over the car, m").toBeGreaterThan(2.3);
  });

  test("walls and parked traffic stop you, and so does the sea", async ({ game }) => {
    await parked(game);
    await game.key("f");
    // straight at the nearest building-sized obstacle, from 6 m out
    const r = await game.eval(() => {
      const T = __T,
        F = T.FOOT;
      let o = null,
        bd = 1e9;
      for (const a of T.OGRID.values())
        for (const q of a) {
          if (q.c || Math.min(q.hx, q.hz) < 2) continue;
          const d = Math.hypot(q.x - F.x, q.z - F.z);
          if (d < bd && T.footGround(q.x, q.z) > 0.5) {
            bd = d;
            o = q;
          }
        }
      // approach along the box's own x axis, so the wall is square on
      const ax = { x: o.cs, z: -o.sn };
      F.x = o.x + ax.x * (o.hx + 6);
      F.z = o.z + ax.z * (o.hx + 6);
      F.y = T.footGround(F.x, F.z);
      F.h = Math.atan2(-ax.x, -ax.z);
      // the car comes along so the walk isn't ended by "the car moved": park it well behind
      F.car = [T.P.x, T.P.z];
      T.keys.w = T.keys.shift = true;
      for (let i = 0; i < 300; i++) T.driveUpdate(1 / 60);
      T.keys.w = T.keys.shift = false;
      const lx = (F.x - o.x) * o.cs - (F.z - o.z) * o.sn,
        lz = (F.x - o.x) * o.sn + (F.z - o.z) * o.cs;
      return { on: F.on, outside: Math.abs(lx) >= o.hx + 0.3 || Math.abs(lz) >= o.hz + 0.3, lx, hx: o.hx };
    });
    expect(r.on).toBe(true);
    expect(r.outside, JSON.stringify(r)).toBe(true);
    // towards the sea from the shore: you stop at the water's edge
    const sea = await game.eval(() => {
      const T = __T,
        F = T.FOOT;
      // walk outwards from the island's middle until the ground is nearly at sea level
      let x = 0,
        z = 0,
        dir = Math.atan2(F.x, F.z) || 0.3;
      for (let d = 0; d < 6000; d += 2) {
        const qx = F.x + Math.sin(dir) * d,
          qz = F.z + Math.cos(dir) * d,
          g = T.footGround(qx, qz);
        if (g < 0.3 && g > -0.2) {
          x = qx;
          z = qz;
          break;
        }
      }
      if (!x && !z) return { found: false };
      F.x = x;
      F.z = z;
      F.y = T.footGround(x, z);
      F.h = dir;
      T.keys.w = T.keys.shift = true;
      for (let i = 0; i < 1200; i++) T.driveUpdate(1 / 60);
      T.keys.w = T.keys.shift = false;
      return { found: true, on: F.on, ground: T.footGround(F.x, F.z) };
    });
    expect(sea.found).toBe(true);
    expect(sea.on).toBe(true);
    expect(sea.ground).toBeGreaterThan(-0.4);
  });

  test("traffic stops for you when you stand in the road, and drives on when you step aside", async ({ game }) => {
    await parked(game);
    await game.key("f");
    const r = await game.eval(() => {
      const T = __T,
        F = T.FOOT;
      // one traffic car on a long straight road, 40 m back from where you stand in its lane; the rest are put away
      const t = T.TRAFFIC[0];
      for (const o of T.TRAFFIC) if (o !== t) { o.e = null; o.lost = false; o.wx = o.wz = 1e6; }
      const e = T.EDGES.filter((q) => q.type !== "drive" && q.len > 200).find((q) => { const a = T.edgePos(q, 60), b = T.edgePos(q, 140); return a.dx * b.dx + a.dz * b.dz > 0.995; });
      t.e = e; t.dir = 1; t.s = 60; t.lane = 0; t.lost = false; t.stopT = 0; t.passT = 0; t.waitT = 0; t.damage = 0;
      t.off = t.offCur = T.RT[e.type].lanes[0] * (T.save.side === "R" ? 1 : -1);
      t.base = t.v = 12;
      const q = T.edgePos(e, 100);
      F.x = q.x - q.dz * t.off; F.z = q.z + q.dx * t.off; F.y = T.footGround(F.x, F.z);
      // your own car is parked far from this road
      T.P.x = F.x + 300; T.P.z = F.z + 300; F.car = [T.P.x, T.P.z];
      let min = 1e9;
      for (let i = 0; i < 480; i++) { T.driveUpdate(1 / 60); min = Math.min(min, Math.hypot(t.wx - F.x, t.wz - F.z)); }
      const stopped = { v: t.v, gap: Math.hypot(t.wx - F.x, t.wz - F.z), min };
      // step off the road, to the side
      F.x += q.dx * 0 - q.dz * 8 * Math.sign(t.off || 1); F.z += q.dx * 8 * Math.sign(t.off || 1);
      for (let i = 0; i < 300; i++) T.driveUpdate(1 / 60);
      return { stopped, after: t.v, on: F.on };
    });
    expect(r.on).toBe(true);
    expect(r.stopped.v).toBeLessThan(0.2);
    // it pulls up short of you: it never touches you
    expect(r.stopped.min).toBeGreaterThan(3);
    expect(r.stopped.gap).toBeLessThan(12);
    expect(r.after).toBeGreaterThan(5);
  });

  test("near the car a prompt offers to get in; E gets in, and the car drives again", async ({ game, page }) => {
    await parked(game);
    await game.key("f");
    const a = await foot(game);
    expect(a.prompt).toMatch(/^Get in · /);
    // 8 m away: no prompt, and F does nothing
    await game.steps(260, { w: true });
    const far = await foot(game);
    expect(far.fromCar).toBeGreaterThan(5);
    expect(far.prompt).toBe(null);
    await game.key("f");
    expect((await foot(game)).on).toBe(true);
    // turn round and walk back
    await game.eval(() => {
      const T = __T,
        F = T.FOOT;
      F.h = Math.atan2(T.P.x - F.x, T.P.z - F.z);
    });
    await game.steps(200, { w: true });
    const back = await foot(game);
    // the car's body stops you beside it, within reach
    expect(back.fromCar).toBeLessThan(3.4);
    expect(back.prompt).toMatch(/^Get in · /);
    await game.key("e");
    const c = await foot(game);
    expect([c.on, c.seen, c.prompt]).toEqual([false, false, null]);
    await expect(page.locator("#speedo")).toBeVisible();
    await expect(page.locator("#chFoot")).toBeVisible();
    expect(await game.eval(() => document.getElementById("bG").textContent)).toBe("GAS");
    expect((await game.steps(120, { w: true })).kph).toBeGreaterThan(20);
  });

  test("moving the car from the map or the garage puts you back in it", async ({ game }) => {
    await parked(game);
    await game.key("f");
    await game.steps(60, { w: true });
    await game.eval(() => {
      __T.P.x += 40;
      __T.driveUpdate(1 / 60);
    });
    expect((await foot(game)).on).toBe(false);
    await game.park();
    await game.key("f");
    expect((await foot(game)).on).toBe(true);
    await game.eval(() => __T.setState("GARAGE"));
    expect((await foot(game)).on).toBe(false);
  });
});

test.describe("the character", () => {
  // The figure leaned about the world's x axis, not its own: forward when facing +z, but sideways when running
  // east or west and backwards facing -z (the owner saw it slant to the left as it ran)
  test("leans into a run the way it faces, never to one side", async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.park();
    await game.key("f");
    const r = await game.eval(() => {
      const T = __T,
        F = T.FOOT,
        G = F.m.G,
        out = [];
      const keep = { h: F.h, v: F.v, ph: F.ph };
      for (const h of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 2.4]) {
        Object.assign(F, { h, v: 5.5, ph: 0 });
        T.footPlace(0);
        G.updateMatrixWorld(true);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(G.getWorldQuaternion(new THREE.Quaternion()));
        out.push({ h, ahead: up.x * Math.sin(h) + up.z * Math.cos(h), side: up.x * Math.cos(h) - up.z * Math.sin(h) });
      }
      Object.assign(F, keep);
      T.footPlace(0);
      return out;
    });
    for (const p of r) {
      expect(p.ahead, `facing ${p.h.toFixed(2)}`).toBeGreaterThan(0.04);
      expect(Math.abs(p.side), `facing ${p.h.toFixed(2)}`).toBeLessThan(0.002);
    }
  });
  test("is a jointed figure of human height whose knees and elbows bend as it walks, and stand straight at rest", async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.park();
    await game.key("f");
    const r = await game.eval(() => {
      const T = __T,
        F = T.FOOT,
        m = F.m,
        box = new THREE.Box3().setFromObject(m.G),
        out = { h: box.max.y - box.min.y, w: box.max.x - box.min.x, parts: [m.legs.length, m.knees.length, m.arms.length, m.elbows.length] };
      const pose = () => [m.knees[0].rotation.x, m.knees[1].rotation.x, m.elbows[0].rotation.x];
      F.v = 0;
      F.ph = 0;
      T.footPlace(0);
      out.rest = pose();
      // through one stride at a walk: each knee bends in turn, never backwards
      let k0 = 0,
        k1 = 0,
        min = 9;
      F.v = 1.9;
      for (let i = 0; i <= 40; i++) {
        F.ph = (i / 40) * Math.PI * 2;
        T.footPlace(0);
        const p = pose();
        k0 = Math.max(k0, p[0]);
        k1 = Math.max(k1, p[1]);
        min = Math.min(min, p[0], p[1]);
        out.elbow = p[2];
      }
      Object.assign(out, { k0, k1, min });
      F.v = 0;
      F.ph = 0;
      return out;
    });
    expect(r.parts).toEqual([2, 2, 2, 2]);
    // about 1.76 m tall and under 0.7 m across the shoulders and arms
    expect(r.h).toBeGreaterThan(1.68);
    expect(r.h).toBeLessThan(1.85);
    expect(r.w).toBeLessThan(0.7);
    expect(r.rest[0]).toBeLessThan(0.1);
    expect(r.rest[2]).toBeGreaterThan(-0.25);
    expect(r.k0).toBeGreaterThan(0.5);
    expect(r.k1).toBeGreaterThan(0.5);
    expect(r.min).toBeGreaterThanOrEqual(0);
    expect(r.elbow).toBeLessThan(-0.5);
  });
});

for (const [orientation, viewport] of Object.entries({
  "360 × 780 portrait": { width: 360, height: 780 },
  "412 × 860 portrait": { width: 412, height: 860 },
  landscape: { width: 844, height: 390 },
})) {
  test.describe(`on foot, on a phone in ${orientation}`, () => {
    test.use({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

    test("the left stick replaces the driving pads and moves toward screen right at walking or running speed", async ({ game, page }) => {
      await parked(game);
      const stick = page.locator("#footStick");
      const drivePads = ["#bL", "#bR", "#bG", "#bB", "#bH"];
      for (const pad of drivePads) await expect(page.locator(pad)).toBeVisible();
      await expect(stick).toBeHidden();
      await page.locator("#chFoot").tap();
      expect((await foot(game)).on).toBe(true);
      for (const pad of drivePads) await expect(page.locator(pad)).toBeHidden();
      await expect(stick).toBeVisible();
      const bounds = await stick.boundingBox();
      expect(bounds.x + bounds.width).toBeLessThan(viewport.width / 2);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);
      await expect(page.locator("#prompt")).toBeVisible();
      await page.locator("#prompt").tap();
      expect((await foot(game)).on).toBe(false);
      for (const pad of drivePads) await expect(page.locator(pad)).toBeVisible();
      await expect(page.locator("#bG")).toHaveText("GAS");
      await expect(stick).toBeHidden();
      await page.locator("#chFoot").tap();

      const result = await game.eval(() => {
        const T = __T, F = T.FOOT, P = T.P;
        P.x += 50;
        F.car = [P.x, P.z];
        const el = document.getElementById("footStick");
        const box = el.getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2;
        const point = (type, right, up = 0) => el.dispatchEvent(new PointerEvent(type, {
          pointerType: "touch", pointerId: 41, clientX: cx + right * box.width / 2, clientY: cy - up * box.height / 2,
          bubbles: true, cancelable: true,
        }));
        const step = n => { for (let i = 0; i < n; i++) T.driveUpdate(1 / 60); };
        const pitch = (type, dy) => document.getElementById("c").dispatchEvent(new PointerEvent(type, {
          pointerType: "touch", pointerId: 42, clientX: innerWidth * 0.66, clientY: innerHeight * 0.4 + dy,
          bubbles: true, cancelable: true,
        }));
        const right = new THREE.Vector3().setFromMatrixColumn(T.camera.matrixWorld, 0);
        const x = F.x, z = F.z;
        point("pointerdown", 0);
        point("pointermove", 0.5);
        step(12);
        // facing the stick by now: it turns at 630 degrees a second, a quarter turn in about 9 frames
        const settled = { x: F.x, z: F.z };
        step(6);
        const walked = [(F.x - x) * right.x + (F.z - z) * right.z, F.v];
        const afterWalk = { x: F.x, z: F.z };
        // Tilt the view with a second finger while the stick is held.
        pitch("pointerdown", 0);
        pitch("pointermove", 32);
        point("pointermove", 1, 0.22);
        step(24);
        const ran = [(F.x - x) * right.x + (F.z - z) * right.z, F.v];
        const turn = Math.atan2(F.x - afterWalk.x, F.z - afterWalk.z) - Math.atan2(afterWalk.x - settled.x, afterWalk.z - settled.z);
        const changedBearing = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
        pitch("pointerup", 32);
        point("pointercancel", 1);
        step(30);
        return { walked, ran, changedBearing, stopped: F.v };
      });
      expect(result.walked[0]).toBeGreaterThan(0.2);
      expect(result.walked[1]).toBeCloseTo(1.9);
      expect(result.ran[0]).toBeGreaterThan(result.walked[0] + 1);
      expect(result.ran[1]).toBeGreaterThan(4.5);
      expect(result.changedBearing).toBeGreaterThan(0.1);
      expect(result.changedBearing).toBeLessThan(0.4);
      expect(result.stopped).toBe(0);
    });
  });
}

test.describe("on-foot camera touch gestures", () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test("a touch just inside the bottom rim starts the stick even when hit testing rounds down the screen", async ({ game, page }) => {
    await parked(game);
    await page.locator("#chFoot").tap();
    const cdp = await page.context().newCDPSession(page);
    const b = await page.locator("#footStick").boundingBox();
    const p = { id: 1, x: b.x + b.width / 2, y: b.y + b.height - 0.4 };
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [p] });
    const amount = await page.evaluate(() => FOOT_TOUCH.stick?.amount ?? 0);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect(amount).toBeGreaterThan(0.95);
    expect(await page.evaluate(() => FOOT_TOUCH.stick)).toBeNull();
  });

  test("a new stick press before the next frame uses the new screen heading", async ({ game, page }) => {
    await parked(game);
    await page.locator("#chFoot").tap();
    // Model two pointer events between simulation frames on a slow phone.
    await page.evaluate(() => new Promise(resolve => {
      requestAnimationFrame(resolve);
      window.requestAnimationFrame = () => 0;
    }));
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, touchPoints = []) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    const b = await page.locator("#footStick").boundingBox();
    const press = { id: 1, x: b.x + b.width * 0.85, y: b.y + b.height / 2 };
    await page.evaluate(() => {
      FOOT.x = HOUSE.x - 22; FOOT.z = HOUSE.z; FOOT.y = footGround(FOOT.x, FOOT.z);
      FOOT.h = FOOT.cy = 0; FOOT.v = 0; footCam(0, true);
    });
    await touch("touchStart", [press]);
    const turn = await page.evaluate(() => {
      const start = footViewYaw();
      for (let i = 0; i < 45; i++) footUpdate(1 / 30);
      return Math.abs(wrapA(footViewYaw() - start));
    });
    expect(turn).toBeGreaterThan(0.8);
    await touch("touchEnd");
    await touch("touchStart", [{ ...press, id: 2, x: b.x + b.width / 2, y: b.y + b.height * 0.15 }]);
    const headingError = await page.evaluate(() => {
      const { x, z } = FOOT, yaw = footViewYaw();
      footUpdate(1 / 30);
      return Math.abs(wrapA(Math.atan2(FOOT.x - x, FOOT.z - z) - yaw));
    });
    await touch("touchEnd");
    expect(headingError).toBeLessThan(0.04);
  });

  test("holding the stick swings the camera behind the walk after half a second, and the walk stays straight", async ({ game, page }) => {
    await parked(game);
    await page.locator("#chFoot").tap();
    await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(resolve); window.requestAnimationFrame = () => 0; }));
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, touchPoints = []) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    const box = await page.locator("#footStick").boundingBox();
    const stickAt = (angle) => ({
      id: 1,
      x: box.x + box.width * (0.5 + 0.45 * Math.sin(angle)),
      y: box.y + box.height * (0.5 - 0.45 * Math.cos(angle)),
    });
    const reset = () => page.evaluate(() => {
      footTouchReset();
      const F = FOOT;
      F.x = HOUSE.x - 22; F.z = HOUSE.z; F.y = footGround(F.x, F.z);
      F.h = F.cy = Math.PI / 2; F.v = 0;
      footCam(0, true);
    });
    const hold = (angle, frames, earlyFrames = 0) => page.evaluate(([angle, frames, earlyFrames]) => {
      const F = FOOT, delta = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
      const course = Math.PI / 2 - angle;
      let distance = 0, drift = 0, bodyTurn = 0, viewTurn = 0, early = 0;
      for (let i = 0; i < frames; i++) {
        const { x, z, h, cy } = F;
        footUpdate(1 / 60);
        distance += Math.hypot(F.x - x, F.z - z);
        if (i > 8) drift = Math.max(drift, delta(Math.atan2(F.x - x, F.z - z), course));
        bodyTurn = Math.max(bodyTurn, delta(F.h, h));
        const turn = delta(F.cy, cy);
        viewTurn = Math.max(viewTurn, turn);
        if (i < earlyFrames) early = Math.max(early, turn);
      }
      return { distance, drift, bodyTurn, viewTurn, early, behind: delta(F.cy, F.h), courseBehind: delta(F.cy, course) };
    }, [angle, frames, earlyFrames]);

    const holds = [];
    for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      await reset();
      await touch("touchStart", [stickAt(angle)]);
      await touch("touchMove", [stickAt(angle)]);
      const held = await hold(angle, 180, 24);
      await touch("touchEnd");
      const released = await hold(angle, 180);
      holds.push({ angle, ...held, viewTurn: Math.max(held.viewTurn, released.viewTurn), behind: released.behind });
    }

    await reset();
    await touch("touchStart", [stickAt(0)]);
    await touch("touchMove", [stickAt(0)]);
    await hold(0, 4);
    const circle = [];
    for (let i = 1; i <= 36; i++) {
      const angle = i * Math.PI / 18;
      await touch("touchMove", [stickAt(angle)]);
      circle.push(await hold(angle, 1));
    }
    await touch("touchEnd");

    await reset();
    await touch("touchStart", [stickAt(Math.PI / 2)]);
    await touch("touchMove", [stickAt(Math.PI / 2)]);
    await hold(Math.PI / 2, 12);
    const beforeLook = await page.evaluate(() => FOOT.cy);
    await touch("touchStart", [stickAt(Math.PI / 2), { id: 2, x: 530, y: 165 }]);
    await touch("touchMove", [stickAt(Math.PI / 2), { id: 2, x: 670, y: 165 }]);
    const dual = await page.evaluate(() => {
      const delta = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
      const forward = new THREE.Vector3();
      let error = 0;
      for (let i = 0; i < 36; i++) {
        const { x, z } = FOOT;
        footUpdate(1 / 60);
        camera.getWorldDirection(forward);
        const view = Math.atan2(forward.x, forward.z);
        error = Math.max(error, delta(view - Math.atan2(FOOT.x - x, FOOT.z - z), Math.PI / 2));
      }
      return error;
    });
    const lookYaw = await page.evaluate((yaw) => Math.abs(Math.atan2(Math.sin(FOOT.cy - yaw), Math.cos(FOOT.cy - yaw))), beforeLook);
    await touch("touchEnd");
    await cdp.detach();

    for (const { angle, distance, drift, bodyTurn, viewTurn, early, courseBehind, behind } of holds) {
      expect(distance, `distance at angle ${angle}`).toBeGreaterThan(12);
      expect(drift, `world drift at angle ${angle}`).toBeLessThanOrEqual(Math.PI / 36);
      expect(early, `view held for the first 0.4 s at angle ${angle}`).toBeLessThan(0.02);
      expect(bodyTurn, `turn in one frame at angle ${angle}`).toBeLessThanOrEqual(11 / 60 + 1e-6);
      expect(viewTurn, `view turn in one frame at angle ${angle}`).toBeLessThanOrEqual(2.1 / 60 + 1e-6);
      expect(courseBehind, `camera behind the walk after 3 s at angle ${angle}`).toBeLessThan(0.12);
      expect(behind, `view behind you 3 s after release at angle ${angle}`).toBeLessThan(0.1);
    }
    expect(Math.max(...circle.map(point => point.drift))).toBeLessThan(Math.PI / 9);
    expect(Math.max(...circle.map(point => point.bodyTurn))).toBeLessThan(Math.PI / 6);
    expect(lookYaw).toBeGreaterThan(0.55);
    expect(dual).toBeLessThan(Math.PI / 36);
  });

  test("walking backwards into a post keeps the camera out and the head on screen", async ({ game, page }) => {
    await parked(game);
    await page.locator("#chFoot").tap();
    await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(resolve); window.requestAnimationFrame = () => 0; }));
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, touchPoints = []) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    for (const [x, z, face] of [[583, 46, -1.61], [790, 40, 5.89]]) {
      await page.evaluate(([x, z, face]) => {
        footTouchReset();
        FOOT.x = x; FOOT.z = z; FOOT.y = footGround(x, z); FOOT.h = FOOT.cy = face; FOOT.v = 0;
        footCam(0, true);
      }, [x, z, face]);
      const box = await page.locator("#footStick").boundingBox();
      const back = { id: 1, x: box.x + box.width / 2, y: box.y + box.height * 0.95 };
      await touch("touchStart", [back]);
      await touch("touchMove", [back]);
      const seen = await page.evaluate(() => {
        let minD = 99, head = 9;
        for (let i = 0; i < 150; i++) {
          footUpdate(1 / 60);
          minD = Math.min(minD, Math.hypot(camera.position.x - FOOT.x, camera.position.z - FOOT.z));
          const h = new THREE.Vector3(FOOT.x, FOOT.y + 1.7, FOOT.z).project(camera);
          head = Math.min(head, 1 - Math.abs(h.y), 1 - Math.abs(h.x));
        }
        return { minD, head };
      });
      await touch("touchEnd");
      expect(seen.minD, `camera distance at ${x},${z}`).toBeGreaterThanOrEqual(1.95);
      expect(seen.head, `head on screen at ${x},${z}`).toBeGreaterThan(0);
    }
    await cdp.detach();
  });

  for (const [mode, path] of [["Classic", "/index.html"], ["Enhanced World", "/index.html?models=glb&char=glb"]]) {
    test(`walking backwards into a wall keeps the camera outside it (${mode})`, async ({ game, page }) => {
      await parked(game, { path });
      await page.locator("#chFoot").tap();
      await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(resolve); window.requestAnimationFrame = () => 0; }));
      const cdp = await page.context().newCDPSession(page);
      const touch = (type, touchPoints = []) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      for (const [label, x, z, face] of [
        ["home", 430, -405.6, 0],
        ["terrace", 580.7, -41, Math.PI / 2],
        ["warehouse", 749.7, -97, Math.PI / 2],
      ]) {
        await page.evaluate(([x, z, face]) => {
          footTouchReset();
          FOOT.x = x; FOOT.z = z; FOOT.y = footGround(x, z); FOOT.h = FOOT.cy = face; FOOT.v = 0;
          footCam(0, true);
        }, [x, z, face]);
        const box = await page.locator("#footStick").boundingBox();
        const back = { id: 1, x: box.x + box.width / 2, y: box.y + box.height * 0.95 };
        await touch("touchStart", [back]);
        await touch("touchMove", [back]);
        const seen = await page.evaluate(() => {
          let inside = 0, head = 9;
          for (let i = 0; i < 180; i++) {
            footUpdate(1 / 60);
            camera.updateMatrixWorld();
            if (footCamWallHit(camera.position.x, camera.position.z, FOOT.x, FOOT.z)) inside++;
            const h = new THREE.Vector3(FOOT.x, FOOT.y + 1.7, FOOT.z).project(camera);
            head = Math.min(head, 1 - Math.abs(h.y), 1 - Math.abs(h.x));
          }
          return { inside, head };
        });
        await touch("touchEnd");
        expect(seen.inside, `${label} camera inside the wall`).toBe(0);
        expect(seen.head, `${label} head on screen`).toBeGreaterThan(0);
      }
      await cdp.detach();
    });
  }

  for (const [rig, path] of [["procedural", "/index.html"], ["GLB", "/index.html?models=glb&char=glb"]]) test(`a lock aims the arm without turning the walker off the stick (${rig})`, async ({ game, page }) => {
    await parked(game, { path });
    await page.locator("#chFoot").tap();
    if (rig === "GLB") await page.waitForFunction(() => CHAR_GLB.ready);
    const result = await game.eval(() => {
      const { FOOT: F, HOUSE, GUN, driveUpdate } = __T;
      const pick = gunPick, alreadyArmed = save.armed, cooldown = GUN.cool;
      const setFire = (held) => { if (CHAR_GLB.ready) GP.fire = held; else keys.g = held; };
      const stick = document.getElementById("footStick"), b = stick.getBoundingClientRect();
      const send = (type) => stick.dispatchEvent(new PointerEvent(type, {
        pointerType: "touch", pointerId: 62, clientX: b.x + b.width * 0.75, clientY: b.y + b.height / 2,
        bubbles: true, cancelable: true,
      }));
      try {
        save.armed = true;
        GUN.cool = 10;
        F.x = HOUSE.x - 22;
        F.z = HOUSE.z;
        F.y = footGround(F.x, F.z);
        F.h = F.cy = Math.PI / 2;
        footCam(0, true);
        // Keep a target just off the walking bearing without relying on a traffic spawn or NPC movement.
        let targetYaw = 0.45;
        const pickTarget = () => ({ k: "ped", x: F.x + Math.sin(targetYaw) * 5, z: F.z + Math.cos(targetYaw) * 5, o: { y: F.y } });
        gunPick = pickTarget;
        const armBearing = () => {
          if (!CHAR_GLB.ready) return F.m.arms[0].rotation.y + F.h;
          const { upperArmR, forearmR } = CHAR_GLB.bones;
          const arm = forearmR.getWorldPosition(new THREE.Vector3()).sub(upperArmR.getWorldPosition(new THREE.Vector3()));
          return Math.atan2(arm.x, arm.z);
        };
        const ammo = GUN.ammo;
        send("pointerdown");
        // turned to face the stick first (a quarter turn at 630 degrees a second)
        for (let i = 0; i < 12; i++) driveUpdate(1 / 60);
        const { x, z } = F;
        setFire(true);
        for (let i = 0; i < 30; i++) driveUpdate(1 / 60);
        const offset = F.m.G.rotation.y - Math.atan2(F.x - x, F.z - z);
        const locked = !!GUN.lock, aimed = armBearing();
        targetYaw = 0;
        gunFoot(0, true);
        const armTurn = aimed - armBearing();

        send("pointerup");
        F.v = 0;
        setFire(false);
        gunPick = () => null;
        if (CHAR_GLB.ready) charGlbPlay("Idle", 0);
        // The idle mixer can sample the same pose twice. Removing a lock must still restore it.
        const idleFrame = () => { footPlace(0, 0); gunFoot(0); };
        gunFoot(0.6);
        const shoulder = CHAR_GLB.ready ? CHAR_GLB.bones.upperArmR : F.m.arms[0];
        idleFrame();
        idleFrame();
        const rest = shoulder.quaternion.clone();
        gunPick = pickTarget;
        targetYaw = 0.45;
        setFire(true);
        gunFoot(0, true);
        const poseChange = rest.angleTo(shoulder.quaternion);
        setFire(false);
        gunPick = () => null;
        gunFoot(0.6);
        idleFrame();
        return {
          locked, ammoUsed: ammo - GUN.ammo,
          bodyError: Math.abs(Math.atan2(Math.sin(offset), Math.cos(offset))),
          armYaw: Math.atan2(Math.sin(armTurn), Math.cos(armTurn)),
          poseChange, poseError: rest.angleTo(shoulder.quaternion),
        };
      } finally {
        send("pointerup");
        setFire(false);
        GUN.cool = cooldown;
        gunPick = pick;
        save.armed = alreadyArmed;
      }
    });
    expect(result.locked).toBe(true);
    expect(result.ammoUsed).toBe(0);
    expect(result.bodyError).toBeLessThan(0.01);
    expect(result.armYaw).toBeCloseTo(0.45);
    expect(result.poseChange).toBeGreaterThan(0.4);
    expect(result.poseError).toBeLessThan(0.01);
  });

  test("armed stick running stays lowered until FIRE and stops aiming after release", async ({ game, page }) => {
    await parked(game);
    await page.locator("#chFoot").tap();
    await game.eval(() => {
      const { FOOT: F, HOUSE, GUN } = __T;
      save.armed = true;
      GUN.ammo = 48;
      F.x = HOUSE.x - 22;
      F.z = HOUSE.z;
      F.y = footGround(F.x, F.z);
      F.h = F.cy = Math.PI / 2;
      footCam(0, true);
    });
    await expect(page.locator("#bF")).toBeVisible();
    const result = await game.eval(() => {
      const { FOOT: F, TRAFFIC, GUN, driveUpdate } = __T;
      const pick = gunPick, target = TRAFFIC.find(t => !t.cop);
      const stick = document.getElementById("footStick"), fire = document.getElementById("bF");
      const send = (el, type, id, right = 0) => {
        const b = el.getBoundingClientRect();
        el.dispatchEvent(new PointerEvent(type, {
          pointerType: "touch", pointerId: id, clientX: b.x + b.width * (0.5 + right / 2),
          clientY: b.y + b.height / 2, bubbles: true, cancelable: true,
        }));
      };
      const step = n => { for (let i = 0; i < n; i++) driveUpdate(1 / 60); };
      const state = () => ({
        lock: !!GUN.lock, ring: GUN.ring.visible, aim: F.m.arms[0].rotation.x < -1.2, ammo: GUN.ammo,
      });
      try {
        // Keep an eligible target near the travel bearing without depending on live traffic movement.
        gunPick = () => ({ k: "car", x: F.x + 2, z: F.z + 5, y: 1, o: target });
        send(stick, "pointerdown", 64, 0.9);
        step(75);
        const running = { ...state(), speed: F.v };
        const { x, z } = F;
        send(fire, "pointerdown", 65);
        step(24);
        const firing = {
          ...state(), right: F.z - z, sideways: F.x - x,
          bodyError: Math.abs(wrapA(F.m.G.rotation.y - Math.atan2(F.x - x, F.z - z))),
        };
        send(fire, "pointerup", 65);
        step(28);
        const linger = state();
        step(4);
        return { running, firing, linger, released: state() };
      } finally {
        send(fire, "pointerup", 65);
        send(stick, "pointerup", 64);
        gunPick = pick;
      }
    });
    expect(result.running).toMatchObject({ lock: false, ring: false, aim: false, ammo: 48 });
    expect(result.running.speed).toBeGreaterThan(4.5);
    expect(result.firing).toMatchObject({ lock: true, ring: true, aim: true });
    expect(result.firing.ammo).toBeLessThan(48);
    expect(result.firing.right).toBeGreaterThan(1.5);
    expect(Math.abs(result.firing.sideways)).toBeLessThan(0.1);
    expect(result.firing.bodyError).toBeLessThan(0.01);
    expect(result.linger).toEqual({ lock: true, ring: true, aim: true, ammo: result.firing.ammo });
    expect(result.released).toEqual({ lock: false, ring: false, aim: false, ammo: result.firing.ammo });
  });

  test("real touch hits the right-hand canvas and the left stick keeps capture outside its ring", async ({ game, page }) => {
    await parked(game);
    await page.locator("#chFoot").tap();
    const startYaw = await game.eval(() => {
      const { FOOT, P, GUN } = __T;
      P.x += 50;
      FOOT.car = [P.x, P.z];
      save.armed = true;
      GUN.ammo = GUN.max;
      return FOOT.cy;
    });
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, touchPoints = []) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    const fire = page.locator("#bF");
    await expect(fire).toBeVisible();
    const fireBox = await fire.boundingBox();
    const look = { x: fireBox.x + fireBox.width / 2, y: fireBox.y - 10, id: 1 };
    await touch("touchStart", [look]);
    try {
      await touch("touchMove", [{ ...look, x: look.x - 140 }]);
      const turn = await game.eval((startYaw) => {
        for (let i = 0; i < 45; i++) __T.driveUpdate(1 / 60);
        const delta = __T.FOOT.cy - startYaw;
        return Math.atan2(Math.sin(delta), Math.cos(delta));
      }, startYaw);
      expect(turn).toBeGreaterThan(0.55);
    } finally {
      await touch("touchEnd");
    }

    const box = await page.locator("#footStick").boundingBox();
    const stick = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 2 };
    const before = await game.eval(() => {
      const { FOOT, camera } = __T;
      const forward = camera.getWorldDirection(new THREE.Vector3());
      return { x: FOOT.x, z: FOOT.z, fx: forward.x, fz: forward.z };
    });
    await touch("touchStart", [stick]);
    try {
      await touch("touchMove", [{ ...stick, y: box.y - 8 }]);
      const motion = await game.eval(({ x, z, fx, fz }) => {
        for (let i = 0; i < 30; i++) __T.driveUpdate(1 / 60);
        const { FOOT } = __T;
        return { forward: (FOOT.x - x) * fx + (FOOT.z - z) * fz, speed: FOOT.v };
      }, before);
      expect(motion.forward).toBeGreaterThan(1);
      expect(motion.speed).toBeGreaterThan(4.5);
      expect(await game.eval(() => __T.GUN.ammo)).toBe(48);
    } finally {
      await touch("touchEnd");
      await cdp.detach();
    }
  });

  test("a right drag orbits while stationary, holds for 1.5 s of walking, then eases back behind you", async ({ game, page }) => {
    await parked(game);
    await page.locator("#chFoot").tap();
    const result = await game.eval(() => {
      const T = __T, F = T.FOOT, P = T.P, canvas = document.getElementById("c");
      P.x += 50;
      F.car = [P.x, P.z];
      const step = n => { for (let i = 0; i < n; i++) T.driveUpdate(1 / 60); };
      const send = (element, type, id, x, y) => element.dispatchEvent(new PointerEvent(type, {
        pointerType: "touch", pointerId: id, clientX: x, clientY: y, bubbles: true, cancelable: true,
      }));
      const angleDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
      const yaw = () => F.cy, pitch = () => T.camera.position.y - F.y;
      step(45);
      const originalYaw = yaw(), originalPitch = pitch(), originalHeading = F.h;
      send(canvas, "pointerdown", 51, 100, 160);
      send(canvas, "pointermove", 51, 240, 215);
      send(canvas, "pointerup", 51, 240, 215);
      step(30);
      const leftDrag = angleDiff(yaw(), originalYaw);
      send(canvas, "pointerdown", 52, 535, 160);
      send(canvas, "pointermove", 52, 675, 215);
      step(45);
      const lookedYaw = yaw(), pitchDelta = pitch() - originalPitch;
      step(120);
      const idleDrift = angleDiff(yaw(), lookedYaw), turn = angleDiff(F.h, originalHeading);
      const stick = document.getElementById("footStick");
      const b = stick.getBoundingClientRect();
      send(stick, "pointerdown", 53, b.x + b.width * 0.25, b.y + b.height / 2);
      step(80);
      const beforeReturn = angleDiff(yaw(), lookedYaw), heldPitch = FOOT_TOUCH.pitch;
      step(27);
      const heldYaw = angleDiff(yaw(), lookedYaw), startedOffCenter = angleDiff(F.h, yaw()), returningPitch = FOOT_TOUCH.pitch;
      send(stick, "pointerup", 53, b.x + b.width * 0.25, b.y + b.height / 2);
      step(20);
      const returning = angleDiff(F.h, yaw());
      step(60);
      const centered = angleDiff(F.h, yaw());
      send(canvas, "pointerup", 52, 675, 215);
      return { leftDrag, look: angleDiff(lookedYaw, originalYaw), pitchDelta, turn, idleDrift, beforeReturn, heldYaw, heldPitch, returningPitch, startedOffCenter, returning, centered };
    });
    expect(result.leftDrag).toBeLessThan(0.02);
    expect(result.look).toBeGreaterThan(0.55);
    expect(result.pitchDelta).toBeGreaterThan(0.15);
    expect(result.turn).toBeLessThan(0.02);
    expect(result.idleDrift).toBeLessThan(0.03);
    expect(result.beforeReturn).toBeLessThan(0.03);
    // 17 frames after the look was let go (1.5 s of walking), the view is coming back round, at no more than 120 a second
    expect(result.heldYaw).toBeGreaterThan(0.1);
    expect(result.heldYaw).toBeLessThanOrEqual((2.1 * 17) / 60 + 0.01);
    expect(result.heldPitch).toBeGreaterThan(0.2);
    expect(result.returningPitch).toBeLessThan(result.heldPitch - 0.05);
    expect(result.startedOffCenter).toBeGreaterThan(0.9);
    expect(result.returning).toBeLessThan(result.startedOffCenter - 0.3);
    expect(result.centered).toBeLessThan(0.06);
  });
});

test("stopping in Old Quay leaves both soles on the visible paving", async ({ game }) => {
  await parked(game);
  await game.key("f");
  const samples = await game.eval(() => {
    const T = __T, F = T.FOOT;
    // Cast onto the built town, independently of the walker's height calculation.
    const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
    const point = new THREE.Vector3(), clearance = [];
    const [plazaX] = T.QUAY.fountain;
    T.scene.updateMatrixWorld(true);
    const paving = T.scene.children.filter(o => o.isMesh && o.receiveShadow && o.material.isMeshLambertMaterial && o.material.vertexColors);
    for (const [x,z] of [[plazaX + 4, 118], [plazaX + 21, 118], [plazaX + 25, 118], [655, -78], [590, 110]]) {
      F.x=x; F.z=z; F.y=T.footGround(x,z); F.h=0; F.v=1.9;
      for(let i=0;i<50;i++) T.driveUpdate(1/60);
      F.m.G.updateMatrixWorld(true);
      for(const knee of F.m.knees){
        const shoe=knee.children[1], vertices=shoe.geometry.attributes.position;
        let lowest=Infinity;
        for(let i=0;i<vertices.count;i++){
          point.fromBufferAttribute(vertices,i).applyMatrix4(shoe.matrixWorld);
          lowest=Math.min(lowest,point.y);
        }
        shoe.getWorldPosition(point);
        ray.set(point,down); ray.far=1;
        const hit=ray.intersectObjects(paving)[0];
        if(!hit) throw Error('No surface beneath shoe');
        clearance.push(lowest-hit.point.y);
      }
      if(F.v!==0) throw Error('Walker did not stop');
    }
    return clearance;
  });
  expect(Math.min(...samples)).toBeGreaterThanOrEqual(-0.003);
  expect(Math.max(...samples)).toBeLessThan(0.025);
});
