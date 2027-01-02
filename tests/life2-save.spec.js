// Run the shipped boot, home, writer and reconciliation functions with an isolated origin.
const { test, expect } = require("@playwright/test");
const fs = require("node:fs"), vm = require("node:vm");
const source = name => fs.readFileSync(require.resolve("../js/" + name + ".js"), "utf8").replace(/\r\n/g, "\n");
const core = source("core"), screens = source("screens"), home = source("home");
const MAIN = "port-meridien-v1", META = "port-meridien-cloud";
const extra = {
  needs: { hygiene: 73 }, skills: { creativity: 234 }, work: { future: "harbour" },
  home: { homeId: "loft", walls: [{ x: 2, z: 4, dir: "x", len: 4, kind: "wall" }], stored: [{ id: "lamp" }] },
  careers: { v: 1, active: "boatyard", jobs: { boatyard: { shifts: 3, cool: 12, lastDay: 2 } } },
  next: { label: "海 🌊", badges: [1, true, null] },
};
const initial = {
  v: 3, gen: 4, owned: ["golf"], cr: 260000, ...extra,
  home: { v: 1, wall: "sage", floor: "oak", items: [{ id: "future-chair", x: 3, z: 5, r: 0 }], ...extra.home },
  needs: { v: 1, energy: 200, ...extra.needs }, skills: { v: 1, cooking: 12, ...extra.skills },
  work: { v: 1, completed: 3, cool: 10, ...extra.work },
  ghost: { south: { c: "golf", t: 60, d: [1, 2, 3, 4, 1, 2, 3, 4] } },
};
let receipts = 0;
function boot(data = initial, disk = new Map(), uid = null) {
  if (data) disk.set(MAIN, JSON.stringify(data));
  const part = (a, b) => screens.slice(screens.indexOf(a), screens.indexOf(b, screens.indexOf(a)));
  const sent = [];
  const ctx = vm.createContext({
    TextEncoder, window: { __cloudNoReload: true }, THREE: {}, crypto: { randomUUID: () => "receipt" + ++receipts },
    document: { createElement: () => ({ getContext: () => ({ getExtension: () => null }) }) },
    addEventListener() {}, matchMedia: () => ({ matches: false }), clearTimeout() {},
    localStorage: {
      getItem: k => disk.get(k) ?? null, removeItem: k => disk.delete(k),
      key: i => [...disk.keys()][i], get length() { return disk.size; },
      setItem(k, v) {
        if (ctx.deny?.(k, v)) throw Error("QuotaExceededError");
        disk.set(k, v);
      },
    },
    CLOUD_KEY: META, state: "GARAGE", clRender() {}, clSet: st => { ctx.status = st; },
    clChanged() {}, clPickShow() {}, clSummary: () => ({}), needsKey: () => "", clAt: () => 0,
    clWork() {}, clNeeds() {}, wantsSync: () => false, clErr: String, clOff: () => false,
    ad: { put: async (owner, data, rev) => {
      sent.push(data);
      return { ok: true, rev: rev + 1, doc: { ...data, rev: rev + 1 } };
    } },
  });
  const run = code => vm.runInContext(code, ctx);
  run(core.slice(0, core.indexOf("/* " + "================================================================ RENDERER")));
  run([part("const CL_PREFS", "function clSummary"), part("const CL_PROTECTED_PUBLISH", "function clAdapter"),
    part("function clLoadMeta(", "CL={meta:"), part("const clOwn=", "// the appearance this owner"),
    part("function clForUser(", "function clConnect("), part("function clReconcile(", "// With the same completed"),
    part("function clApply(", "// a backup after")].join("\n"));
  run(home.slice(0, home.indexOf("function homePlace")));
  ctx.uid = uid;
  run("CL={session:{},user:uid?{uid}:null,meta:clLoadMeta(),observed:null,ad}");
  return { disk, run, ctx, sent, read: () => JSON.parse(disk.get(MAIN)) };
}
function check(snapshot) {
  expect(snapshot).toMatchObject(extra);
  for (const key of ["careers", "home", "next"]) expect(JSON.stringify(snapshot[key])).toBe(JSON.stringify(initial[key]));
}
test("extensions survive cleaners, gameplay updates, full, lite, cloud and reload", () => {
  const b = boot();
  expect(b.run("save.needs.energy")).toBe(100);
  expect(b.run("save.work.completed")).toBe(3);
  expect(b.run("homeEditable()")).toBe(false);
  b.run("save.needs=needsClean({v:1,energy:49});save.skills=skillsClean(save.skills);save.cr++");
  expect(b.run("persistFull()")).toBe(2);
  check(b.read());
  expect(b.read().needs.energy).toBe(49);
  b.ctx.deny = (k, v) => k === MAIN && !!JSON.parse(v).ghost.south;
  expect(b.run("persist()")).toBe(1);
  expect(b.read().ghost).toEqual({});
  check(b.read());
  const next = boot(null, b.disk);
  check(next.run("clPayload(save)"));
  expect(next.run("clFresh(save)")).toBe(false);
});
test("cloud restore preserves the remote snapshot without leaking local extensions", () => {
  const b = boot({ ...initial, localOnly: 5 }, new Map(), "u1");
  b.ctx.remote = initial;
  b.run("clApply({rev:2},remote)");
  check(b.read());
  expect(b.read().localOnly).toBeUndefined();
});
test("invalid extensions never replace the only copy", () => {
  for (const change of [
    { next: JSON.parse('{"__proto__":{"x":1}}') }, { next: { nested: { constructor: {} } } },
    { next: "海".repeat(11000) }, { next: [[[[[[[[[1]]]]]]]]] }, { careers: [] },
    { needs: { v: 1, hygiene: -1 } }, { skills: { v: 1, creativity: "5" } },
    { home: { v: 1, stored: Array(61).fill({ id: "lamp" }) } },
    { home: { v: 1, walls: Array(129).fill(extra.home.walls[0]) } },
    { home: { v: 1, walls: [{ ...extra.home.walls[0], len: 99 }] } },
  ]) {
    const b = boot({ ...initial, ...change }), before = b.disk.get(MAIN);
    expect(b.run("persistFull()")).toBe(0);
    expect(b.run("persist()")).toBe(0);
    expect(b.disk.get(MAIN)).toBe(before);
  }
});

