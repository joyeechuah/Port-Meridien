// Life 2 step 7 (docs/LIFE_2_PLAN.md): the Lifeguard career and its Tide Watch shifts (js/careers.js), at a tower on the beach by
// the pier (js/people.js buildTideTower). Off (window.__life2Careers) until it's released, and then there's no tower either.
// What every career shares (mistakes, leaving, a full save) is in life2-boatyard.spec.js.
const { test, expect, SAVE_KEY } = require("./support/game");

const on = (page, extra = {}) => page.addInitScript((x) => { Object.assign(window, { __life2Careers: true }, x); }, extra);
// on foot at the foot of the tower at ten in the morning, with the page's own frames handing the game almost no time
async function beach(game) {
  await game.open();
  await game.driveOut();
  await game.eval(() => {
    window.__DTMAX = 1e-9;
    for (const t of TRAFFIC) { t.e = null; t.lost = false; t.wx = t.wz = 1e6; }
    const T = QUAY.lifeguard || { x: 1165, z: 16 };
    P.x = 1150; P.z = 0; P.v = P.vx = P.vz = 0; P.y = surfH(P.x, P.z); pc.G.position.set(P.x, P.y, P.z); footExit();
    window.__stand = (at) => Object.assign(FOOT, { x: at.x, z: at.z, y: footGround(at.x, at.z), h: Math.PI / 2, v: 0 });
    window.__stand(T);
    save.cr = 1000; save.todMode = 0; save.tod = 10; Object.assign(NEEDS, { energy: 90, hunger: 80, fun: 60, social: 60 });
    window.__tick = (s) => { const n = Math.max(1, Math.round(s * 60)); for (let i = 0; i < n; i++) driveUpdate(1 / 60); };
    window.__answer = (wrong) => { while (SHIFT.gap > 0) window.__tick(1 / 60); const f = SHIFT.list[SHIFT.i]; careerPress(wrong ? (f.tool + 1) % 3 : f.tool); careerRelease(); };
    window.__shift = (mistakes = 0) => { const n = SHIFT.list.length; for (let i = 0; i < n; i++) window.__answer(i < mistakes); };
    // a fresh shift, rested and with no wait, at the rank these shifts and this Fitness give
    window.__fresh = (shifts, level) => {
      careerClose(); careerOpen("lifeguard"); lifeExtra.careers.jobs.lifeguard.shifts = shifts; save.skills.fitness = 25 * level * (level + 1);
      SHIFT.cool.lifeguard = 0; NEEDS.energy = 90; return careerStart("lifeguard");
    };
    window.__rec = () => JSON.parse(JSON.stringify(lifeExtra?.careers || null));
  });
}

test("off: no tower on the beach, nothing to do there, and no jobs on the map", async ({ game }) => {
  await beach(game);
  expect(await game.eval(() => ({ at: QUAY.lifeguard, tower: !!scene.getObjectByName("tide tower"), prompt: footTarget()?.t || "", marks: mapMarkers().filter((m) => m.kind === "job").length, legend: $("lgJobs").classList.contains("hide") }))).toEqual({ at: null, tower: false, prompt: "", marks: 0, legend: true });
  expect(game.errors).toEqual([]);
});

