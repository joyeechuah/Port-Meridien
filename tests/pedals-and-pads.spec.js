// What the pedals, the on-screen buttons, a controller and tilt tell the car: a finger between two buttons, the brake in a
// slide, the handbrake with AUTO GAS, leaving the garage, resting with TILT STEERING on, and the lane DRIVING ASSIST holds
// once it is switched back on. Found by source audits on 31 Dec 2026 and reproduced here.
const { test, expect } = require("./support/game");

// a car standing on the island's longest highway with nothing pressed; kph: already rolling
const PUT = (kph) => {
  const T = __T,
    P = T.P,
    e = T.EDGES.filter((e) => e.type === "highway").sort((a, b) => b.len - a.len)[0],
    q = T.edgePos(e, e.len / 2);
  for (const t of T.TRAFFIC) {
    t.e = null;
    t.c.G.visible = false;
    t.wx = t.wz = 1e6;
  }
  for (const k in T.keys) T.keys[k] = false;
  P.x = q.x;
  P.z = q.z;
  T.resetToRoad(false);
  P.h = Math.atan2(q.dx, q.dz);
  P.vx = (q.dx * kph) / 3.6;
  P.vz = (q.dz * kph) / 3.6;
};

test.describe("pedals", () => {
  test.beforeEach(async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.eval(PUT, 0);
    await game.eval(() => {
      const T = __T;
      T.save.auto = false;
      T.save.assist = false;
      window.fwd = () => (T.P.vx * Math.sin(T.P.h) + T.P.vz * Math.cos(T.P.h)) * 3.6;
      window.run = (n, keys) => {
        for (const k of ["w", "s", "d", "a", " "]) T.keys[k] = !!keys[k];
        for (let i = 0; i < n; i++) T.stepPlayer(1 / 60);
        for (const k in T.keys) T.keys[k] = false;
      };
    });
  });

  test("with AUTO GAS on, the handbrake holds a standing car: it pulled away to 33 km/h", async ({ game }) => {
    const r = await game.eval(() => {
      const T = __T;
      T.save.auto = true;
      const held = (run(120, { " ": 1 }), fwd());
      // still waiting for the driver, as after any reset
      const waiting = (run(60, {}), fwd());
      // gas starts it
      const going = (run(120, { w: 1 }), run(60, {}), fwd());
      T.save.auto = false;
      return { held, waiting, going };
    });
    expect(Math.abs(r.held), "km/h, handbrake held for 2 s after a reset").toBeLessThan(0.5);
    expect(Math.abs(r.waiting), "km/h, let go again").toBeLessThan(0.5);
    expect(r.going, "km/h once started").toBeGreaterThan(40);
  });

  for (const fps of [30, 60, 120])
    test(`with AUTO GAS on, the handbrake slows a moving car: it sped up from 80 to 108 km/h (${fps} steps a second)`, async ({ game }) => {
      const r = await game.eval(
        ([put, fps]) => {
          const T = __T,
            P = T.P,
            step = (s) => {
              for (let i = 0; i < s * fps; i++) T.stepPlayer(1 / fps);
              return fwd();
            },
            out = {};
          for (const assist of [false, true])
            for (const kph of [10, 11, 40, 80]) {
              new Function("return " + put)()(kph);
              T.save.auto = true;
              T.save.assist = assist;
              // a press of the gas starts it after the reset, as in play
              T.keys.w = true;
              T.stepPlayer(1 / fps);
              T.keys.w = false;
              T.keys[" "] = true;
              const held = step(2);
              T.keys[" "] = false;
              out[`${kph} km/h, assist ${assist}`] = { kph, held, after: step(2) };
            }
          // gas you hold yourself still pulls against it, for a drift
          new Function("return " + put)()(60);
          T.save.assist = T.save.auto = false;
          T.keys.w = T.keys[" "] = true;
          step(0.5);
          out.own = P.thr;
          T.keys.w = T.keys[" "] = false;
          return out;
        },
        [PUT.toString(), fps]
      );
      const { own, ...rest } = r;
      for (const [name, x] of Object.entries(rest)) {
        expect(x.held, `${name}: km/h after 2 s of handbrake`).toBeLessThan(Math.max(1, x.kph - 10));
        expect(x.after, `${name}: km/h 2 s after letting go of it`).toBeGreaterThan(x.held + 15);
      }
      expect(own, "throttle with GAS and the handbrake held").toBeGreaterThan(0.9);
    });

  for (const fps of [30, 60, 120])
    test(`the brake slows a car sliding sideways, and doesn't put it in reverse (${fps} steps a second)`, async ({ game }) => {
      const r = await game.eval((fps) => {
        const T = __T,
          P = T.P,
          step = (s) => {
            for (let i = 0; i < s * fps; i++) T.stepPlayer(1 / fps);
          },
          v = { x: Math.sin(P.h) * 20, z: Math.cos(P.h) * 20 };
        // across the road at 72 km/h, nothing along its nose
        P.h += Math.PI / 2;
        P.vx = v.x;
        P.vz = v.z;
        T.keys.s = true;
        let back = 0;
        for (let i = 0; i < fps * 2; i++) {
          T.stepPlayer(1 / fps);
          back = Math.min(back, fwd());
        }
        const kph = Math.hypot(P.vx, P.vz) * 3.6;
        T.keys.s = false;
        step(0.1);
        T.keys.s = true;
        step(1);
        T.keys.s = false;
        return { back, kph, again: fwd() };
      }, fps);
      expect(r.back, "km/h backwards while the brake was held").toBeGreaterThan(-1);
      expect(r.kph, "km/h after 2 s").toBeLessThan(1);
      expect(r.again, "km/h, let go and pressed again at a standstill").toBeLessThan(-3);
    });

  test("the brake let go and pressed again between two frames counts as a new press: the car stayed put", async ({ game }) => {
    const r = await game.eval(() => {
      const T = __T,
        key = (type) => window.dispatchEvent(new KeyboardEvent(type, { key: "s", bubbles: true, cancelable: true })),
        step = (n) => {
          for (let i = 0; i < n; i++) T.stepPlayer(1 / 60);
          return fwd();
        };
      run(60, { w: 1 });
      key("keydown");
      const held = step(240);
      key("keyup");
      key("keydown");
      const again = step(60);
      key("keyup");
      return { held, again };
    });
    expect(Math.abs(r.held), "km/h, still held after stopping").toBeLessThan(0.5);
    expect(r.again, "km/h, pressed again").toBeLessThan(-3);
  });

  test("leaving the garage starts clean: a slide, or gas held on the way in, came back out with the car", async ({ game }) => {
    const r = await game.eval(() => {
      const T = __T,
        P = T.P;
      Object.assign(P, { slide: 1, thr: 1, brkT: 0.8, brkHold: true, aCut: true });
      T.goGarage(true);
      T.goDrive();
      for (let i = 0; i < 400 && T.state === "EXIT"; i++) T.exitSeq(0.05);
      return { state: T.state, slide: P.slide, thr: P.thr, brkT: P.brkT, brkHold: P.brkHold, aCut: P.aCut };
    });
    expect(r).toEqual({ state: "DRIVE", slide: 0, thr: 0, brkT: 0, brkHold: false, aCut: false });
  });

  for (const how of ["the switch in the pause menu", "a handbrake"])
    test(`driving assist holds the lane the car is in after ${how}: it steered back to the lane it had left`, async ({ game }) => {
      const r = await game.eval((how) => {
        const T = __T,
          P = T.P,
          e = T.EDGES.filter((e) => e.type === "highway").sort((a, b) => b.len - a.len)[0],
          // metres right of the centre line, driving along the road
          across = () => {
            let best = null;
            for (let s = 0; s < e.len; s += 2) {
              const q = T.edgePos(e, s),
                d = Math.hypot(P.x - q.x, P.z - q.z);
              if (!best || d < best.d) best = { d, q };
            }
            return -(P.x - best.q.x) * best.q.dz + (P.z - best.q.z) * best.q.dx;
          },
          put = (off) => {
            const q = T.edgePos(e, e.len * 0.3);
            P.x = q.x - q.dz * off;
            P.z = q.z + q.dx * off;
            P.h = Math.atan2(q.dx, q.dz);
            P.vx = q.dx * 22.2;
            P.vz = q.dz * 22.2;
            P.r = P.steer = P.steerS = 0;
          };
        T.save.assist = true;
        put(2);
        run(60, {});
        const inner = across();
        if (how === "a handbrake") {
          put(5.9);
          run(3, { " ": 1 });
        } else {
          document.getElementById("pAssist").click();
          put(5.9);
          run(30, {});
          document.getElementById("pAssist").click();
        }
        const from = across();
        run(120, {});
        return { inner, from, to: across() };
      }, how);
      expect(r.inner, "metres from the centre line, inner lane").toBeCloseTo(2, 0);
      expect(r.from, "metres from the centre line, moved over").toBeGreaterThan(5);
      expect(r.to, "metres from the centre line, 2 s later").toBeGreaterThan(5.5);
      expect(r.to, "metres from the centre line, 2 s later").toBeLessThan(7);
    });

  test("the A button that chose RESUME doesn't pull the handbrake until it is pressed again", async ({ game }) => {
    const r = await game.eval(() => {
      const button = { pressed: false, value: 0 },
        pad = { id: "Test pad", index: 0, connected: true, mapping: "standard", timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => (i ? { pressed: false, value: 0 } : button)) },
        real = navigator.getGamepads,
        now = () => (pollPad(), !!kH());
      Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [pad] });
      const out = {};
      now();
      button.pressed = true;
      out.driving = now();
      button.pressed = false;
      now();
      pauseOn();
      now();
      button.pressed = true;
      now();
      pauseOff();
      out.afterResume = now();
      button.pressed = false;
      now();
      button.pressed = true;
      out.pressedAgain = now();
      Object.defineProperty(navigator, "getGamepads", { configurable: true, value: real });
      return out;
    });
    expect(r).toEqual({ driving: true, afterResume: false, pressedAgain: true });
  });
});