test("extension budgets count UTF-8 and depth including the root field", () => {
  const input = { next: "海".repeat(10000) };
  input.next += "x".repeat(32768 - Buffer.byteLength(JSON.stringify(input)));
  expect(boot(input).run("persist()")).toBe(2);
  expect(boot({ next: input.next + "x" }).run("persist()")).toBe(0);
  expect(boot({ next: [[[[[[[1]]]]]]] }).run("persist()")).toBe(2);
  expect(boot({ next: [[[[[[[[1]]]]]]]] }).run("persist()")).toBe(0);
});
test("full layout, 512 wall cells and both careers fit together", () => {
  const walls = Array.from({ length: 128 }, (_, i) => ({ x: i % 10 * 4, z: Math.floor(i / 10) + 2, dir: "x", len: 4, kind: "arch" }));
  const stored = Array.from({ length: 59 }, () => ({ id: "single" }));
  const data = { ...initial, home: { ...initial.home, stored, walls },
    careers: { ...extra.careers, jobs: { ...extra.careers.jobs, lifeguard: { shifts: 9999, lastDay: 900, cool: 86400 } } } };
  const b = boot(data);
  expect(b.run("persistFull()")).toBe(2);
  expect(Buffer.byteLength(b.run("JSON.stringify(clPayload(save))"))).toBeLessThan(900000);
  expect(b.read().home).toEqual(data.home);
  walls[0].len++;
  expect(boot(data).run("persist()")).toBe(0);
});
test("extension defaults are neutral and only comparison copies sort unordered lists", () => {
  const b = boot(null);
  b.ctx.defaults = { skills: { creativity: 0 }, needs: { hygiene: 80 }, home: { stored: [], walls: [], homeId: "mezzanine" } };
  expect(b.run("lifeComparison(defaults)")).toBeNull();
  b.ctx.next = { ...initial, skills: { ...initial.skills }, home: { ...initial.home, stored: [{ id: "vase" }, { id: "lamp" }] } };
  expect(b.run("const before=clProg(next);next.home.stored.reverse();clProg(next)===before")).toBe(true);
  expect(b.run("next.skills.creativity++;clProg(next)!==before")).toBe(true);
});