test("a perfect Tide Watch: the job taken at the tower, every call right, the pay, Fitness and the needs, still there after a reload", async ({ game, page }) => {
  await on(page, { __life2Hygiene: true });
  await beach(game);
  const r = await game.eval(() => {
    driveUpdate(1 / 60); const t = footTarget(), prompt = t?.t; t?.a();
    const title = $("yaTitle").textContent, offer = $("yaStart").textContent; careerTake("lifeguard"); const taken = window.__rec(), ready = $("yaStart").textContent;
    const started = careerStart("lifeguard"), name = $("yaTitle").textContent; window.__tick(0.5);
    const cue = $("yaCue").textContent, asked = CAREERS.lifeguard.versions[SHIFT.version].cues[SHIFT.list[0].tool], tools = ["ya0", "ya1", "ya2"].map((i) => $(i).textContent);
    NEEDS.hygiene = 80; window.__shift();
    return { prompt, title, offer, taken, ready, started, name, cue, asked, tools, versions: CAREERS.lifeguard.versions.map((v) => v.name), cr: save.cr, xp: save.skills.fitness, handiness: save.skills.handiness,
      needs: ["energy", "hunger", "social", "fun", "hygiene"].map((k) => Math.round(NEEDS[k])), rec: window.__rec(), text: $("yaStatus").textContent, why: $("yaStart").textContent };
  });
  expect(r.prompt).toMatch(/lifeguard tower/i);
  expect(r).toMatchObject({ title: "Tide Watch", started: true, cr: 1000 + 286, handiness: 0, tools: ["Whistle", "Throw Buoy", "All Clear"] });   // 260, and a tenth more for no mistakes
  expect(r.offer).toMatch(/take the job · Beach Spotter/i);
  expect(r.taken).toEqual({ v: 1, active: "lifeguard", jobs: { lifeguard: { shifts: 0, cool: 0, lastDay: -1 } } });
  expect(r.ready).toContain("Start Tide Watch · 260 CR");
  expect(r.versions).toContain(r.name);
  expect(r.cue).toBe(r.asked);
  expect(r.xp).toBeGreaterThanOrEqual(25); expect(r.xp).toBeLessThanOrEqual(32);   // (a good mood adds to it)
  [76, 72, 68, 60, 74].forEach((v, i) => expect(Math.abs(r.needs[i] - v), "need " + i).toBeLessThanOrEqual(2));
  expect(r.rec.jobs.lifeguard).toMatchObject({ shifts: 1, cool: 80 });
  expect(r.text).toMatch(/286 CR.*Fitness \+25/);
  expect(r.why).toMatch(/Next shift in 80 s/i);
  expect((await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), SAVE_KEY)).careers.jobs.lifeguard.shifts).toBe(1);
  await game.reload();
  expect(await game.eval(() => [lifeExtra.careers.active, lifeExtra.careers.jobs.lifeguard.shifts, SHIFT.cool.lifeguard > 60])).toEqual(["lifeguard", 1, true]);
  expect(game.errors).toEqual([]);
});

test("the four ranks: what each needs and pays; false alarms from the second, and no colours to help from the third", async ({ game, page }) => {
  await on(page);
  await beach(game);
  const r = await game.eval(() => {
    careerOpen("lifeguard"); careerTake("lifeguard"); const out = [], calls = {}, hints = {};
    for (const [shifts, level] of [[0, 0], [3, 1], [8, 3], [15, 5], [15, 0]]) {
      const began = window.__fresh(shifts, level), i = careerRank("lifeguard"); out.push([began, CAREERS.lifeguard.ranks[i].name, careerPay("lifeguard", 2), SHIFT.list.length, SHIFT.secs]);
    }
    for (const [rank, shifts, level] of [[0, 0, 0], [1, 3, 1], [2, 8, 3], [3, 15, 5]]) {
      calls[rank] = []; for (let n = 0; n < 40; n++) { window.__fresh(shifts, level); calls[rank].push([...new Set(SHIFT.list.map((f) => f.tool))].sort().join("")); }
      window.__tick(0.5); hints[rank] = getComputedStyle($("yaRing")).stroke; const f = SHIFT.list[0].tool; hints[rank] += " " + f;
    }
    return { out, clears: Object.values(calls).map((c) => [c.filter((x) => x.includes("2")).length, c.every((x) => x.includes("0") && x.includes("1"))]), hints };
  });
  expect(r.out).toEqual([[true, "Beach Spotter", 260, 4, 5], [true, "Shore Guard", Math.round(340 * 1.03), 5, 4.5], [true, "Surf Rescuer", Math.round(440 * 1.09), 5, 3.8],
    [true, "Head Lifeguard", Math.round(540 * 1.15), 6, 3.2], [true, "Beach Spotter", 260, 4, 5]]);
  // every call a rank has comes up in every shift, and a Beach Spotter is never asked for All Clear
  expect(r.clears).toEqual([[0, true], [40, true], [40, true], [40, true]]);
  const white = "rgb(255, 255, 255)", rgb = Object.values(r.hints).map((h) => h.replace(/ \d$/, ""));
  expect(rgb[0]).not.toBe(white); expect(rgb[1]).not.toBe(white); expect(rgb.slice(2)).toEqual([white, white]);
  expect(game.errors).toEqual([]);
});

