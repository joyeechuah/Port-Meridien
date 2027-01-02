// Things to do at sea, step 2 (js/fish.js): fishing from the pier or the boat, and dolphins. Nothing of it is saved.
// window.__life2Fish = false turns it off, as LIFE2_FISH in js/fish.js would for everyone.
const { test, expect } = require("./support/game");

// standing at the end of the pier with the page's own frames handing the game almost no time: only the test's steps count
async function pier(game, opts = {}) {
  await game.open(opts);
  await game.driveOut();
  await game.eval(() => {
    window.__DTMAX = 1e-9;
    for (const t of TRAFFIC) { t.e = null; t.lost = false; t.wx = t.wz = 1e6; }
    P.x = PIER.x0 - 14; P.z = 0; P.h = Math.PI / 2; P.v = P.vx = P.vz = 0; P.y = surfH(P.x, 0); pc.G.position.set(P.x, P.y, P.z);
    save.todMode = 1; save.tod = 11; save.cr = 1000;
    Object.assign(NEEDS, { energy: 60, hunger: 50, fun: 40, social: 50 });
    window.__play = (secs) => { for (let i = 0; i < Math.round(secs * 60); i++) driveUpdate(1 / 60); };
    window.__until = (f, secs) => { let t = 0; for (; !f() && t < secs; t += 1 / 60) driveUpdate(1 / 60); return f() ? t : -1; };
    window.__said = () => { const t = [...document.querySelectorAll("#toasts > *")].map((e) => e.textContent).join(" | "); $("toasts").replaceChildren(); return t; };
    window.__prompt = () => ($("prompt").classList.contains("hide") ? "" : $("promptTxt").textContent);
    window.__end = () => { Object.assign(FOOT, { x: PIER.x1 - 1.6, z: 2, y: PIER.y, h: 0, v: 0 }); driveUpdate(1 / 60); return __prompt(); };
    window.__sail = (x, z, h = 0) => { Object.assign(FOOT, { x: BOAT.x, z: PIER.z0 + 0.8, y: PIER.y, h: Math.PI, v: 0 }); driveUpdate(1 / 60); if (!BOAT.on) boatBoard(); Object.assign(BOAT, { x, z, h, v: 0, steer: 0 }); driveUpdate(1 / 60); return __prompt(); };
    // a thumb that holds while the line is slack and lets go when it's tight, `lag` seconds behind what it sees
    window.__land = (lag = 0.35, secs = 60) => {
      const seen = []; let t = 0;
      for (; FISH.st === "reel" && t < secs; t += 1 / 60) { seen.push(FISH.pull); const at = seen[Math.max(0, seen.length - 1 - Math.round(lag * 60))], [lo, hi] = fishBand(); fishHold(at < (lo + hi) / 2); driveUpdate(1 / 60); }
      fishHold(false); return { st: FISH.st, t };
    };
    // one cast, as far as the fish on the line
    window.__hook = (id) => { fishPress(); if (id) FISH.fish = FISH_KINDS.find((f) => f.id === id); __until(() => FISH.st === "bite", 30); fishPress(); return FISH.st; };
    footExit(); __said();
  });
}

test("switched off: nothing to fish with, no crate on the pier and no dolphins", async ({ game, page }) => {
  await page.addInitScript(() => { window.__life2Fish = false; });
  await pier(game);
  const r = await game.eval(() => ({ end: __end(), boat: __sail(1500, 60), start: fishStart(), on: FISH.on, crate: !!FISH.crate, pod: podCome(), news: getComputedStyle($("fish")).display }));
  expect(r).toEqual({ end: "", boat: "", start: false, on: false, crate: false, pod: false, news: "none" });
  expect(game.errors).toEqual([]);
});

test("where and when you fish decides what bites, and there's always more than one kind about", async ({ game }) => {
  await pier(game);
  const r = await game.eval(() => {
    const kinds = (place, tod) => fishAbout(place, tod).filter((f) => f.eat).map((f) => f.id), thin = [];
    for (const place of ["shore", "bay", "open", "rock"]) for (let h = 0; h < 24; h += 0.5) if (kinds(place, h).length < 2) thin.push(place + " at " + h);
    return { thin, places: [[PIER.x1 + 8, 3], [1420, 60], [1760, 60], [SEA_ROCK.x - 130, SEA_ROCK.z + 90]].map(([x, z]) => fishPlace(x, z)),
      day: kinds("shore", 12), night: kinds("open", 23), rock: kinds("rock", 12).includes("kingfish"), elsewhere: kinds("open", 12).includes("kingfish") };
  });
  expect(r.thin).toEqual([]);
  expect(r.places).toEqual(["shore", "bay", "open", "rock"]);
  expect(r.day).toContain("plaice");
  expect(r.night).toContain("squid");
  expect([r.rock, r.elsewhere]).toEqual([true, false]);
});