const mirror = owner => "port-meridien-life2:" + owner;
const sample = { v: 3, gen: 1, cr: 140000, owned: ["golf"], skills: { v: 1, creativity: 90 } };
test("older writer loses the extension but a compatible same-owner disk recovers it", () => {
  const b = boot(sample);
  expect(b.run("persist()")).toBe(2);
  expect(b.disk.has(mirror("guest"))).toBe(true);
  const stale = b.read();
  delete stale.skills.creativity;
  stale.gen++;
  const old = boot(stale, b.disk);
  expect(old.run("persistFull()")).toBe(2);
  expect(old.read().skills.creativity).toBe(90);
  expect(old.run("clPayload(save).lifeReceipt")).toBeUndefined();
  const other = new Map(b.disk);
  other.set(META, JSON.stringify({ uid: "u2", owner: "u2" }));
  expect(boot({ v: 3, cr: 120000 }, other, "u2").run("clPayload(save).skills.creativity")).toBeUndefined();
});
test("a changed baseline or untrusted mirror blocks replacement", () => {
  const b = boot(sample);
  b.run("persistFull()");
  const stale = b.read();
  delete stale.skills.creativity;
  stale.cr++;
  const changed = boot(stale, b.disk);
  const prior = b.disk.get(MAIN);
  expect(changed.run("persist()")).toBe(0);
  expect(b.disk.get(MAIN)).toBe(prior);
  b.disk.set(mirror("guest"), '{"v":9}');
  expect(boot(null, b.disk).run("persistFull()")).toBe(0);
});
// With Hygiene on, nearly every save has Life 2 data. A tab still open from before such saves (18 Dec 2026) drops it and goes
// on earning; the next visit then refused to save at all, for good, over one need
test("progress from a tab that knows no Life 2 data is kept when Hygiene is all it dropped", () => {
  const start = { v: 3, gen: 4, owned: ["golf"], cr: 260000, needs: { v: 1, energy: 70, hygiene: 41 } };
  const b = boot(start);
  expect(b.run("persistFull()")).toBe(2);
  const stale = b.read();
  delete stale.needs.hygiene;
  delete stale.lifeReceipt;
  Object.assign(stale, { cr: 260900, owned: ["golf", "mx5"], gen: stale.gen + 3 });
  const next = boot(stale, b.disk);
  expect(next.run("[lifeBlocked, save.cr, save.owned.length, lifeExtra.needs.hygiene]")).toEqual([false, 260900, 2, 41]);
  next.run("save.cr += 5");
  expect(next.run("persistFull()")).toBe(2);
  expect(next.read()).toMatchObject({ cr: 260905, owned: ["golf", "mx5"], needs: { hygiene: 41 } });
  expect(boot(null, b.disk).run("[lifeBlocked, save.cr]")).toEqual([false, 260905]);
});
test("any other Life 2 data dropped with it still stops saving", () => {
  for (const more of [{ careers: extra.careers }, { needs: { v: 1, energy: 70, hygiene: 41, future: 1 } }, { skills: { v: 1, cooking: 12, creativity: 9 } }]) {
    const b = boot({ v: 3, gen: 4, owned: ["golf"], cr: 260000, needs: { v: 1, energy: 70, hygiene: 41 }, ...more });
    expect(b.run("persistFull()")).toBe(2);
    const stale = b.read(), prior = { ...stale, cr: 260900, needs: { v: 1, energy: 70 }, skills: { v: 1, cooking: 12 } };
    delete prior.careers; delete prior.lifeReceipt;
    const next = boot(prior, b.disk);
    expect(next.run("lifeBlocked")).toBe(true);
    expect(next.run("persistFull()")).toBe(0);
  }
});
test("quota failure before main preserves its bytes, a crash after main promotes by receipt", () => {
  const b = boot(sample);
  const old = b.disk.get(MAIN);
  b.ctx.deny = k => k === MAIN;
  expect(b.run("persistFull()")).toBe(0);
  expect(b.disk.get(MAIN)).toBe(old);
  b.ctx.deny = (k, v) => k === mirror("guest") && !JSON.parse(v).pending;
  expect(b.run("persistFull()")).toBe(2);
  expect(JSON.parse(b.disk.get(mirror("guest"))).pending).toBeTruthy();
  const next = boot(null, b.disk);
  expect(next.run("clPayload(save).skills.creativity")).toBe(90);
  expect(JSON.parse(b.disk.get(mirror("guest"))).pending).toBeNull();
});
test("restored account extensions are kept separate from guest data", () => {
  const b = boot(null, new Map(), "u1");
  b.ctx.remote = sample;
  b.run("clApply({rev:2},remote)");
  expect(b.disk.has(mirror("u1"))).toBe(true);
  expect(b.disk.has(mirror("guest"))).toBe(false);
  const next = boot(null, b.disk, "u1");
  expect(next.run("clPayload(save).skills.creativity")).toBe(90);
});