test("the words agree with the water: nobody in the shallows is too far out or past the buoys, and a splash is never out in the deep", async ({ game, page }) => {
  await on(page);
  await beach(game);
  const seen = await game.eval(() => {
    careerOpen("lifeguard"); careerTake("lifeguard"); const out = {}, L = CAREERS.lifeguard;
    for (let n = 0; n < 150; n++) { window.__fresh(15, 5); SHIFT.list.forEach((f, i) => { const cue = L.versions[SHIFT.version].cues[f.tool]; (out[cue] ||= new Set()).add(L.zones[f.zone][2]); if (i && f.zone === SHIFT.list[i - 1].zone) out.twice = new Set([9]); }); }
    return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].sort().join("")]));
  });
  expect(seen).toEqual({ "Too far out": "2", "Leg cramp": "12", "Steady swim": "01", "Past the buoys": "2", "Rip pull": "12", "Strong swim": "01", "Board drift": "01", "Tired float": "12", "Play splash": "0" });
  expect(game.errors).toEqual([]);
});

test("open from 08:00 to 18:00, two hours after the yard shuts", async ({ game, page }) => {
  await on(page);
  await beach(game);
  const r = await game.eval(() => {
    careerOpen("lifeguard"); careerTake("lifeguard");
    return [7.9, 8, 17.9, 18].map((tod) => { save.tod = tod; SHIFT.cool.lifeguard = 0; NEEDS.energy = 90; const ok = careerStart("lifeguard"), text = $("yaStatus").textContent; if (ok) { careerClose(); careerOpen("lifeguard"); } return [ok, ok ? "" : text]; });
  });
  expect(r.map((x) => x[0])).toEqual([false, true, true, false]);
  expect(r[3][1]).toMatch(/18:00.*08:00/);
  expect(r[3][1]).not.toMatch(/slipway|yard/i);
  expect(game.errors).toEqual([]);
});

test("two jobs, one panel: each shows its own place, tools and rank, and both are marked on the map", async ({ game, page }) => {
  await on(page);
  await beach(game);
  const r = await game.eval(() => {
    const shown = () => ["yaBoat", "yaBay"].filter((i) => $(i).getBoundingClientRect().width > 0), see = () => ({ scene: shown(), tools: ["ya0", "ya1", "ya2"].map((i) => $(i).textContent).join(), words: $("yard").textContent });
    careerOpen("lifeguard"); const idle = $("yard").textContent; careerTake("lifeguard"); careerStart("lifeguard"); window.__tick(0.5); const bay = see(); window.__shift(); careerClose(); const waits = SHIFT.cool.lifeguard > 60; SHIFT.cool.lifeguard = 0;
    window.__stand(QUAY.boatyard); careerOpen("boatyard"); careerTake("boatyard"); careerStart("boatyard"); window.__tick(0.5); const boat = see(); careerClose();
    return { bay, boat, idle, rec: window.__rec(), cool: [waits, SHIFT.cool.boatyard], marks: mapMarkers().filter((m) => m.kind === "job").map((m) => [m.name, m.desc, Math.round(Math.hypot(m.x - QUAY[/boat/i.test(m.name) ? "boatyard" : "lifeguard"].x, m.z - QUAY[/boat/i.test(m.name) ? "boatyard" : "lifeguard"].z))]) };
  });
  expect(r.bay).toMatchObject({ scene: ["yaBay"], tools: "Whistle,Throw Buoy,All Clear" });
  expect(r.boat).toMatchObject({ scene: ["yaBoat"], tools: "Tighten,Patch,Clear" });
  expect(r.idle).not.toMatch(/yard|boat|slipway/i);
  expect(r.rec).toMatchObject({ active: "boatyard", jobs: { lifeguard: { shifts: 1 }, boatyard: { shifts: 0 } } });
  expect(r.cool).toEqual([true, 0]);
  expect(await game.eval(() => $("lgJobs").classList.contains("hide"))).toBe(false);   // and explained in its legend
  expect(r.marks.map((m) => m[0]).sort()).toEqual(["Blue Keel Boatyard", "Lifeguard Tower"]);
  for (const m of r.marks) { expect(m[1]).toMatch(/0\d:00 to 1\d:00/); expect(m[2]).toBeLessThanOrEqual(1); }
  expect(game.errors).toEqual([]);
});