test("from the end of the pier: cast, wait for the dip, strike, land it and keep it. Nothing new goes into the save", async ({ game }) => {
  await pier(game);
  const r = await game.eval(() => {
    const keys0 = Object.keys(save).sort().join(), extra0 = JSON.stringify(lifeExtra), prompt = __end();
    promptAct(); const out = { prompt, on: FISH.on, st: FISH.st, facing: Math.abs(wrapA(FOOT.h - Math.PI / 2)) < 0.01, panel: getComputedStyle($("fish")).display !== "none", hidden: __prompt(), go: $("fishGoTxt").textContent };
    const energy = NEEDS.energy, fun = NEEDS.fun;
    fishPress(); out.cast = FISH.st; out.energy = +(energy - NEEDS.energy).toFixed(3); out.float = Math.hypot(FISH.fx - FOOT.x, FISH.fz - FOOT.z); out.wet = meshH(FISH.fx, FISH.fz) < -1;
    FISH.fish = FISH_KINDS.find((f) => f.id === "plaice");
    out.wait = __until(() => FISH.st === "bite", 30); out.bite = $("fishGoTxt").textContent;
    fishPress(); out.hooked = FISH.st; out.hold = $("fishGoTxt").textContent;
    out.land = __land(); out.name = $("fishName").textContent;
    fishPress(); out.bucket = FISH.bucket.map((f) => f.id); out.after = FISH.st; out.fun = NEEDS.fun - fun + (out.wait + out.land.t) * NEED_LOSS.fun / NEED_HOUR;
    persist(); out.same = [Object.keys(save).sort().join() === keys0, JSON.stringify(lifeExtra) === extra0]; return out;
  });
  expect(r).toMatchObject({ prompt: "Fish from the pier", on: true, st: "ready", facing: true, panel: true, hidden: "", go: "Cast line", cast: "wait", wet: true, bite: "Strike!", hooked: "reel", hold: "Hold to reel", name: "Spotted Plaice", bucket: ["plaice"], after: "ready", same: [true, true] });
  expect(r.float).toBeGreaterThan(6);
  expect(r.wait).toBeGreaterThan(5);
  expect(r.wait).toBeLessThan(18);
  expect(r.land.st).toBe("caught");
  expect(r.land.t).toBeLessThan(16);
  expect(r.energy, "what a cast costs").toBe(3);
  expect(r.fun, "what landing one gives, with the ordinary boredom of the wait added back").toBeCloseTo(4, 0);
});

test("from the boat: only once it's stopped and clear of the pier and the runs, and the power packs the rod away", async ({ game }) => {
  await pier(game);
  const r = await game.eval(() => {
    const out = { off: __sail(1500, 60) }; BOAT.v = 6; driveUpdate(1 / 60); out.moving = __prompt(); BOAT.v = 0;
    out.pier = __sail(1236, -5.6); const g = SEA_RUNS[0].gates[0]; out.run = __sail(g.x, g.z);
    __sail(1500, 60); promptAct(); fishPress(); out.st = FISH.st; out.float = Math.hypot(FISH.fx - BOAT.x, FISH.fz - BOAT.z);
    __play(1); out.stays = [Math.hypot(BOAT.x - 1500, BOAT.z - 60) < 0.01, FISH.on];
    GP.gas = 1; __play(0.2); GP.gas = 0; out.packed = FISH.on; out.sails = BOAT.v > 0; return out;
  });
  expect(r).toMatchObject({ off: "Fish here", moving: "", pier: "Step onto the pier", run: "Start the North Bay Run", st: "wait", stays: [true, true], packed: false, sails: true });
  expect(r.float).toBeGreaterThan(6);
});