// The browser can close between any two writes. Whichever was the last, the game must start from what the disk holds, go on
// saving, and be able to take the same choice again (Codex's A08 and A11)
function cutOff(b, action) {
  const store = b.ctx.localStorage, { setItem, removeItem } = store, cuts = [];
  store.setItem = (k, v) => { setItem(k, v); cuts.push([`${cuts.length + 1}: ${k}`, new Map(b.disk)]); };
  store.removeItem = k => { removeItem(k); cuts.push([`${cuts.length + 1}: no ${k}`, new Map(b.disk)]); };
  action();
  Object.assign(store, { setItem, removeItem });
  return cuts;
}
const keeps = (disk, uid) => {
  const b = boot(null, new Map(disk), uid), cr = b.run("save.cr");
  if (b.run("lifeBlocked")) return "saving is off";
  b.run("save.cr++");
  if (!b.run("persist()") || b.read().cr !== cr + 1) return "doesn't save";
  const after = boot(null, b.disk, uid);
  return after.run("lifeBlocked") || after.run("save.cr") !== cr + 1 ? "off after the next reload" : cr;
};
const whole = JSON.parse(boot(null).run("JSON.stringify(save)")), device = { ...whole, gen: 3, cr: 125000 }, account = { ...whole, gen: 9, cr: 222222 };
const life = (s, n) => ({ ...s, skills: { ...s.skills, creativity: n } }), look = s => ({ ...s, char2: { v: 2 } });
for (const [name, here, there] of [
  ["Life 2 data over a guest without", device, life(account, 90)],
  ["no Life 2 data over a guest with", life(device, 40), account],
  ["Life 2 data over a guest with their own", life(device, 40), life(account, 90)],
  ["a newer look and Life 2 data over a guest without", device, look(life(account, 90))],
  ["a newer look over a guest with Life 2 data", life(device, 40), look(account)],
]) for (const owner of [null, "u0", "u1"]) test(`a restore cut off after any write carries on: ${name.replace("a guest", owner === "u1" ? "the same account" : owner ? "another account" : "a guest")}`, () => {
  const before = boot(here, new Map([[META, JSON.stringify({ uid: owner, owner })]]), owner);
  before.run("persistFull()");
  before.disk.set(META, JSON.stringify({ ...JSON.parse(before.disk.get(META)), uid: "u1" }));
  const restore = b => { b.ctx.cloud = there; b.run("CL.other=!!(CL.meta.owner&&CL.meta.owner!=='u1');clApply({rev:2},cloud)"); };
  const b = boot(null, before.disk, "u1"), cuts = cutOff(b, () => restore(b)), wrong = [];
  for (const [cut, disk] of cuts) {
    const at = keeps(disk, "u1");
    if (![125000, 222222].includes(at)) { wrong.push(`${cut}: ${at}`); continue; }
    const again = boot(null, new Map(disk), "u1");
    restore(again);
    const kept = keeps(again.disk, "u1");
    if (kept !== 222222) wrong.push(`${cut}: again: ${again.ctx.status} ${kept}`);
    else expect(boot(null, again.disk, "u1").run("clPayload(save).skills?.creativity"), cut).toBe(there.skills?.creativity);
  }
  expect(cuts.length).toBeGreaterThan(1);
  expect(wrong).toEqual([]);
});
for (const owner of [null, "u0"]) test(`the first backup of ${owner ? "another account's" : "a guest's"} Life 2 progress can be cut off after any write`, () => {
  const before = boot(life(device, 40), new Map([[META, JSON.stringify({ uid: owner, owner })]]), owner);
  before.run("persistFull()");
  before.disk.set(META, JSON.stringify({ ...JSON.parse(before.disk.get(META)), uid: "u1" }));
  const b = boot(null, before.disk, "u1");
  const cuts = cutOff(b, () => b.run("clOwn();clSaveMeta()"));
  expect(cuts.map(([cut, disk]) => `${cut}: ${keeps(disk, "u1")}`)).toEqual(cuts.map(([cut]) => `${cut}: 125000`));
  expect(boot(null, b.disk, "u1").run("CL.meta.owner")).toBe("u1");
});
test("progress goes on saving when the browser won't store that it is an account's now, and says so once it can", () => {
  const b = boot(life(device, 40), new Map([[META, JSON.stringify({ uid: "u1", owner: null })]]), "u1");
  b.run("persistFull()");
  b.ctx.deny = k => k === META;
  b.run("clOwn();clSaveMeta();save.cr++");
  expect(b.run("persist()")).toBe(2);
  // still refused at the next visit: it saves all the same, and it isn't a guest's to hand to anyone else who signs in
  const next = boot(null, b.disk, "u1");
  expect([next.run("lifeBlocked"), next.run("save.cr"), next.run("CL.meta.owner")]).toEqual([false, 125001, "u1"]);
  next.ctx.deny = k => k === META;
  expect(next.run("save.cr++;persist()")).toBe(2);
  expect(JSON.parse(boot(null, next.disk, "u1").disk.get(META)).owner).toBe("u1");
});
test("a receipt that no account's own record bears out still stops saving", () => {
  const disk = new Map([[META, JSON.stringify({ uid: "u1", owner: null })]]), b = boot(life(device, 40), disk);
  b.run("persistFull()");
  const s = b.read();
  for (const change of [{ lifeReceipt: { owner: "u1", id: s.lifeReceipt.id } }, { lifeReceipt: { owner: "u1", id: "made up" } }]) {
    const next = boot({ ...s, ...change }, new Map(disk), "u1");
    expect([next.run("lifeBlocked"), next.run("persist()")]).toEqual([true, 0]);
  }
});