test("one wait for every job: going from one to the next doesn't skip it, and the kitchen's counts too", async ({ game, page }) => {
  await on(page);
  await beach(game);
  const r = await game.eval(() => {
    const at = (id) => { careerClose(); window.__stand(QUAY[id]); driveUpdate(1 / 60); NEEDS.energy = 90; }, out = {};
    careerOpen("lifeguard"); careerTake("lifeguard"); careerStart("lifeguard"); window.__shift();
    at("boatyard"); careerOpen("boatyard"); careerTake("boatyard"); out.yard = [careerStart("boatyard"), $("yaStart").textContent];
    at("kitchen"); workOpen(); workStart(); out.kitchen = [careerActive(), workStart(), $("wkStart").textContent]; workCancel();
    // served out, both are open again; and a kitchen shift's wait holds at the tower
    window.__tick(81); at("kitchen"); workOpen(); out.after = workStart(); workCancel(); WORK.cool = 50;
    at("lifeguard"); careerOpen("lifeguard"); careerTake("lifeguard"); out.tower = [careerStart("lifeguard"), $("yaStart").textContent];
    WORK.cool = 0; NEEDS.energy = 90; out.last = careerStart("lifeguard"); return out;
  });
  expect(r.yard[0]).toBe(false); expect(r.yard[1]).toMatch(/next shift in (7\d|80) s/i);
  expect(r.kitchen.slice(0, 2)).toEqual(["kitchen", false]); expect(r.kitchen[2]).toMatch(/(7\d|80) s/);
  expect(r.after).toBe(true);
  expect(r.tower[0]).toBe(false); expect(r.tower[1]).toMatch(/next shift in 50 s/i);
  expect(r.last).toBe(true);
  expect(game.errors).toEqual([]);
});

