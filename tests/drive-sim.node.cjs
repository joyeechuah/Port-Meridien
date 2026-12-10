const assert = require("node:assert/strict");
const fs = require("node:fs");
const { test } = require("node:test");
const { createDrivingSim } = require("./support/sim");
const { measureBends, measureJunctions } = require("./support/drive-scenarios");

test("corner assist sheds speed gently on long roads", t => {
  const result = measureBends(createDrivingSim());
  t.diagnostic(JSON.stringify(result));
  for (const car of ["golf", "gtr"]) {
    assert.ok(result[car].runs > 0);
    assert.ok(result[car].peak < 8, car + " lost 8 m/s or more in a second");
  }
  assert.ok(result.gtr.drops < 16);
  assert.ok(result.golf.drops < 9);
});

test("Old Quay T-junctions from 130 km/h with gas held", t => {
  const turns = measureJunctions(createDrivingSim());
  t.diagnostic(JSON.stringify(turns));
  assert.ok(turns.length >= 8);
  for (const turn of turns) {
    assert.ok(turn.made, JSON.stringify(turn));
    if (turn.lead === 1) {
      assert.ok(turn.vMin >= 50, JSON.stringify(turn));
      assert.ok(turn.slow < 2, JSON.stringify(turn));
    }
  }
});

test("country T-junctions at nodes 1 and 2 from 180 and 200 km/h", () => {
  const sim = createDrivingSim();
  for (const speed of [180, 200]) {
    const turns = measureJunctions(sim, speed);
    assert.deepEqual(turns.map(turn => turn.n), [1, 1, 2, 2]);
    for (const turn of turns) assert.ok(turn.made, JSON.stringify({speed, ...turn}));
  }
});

// W, the GAS pad and auto gas are all on or all off, so pulling away their throttle builds up over about half a second;
// a controller's trigger, which the player can press part-way, keeps the quick ramp (Dec 2026)
test("W pulls away over about half a second; a controller trigger still responds at once", () => {
  const sim = createDrivingSim(), P = sim.P;
  sim.save.assist = false;
  const e = sim.EDGES.filter(e => e.type !== "drive").sort((a, b) => b.len - a.len)[0], q = sim.edgePos(e, 20);
  const pullAway = press => {
    P.x = q.x; P.z = q.z; P.h = Math.atan2(q.dx, q.dz);
    P.vx = P.vz = P.vy = 0; P.r = P.steer = P.steerS = P.thr = P.brkT = P.holdT = P.holdDir = 0; P.air = false;
    for (const k in sim.keys) sim.keys[k] = false;
    sim.GP.gas = 0;
    const thr = [];
    for (let i = 0; i < 60; i++) { press(); sim.driveUpdate(1 / 60); thr.push(P.thr); }
    return { at: s => thr[Math.round(s * 60) - 1], full: (thr.findIndex(t => t >= .99) + 1) / 60, v: Math.hypot(P.vx, P.vz) };
  };
  const w = pullAway(() => { sim.keys.w = true; }), trigger = pullAway(() => { sim.GP.gas = 1; });
  assert.ok(w.at(.1) < .3, "W a tenth of a second in: " + w.at(.1));
  assert.ok(w.full >= .35 && w.full <= .65, "W reaches full throttle after " + w.full + " s");
  assert.ok(trigger.full <= .15, "a full trigger reaches full throttle after " + trigger.full + " s");
  assert.ok(w.v > 0 && w.v < trigger.v, "after a second W is a little behind the trigger: " + w.v + " vs " + trigger.v);
  // lifting off still cuts the throttle at once
  sim.keys.w = false; sim.GP.gas = 0; sim.driveUpdate(1 / 60);
  assert.equal(P.thr, 0);
});

test("physics simulator loads and executes identically on Windows CRLF checkouts", () => {
  const origRead = fs.readFileSync;
  fs.readFileSync = function (filePath, opts) {
    const out = origRead.call(this, filePath, opts);
    return typeof out === "string" ? out.replace(/\r?\n/g, "\r\n") : out;
  };
  let sim;
  try {
    sim = createDrivingSim();
  } finally {
    fs.readFileSync = origRead;
  }
  const turns = measureJunctions(sim, 180);
  assert.deepEqual(turns.map(turn => turn.n), [1, 1, 2, 2]);
  for (const turn of turns) assert.ok(turn.made, JSON.stringify(turn));
});
