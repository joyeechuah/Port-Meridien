"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

test("1. database.rules.json bounds player timestamp t near server now", () => {
  const rules = JSON.parse(read("database.rules.json"));
  const v = rules.rules.rooms["$code"].players["$slot"].t[".validate"];
  assert.match(v, /now\s*-\s*60000/, "t must have lower bound near now");
  assert.match(v, /now\s*\+\s*60000/, "t must have upper bound near now");
});

test("2. firestore.rules requires non-empty save and validates summary map keys/types", () => {
  const rules = read("firestore.rules");
  assert.match(rules, /save\.toUtf8\(\)\.size\(\)\s*>\s*0/, "save must be non-empty");
  assert.match(rules, /summary\.keys\(\)\.hasOnly\(\['cr',\s*'cars',\s*'lvl',\s*'found',\s*'cups',\s*'mods'\]\)/, "summary must restrict keys");
  assert.match(rules, /summary\.cr is number/, "summary.cr must be validated as number");
});

test("3. adaptRes() clamps tab-return dt for backoff timers and skips MAP/PAUSE/PHOTO frames", () => {
  const src = read("js/main.js");
  const m = src.match(/function adaptRes\(dt\)\{[\s\S]*?RES\.elapsed\+=/);
  assert.ok(m, "adaptRes found");
  const ctx = {
    document: { hidden: false },
    PR_MIN: 1, PR_MAX: 2,
    RES: { retry: 60, raiseWait: 30, sinceRaise: 0, frames: [], elapsed: 0 }
  };
  vm.runInNewContext(m[0] + "0;return;}\nadaptRes(60);", ctx);
  assert.ok(ctx.RES.retry >= 59.5, `Expected clamped RES.retry >= 59.5, got ${ctx.RES.retry}`);
  assert.ok(ctx.RES.raiseWait >= 29.5, `Expected clamped RES.raiseWait >= 29.5, got ${ctx.RES.raiseWait}`);
  assert.match(src, /state!=="MAP"&&state!=="PAUSE"&&state!=="PHOTO"\)\s*adaptRes/, "frame() must skip adaptRes on MAP/PAUSE/PHOTO");
});

test("4. ghostModel() disposes contact-shadow geometry before removing it", () => {
  const src = read("js/play.js");
  const line = src.split("\n").find((l) => l.includes("for(const o of drop)"));
  assert.ok(line, "drop loop found in ghostModel");
  assert.match(line, /o\.geometry\.dispose\(\)/, "ghostModel() must dispose unique shadow PlaneGeometry");
});

test("5. cars.js post-finish auto-braking engages even when crossing finish line in reverse", () => {
  const src = read("js/cars.js");
  const line = src.split("\n").find((l) => l.includes('ev.phase==="finish"'));
  assert.ok(line, "finish braking line found");
  assert.match(line, /ev\.phase==="finish"&&Math\.abs\(vF\)>\.5/, "finish braking must use Math.abs(vF) > .5");
});

test("6. media.js songTick() does not schedule new loop iterations while track is fading out", () => {
  const src = read("js/media.js");
  const m = src.match(/function songTick\(n,now\)\{[\s\S]*?\n\}/);
  assert.ok(m, "songTick found");
  assert.match(m[0], /if\(!P\.end&&P\.next<now\+1\)/, "songTick() must guard loop scheduling with !P.end");
});

test("7. life.js guestHangOut() guards against running while CL.applying is true", () => {
  const src = read("js/life.js");
  const m = src.match(/function guestHangOut\(\)\{[\s\S]*?return false;/);
  assert.ok(m, "guestHangOut found");
  assert.match(m[0], /CL\.applying/, "guestHangOut() must bail out when CL.applying is true");
});

test("8. package.json engines.node matches @playwright/test >=20 and ROADMAP reflects vendored assets", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.engines.node, ">=20");
  const rm = read("ROADMAP.md");
  assert.ok(!rm.includes("Loaded from Google Fonts and cdnjs"), "ROADMAP.md must not claim fonts/three.js are loaded from CDN");
});