test("a write that fails once keeps the ghost laps; only a storage that is full leaves them out", () => {
  for (const [name, times, stored] of [["UnknownError", 1, 2], ["UnknownError", 2, 1], ["QuotaExceededError", 1, 1]]) {
    const b = boot(), store = b.ctx.localStorage, { setItem } = store; let left = times;
    store.setItem = (k, v) => { if (k === MAIN && left-- > 0) throw Object.assign(Error("no"), { name }); setItem(k, v); };
    expect(b.run("save.cr++;persist()"), `${name} x${times}`).toBe(stored);
    expect([b.read().cr, !!b.read().ghost.south], `${name} x${times}`).toEqual([260001, stored === 2]);
  }
});

test("Life 2 upload advances an independent proof and never publishes the local receipt", async () => {
  const b = boot(initial, new Map([[META, JSON.stringify({ owner: "u1", uid: "u1" })]]), "u1");
  b.run("persistFull()");
  await b.run("clUpload(0)");
  expect(b.sent[0]).toMatchObject({ life2Guard: 1, life2WriterRev: 1 });
  expect(JSON.parse(b.sent[0].save)).toMatchObject(extra);
  expect(JSON.parse(b.sent[0].save)).not.toHaveProperty("lifeReceipt");
});


test("an inconsistent protected cloud document cannot replace or publish progress", async () => {
  for (const doc of [
    { save: JSON.stringify(sample), rev: 2, life2Guard: 1, life2WriterRev: 1 },
    { save: JSON.stringify({ owned: ["golf"], cr: 120000 }), rev: 1, life2Guard: 1, life2WriterRev: 1 },
  ]) {
    const b = boot(initial, new Map(), "u1");
    b.ctx.doc = doc;
    await b.run("clReconcile(doc)");
    expect(b.run("CL.mustRead")).toBe(true);
    expect(b.sent).toHaveLength(0);
    expect(b.read()).toEqual(initial);
  }
});
test("SPEED ASSIST is a known setting: it loads, changes and survives a reload, never kept as an extension", () => {
  const b = boot({ ...initial, speedAssist: false });
  expect(b.run("save.speedAssist")).toBe(false);
  expect(b.run("lifeExtra && 'speedAssist' in lifeExtra")).toBeFalsy();
  b.run("save.speedAssist=true");
  expect(b.run("persistFull()")).toBe(2);
  expect(b.read().speedAssist).toBe(true);
  check(b.read());
  const next = boot(null, b.disk);
  expect(next.run("save.speedAssist")).toBe(true);
  // a save that never changed it still has no such field
  const fresh = boot({ v: 3, gen: 1, owned: ["golf"], cr: 1 });
  fresh.run("persistFull()");
  expect("speedAssist" in fresh.read()).toBe(false);
});

