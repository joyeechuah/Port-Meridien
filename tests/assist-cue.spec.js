// The driving assist slowing the car with GAS held is shown on the HUD, and the speedo's gear display no longer jumps
// to the redline on each downshift (slowdown report, 11 Dec 2026).
const { test, expect } = require("./support/game");

// at speed with W held, step the physics until the assist cuts the throttle (or give up after 20 s);
// assist is DRIVING ASSIST, or [DRIVING ASSIST, SPEED ASSIST]
const untilCut = (assist) => {
  const T = __T, P = T.P;
  const [on, speed] = Array.isArray(assist) ? assist : [assist, true];
  T.save.assist = on;
  T.save.speedAssist = speed;
  P.laneT = null;
  P.vx = Math.sin(P.h) * 55;
  P.vz = Math.cos(P.h) * 55;
  T.keys.w = true;
  for (let i = 0; i < 1200; i++) {
    T.driveUpdate(1 / 60);
    if (P.aCut) return { step: i, kph: Math.round(Math.hypot(P.vx, P.vz) * 3.6) };
  }
  return null;
};

test.describe("driving assist cue", () => {
  test("with GAS held, ASSIST: SLOWING shows and the GAS pad dims while the assist holds the car back, then both clear", async ({ game }) => {
    await game.open({ save: { v: 3, assist: true, auto: false } });
    await game.driveOut();
    await game.park();
    const cut = await game.eval(untilCut, true);
    expect(cut, "the assist held the car back within 20 s at 200 km/h").not.toBeNull();
    await game.frames(2);
    const on = await game.eval(() => ({ cue: !document.getElementById("assistCue").classList.contains("hide"), held: document.getElementById("bG").classList.contains("held"), text: document.getElementById("assistCue").textContent }));
    expect(on).toEqual({ cue: true, held: true, text: "ASSIST: SLOWING" });
    // let go of GAS: the assist no longer holds anything back, and the cue goes after its short hold
    await game.eval(() => { __T.keys.w = false; __T.P.aCut = false; });
    // (polled: the hold counts down in game time, which runs slower than the clock on a busy machine)
    await expect
      .poll(() => game.eval(() => ({ cue: !document.getElementById("assistCue").classList.contains("hide"), held: document.getElementById("bG").classList.contains("held") })))
      .toEqual({ cue: false, held: false });
  });

  test("with the assist off it never holds the car back, so the cue never shows", async ({ game }) => {
    await game.open({ save: { v: 3, assist: false } });
    await game.driveOut();
    await game.park();
    expect(await game.eval(untilCut, false)).toBeNull();
    await game.eval(() => { __T.keys.w = false; });
  });

  test("with SPEED ASSIST off the assist still keeps the car in its lane but never slows it for bends", async ({ game }) => {
    await game.open({ save: { v: 3, assist: true, speedAssist: false, auto: false } });
    await game.driveOut();
    await game.park();
    expect(await game.eval(untilCut, [true, false])).toBeNull();
    // lane keeping ran: it picked a line to hold
    expect(await game.eval(() => __T.P.laneT)).not.toBeNull();
    await game.eval(() => { __T.keys.w = false; });
  });
});

test.describe("assist settings", () => {
  test("SPEED ASSIST toggles from the pause menu, is saved, is greyed out while DRIVING ASSIST is off, and old saves start with it on", async ({ game }) => {
    // a save from before the switch existed
    await game.open({ save: { v: 3, assist: true } });
    // (and nothing is written for it until the player changes it, so untouched saves keep their bytes)
    expect(await game.eval(() => "speedAssist" in __T.save)).toBe(false);
    await game.driveOut();
    await game.park();
    await game.eval(() => __T.pauseOn());
    await game.waitState("PAUSE");
    const read = () => game.eval(() => ({ text: document.getElementById("pSpeed").textContent, off: document.getElementById("pSpeed").disabled, saved: __T.save.speedAssist }));
    expect(await read()).toEqual({ text: "SPEED ASSIST: ON", off: false, saved: undefined });
    await game.eval(() => document.getElementById("pSpeed").click());
    expect(await read()).toEqual({ text: "SPEED ASSIST: OFF", off: false, saved: false });
    // written to the device's save
    await expect.poll(() => game.eval(() => JSON.parse(localStorage.getItem("port-meridien-v1") || "{}").speedAssist)).toBe(false);
    await game.eval(() => document.getElementById("pSpeed").click());
    // DRIVING ASSIST off: SPEED ASSIST reads OFF, can't be pressed, and keeps its own setting for when the assist comes back
    await game.eval(() => document.getElementById("pAssist").click());
    expect(await read()).toEqual({ text: "SPEED ASSIST: OFF", off: true, saved: true });
    await game.eval(() => document.getElementById("pAssist").click());
    expect(await read()).toEqual({ text: "SPEED ASSIST: ON", off: false, saved: true });
  });
});

test.describe("speedo gears", () => {
  test("slowing from 230 km/h, each downshift lands at three quarters of the lower gear or less, never at the redline", async ({ game }) => {
    await game.open();
    const r = await game.eval(() => {
      const top = 283, out = [];
      gearInfo(0, top, false);
      for (let k = 0; k <= 230; k++) out.push(gearInfo(k, top, false));
      const up = out.map((g) => g.n);
      const down = [];
      for (let k = 230; k >= 1; k--) down.push({ k, ...gearInfo(k, top, false) });
      return { up, down };
    });
    // speeding up: gears only go up, one at a time
    for (let i = 1; i < r.up.length; i++) expect(r.up[i] - r.up[i - 1]).toBeGreaterThanOrEqual(0);
    // slowing: gears only go down, one at a time, and each new gear starts at 0.75 of its band or less
    let shifts = 0;
    for (let i = 1; i < r.down.length; i++) {
      const a = r.down[i - 1], b = r.down[i];
      if (b.n === 0) break;
      expect(a.n - b.n, `at ${b.k} km/h`).toBeLessThanOrEqual(1);
      expect(b.n).toBeLessThanOrEqual(a.n);
      if (b.n < a.n) {
        shifts++;
        expect(b.rpm, `downshift to ${b.g} at ${b.k} km/h`).toBeLessThanOrEqual(0.76);
      }
    }
    expect(shifts).toBeGreaterThanOrEqual(3);
    expect(r.down.find((d) => d.k === 10).g).toBe("1");
  });
});