test.describe("on-screen buttons", () => {
  test.use({ viewport: { width: 412, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  test.beforeEach(async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.park();
    // finger: sends one finger's (or a mouse's) events to the button it went down on, as pointer capture does, and says what is pressed
    await game.eval(() => {
      window.finger = (id, type, x, y, o = {}) => {
        document.getElementById(id).dispatchEvent(new PointerEvent(type, { pointerId: 5, pointerType: "touch", button: type === "pointermove" ? -1 : 0, bubbles: true, cancelable: true, clientX: x, clientY: y, ...o }));
        return ["L", "R", "G", "B"].filter((k) => __T.pad[k]).join("");
      };
      window.mid = (id) => {
        const r = document.getElementById(id).getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      };
    });
  });

  test("a finger moving slowly from one button to the next changes over once: it flickered between the two", async ({ game }) => {
    const r = await game.eval(() => {
      const out = {};
      for (const [from, to] of [["bL", "bR"], ["bR", "bL"], ["bB", "bG"], ["bG", "bB"]]) {
        const a = mid(from),
          b = mid(to),
          seen = [finger(from, "pointerdown", a.x, a.y)];
        const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.25);
        for (let i = 1; i <= n; i++) {
          const now = finger(from, "pointermove", a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n);
          if (now !== seen.at(-1)) seen.push(now);
        }
        finger(from, "pointerup", b.x, b.y);
        out[from + " to " + to] = seen.join(" ");
      }
      return out;
    });
    expect(r).toEqual({ "bL to bR": "L R", "bR to bL": "R L", "bB to bG": "B G", "bG to bB": "G B" });
  });

  test("a finger trembling between two buttons stays with the one it was on", async ({ game }) => {
    const changes = await game.eval(() => {
      const a = mid("bL"),
        b = mid("bR");
      let last = finger("bL", "pointerdown", a.x, a.y),
        n = 0;
      for (let i = 0; i < 60; i++) {
        const now = finger("bL", "pointermove", (a.x + b.x) / 2 + (i % 2 ? 2 : -2), a.y);
        if (now !== last) n++;
        last = now;
      }
      finger("bL", "pointerup", a.x, a.y);
      return n;
    });
    expect(changes).toBe(0);
  });

  for (const fps of [30, 60, 120])
    test(`BRAKE held to a stop doesn't reverse after a touch on GAS until it is let go (${fps} steps a second)`, async ({ game }) => {
      const r = await game.eval((fps) => {
        const T = __T,
          P = T.P,
          g = mid("bG"),
          b = mid("bB"),
          two = { pointerId: 6 },
          step = (n) => {
            for (let i = 0; i < n; i++) T.stepPlayer(1 / fps);
            return (P.vx * Math.sin(P.h) + P.vz * Math.cos(P.h)) * 3.6;
          },
          out = {};
        T.save.auto = false;
        P.vx = (Math.sin(P.h) * 20) / 3.6;
        P.vz = (Math.cos(P.h) * 20) / 3.6;
        finger("bB", "pointerdown", b.x, b.y);
        out.stopped = step(fps * 3);
        out.touch = finger("bG", "pointerdown", g.x, g.y, two);
        step(1);
        out.back = finger("bG", "pointerup", g.x, g.y, two);
        out.held = step(fps * 2);
        finger("bB", "pointerup", b.x, b.y);
        step(1);
        finger("bB", "pointerdown", b.x, b.y);
        out.again = step(fps);
        // going backwards, a touch on GAS doesn't take the reverse away either
        finger("bG", "pointerdown", g.x, g.y, two);
        step(1);
        finger("bG", "pointerup", g.x, g.y, two);
        out.still = step(fps);
        // the finger sliding from BRAKE to GAS and back has let go of it
        finger("bB", "pointerup", b.x, b.y);
        finger("bB", "pointerdown", b.x, b.y);
        finger("bB", "pointermove", g.x, g.y);
        step(fps);
        finger("bB", "pointermove", b.x, b.y);
        out.slid = step(fps * 3);
        finger("bB", "pointerup", b.x, b.y);
        return out;
      }, fps);
      expect(r.touch + r.back, "the last finger counts").toBe("GB");
      expect(Math.abs(r.stopped), "km/h, stopped").toBeLessThan(0.5);
      expect(Math.abs(r.held), "km/h, BRAKE still held after the touch on GAS").toBeLessThan(0.5);
      expect(r.again, "km/h, let go and pressed again").toBeLessThan(-10);
      expect(r.still, "km/h, in reverse after a touch on GAS").toBeLessThan(-10);
      expect(Math.abs(r.slid), "km/h, moving again and braked to a stop").toBeLessThan(0.5);
    });
});

test.describe("tilt steering", () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test("steering grows from nothing past the dead zone; a phone held askew doesn't end a rest on a bench or a workout", async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.park();
    const r = await game.eval(() => {
      save.tilt = true;
      TILT.zero = 0;
      const at = (d) => ((TILT.phi = d), steerIn());
      const out = { still: at(0.029), just: at(0.032), left: at(-0.032), full: at(0.46), over: at(0.8) };
      footExit();
      const b = { x: FOOT.x, z: FOOT.z, y: FOOT.y, a: 0 };
      TILT.phi = 0.4;
      out.sat = sitDown(b);
      for (let i = 0; i < 30; i++) driveUpdate(1 / 60);
      out.sitting = SIT.on;
      keys.d = true;
      driveUpdate(1 / 60);
      keys.d = false;
      out.afterKey = SIT.on;
      Object.assign(GYM, { id: "rack", t: 0, hp: HEALTH.hp });
      TILT.phi = 0.4;
      footUpdate(1 / 60);
      out.workout = GYM.id;
      GYM.id = null;
      save.tilt = false;
      return out;
    });
    expect(r.still).toBeCloseTo(0, 6);
    expect(r.just, "steering just past the dead zone").toBeGreaterThan(0);
    expect(r.just, "steering just past the dead zone").toBeLessThan(0.02);
    expect(r.left).toBeCloseTo(-r.just, 6);
    expect([r.full, r.over]).toEqual([1, 1]);
    expect(r).toMatchObject({ sat: true, sitting: true, afterKey: false, workout: "rack" });
  });
});