test("Auto time pins the durable Life 2 clock while other edits still invalidate the upload", async () => {
  const open = () => boot({ ...initial, todMode: 0, tod: 8.5 }, new Map([[META, JSON.stringify({ owner: "u1", uid: "u1" })]]), "u1");
  const b = open();
  b.run("persistFull();save.tod=9");
  const writing = b.run("clUpload(0)");
  b.run("save.tod=10");
  await writing;
  expect(b.ctx.status).toBe("synced");
  expect(b.sent[0]).toMatchObject({ life2Guard: 1, life2WriterRev: 1 });
  expect(JSON.parse(b.sent[0].save)).toMatchObject({ todMode: 0, tod: 8.5, ...extra });
  expect(b.run("save.tod")).toBe(10);
  for (const edit of ["save.cr++", "save.todMode=1"]) {
    const other = open();
    other.run("persistFull();save.tod=9;" + edit);
    await other.run("clUpload(0)");
    expect(other.ctx.status).toBe("pending");
    expect(other.sent).toHaveLength(0);
  }
});

test("a fresh start survives interruption after the main write, before mirror promotion", () => {
  const b = boot(sample);
  const key = mirror("guest");
  b.ctx.deny = (k, v) => k === key && !JSON.parse(v).pending;
  b.run('lifeStore({ ...clNewProgress(), v: 3 }, true, "guest")');
  expect(JSON.parse(b.disk.get(key)).pending.extra).toBeNull();
  expect(b.read()).not.toHaveProperty("lifeReceipt");

  const next = boot(null, b.disk);
  expect(next.run("lifeBlocked")).toBe(false);
  expect(next.run("save.cr++; persistFull()")).toBe(2);
  expect(next.read().cr).toBe(120001);
  expect(next.read().skills).not.toHaveProperty("creativity");
  expect(JSON.parse(b.disk.get(key)).pending).toBeNull();
});

test("an uncommitted removal cannot erase the previous extension", () => {
  for (const edit of ["", "target.cr++", "target.gen++"]) {
    const b = boot(sample);
    b.run('const target = JSON.parse(localStorage.getItem(SAVE_KEY)); delete target.skills.creativity');
    if (edit) {
      // A legacy rewrite without the extension or a receipt can still match the previous baseline.
      b.disk.set(MAIN, JSON.stringify(b.run("target")));
      b.run(edit);
    }
    b.run('lifeStage(target, "guest", null)');
    const next = boot(null, b.disk);
    expect(next.run("persistFull()")).toBe(2);
    expect(next.read().skills.creativity).toBe(90);
  }
});