test("striking too soon or too late loses the fish, and costs only the cast", async ({ game }) => {
  await pier(game);
  const r = await game.eval(() => {
    __end(); promptAct(); const out = {};
    fishPress(); __play(1); fishPress(); out.soon = [FISH.st, $("fishMsg").textContent];
    fishPress(); __until(() => FISH.st === "bite", 30); __play(2.2); out.still = FISH.st; __play(0.6); out.late = [FISH.st, $("fishMsg").textContent];
    out.bucket = FISH.bucket.length; return out;
  });
  expect(r).toEqual({ soon: ["ready", "Too soon. Strike when the float goes under."], still: "bite", late: ["ready", "It got away. Strike while the float is under."], bucket: 0 });
});

test("a thumb a third of a second behind lands every kind; pulling without a break snaps the line, and leaving it slack loses the fish", async ({ game }) => {
  await pier(game);
  const r = await game.eval(() => {
    __end(); promptAct(); const lands = {}, out = {};
    for (const f of FISH_KINDS) { let n = 0, t = 0; for (let i = 0; i < 6; i++) { __hook(f.id); const q = __land(0.33); if (q.st === "caught") { n++; t += q.t; } NEEDS.energy = 60; fishLetGo(); FISH.st = "ready"; } lands[f.id] = [n, +(t / Math.max(1, n)).toFixed(1)]; }
    __hook("bass"); fishHold(true); out.snap = [__until(() => FISH.st !== "reel", 20) > 0, FISH.st, $("fishMsg").textContent];
    fishHold(false); __hook("bass"); out.slack = [__until(() => FISH.st !== "reel", 20) > 0, FISH.st, $("fishMsg").textContent];
    return { lands, out };
  });
  for (const [id, [n, t]] of Object.entries(r.lands)) { expect([id, n]).toEqual([id, 6]); expect(t).toBeLessThan(20); }
  expect(r.out.snap).toEqual([true, "ready", "The line snapped. Let go when it turns red."]);
  expect(r.out.slack).toEqual([true, "ready", "It slipped the hook. Hold to keep the line tight."]);
});

test("a catch is yours to keep, eat or let go. Six fill the bucket, and the crate on the pier buys them", async ({ game }) => {
  await pier(game);
  const r = await game.eval(() => {
    const out = {}, caught = (id) => { NEEDS.energy = 60; __hook(id); FISH.pull = 0.55; FISH.land = 1; __until(() => FISH.st === "caught", 1); };
    Object.assign(FOOT, { x: FISH_CRATE.x, z: FISH_CRATE.z - 1, y: PIER.y, v: 0 }); driveUpdate(1 / 60); out.nothing = __prompt();
    __end(); promptAct();
    caught("mackerel"); const h0 = NEEDS.hunger; fishEat(); out.ate = [Math.round(NEEDS.hunger - h0), FISH.bucket.length, FISH.st];
    caught("mackerel"); fishLetGo(); out.freed = [FISH.bucket.length, FISH.st];
    caught("boot"); out.boot = [$("fishEat").offsetParent === null, $("fishName").textContent]; fishLetGo();
    for (const id of ["sprat", "sprat", "plaice", "bream", "bass", "squid"]) { caught(id); fishPress(); }
    out.six = FISH.bucket.length; caught("kingfish"); out.full = [$("fishGo").disabled, $("fishMsg").textContent]; fishPress(); out.still = [FISH.bucket.length, FISH.st]; fishEat();
    fishStop(); Object.assign(FOOT, { x: FISH_CRATE.x, z: FISH_CRATE.z - 1, v: 0 }); driveUpdate(1 / 60); out.sell = __prompt(); const cr = save.cr; promptAct(); out.paid = [save.cr - cr, FISH.bucket.length]; driveUpdate(1 / 60); out.sold = __prompt();
    return out;
  });
  expect(r).toEqual({ nothing: "", ate: [16, 0, "ready"], freed: [0, "ready"], boot: [true, "Soggy Left Wellington"], six: 6,
    full: [true, "Your bucket is full. Eat it or let it go."], still: [6, "caught"], sell: "Sell your catch · 425 CR", paid: [425, 0], sold: "" });
});