test("the tower stands on dry sand, in one draw, and is solid without shutting off the lane, the pier or its own foot", async ({ game, page }) => {
  await on(page);
  await beach(game);
  const r = await game.eval(() => {
    const T = scene.getObjectByName("tide tower"), at = QUAY.lifeguard, b = new THREE.Box3().setFromObject(T), corners = [[b.min.x, b.min.z], [b.max.x, b.min.z], [b.min.x, b.max.z], [b.max.x, b.max.z]].map(([x, z]) => groundH(x, z));
    let meshes = 0; T.traverse((o) => { if (o.isMesh) meshes++; });
    // walk (as the game moves you) from one place to another, and say how near you got
    const walk = (from, to) => { window.__stand(from); FOOT.y = footGround(from.x, from.z); let near = 1e9; for (let i = 0; i < 1200 && near > 0.7; i++) { const dx = to.x - FOOT.x, dz = to.z - FOOT.z; FOOT.h = FOOT.cy = Math.atan2(dx, dz); keys.w = true; driveUpdate(1 / 60); near = Math.min(near, Math.hypot(to.x - FOOT.x, to.z - FOOT.z)); } keys.w = false; FOOT.v = 0; return near; };
    const mid = { x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 };
    return { meshes, tris: T.geometry.index.count / 3, low: Math.min(...corners), gap: b.min.y - Math.min(...corners), tall: b.max.y - b.min.y, lane: b.min.z, fromLane: walk({ x: 1156, z: 0 }, at), toPier: Math.max(walk(at, { x: 1172, z: .75 }), walk({ x: 1172, z: .75 }, { x: 1182, z: .75 })), into: walk({ x: mid.x, z: b.max.z + 5 }, mid), far: Math.hypot(at.x - 1160, at.z) };
  });
  expect(r.meshes).toBe(1);
  expect(r.tris).toBeLessThan(1500);
  expect(r.low).toBeGreaterThan(1.2);
  expect(r.gap).toBeLessThanOrEqual(0);
  expect(r.tall).toBeGreaterThan(4); expect(r.tall).toBeLessThan(9);
  expect(r.lane).toBeGreaterThan(7);   // clear of the lane and the pier, which end at 4 m. You step onto the pier from the lane's end
  expect(r.fromLane).toBeLessThan(0.8); expect(r.toPier).toBeLessThan(0.8);
  expect(r.into).toBeGreaterThan(1.2);
  expect(r.far).toBeLessThan(30);
  expect(game.errors).toEqual([]);
});

for (const [w, h] of [[390, 844], [360, 640], [844, 390]]) test(`on a phone (${w}x${h}) the whole panel fits, with the three calls under a thumb and nothing cut off`, async ({ game, page }) => {
  await on(page);
  await page.setViewportSize({ width: w, height: h });
  await beach(game);
  await game.eval(() => { careerOpen("lifeguard"); careerTake("lifeguard"); });
  const fits = async (n) => { const c = await page.locator("#yard .card").evaluate((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, e.scrollHeight - e.clientHeight]; }); expect(c[0], n).toBeGreaterThanOrEqual(0); expect(c[1], n).toBeGreaterThanOrEqual(0); expect(c[2], n).toBeLessThanOrEqual(w); expect(c[3], n).toBeLessThanOrEqual(h); expect(c[4], n).toBeLessThanOrEqual(1); };
  await fits("before");
  await game.eval(() => { window.__fresh(3, 1); window.__tick(0.5); });
  await fits("working");
  for (const id of ["ya0", "ya1", "ya2"]) {
    const b = await page.locator("#" + id).boundingBox();
    expect(b.height, id).toBeGreaterThanOrEqual(52); expect(b.width, id).toBeGreaterThanOrEqual(80); expect(b.y, id).toBeGreaterThan(h * 0.5);
    expect(await page.locator("#" + id).evaluate((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight), id).toBe(true);
  }
  // every place a swimmer can be is on the drawing, ring and all, and in the lane it is marked as
  const at = await game.eval(() => CAREERS.lifeguard.zones.map((z) => { SHIFT.list[0].zone = CAREERS.lifeguard.zones.indexOf(z); SHIFT.label = ""; careerRender(); const r = $("yaRing").getBoundingClientRect(), s = $("yaBay").ownerSVGElement.getBoundingClientRect(), l = document.querySelector("#yaBay .yaLane.on").getBoundingClientRect(), y = (r.top + r.bottom) / 2; return [r.left >= s.left - 1, r.right <= s.right + 1, r.top >= s.top - 1, r.bottom <= s.bottom + 1, y > l.top && y < l.bottom]; }));
  expect(at.length).toBeGreaterThanOrEqual(6);
  for (const a of at) expect(a).toEqual([true, true, true, true, true]);
  const f = await game.eval(() => { SHIFT.gap = 0; SHIFT.t = 0; return SHIFT.list[SHIFT.i].tool; });
  await page.locator("#ya" + f).click();
  expect(await game.eval(() => [SHIFT.i, SHIFT.miss])).toEqual([1, 0]);
  expect(game.errors).toEqual([]);
});