test("default home extensions keep a locked layout in the progress comparison", async () => {
  const start = boot(null).run("clPayload(save)");
  const lamp = { id: "lamp", x: 5, z: 5, r: 0 };
  for (const defaults of [{ homeId: "mezzanine" }, { stored: [] }, { walls: [] }]) {
    const home = { ...start.home, ...defaults, items: [lamp] };
    const b = boot({ ...start, home }, new Map(), "u1");
    expect(b.run("homeEditable()")).toBe(false);
    expect(b.run("clFresh(save)")).toBe(false);
    expect(b.run("clProg(save) === clProg(clPayload(save))")).toBe(true);
    b.ctx.doc = { rev: 2, life2Guard: 1, life2WriterRev: 2,
      save: JSON.stringify({ ...start, home: { ...home, items: [{ ...lamp, x: 6 }] } }) };
    await b.run("clReconcile(doc)");
    expect(b.run("CL.pick?.stage")).toBe("game");
    expect(b.sent).toHaveLength(0);
    expect(b.read().home).toEqual(home);
    expect(boot({ ...start, home: { ...home, items: [] } }).run("clFresh(save)")).toBe(true);
  }
});

test("a locked home with an unfamiliar piece is still progress after removing defaults", () => {
  const start = boot(null).run("clPayload(save)");
  const home = { ...start.home, stored: [], items: [{ id: "future-chair", x: 5, z: 5, r: 0 }] };
  const b = boot({ ...start, home });
  expect(b.run("clFresh(save)")).toBe(false);
  expect(b.run("clProg(save) === clProg(clPayload(save))")).toBe(true);
  expect(b.run("clProg(save) === clProg({...clPayload(save),home:save.home})")).toBe(false);
});
test("Hygiene recovery refuses rollbacks and another owner's appearance receipt", () => {
  const b = boot({ v: 3, gen: 4, owned: ["golf"], cr: 260000, needs: { v: 1, hygiene: 41 } });
  expect(b.run("persistFull()")).toBe(2);
  const stale = b.read();
  delete stale.needs.hygiene;
  delete stale.lifeReceipt;
  for (const change of [{ gen: 4 }, { gen: 5 }, { gen: "6" }, { gen: 6, char2Receipt: { owner: "u2", rev: 1, id: "different" } }]) {
    const next = boot({ ...stale, cr: 50000, ...change }, new Map(b.disk));
    expect(next.run("lifeBlocked"), JSON.stringify(change)).toBe(true);
    expect(next.run("persistFull()")).toBe(0);
  }
});
test("a marked device cannot overwrite unfamiliar furniture or a later marker in the account", async () => {
  const home = { v: 1, wall: "plaster", floor: "oak", items: [], kit: 1 };
  for (const remote of [{ ...home, kit: 2 }, { ...home, items: [{ id: "future-chair", x: 5, z: 5, r: 0 }] }]) {
    const b = boot({ v: 3, cr: 50000, owned: ["golf"], home }, new Map([[META, JSON.stringify({ owner: "u1", uid: "u1" })]]), "u1");
    expect(b.run("persistFull()")).toBe(2);
    b.ctx.doc = { rev: 2, life2Guard: 1, life2WriterRev: 2, save: JSON.stringify({ ...b.read(), home: remote }) };
    await b.run("CL.observed=doc;clUpload(2)");
    expect(b.sent, JSON.stringify(remote)).toHaveLength(0);
    expect(b.run("CL.mustRead")).toBe(true);
  }
});
test("an unmarked unfamiliar piece survives reload and an ordinary home keeps its bytes", () => {
  for (const id of ["future-chair", "sofa"]) {
    const home = { v: 1, wall: "plaster", floor: "oak", items: [{ id, x: 5, z: 5, r: 0 }] };
    const b = boot({ v: 3, cr: 50000, owned: ["golf"], home });
    expect(b.run("homeLocked()")).toBe(id === "future-chair");
    expect(b.run("save.cr++;persistFull()")).toBe(2);
    expect(JSON.stringify(b.read().home)).toBe(JSON.stringify(home));
    const next = boot(null, b.disk);
    expect(next.run("homeLocked()")).toBe(id === "future-chair");
    expect(next.run("persistFull()")).toBe(2);
    expect(JSON.stringify(next.read().home)).toBe(JSON.stringify(home));
    if (id === "sofa") expect(next.read()).not.toHaveProperty("lifeReceipt");
  }
});