test("fishing pays less than a job, and too tired to cast means too tired to cast", async ({ game }) => {
  await pier(game);
  const r = await game.eval(() => {
    // every strike on time and every fish landed: the most it can pay, without the sail home
    const rate = (place, tod) => { const L = fishAbout(place, tod), W = L.reduce((s, f) => s + f.w, 0); return L.reduce((s, f) => s + f.w * f.pay, 0) / W / ((FISH_RULES.cast + (FISH_RULES.wait[0] + FISH_RULES.wait[1]) / 2 + 2 + L.reduce((s, f) => s + f.w * (FISH_HARD[f.hard].secs + 1.5), 0) / W) / 60); };
    const most = {}; for (const p of ["shore", "bay", "open", "rock"]) { most[p] = 0; for (let h = 0; h < 24; h++) most[p] = Math.max(most[p], Math.round(rate(p, h))); }
    NEEDS.energy = 2; __end(); promptAct(); fishPress(); return { most, tired: [FISH.st, $("fishMsg").textContent] };
  });
  expect(r.most.shore).toBeLessThan(140);
  for (const p of ["bay", "open", "rock"]) expect(r.most[p]).toBeLessThan(330);
  expect(r.tired).toEqual(["ready", "Too tired to cast. Rest first."]);
});

test("worked by key, by controller and by touch, and letting go anywhere lets go of the line", async ({ game, page }) => {
  await pier(game);
  const reel = () => game.eval(() => { __hook("bass"); return FISH.held; });
  await game.eval(() => { __end(); });
  await page.keyboard.press("e");
  expect(await game.eval(() => FISH.st)).toBe("ready");
  await page.keyboard.press("e");
  expect(await game.eval(() => FISH.st)).toBe("wait");
  await game.eval(() => { FISH.fish = FISH_KINDS.find((f) => f.id === "bass"); __until(() => FISH.st === "bite", 30); });
  await page.keyboard.down("e");
  expect(await game.eval(() => [FISH.st, FISH.held])).toEqual(["reel", true]);
  await page.keyboard.up("e");
  expect(await game.eval(() => FISH.held)).toBe(false);
  // the button, with the thumb sliding off it before it lifts
  const b = await page.locator("#fishGo").boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  expect(await game.eval(() => FISH.held)).toBe(true);
  await page.mouse.move(5, 5);
  await page.mouse.up();
  expect(await game.eval(() => FISH.held)).toBe(false);
  // the controller: A holds, B packs up
  const pad = await game.eval(() => {
    const out = [], g = { connected: true, index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    Object.defineProperty(navigator, "getGamepads", { value: () => [g], configurable: true });
    const set = (i, on) => { g.buttons[i] = { pressed: on, value: on ? 1 : 0 }; pollPad(); };
    pollPad(); set(0, true); out.push(FISH.held); set(0, false); out.push(FISH.held); set(1, true); out.push(FISH.on); set(1, false); return out;
  });
  expect(pad).toEqual([true, false, false]);
  await game.eval(() => { __end(); fishStart(); });
  await reel();
  await page.keyboard.press("Escape");
  expect(await game.eval(() => [FISH.on, state])).toEqual([false, "DRIVE"]);
  expect(game.errors).toEqual([]);
});

test("the police, a knock, walking off or being taken home packs the rod away, and the bucket stays with you", async ({ game }) => {
  await pier(game);
  const r = await game.eval(() => {
    const out = {}, go = () => { __end(); if (!FISH.on) fishStart(); return FISH.on; };
    FISH.bucket.push(FISH_KINDS[0]);
    WANTED.lvl = 1; out.hunted = [__end(), fishStart()]; WANTED.lvl = 0;
    out.a = go(); WANTED.lvl = 1; driveUpdate(1 / 60); out.police = FISH.on; WANTED.lvl = 0;
    out.b = go(); HEALTH.hp -= 10; driveUpdate(1 / 60); out.hurt = FISH.on;
    out.c = go(); GP.gas = 1; __play(0.3); GP.gas = 0; out.walked = FISH.on;
    out.d = go(); footEnd(); driveUpdate(1 / 60); out.home = [FISH.on, getComputedStyle($("fish")).display, FISH.rod ? FISH.rod.visible : false, FISH.float ? FISH.float.visible : false]; out.bucket = FISH.bucket.length; return out;
  });
  expect(r).toEqual({ hunted: ["Lose the police first", false], a: true, police: false, b: true, hurt: false, c: true, walked: false, d: true, home: [false, "none", false, false], bucket: 1 });
});

for (const [name, w, h] of [["upright", 390, 844], ["sideways", 844, 390], ["small", 320, 568]])
  test.describe(`a phone held ${name}`, () => {
  test.use({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
  test(`on a phone held ${name} the panel is clear of everything and every button is big enough`, async ({ game }) => {
    await pier(game);
    const r = await game.eval(() => {
      const out = [], big = [], look = (when) => {
        const p = $("fish").getBoundingClientRect(); if (p.left < 0 || p.top < 0 || p.right > innerWidth || p.bottom > innerHeight) out.push(when + ": off the screen");
        for (const b of $("fish").querySelectorAll("button")) { if (!b.offsetParent) continue; const q = b.getBoundingClientRect(); if (q.height < 44 || q.width < 44) big.push(when + " " + b.id); if (b.scrollWidth > b.clientWidth + 1) out.push(when + " " + b.id + ": cut off"); }
        for (const id of ["minWrap", "zone", "chMap", "chPhoto", "chPause", "needsHud", "toasts"]) { const e = $(id); if (!e || !e.offsetParent) continue; const q = e.getBoundingClientRect(); if (q.width && q.left < p.right && q.right > p.left && q.top < p.bottom && q.bottom > p.top) out.push(when + ": over " + id); }
        for (const e of document.querySelectorAll("#pads .pb, #footStick")) if (e.getClientRects().length && getComputedStyle(e).visibility !== "hidden") { const q = e.getBoundingClientRect(); if (q.width && q.left < p.right && q.right > p.left && q.top < p.bottom && q.bottom > p.top) out.push(when + ": over " + (e.id || e.className)); }
      };
      __end(); promptAct(); $("toasts").replaceChildren(); look("ready"); fishPress(); look("wait"); FISH.fish = FISH_KINDS.find((f) => f.id === "kingfish"); __until(() => FISH.st === "bite", 30); look("bite"); fishPress(); driveUpdate(1 / 60); look("reel"); FISH.pull = 0.55; FISH.land = 1; __play(0.1); $("toasts").replaceChildren(); look("caught"); return { out, big };
    });
    expect(r).toEqual({ out: [], big: [] });
  });
  });

test("dolphins come alongside on a run out to sea, jump in deep water clear of the hull, and lift Fun once a visit", async ({ game }) => {
  await pier(game);
  const r = await game.eval(() => {
    const out = {}; save.tod = 7;
    __sail(1262, 40); out.near = podCome(); __sail(1600, 60, 0); out.stopped = podCome();
    BOAT.v = 12; GP.gas = 0.7; const fun = NEEDS.fun; out.come = podCome(); driveUpdate(1 / 60); out.fun = Math.round(NEEDS.fun - fun); out.said = /dolphins/i.test(__said());
    let far = 0, close = 99, dry = 0, shallow = 0, n = 0; const t = __until(() => { if (!POD.on) return true; n++; let up = 0; for (const d of POD.at) { const q = Math.hypot(d.x - BOAT.x, d.z - BOAT.z); far = Math.max(far, q); close = Math.min(close, q); if (d.y > 0.15) up++; if (meshH(d.x, d.z) > -4) shallow++; } if (!up) dry++; return false; }, 90);
    GP.gas = 0; out.stay = t; out.far = far; out.close = close; out.up = 1 - dry / n; out.shallow = shallow; out.again = podCome(); return out;
  });
  expect(r).toMatchObject({ near: false, stopped: false, come: true, fun: 15, said: true, shallow: 0, again: false });
  expect(r.stay).toBeGreaterThan(30);
  expect(r.stay).toBeLessThan(60);
  expect(r.far).toBeLessThan(40);
  expect(r.close).toBeGreaterThan(2.4);
  expect(r.up).toBeGreaterThan(0.7);
});

test("they leave if you stop, never come during a buoy run, and turn up by themselves on a morning's sail", async ({ game }) => {
  await pier(game);
  const r = await game.eval(() => {
    const out = {}; save.tod = 7; __sail(1600, 60, 0); BOAT.v = 12; GP.gas = 0.7; podCome(); __play(3); out.with = POD.on; GP.gas = 0; out.left = __until(() => !POD.on, 30); BOAT.v = 0;
    POD.wait = 0; runStart(SEA_RUNS[1]); __play(3.5); BOAT.v = 12; out.race = podCome(); runStop();
    // sailing round and round off the pier of a morning
    POD.wait = 0; __sail(1650, 60, 0); BOAT.v = 12; GP.gas = 0.7; keys.a = true; out.own = __until(() => POD.on, 400); GP.gas = 0; keys.a = false; return out;
  });
  expect(r.with).toBe(true);
  expect(r.left).toBeGreaterThan(2);
  expect(r.left).toBeLessThan(25);
  expect(r.race).toBe(false);
  expect(r.own).toBeGreaterThan(0);
});

test("a photo with a dolphin in it trains Photography once a visit; one that misses them doesn't", async ({ game }) => {
  await pier(game);
  const r = await game.eval(async () => {
    save.tod = 7; __sail(1600, 60, 0); BOAT.v = 12; GP.gas = 0.7; podCome(); __until(() => POD.at.filter((d) => d.y > 0.5).length > 0 && POD.t > 4, 20); GP.gas = 0;
    const xp = () => save.skills.photography, out = {}, d = POD.at.find((d) => d.y > 0.5);
    photoEnter(); const shot = (at) => { photoFrame(0); camera.position.set(BOAT.x, 4, BOAT.z); camera.lookAt(...at); camera.updateMatrixWorld(); return podPhoto(); };
    let was = xp(); out.miss = [shot([2 * BOAT.x - d.x, 3, 2 * BOAT.z - d.z]), xp() - was]; was = xp(); out.hit = [shot([d.x, d.y, d.z]), xp() - was]; was = xp(); out.again = [shot([d.x, d.y, d.z]), xp() - was]; photoExit(); return out;
  });
  expect(r.miss).toEqual([false, 0]);
  expect(r.hit[0]).toBe(true);
  expect(r.hit[1]).toBeGreaterThanOrEqual(20);
  expect(r.again).toEqual([false, 0]);
});

test("the rod, line, float, crate and dolphins cost at most three draw calls at a time @webgl", async ({ game }) => {
  test.setTimeout(300000);
  await pier(game, { render: true });
  const r = await game.eval(() => {
    const calls = () => { applyDayNight(); renderer.info.autoReset = true; renderer.render(scene, camera); return renderer.info.render.calls; }, without = (list, f) => { const on = list.filter((o) => o && o.visible); for (const o of on) o.visible = false; const n = f(); for (const o of on) o.visible = true; return n; }, out = {};
    __end(); promptAct(); fishPress(); __play(0.5); footCam(0, true); const a = calls(); out.pier = a - without([FISH.rod, FISH.float, FISH.crate], calls); fishStop();
    save.tod = 7; __sail(1600, 60, 0); BOAT.v = 12; GP.gas = 0.7; podCome(); __play(4); boatCam(0, true); const b = calls(); out.sea = b - without([POD.mesh, POD.foam], calls); GP.gas = 0; return out;
  });
  expect(r.pier, "at the pier").toBeGreaterThan(0);
  expect(r.pier).toBeLessThanOrEqual(3);
  expect(r.sea, "with the dolphins").toBeGreaterThan(0);
  expect(r.sea).toBeLessThanOrEqual(3);
});

test("the first cast, the first catch of each kind and the first dolphins build no new programs @webgl", async ({ game }) => {
  test.setTimeout(300000);
  await pier(game, { render: true });
  const r = await game.eval(() => {
    const n = () => renderer.info.programs.length, draw = () => { applyDayNight(); renderer.render(scene, camera); };
    __end(); footCam(0, true); draw(); const was = n(), out = {};
    promptAct(); fishPress(); __play(0.5); draw(); out.cast = n() - was;
    for (const f of FISH_KINDS) { Object.assign(FISH, { fish: f, st: "caught", t: 0 }); driveUpdate(1 / 60); draw(); } out.caught = n() - was; fishStop();
    save.tod = 7; __sail(1600, 60, 0); boatCam(0, true); draw(); const sea = n(); BOAT.v = 12; GP.gas = 0.7; podCome(); __play(1); draw(); GP.gas = 0; out.pod = n() - sea; return out;
  });
  expect(r).toEqual({ cast: 0, caught: 0, pod: 0 });
});
