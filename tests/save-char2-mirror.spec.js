// 5B step 1: the local appearance mirror (docs/CHARACTER_5B_PLAN.md, "Local mirror protocol"), run on the game's own
// save code in a sandbox. Storage is a map of keys with an optional whole-origin quota, injected write failures and
// a "crash": after a given number of writes nothing more reaches storage, as if the tab had closed.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test, expect } = require("@playwright/test");

const root = path.resolve(__dirname, "..");
const core = fs.readFileSync(path.join(root, "js/core.js"), "utf8");
const screens = fs.readFileSync(path.join(root, "js/screens.js"), "utf8");
const bootSource = core.slice(0, core.indexOf("/* " + "================================================================ RENDERER"));
const cloudSource = screens.slice(screens.indexOf("const CL_PREFS"), screens.indexOf("function clSummary"));
const restoreSource = screens.slice(screens.indexOf("function clApply("), screens.indexOf("// this device's save goes"));

const MAIN = "port-meridien-v1";
const M = (owner) => "port-meridien-char2:" + owner;
const ghost = { south: { c: "golf", t: 60, d: [1, 2, 3, 4, 1, 2, 3, 4] } };
const oldSave = { v: 3, gen: 4, outfit: "stripe", cr: 234567, owned: ["golf"], ghost };
const look = (shirt, extra = {}) => ({
  v: 1,
  body: "masc",
  shirt,
  outfit: { hair: "crop", top: "default", outer: "none", bottom: "default", shoes: "loafers" },
  colors: { hair: "espresso", top: "default", outer: "olive", bottom: "navy", shoes: "espresso" },
  ...extra,
});
const A = look("coral"), B = look("dark"), C = look("light");

function makeStorage(entries = {}) {
  return { keys: new Map(Object.entries(entries)), quota: Infinity, writes: 0, crashAfter: Infinity, fail: () => false, log: [] };
}
const used = (keys) => [...keys].reduce((n, [k, v]) => n + 2 * (k.length + v.length), 0);

// boots the game's save code on storage, as signed out (guest) or signed in as uid with progress of its own
function boot(storage, uid = null, owner = uid) {
  let ids = 0;
  const local = {
    getItem: (key) => (storage.keys.has(key) ? storage.keys.get(key) : null),
    get length() { return storage.keys.size; },
    key: (i) => [...storage.keys.keys()][i] ?? null,
    setItem(key, value) {
      if (storage.writes >= storage.crashAfter) throw new Error("crashed");
      if (storage.fail(key, value)) throw new Error("QuotaExceededError");
      const next = new Map(storage.keys).set(key, value);
      storage.observe?.(next);
      if (used(next) > storage.quota) throw new Error("QuotaExceededError");
      storage.keys = next;
      storage.writes++;
      storage.log.push(key);
    },
    removeItem(key) {
      if (storage.writes >= storage.crashAfter) throw new Error("crashed");
      storage.keys.delete(key);
      storage.writes++;
      storage.log.push("-" + key);
    },
  };
  const context = vm.createContext({
    TextEncoder,
    Date,
    crypto: { randomUUID: () => "id-" + ++ids },
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
    document: { createElement: () => ({ getContext: () => ({ getExtension: () => null }) }) },
    THREE: {},
    localStorage: local,
    window: { __cloudNoReload: true },
    clearTimeout() {},
    // a save is normally followed by a backup; there's no cloud here
    clChanged() { storage.changed = true; },
    toast(title) { storage.warning = title; },
    clRecoveryShow() { storage.recovery = true; },
    clSaveMeta() {},
    clOwn() {},
    clAt: () => 0,
    clSet(state) { storage.state = state; },
    // js/home.js, which the progress check asks about the home
    homeClean: () => ({}),
    homeProgress: () => null,
    homeRefund: () => 0,
  });
  const run = (source) => vm.runInContext(source, context);
  run(bootSource);
  run(cloudSource);
  run(screens.slice(screens.indexOf("function clStorageError("), screens.indexOf("function clHasMirror(")));
  run(restoreSource);
  run(`CL = { meta: { uid: ${JSON.stringify(uid)}, owner: ${JSON.stringify(owner)} }, user: null, other: false, applying: false, timer: 0 }`);
  return run;
}
const main = (storage) => JSON.parse(storage.keys.get(MAIN));
const mirror = (storage, owner) => JSON.parse(storage.keys.get(M(owner)));
const snapshot = (storage) => ({ ...makeStorage(), keys: new Map(storage.keys) });

test("a first Apply stages, writes the whole save with a receipt, then promotes; the next load keeps it", () => {
  const storage = makeStorage({ [MAIN]: JSON.stringify(oldSave) });
  const run = boot(storage);
  expect(run("char2MirrorRecover()")).toBe("none");
  expect(run(`commitChar2Appearance(${JSON.stringify(A)})`)).toBe("saved");
  // stage, main, promote: in that order
  expect(storage.log).toEqual([M("guest"), MAIN, M("guest")]);
  expect(main(storage)).toMatchObject({ char2: A, char2Receipt: { owner: "guest", rev: 1, id: "id-1" }, cr: 234567, ghost, gen: 5 });
  expect(mirror(storage, "guest")).toMatchObject({ v: 1, owner: "guest", rev: 1, char2: A, pending: null });
  expect(typeof mirror(storage, "guest").lastCommittedAtMs).toBe("number");
  const again = boot(snapshot(storage));
  expect(again("char2MirrorRecover()")).toBe("ok");
  expect(again("save.char2")).toEqual(A);
  expect(again("save.char2Receipt")).toEqual({ owner: "guest", rev: 1, id: "id-1" });
});

for (const [step, after] of [["staging", 1], ["the whole main write", 2], ["promotion", 3]]) {
  test(`a tab closed after ${step} loads the last committed appearance, the latest progress and the ghost laps`, () => {
    // a save from before 5B that already holds an appearance, and no mirror yet
    const storage = makeStorage({ [MAIN]: JSON.stringify({ ...oldSave, char2: A }) });
    const run = boot(storage);
    storage.crashAfter = after;
    run(`commitChar2Appearance(${JSON.stringify(B)})`);
    const reload = boot(snapshot(storage));
    const recovered = reload("char2MirrorRecover()");
    expect(reload("save.char2")).toEqual(after === 3 ? B : A);
    expect(reload("[save.cr, JSON.stringify(save.ghost)]")).toEqual([234567, JSON.stringify(ghost)]);
    if (after === 1) expect(recovered).toBe("discarded");
    if (after === 2) {
      // the main save had B with a receipt for the attempt: a receipt alone never promotes
      expect(main(storage)).toMatchObject({ char2: B, char2Receipt: { rev: 1, id: "id-1" } });
      expect(recovered).toBe("restored");
      expect(reload("save.char2Receipt")).toBeUndefined();
    }
    if (after === 3) expect(recovered).toBe("ok");
    // the pending entry is gone and the committed appearance is the right one
    const kept = JSON.parse(reload("JSON.stringify(localStorage.getItem('" + M("guest") + "'))") || "null");
    expect(JSON.parse(kept)).toMatchObject({ pending: null, rev: after === 3 ? 1 : 0, char2: after === 3 ? B : A });
    // and the next save writes what was recovered
    expect(reload("persist()")).toBe(2);
    expect(JSON.parse(reload(`localStorage.getItem("${MAIN}")`)).char2).toEqual(after === 3 ? B : A);
  });
}

test("a first Apply interrupted before promotion goes back to having no appearance", () => {
  const storage = makeStorage({ [MAIN]: JSON.stringify(oldSave) });
  const run = boot(storage);
  storage.crashAfter = 2;
  run(`commitChar2Appearance(${JSON.stringify(A)})`);
  const reload = boot(snapshot(storage));
  expect(reload("char2MirrorRecover()")).toBe("restored");
  expect(reload("Object.prototype.hasOwnProperty.call(save, 'char2')")).toBe(false);
});

for (const [step, key, nth] of [["staging", "mirror", 1], ["the whole main write", "main", 1], ["promotion", "mirror", 2]]) {
  test(`a write refused at ${step} keeps the previous appearance, progress and ghost laps`, () => {
    const storage = makeStorage({ [MAIN]: JSON.stringify({ ...oldSave, char2: A }) });
    const run = boot(storage);
    expect(run(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("saved");
    const prevGen = run("SAVE.gen");
    run("SAVE.liteUntil = 123456");
    const before = storage.keys.get(MAIN);
    let seen = 0;
    storage.fail = (k) => (key === "main" ? k === MAIN : k === M("guest")) && ++seen === nth;
    expect(run(`commitChar2Appearance(${JSON.stringify(C)})`)).toBe("storage");
    expect(run("save.char2")).toEqual(B);
    expect(run("[SAVE.gen, save.gen, SAVE.liteUntil]")).toEqual([prevGen, prevGen, 123456]);
    if (step !== "promotion") expect(storage.keys.get(MAIN)).toBe(before);
    // after a failed promotion the main save is written again with the previous appearance and generation
    expect(main(storage)).toMatchObject({ char2: B, cr: 234567, ghost, gen: prevGen });
    expect(mirror(storage, "guest")).toMatchObject({ rev: 1, char2: B, pending: null });
    const reload = boot(snapshot(storage));
    reload("char2MirrorRecover()");
    expect(reload("save.char2")).toEqual(B);
    // retrying once storage accepts writes succeeds and clears the lite timer
    storage.fail = () => false;
    expect(run(`commitChar2Appearance(${JSON.stringify(C)})`)).toBe("saved");
    expect(run("[SAVE.gen, SAVE.liteUntil]")).toEqual([prevGen + 1, 0]);
  });
}

test("saving can retry after storage refuses both promotion and rollback", () => {
  const storage = makeStorage({ [MAIN]: JSON.stringify({ ...oldSave, char2: A }) });
  const run = boot(storage);
  run("save.cr = 314159; SAVE.liteUntil = 123456");
  storage.crashAfter = 2;
  expect(run(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("storage");
  expect(main(storage)).toMatchObject({ char2: B, cr: 314159, ghost, gen: 5 });
  expect(run("[save.char2, SAVE.gen, save.gen, SAVE.liteUntil]")).toEqual([A, 5, 5, 123456]);
  expect(mirror(storage, "guest")).toMatchObject({ rev: 0, char2: A, pending: { rev: 1 } });

  storage.crashAfter = Infinity;
  expect(run(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("saved");
  expect(main(storage)).toMatchObject({ char2: B, cr: 314159, ghost, gen: 6 });
  expect(run("[SAVE.gen, save.gen, SAVE.liteUntil]")).toEqual([6, 6, 0]);
});

test("matching appearances retain only a receipt for the committed owner and revision", () => {
  for (const [owner, rev, keep] of [["other", 3, false], ["guest", 2, false], ["guest", 4, false], ["guest", 3, true]]) {
    const receipt = { owner, rev, id: "attempt" };
    const storage = makeStorage({
      [MAIN]: JSON.stringify({ ...oldSave, char2: A, char2Receipt: receipt }),
      [M("guest")]: JSON.stringify({ v: 1, owner: "guest", rev: 3, char2: A, pending: null }),
    });
    const run = boot(storage);
    expect(run("char2MirrorRecover()")).toBe("ok");
    expect(run("save.char2")).toEqual(A);
    expect(run("save.char2Receipt"), JSON.stringify(receipt)).toEqual(keep ? receipt : undefined);
    expect(run("persist()")).toBe(2);
    expect(main(storage).char2Receipt).toEqual(keep ? receipt : undefined);
  }
});

test("an older tab that writes a newer save without the appearance can't lose it; its progress stays", () => {
  const storage = makeStorage({ [MAIN]: JSON.stringify(oldSave) });
  boot(storage)(`commitChar2Appearance(${JSON.stringify(A)})`);
  // a build from before 5A: a whole save, a higher generation, more credits, no char2 and no receipt
  storage.keys.set(MAIN, JSON.stringify({ ...oldSave, gen: 9, cr: 300000 }));
  const reload = boot(snapshot(storage));
  expect(reload("char2MirrorRecover()")).toBe("restored");
  expect(reload("[save.char2, save.cr, save.gen]")).toEqual([A, 300000, 9]);
});

test("the receipt survives this build's loading and saving, never goes to the cloud and isn't progress", () => {
  const receipt = { owner: "guest", rev: 3, id: "abc" };
  const storage = makeStorage({ [MAIN]: JSON.stringify({ ...oldSave, char2: A, char2Receipt: receipt }) });
  const run = boot(storage);
  expect(run("save.char2Receipt")).toEqual(receipt);
  expect(run("persist()")).toBe(2);
  expect(main(storage).char2Receipt).toEqual(receipt);
  expect(run("Object.prototype.hasOwnProperty.call(clPayload(save), 'char2Receipt')")).toBe(false);
  expect(run("clProg(save) === clProg({ ...save, char2Receipt: { owner: 'guest', rev: 9, id: 'x' } })")).toBe(true);
  // a broken receipt is dropped on loading
  for (const bad of [null, "x", { owner: "guest", rev: 0, id: "a" }, { owner: "a b", rev: 1, id: "a" }, { owner: "guest", rev: 1, id: "" }]) {
    const other = boot(makeStorage({ [MAIN]: JSON.stringify({ ...oldSave, char2Receipt: bad }) }));
    expect(other("Object.prototype.hasOwnProperty.call(save, 'char2Receipt')")).toBe(false);
  }
});

test("a mirror this build can't read is left alone and blocks Apply; another owner's record under a key is ignored", () => {
  const future = JSON.stringify({ v: 2, owner: "guest", whatever: [1, 2] });
  const storage = makeStorage({ [MAIN]: JSON.stringify({ ...oldSave, char2: A }), [M("guest")]: future });
  const run = boot(storage);
  expect(run("char2MirrorRecover()")).toBe("unknown");
  expect(run(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("blocked");
  expect(storage.keys.get(M("guest"))).toBe(future);
  expect(run("save.char2")).toEqual(A);
  // damaged v1 records count as unreadable too
  for (const bad of ["{", JSON.stringify({ v: 1, owner: "guest", rev: -1, char2: null, pending: null }),
    JSON.stringify({ v: 1, owner: "guest", rev: 1, char2: A, pending: { id: "p", base: 0, rev: 1, char2: B } })]) {
    expect(boot(makeStorage({ [M("guest")]: bad }))("char2MirrorRecover()")).toBe("unknown");
  }
  const foreign = makeStorage({ [MAIN]: JSON.stringify(oldSave), [M("uidA")]: JSON.stringify({ v: 1, owner: "uidB", rev: 4, char2: B, pending: null }) });
  const signedIn = boot(foreign, "uidA");
  expect(signedIn("char2MirrorRecover()")).toBe("foreign");
  expect(signedIn(`commitChar2Appearance(${JSON.stringify(A)})`)).toBe("saved");
  expect(mirror(foreign, "uidA")).toMatchObject({ owner: "uidA", rev: 1, char2: A });
});

test("each account keeps its own mirror through A → B → A, and progress owned by another account waits", () => {
  const storage = makeStorage({ [MAIN]: JSON.stringify(oldSave) });
  expect(boot(storage, "uidA")(`commitChar2Appearance(${JSON.stringify(A)})`)).toBe("saved");
  // signed in as B while this device's progress still belongs to A: nothing is committed or recovered
  const waiting = boot(snapshot(storage), "uidB", "uidA");
  expect(waiting("char2MirrorRecover()")).toBe("none");
  expect(waiting(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("blocked");
  expect(boot(storage, "uidB")(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("saved");
  // back to A, with B's appearance in the main save: A's own comes back
  const backToA = boot(snapshot(storage), "uidA");
  expect(backToA("char2MirrorRecover()")).toBe("restored");
  expect(backToA("save.char2")).toEqual(A);
  expect(mirror(storage, "uidA")).toMatchObject({ char2: A, rev: 1 });
  expect(mirror(storage, "uidB")).toMatchObject({ char2: B, rev: 1 });
  // and signed out, the guest has none of either
  expect(boot(snapshot(storage))("char2MirrorRecover()")).toBe("none");
});

test("at the cap of four signed-in mirrors plus the guest, a fifth account waits unless one may go", () => {
  const filled = { [MAIN]: JSON.stringify(oldSave), [M("guest")]: JSON.stringify({ v: 1, owner: "guest", rev: 1, char2: C, pending: null }) };
  for (const [i, uid] of ["u1", "u2", "u3", "u4"].entries()) {
    filled[M(uid)] = JSON.stringify({ v: 1, owner: uid, rev: 1, char2: A, pending: null, lastCommittedAtMs: 1000 + i });
  }
  const full = makeStorage(filled);
  const before = new Map(full.keys);
  expect(boot(full, "u5")(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("full");
  expect(full.keys).toEqual(before);
  // the guest and an account already kept never count against admitting themselves
  expect(boot(full)(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("saved");
  expect(boot(full, "u2")(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("saved");

  // two that record no appearance may go: the older one does, after the new mirror is committed
  const roomy = makeStorage({ ...filled,
    [M("u3")]: JSON.stringify({ v: 1, owner: "u3", rev: 2, char2: null, pending: null, lastCommittedAtMs: 50 }),
    [M("u4")]: JSON.stringify({ v: 1, owner: "u4", rev: 2, char2: null, pending: null, lastCommittedAtMs: 20 }) });
  // a refused main write leaves every mirror where it was
  roomy.fail = (k) => k === MAIN;
  const kept = new Map(roomy.keys);
  expect(boot(roomy, "u5")(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("storage");
  expect(roomy.keys).toEqual(kept);
  roomy.fail = () => false;
  expect(boot(roomy, "u5")(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("saved");
  expect(roomy.log.slice(-4)).toEqual([M("u5"), MAIN, M("u5"), "-" + M("u4")]);
  expect([...roomy.keys.keys()].filter((k) => k.startsWith("port-meridien-char2:")).sort())
    .toEqual(["guest", "u1", "u2", "u3", "u5"].map(M));
  // mid-commit and unreadable mirrors never go
  const busy = makeStorage({ ...filled,
    [M("u3")]: JSON.stringify({ v: 1, owner: "u3", rev: 0, char2: null, pending: { id: "p", base: 0, rev: 1, char2: A } }),
    [M("u4")]: JSON.stringify({ v: 7, owner: "u4" }) });
  expect(boot(busy, "u5")(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("full");
});

const confirmedBase = (char2, mirrorRev = 2) => ({ rev: 9, mirrorRev, protected: true, char2, outfit: "stripe" });
const keptMirror = (owner, cloudBase) => JSON.stringify({
  v: 1, owner, rev: 2, char2: A, pending: null, lastCommittedAtMs: 50, cloudBase,
});

test("a fifth mirror evicts the first tied key with a confirmed protected copy after promotion", () => {
  const reversed = Object.fromEntries(Object.entries(A).reverse());
  const storage = makeStorage({
    [MAIN]: JSON.stringify(oldSave),
    [M("guest")]: keptMirror("guest", confirmedBase(A)),
    [M("u4")]: keptMirror("u4", confirmedBase(A)),
    [M("u3")]: keptMirror("u3", confirmedBase(reversed)),
    [M("u2")]: keptMirror("u2", confirmedBase(A, 1)),
    [M("u1")]: keptMirror("u1"),
  });
  expect(boot(storage, "u5")(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("saved");
  expect(storage.log.slice(-4)).toEqual([M("u5"), MAIN, M("u5"), "-" + M("u3")]);
  expect([...storage.keys.keys()].filter(k => k.startsWith("port-meridien-char2:")).sort())
    .toEqual(["guest", "u1", "u2", "u4", "u5"].map(M));
});

test("incomplete, unprotected, stale or unrelated cloud metadata cannot evict an appearance", () => {
  const storage = makeStorage({
    [MAIN]: JSON.stringify(oldSave),
    [M("u1")]: keptMirror("u1", { ...confirmedBase(A), protected: false }),
    [M("u2")]: keptMirror("u2", confirmedBase(A, 1)),
    [M("u3")]: keptMirror("u3", confirmedBase(B)),
    [M("u4")]: keptMirror("u4", { protected: true }),
  });
  const before = new Map(storage.keys);
  expect(boot(storage, "u5")(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("full");
  expect(storage.keys).toEqual(before);
});

test("a local appearance edit retains the confirmed baseline for reconciliation but cannot evict that newer revision", () => {
  const base = confirmedBase(A), storage = makeStorage({
    [MAIN]: JSON.stringify(oldSave),
    [M("u1")]: keptMirror("u1", base),
    [M("u2")]: keptMirror("u2"),
    [M("u3")]: keptMirror("u3"),
    [M("u4")]: keptMirror("u4"),
  });
  expect(boot(storage, "u1")(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("saved");
  expect(mirror(storage, "u1")).toMatchObject({ rev: 3, char2: B, cloudBase: base });
  const before = new Map(storage.keys);
  expect(boot(storage, "u5")(`commitChar2Appearance(${JSON.stringify(C)})`)).toBe("full");
  expect(storage.keys).toEqual(before);
});

test("whole-origin quota: the commit needs room for the mirror and the save together, and fails cleanly one byte short", () => {
  // White Isle Drive shares the origin's storage: a stand-in for its save and cloud note, untouched throughout
  const wid = { "white-isle-drive-v1": "w".repeat(40000), "white-isle-drive-cloud": JSON.stringify({ uid: null, rev: 0 }) };
  const probe = makeStorage({ ...wid, [MAIN]: JSON.stringify(oldSave) });
  boot(probe)(`commitChar2Appearance(${JSON.stringify(A)})`);
  // the most the commit ever holds at once: the staged mirror beside the new main save
  const stagedMirror = JSON.stringify({ v: 1, owner: "guest", rev: 0, char2: null, pending: { id: "id-1", base: 0, rev: 1, char2: A } });
  const peak = used(new Map(probe.keys).set(M("guest"), stagedMirror));
  const finalSize = used(probe.keys);
  expect(peak).toBeGreaterThan(finalSize);

  const short = makeStorage({ ...wid, [MAIN]: JSON.stringify(oldSave) });
  const before = new Map(short.keys);
  short.quota = peak - 1;
  expect(boot(short)(`commitChar2Appearance(${JSON.stringify(A)})`)).toBe("storage");
  expect(short.keys).toEqual(before);

  const exact = makeStorage({ ...wid, [MAIN]: JSON.stringify(oldSave) });
  exact.quota = peak;
  expect(boot(exact)(`commitChar2Appearance(${JSON.stringify(A)})`)).toBe("saved");
  for (const [k, v] of Object.entries(wid)) expect(exact.keys.get(k)).toBe(v);
  expect(main(exact)).toMatchObject({ char2: A, ghost });
});

test("whole-origin quota accounts for the confirmed baseline beside the staged mirror", () => {
  const widKey = "white-isle-drive-v1", widValue = "w".repeat(40000);
  const base = confirmedBase(A);
  const entries = { [widKey]: widValue, [MAIN]: JSON.stringify(oldSave), [M("u1")]: keptMirror("u1", base) };
  const commit = (storage) => boot(storage, "u1")(`commitChar2Appearance(${JSON.stringify(B)})`);
  const probe = makeStorage(entries);
  expect(commit(probe)).toBe("saved");
  const staged = JSON.stringify({
    ...JSON.parse(entries[M("u1")]), pending: { id: "id-1", base: 2, rev: 3, char2: B },
  });
  const peak = used(new Map(probe.keys).set(M("u1"), staged));
  expect(peak).toBeGreaterThan(used(probe.keys));

  const short = makeStorage(entries);
  short.quota = peak - 1;
  expect(commit(short)).toBe("storage");
  expect(short.keys).toEqual(new Map(Object.entries(entries)));

  const exact = makeStorage(entries);
  exact.quota = peak;
  expect(commit(exact)).toBe("saved");
  expect(mirror(exact, "u1").cloudBase).toEqual(base);
  expect(exact.keys.get(widKey)).toBe(widValue);
});

test("an interrupted cap cleanup never admits a sixth signed-in mirror", () => {
  const storage = makeStorage({
    [MAIN]: JSON.stringify(oldSave),
    [M("u1")]: keptMirror("u1", confirmedBase(A)),
    [M("u2")]: keptMirror("u2"),
    [M("u3")]: keptMirror("u3"),
    [M("u4")]: keptMirror("u4"),
    [M("u5")]: keptMirror("u5"),
  });
  storage.crashAfter = 0;
  const before = new Map(storage.keys);
  expect(boot(storage, "u6")(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("full");
  expect(storage.keys).toEqual(before);
});

test("after sign-out, account-owned progress waits instead of recovering or committing as guest", () => {
  const guestMirror = JSON.stringify({ v: 1, owner: "guest", rev: 2, char2: C, pending: null, lastCommittedAtMs: 50 });
  const storage = makeStorage({
    [MAIN]: JSON.stringify({ ...oldSave, char2: A }),
    [M("guest")]: guestMirror,
  });
  const beforeMain = storage.keys.get(MAIN);
  const run = boot(storage, null, "uidA");
  expect(run("char2MirrorRecover()")).toBe("none");
  expect(run("save.char2")).toEqual(A);
  expect(run(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("blocked");
  expect(storage.keys.get(MAIN)).toBe(beforeMain);
  expect(storage.keys.get(M("guest"))).toBe(guestMirror);
});

test("an unreadable guest mirror blocks guest commits without blocking a signed-in account", () => {
  const futureGuest = JSON.stringify({ v: 2, owner: "guest", future: true });
  const storage = makeStorage({ [MAIN]: JSON.stringify(oldSave), [M("guest")]: futureGuest });
  const run = boot(storage);
  expect(run("char2MirrorRecover()")).toBe("unknown");
  expect(run(`commitChar2Appearance(${JSON.stringify(A)})`)).toBe("blocked");
  // signing in as an account whose own mirror is fine unblocks commits for that account
  run(`CL = { meta: { uid: "uidA", owner: "uidA" }, user: { uid: "uidA" }, other: false, applying: false, timer: 0 }`);
  expect(run(`commitChar2Appearance(${JSON.stringify(A)})`)).toBe("saved");
  expect(mirror(storage, "uidA")).toMatchObject({ owner: "uidA", rev: 1, char2: A, pending: null });
  expect(storage.keys.get(M("guest"))).toBe(futureGuest);
});

test("commit blocks when storage already holds a newer save generation", () => {
  const storage = makeStorage({ [MAIN]: JSON.stringify(oldSave) });
  const run = boot(storage);
  const newer = JSON.stringify({ ...oldSave, gen: 5, cr: 300000 });
  storage.keys.set(MAIN, newer);
  expect(run(`commitChar2Appearance(${JSON.stringify(A)})`)).toBe("blocked");
  expect(storage.keys.get(MAIN)).toBe(newer);
  expect(storage.keys.has(M("guest"))).toBe(false);
});

test("a failed commit restores a foreign record under the mirror key instead of deleting it", () => {
  const rawForeign = JSON.stringify({ v: 1, owner: "uidB", rev: 4, char2: B, pending: null });
  for (const [step, key, nth] of [["the whole main write", "main", 1], ["promotion", "mirror", 2]]) {
    const storage = makeStorage({ [MAIN]: JSON.stringify(oldSave), [M("uidA")]: rawForeign });
    const run = boot(storage, "uidA");
    let seen = 0;
    storage.fail = (k) => (key === "main" ? k === MAIN : k === M("uidA")) && ++seen === nth;
    expect(run(`commitChar2Appearance(${JSON.stringify(A)})`), step).toBe("storage");
    expect(storage.keys.get(M("uidA")), step).toBe(rawForeign);
  }
});

test("an interrupted prune after promotion is retried on recovery and before admitting another account", () => {
  const base = {
    [MAIN]: JSON.stringify(oldSave),
    [M("guest")]: JSON.stringify({ v: 1, owner: "guest", rev: 1, char2: C, pending: null }),
    [M("u1")]: JSON.stringify({ v: 1, owner: "u1", rev: 1, char2: A, pending: null, lastCommittedAtMs: 1000 }),
    [M("u2")]: JSON.stringify({ v: 1, owner: "u2", rev: 1, char2: A, pending: null, lastCommittedAtMs: 1001 }),
    [M("u3")]: JSON.stringify({ v: 1, owner: "u3", rev: 1, char2: A, pending: null, lastCommittedAtMs: 1002 }),
    [M("u4")]: JSON.stringify({ v: 1, owner: "u4", rev: 2, char2: null, pending: null, lastCommittedAtMs: 20 }),
  };
  const storage = makeStorage(base);
  storage.crashAfter = 3; // stage u5, write main, promote u5; crash before removing u4
  expect(boot(storage, "u5")(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("saved");
  const mirrorOwners = (st) => [...st.keys.keys()].filter((k) => k.startsWith("port-meridien-char2:")).sort();
  expect(mirrorOwners(storage)).toEqual(["guest", "u1", "u2", "u3", "u4", "u5"].map(M));

  // reloading and running recovery finishes pruning the oldest eligible mirror down to the cap
  const onRecover = snapshot(storage);
  expect(boot(onRecover, "u5")("char2MirrorRecover()")).toBe("ok");
  expect(mirrorOwners(onRecover)).toEqual(["guest", "u1", "u2", "u3", "u5"].map(M));

  // admitting another account without a prior recovery retries cleanup first, then sees the cap full
  const onAdmitFull = snapshot(storage);
  expect(boot(onAdmitFull, "u6")(`commitChar2Appearance(${JSON.stringify(C)})`)).toBe("full");
  expect(mirrorOwners(onAdmitFull)).toEqual(["guest", "u1", "u2", "u3", "u5"].map(M));

  // when another eligible mirror remains after cleanup, the new account can be admitted and prunes it on promotion
  const onAdmitRoomy = snapshot(storage);
  onAdmitRoomy.keys.set(M("u3"), JSON.stringify({ v: 1, owner: "u3", rev: 2, char2: null, pending: null, lastCommittedAtMs: 50 }));
  expect(boot(onAdmitRoomy, "u6")(`commitChar2Appearance(${JSON.stringify(C)})`)).toBe("saved");
  expect(mirrorOwners(onAdmitRoomy)).toEqual(["guest", "u1", "u2", "u5", "u6"].map(M));
});

for (const [step, after] of [["staging", 1], ["the whole main write", 2], ["promotion", 3]]) {
  test(`an interruption after ${step} holds across sign-out and an A → B → A switch`, () => {
    const opaqueA = look("coral", { extension: { tag: "coast 🌊" } });
    const opaqueC = look("light", { extension: { tag: "coast 🌊" } });
    const guestMirror = JSON.stringify({ v: 1, owner: "guest", rev: 1, char2: C, pending: null, lastCommittedAtMs: 10 });
    const storage = makeStorage({ [MAIN]: JSON.stringify(oldSave), [M("guest")]: guestMirror });
    expect(boot(storage, "uidB")(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("saved");
    expect(boot(storage, "uidA")(`commitChar2Appearance(${JSON.stringify(opaqueA)})`)).toBe("saved");

    // A starts committing C (which retains A's safe extension field), and the tab crashes after the chosen write boundary
    const crashStorage = snapshot(storage);
    const runA = boot(crashStorage, "uidA");
    expect(runA("char2MirrorRecover()")).toBe("ok");
    crashStorage.crashAfter = after;
    runA(`commitChar2Appearance(${JSON.stringify(C)})`);
    const expectedA = after === 3 ? opaqueC : opaqueA;

    // 1. Sign-out with A's progress still on this device: guest does not overwrite A; returning as A recovers cleanly
    const signedOutSnap = snapshot(crashStorage);
    const signedOut = boot(signedOutSnap, null, "uidA");
    expect(signedOut("char2MirrorRecover()")).toBe("none");
    expect(signedOut(`commitChar2Appearance(${JSON.stringify(B)})`)).toBe("blocked");
    expect(signedOutSnap.keys.get(M("guest"))).toBe(guestMirror);
    const returnAfterSignOut = boot(signedOutSnap, "uidA");
    returnAfterSignOut("char2MirrorRecover()");
    expect(returnAfterSignOut("save.char2")).toEqual(expectedA);
    expect(returnAfterSignOut("[save.cr, JSON.stringify(save.ghost)]")).toEqual([234567, JSON.stringify(ghost)]);
    expect(mirror(signedOutSnap, "uidA")).toMatchObject({ pending: null, char2: expectedA });

    // 2. A → B → A switch: B waits while owner is A, recovers B once owned, and A still recovers its own committed look
    const switchSnap = snapshot(crashStorage);
    const bWaiting = boot(switchSnap, "uidB", "uidA");
    expect(bWaiting("char2MirrorRecover()")).toBe("none");
    expect(bWaiting(`commitChar2Appearance(${JSON.stringify(C)})`)).toBe("blocked");
    const bOwned = boot(switchSnap, "uidB");
    bOwned("char2MirrorRecover()");
    expect(bOwned("save.char2")).toEqual(B);
    expect(bOwned("persist()")).toBe(2);
    expect(main(switchSnap).char2).toEqual(B);
    const backToA = boot(switchSnap, "uidA");
    expect(backToA("char2MirrorRecover()")).toBe("restored");
    expect(backToA("save.char2")).toEqual(expectedA);
    expect(mirror(switchSnap, "uidA")).toMatchObject({ pending: null, char2: expectedA });
    expect(mirror(switchSnap, "uidB")).toMatchObject({ pending: null, char2: B });
  });
}

const TRANSFER = "port-meridien-char2-transfer", CLOUD = "port-meridien-cloud";
function transferFixture() {
  return makeStorage({
    [MAIN]: JSON.stringify({ ...oldSave, char2: A }),
    [CLOUD]: JSON.stringify({ uid: "uidB", owner: "uidA", rev: 1 }),
    [M("uidA")]: JSON.stringify({ ...JSON.parse(keptMirror("uidA")), outfit: "stripe" }),
    [M("uidB")]: JSON.stringify({ v: 1, owner: "uidB", rev: 1, char2: C, pending: null, outfit: "palms",
      cloudBase: { rev: 2, mirrorRev: 1, char2: C, outfit: "palms", protected: false } }),
  });
}
const nextOwnerMeta = { uid: "uidB", owner: "uidB", rev: 5, rehash: true };
const transferCommand = `char2TransferRestore(${JSON.stringify({ ...oldSave, char2: B, outfit: "stripe", cr: 333000 })}, ${JSON.stringify(nextOwnerMeta)})`;

for (const writes of [0, 1, 2, 3, 4, 5, 6, 7]) {
  test(`ownership transfer recovery at write boundary ${writes} keeps main, mirror and owner in agreement`, () => {
    const disk = transferFixture(), previous = new Map(disk.keys);
    const session = boot(disk, "uidB", "uidA");
    disk.crashAfter = writes;
    session(transferCommand);
    if (writes === 4) {
      expect(JSON.parse(disk.keys.get(CLOUD)).owner).toBe("uidA");
      expect(mirror(disk, "uidB").cloudBase.rev).toBe(2);
    }

    const restarted = snapshot(disk), run = boot(restarted, "uidB");
    expect(run("char2TransferBlocked")).toBe(false);
    expect(restarted.keys.has(TRANSFER)).toBe(false);
    expect(restarted.keys.get(M("uidA"))).toBe(previous.get(M("uidA")));
    if (writes < 4) {
      expect(restarted.keys).toEqual(previous);
    } else {
      expect(JSON.parse(restarted.keys.get(CLOUD))).toEqual(nextOwnerMeta);
      expect(main(restarted)).toMatchObject({ gen: 5, char2: B, cr: 333000, outfit: "stripe", ghost });
      expect(mirror(restarted, "uidB")).toMatchObject({ rev: 2, char2: B, outfit: "stripe", transferId: "id-1", pending: null,
        cloudBase: { rev: 5, mirrorRev: 2, char2: B, outfit: "stripe", protected: false } });
      expect(run("save.cr")).toBe(333000);
    }
  });
}

test("transfer reservation uses the whole-origin quota before changing the save or either mirror", () => {
  const probe = transferFixture(), start = boot(probe, "uidB", "uidA");
  probe.crashAfter = 1;
  start(transferCommand);
  expect(probe.keys.has(TRANSFER)).toBe(true);
  const peakForReservation = used(probe.keys);
  const disk = transferFixture(), previous = new Map(disk.keys);
  disk.quota = peakForReservation - 1;
  expect(boot(disk, "uidB", "uidA")(transferCommand)).toBe("storage");
  expect(disk.keys).toEqual(previous);
});

test("ownership transfer retains a destination mirror with a different unconfirmed appearance", () => {
  const disk = transferFixture();
  disk.keys.set(M("uidB"), JSON.stringify({ ...mirror(disk, "uidB"), cloudBase: undefined }));
  const previous = new Map(disk.keys);
  expect(boot(disk, "uidB", "uidA")(transferCommand)).toBe("blocked");
  expect(disk.keys).toEqual(previous);
});

test("ownership transfer preserves an appearance that has no separate source mirror", () => {
  const disk = transferFixture();
  disk.keys.delete(M("uidA"));
  const previous = new Map(disk.keys);
  expect(boot(disk, "uidB", "uidA")(transferCommand)).toBe("blocked");
  expect(disk.keys).toEqual(previous);
});

test("an account restore uses the full transfer path and keeps this device's ghosts", () => {
  const disk = transferFixture(), run = boot(disk, "uidB", "uidA");
  const account = { v: 3, outfit: "stripe", cr: 370000, owned: ["golf"], char2: B };
  run(`CL.user={uid:"uidB"};CL.other=true;clApply({rev:5},${JSON.stringify(account)})`);
  expect(main(disk)).toMatchObject({ cr: 370000, gen: 5, char2: B, outfit: "stripe", ghost });
  expect(mirror(disk, "uidB")).toMatchObject({ char2: B, outfit: "stripe", pending: null });
  expect(JSON.parse(disk.keys.get(CLOUD))).toMatchObject({ owner: "uidB", rev: 5, rehash: true });
  expect(disk.keys.has(TRANSFER)).toBe(false);
});

test("an adopted mirror does not revert a later normal outfit selection on reload", () => {
  const disk = transferFixture();
  expect(boot(disk, "uidB", "uidA")(transferCommand)).toBe("saved");
  const adopted = snapshot(disk), run = boot(adopted, "uidB");
  expect(run('save.outfit = "club"; persist()')).toBe(2);
  expect(main(adopted).outfit).toBe("club");
  const restarted = boot(snapshot(adopted), "uidB");
  restarted("char2MirrorRecover()");
  expect(restarted("save.outfit")).toBe("club");
});

test("a transfer does not replace a save written while its mirror is being staged", () => {
  const disk = transferFixture(), run = boot(disk, "uidB", "uidA");
  const intervening = JSON.stringify({ ...main(disk), cr: 555000, gen: 5 });
  disk.fail = (key, value) => {
    if (key === M("uidB") && JSON.parse(value).pending) disk.keys.set(MAIN, intervening);
    return false;
  };
  expect(run(transferCommand)).toBe("pending");
  expect(disk.keys.get(MAIN)).toBe(intervening);
  expect(JSON.parse(disk.keys.get(CLOUD)).owner).toBe("uidA");
});

test("transfer recovery holds writes when a different save replaces the interrupted candidate", () => {
  const disk = transferFixture(), session = boot(disk, "uidB", "uidA");
  disk.crashAfter = 3;
  session(transferCommand);
  const restarted = snapshot(disk);
  const intervening = JSON.stringify({ ...main(restarted), cr: 555000 });
  restarted.keys.set(MAIN, intervening);
  const run = boot(restarted, "uidB", "uidA");
  expect(run("char2TransferBlocked")).toBe(true);
  expect(restarted.keys.has(TRANSFER)).toBe(true);
  expect(restarted.keys.get(MAIN)).toBe(intervening);
  expect(JSON.parse(restarted.keys.get(CLOUD)).owner).toBe("uidA");
});

test("a legacy cloud restore that drops char2 recovers the owner's committed appearance on reload", () => {
  const opaqueA = look("coral", { extension: { tag: "keep-me" } });
  const storage = makeStorage({ [MAIN]: JSON.stringify(oldSave) });
  const run = boot(storage, "uidA");
  expect(run(`commitChar2Appearance(${JSON.stringify(opaqueA)})`)).toBe("saved");
  // legacy backup from a build before 5A: no char2 and no char2Receipt, newer credits and outfit
  const legacyCloud = { v: 3, cr: 500000, owned: ["golf"], outfit: "club" };
  run(`clApply({ rev: 5 }, ${JSON.stringify(legacyCloud)})`);
  expect(main(storage)).toMatchObject({ cr: 500000, outfit: "club", ghost });
  expect(Object.prototype.hasOwnProperty.call(main(storage), "char2")).toBe(false);
  const reload = boot(snapshot(storage), "uidA");
  expect(reload("char2MirrorRecover()")).toBe("restored");
  expect(reload("save.char2")).toEqual(opaqueA);
  expect(reload("[save.cr, save.outfit, JSON.stringify(save.ghost)]")).toEqual([500000, "club", JSON.stringify(ghost)]);
  expect(reload("Object.prototype.hasOwnProperty.call(save, 'char2Receipt')")).toBe(false);
});

test("a same-owner protected restore promotes both outfit and record, never just the receipt", () => {
  const disk = transferFixture(), run = boot(disk, "uidA", "uidA");
  run('CL.user={uid:"uidA"}');
  const cloud = { ...oldSave, cr: 510000, outfit: "club", char2: B };
  run('clApply({rev:9,char2Guard:1,char2WriterRev:9},' + JSON.stringify(cloud) + ')');
  expect(main(disk)).toMatchObject({ cr: 510000, ghost, outfit: "club", char2: B });
  expect(mirror(disk, "uidA")).toMatchObject({ outfit: "club", char2: B, pending: null,
    cloudBase: { rev: 9, protected: true, outfit: "club", char2: B } });
  expect(boot(snapshot(disk), "uidA", "uidA")('char2MirrorRecover(); save.char2')).toEqual(B);
});

const ARCHIVE = TRANSFER + "-archive";
function stuckTransfer() {
  const disk = transferFixture(), session = boot(disk, "uidB", "uidA");
  disk.crashAfter = 3;
  session(transferCommand);
  const held = snapshot(disk);
  held.keys.set(MAIN, JSON.stringify({ ...main(held), cr: 555000 }));
  const run = boot(held, "uidB", "uidA");
  run("CL.transferBlocked=char2TransferBlocked; const shown=char2TransferChoice()");
  return { disk: held, run, journal: JSON.parse(held.keys.get(TRANSFER)), device: held.keys.get(MAIN) };
}

for (const before of [false, true]) {
  test("stuck transfer keeps exact bytes and resumes saving for " + (before ? "the previous save" : "this device"), () => {
    const { disk, run, journal, device } = stuckTransfer();
    const raw = disk.keys.get(TRANSFER);
    expect(run("persist()")).toBe(0);
    expect(run("persistFull()")).toBe(0);
    expect(run("char2TransferChoose(shown," + before + ")")).toBe("saved");
    expect(disk.keys.has(TRANSFER)).toBe(false);
    expect(disk.keys.get(MAIN)).toBe(before ? journal.previousMain : device);
    if (before) {
      expect(disk.keys.get(M("uidB"))).toBe(journal.previousMirror);
      expect(disk.keys.get(CLOUD)).toBe(journal.previousMeta);
      expect(JSON.parse(disk.keys.get(ARCHIVE))).toMatchObject({ main: device, journal: raw });
    } else {
      expect(mirror(disk, "uidB")).toMatchObject({ char2: B, pending: null });
      expect(JSON.parse(disk.keys.get(CLOUD))).toMatchObject({ owner: "uidB" });
      expect(disk.keys.get(ARCHIVE)).toBe(raw);
    }
    const again = boot(disk, "uidB", before ? "uidA" : "uidB");
    expect(again("char2TransferBlocked")).toBe(false);
    expect(again("char2MirrorRecover();save.cr++;persist()")).toBe(2);
    expect(main(disk).cr).toBe((before ? oldSave.cr : 555000) + 1);
    expect(main(disk).char2).toEqual(before ? A : B);
  });
}

test("stuck transfer with unreadable journal keeps only the device option and archives the raw bytes", () => {
  const disk = transferFixture();
  disk.keys.set(TRANSFER, "{broken");
  disk.keys.set(ARCHIVE, "older");
  const run = boot(disk);
  expect(run("const shown=char2TransferChoice();shown.j")).toBeNull();
  expect(run("char2TransferChoose(shown,true)")).not.toBe("saved");
  expect(disk.keys.get(TRANSFER)).toBe("{broken");
  expect(run("char2TransferChoose(shown,false)")).toBe("saved");
  expect(disk.keys.get(ARCHIVE)).toBe("{broken");
  expect(boot(disk)("char2TransferBlocked")).toBe(false);
});

test("stuck transfer at capacity requires explicit consent to continue without an archive", () => {
  const { disk, run, device } = stuckTransfer();
  disk.quota = used(disk.keys);
  const original = new Map(disk.keys);
  expect(run("char2TransferChoose(shown,false)")).toBe("full");
  expect(disk.keys).toEqual(original);
  expect(run("char2TransferChoose(shown,false,true)")).toBe("saved");
  expect(disk.keys.has(ARCHIVE)).toBe(false);
  expect(disk.keys.has(TRANSFER)).toBe(false);
  expect(disk.keys.get(MAIN)).toBe(device);
  expect(boot(disk, "uidB")("char2TransferBlocked")).toBe(false);
});

for (const backup of [true, false]) {
  test("stuck transfer makes room for first owner metadata at capacity, backup " + backup, () => {
    const { disk, device, journal } = stuckTransfer();
    const raw = JSON.stringify({ ...journal, previousMeta: null });
    disk.keys.delete(CLOUD);
    disk.keys.set(TRANSFER, raw);
    disk.quota = used(backup ? new Map(disk.keys).set(ARCHIVE, raw) : disk.keys);
    const run = boot(disk, "uidB", null);
    expect(run("const choice=char2TransferChoice();char2TransferChoose(choice,false)")).toBe(backup ? "saved" : "full");
    if (!backup) expect(run("char2TransferChoose(choice,false,true)")).toBe("saved");
    expect(disk.keys.get(MAIN)).toBe(device);
    expect(disk.keys.get(ARCHIVE)).toBe(backup ? raw : undefined);
    expect(disk.keys.has(TRANSFER)).toBe(false);
    expect(JSON.parse(disk.keys.get(CLOUD))).toMatchObject({ owner: "uidB", rev: 0 });
    expect(mirror(disk, "uidB")).toMatchObject({ pending: null, char2: B });
  });
}

test("stuck transfer interrupted while freeing space remains pinned and retryable", () => {
  const { disk, device, journal } = stuckTransfer();
  disk.keys.delete(CLOUD);
  disk.keys.set(TRANSFER, JSON.stringify({ ...journal, previousMeta: null }));
  disk.quota = used(disk.keys);
  const run = boot(disk, "uidB", null);
  expect(run("const choice=char2TransferChoice();char2TransferChoose(choice,false)")).toBe("full");
  disk.crashAfter = disk.writes + 1;
  expect(run("char2TransferChoose(choice,false,true)")).toBe("storage");
  expect(disk.keys.get(MAIN)).toBe(device);
  const restarted = snapshot(disk), retry = boot(restarted, "uidB", null);
  expect(retry("char2TransferBlocked")).toBe(true);
  expect(retry("const choice=char2TransferChoice();choice.j.previousMain")).toBe(journal.previousMain);
  expect(retry("char2TransferChoose(choice,false)")).toBe("saved");
  expect(restarted.keys.get(MAIN)).toBe(device);
  expect(restarted.keys.has(TRANSFER)).toBe(false);
});

for (const key of [MAIN, CLOUD, M("uidB"), TRANSFER, "idle tab"]) {
  test("stuck transfer ignores a stale choice after a change to " + key, () => {
    const { disk, run } = stuckTransfer();
    if (key === "idle tab") run("tabIdle=true");
    else disk.keys.set(key, "changed");
    const original = new Map(disk.keys);
    expect(run("char2TransferChoose(shown,true)")).toBe("changed");
    expect(disk.keys).toEqual(original);
  });
}

test("stuck transfer rechecks the journal after archiving before replacing any save", () => {
  const { disk, run, device } = stuckTransfer();
  disk.fail = key => { if (key === ARCHIVE) disk.keys.set(TRANSFER, "newer"); return false; };
  expect(run("char2TransferChoose(shown,true)")).toBe("changed");
  expect(disk.keys.get(MAIN)).toBe(device);
  expect(disk.keys.get(TRANSFER)).toBe("newer");
});

// Generated with white-isle-drive c3bbfac's saveWrite, gen 17, six cars and
// two sampled laps. The tab entry is the storage fallback, not the channel.
const island = require("./fixtures/white-isle-quota.json");
const capacity = 5 * 1024 ** 2;
function atLimit(bytes) {
  const record = look("dark", { extension: { note: "" } });
  const room = bytes - Buffer.byteLength(JSON.stringify(record));
  record.extension.note = "海".repeat(Math.floor(room / 3)) + "x".repeat(room % 3);
  return record;
}

function quotaSession(mode) {
  const meta = { uid: "u1", owner: "u1", rev: 9, pendingPair: { owner: "u1", gen: 4, id: "prior" } };
  const disk = makeStorage({
    ...island,
    [CLOUD]: JSON.stringify(meta),
    [M("guest")]: keptMirror("guest"),
    [M("u1")]: keptMirror("u1", confirmedBase(A)),
    [MAIN]: JSON.stringify({ ...oldSave, char2: A, ghost: mode === "autosave" ? {} : ghost }),
  });
  const run = boot(disk, "u1");
  run('CL.user={uid:"u1"}; CL.meta=JSON.parse(localStorage.getItem("port-meridien-cloud")); char2MirrorRecover()');
  const laps = { south: { ...ghost.south, d: Array.from({ length: 480 }, (_, i) => i % 40) } };
  run("save.cr=550000;save.ghost=" + JSON.stringify(laps));
  const full = JSON.parse(run("JSON.stringify(save)"));
  const candidate = mode === "autosave" ? A : atLimit(2048);
  const restore = { ...full, char2: candidate, outfit: "club" };
  const execute = () => {
    if (mode === "autosave") return run("persist()");
    if (mode === "apply") return run("commitChar2Appearance(" + JSON.stringify(candidate) + ")");
    run("clApply({rev:10,char2Guard:1,char2WriterRev:10}," + JSON.stringify(restore) + ")");
    return disk.state;
  };
  const cost = (obj) => used(new Map(disk.keys).set(MAIN, JSON.stringify({ ...obj, gen: full.gen + 1 })));
  const legacy = cost({ ...full, char2: undefined, char2Receipt: undefined });
  const lite = cost({ ...full, ghost: {} });
  return { disk, run, execute, legacy, lite, laps, candidate };
}

function fill(disk, bytes) {
  // An odd shortfall cannot be represented by another UTF-16 code unit.
  const units = Math.floor((capacity - bytes) / 2);
  disk.keys.set("pad", ".".repeat(units - 3));
  disk.quota = units * 2 + bytes;
  expect(used(disk.keys)).toBeLessThanOrEqual(disk.quota);
}

test("Apply accepts 2048 UTF-8 bytes and refuses 2049 before staging", () => {
  const { disk, run } = quotaSession("apply");
  const before = disk.writes;
  expect(run("commitChar2Appearance(" + JSON.stringify(atLimit(2049)) + ")")).toBe("invalid");
  expect(disk.writes).toBe(before);
  expect(run("commitChar2Appearance(" + JSON.stringify(atLimit(2048)) + ")")).toBe("saved");
  expect(Buffer.byteLength(JSON.stringify(main(disk).char2))).toBe(2048);
});

for (const mode of ["apply", "restore", "autosave"]) {
  test("shared origin exact boundaries for " + mode, () => {
    expect(Buffer.byteLength(island["white-isle-drive-v1"], "utf16le")).toBe(37422);
    const probe = quotaSession(mode);
    let peak = 0, staged = false, journal = false;
    probe.disk.observe = (next) => {
      peak = Math.max(peak, used(next));
      staged ||= !!JSON.parse(next.get(M("u1"))).pending;
      journal ||= next.has(TRANSFER);
    };
    const success = { apply: "saved", restore: "synced", autosave: 2 }[mode];
    expect(probe.execute()).toBe(success);
    expect(staged).toBe(mode !== "autosave");
    expect(journal).toBe(mode === "restore");
    expect(peak).toBeGreaterThan(probe.legacy);
    const limits = { legacy: probe.legacy, short: peak - 1, full: peak };
    if (mode === "autosave") Object.assign(limits, { tooSmall: probe.lite - 1, lite: probe.lite });
    for (const [label, bytes] of Object.entries(limits)) {
      const { disk, run, execute, laps, candidate } = quotaSession(mode);
      fill(disk, bytes);
      const before = new Map(disk.keys);
      let attempted = 0;
      disk.observe = (next) => { attempted = Math.max(attempted, used(next)); };
      const state = () => run("JSON.stringify([save.gen,SAVE.gen,SAVE.liteUntil,save.char2,save.ghost,CL.meta])");
      if (mode !== "autosave") run("SAVE.liteUntil=Date.now()+300000");
      const prev = state();
      const result = execute();
      const full = label === "full", auto = mode === "autosave";
      if (full || label === "short") expect(attempted - disk.quota).toBe(full ? 0 : 1);
      if (!full && (!auto || label === "tooSmall")) {
        expect(result, label).toBe(auto ? 0 : mode === "apply" ? "storage" : "error");
        expect([...disk.keys].every(([k, v]) => before.get(k) === v) && disk.keys.size === before.size).toBe(true);
        if (auto) {
          expect(disk.warning).toBe("PROGRESS NOT SAVED");
          expect(run("SAVE.ok")).toBe(false);
        } else {
          expect(state()).toBe(prev);
          expect(disk.changed).toBeFalsy();
          expect(disk.warning).toBeUndefined();
          if (mode === "restore") expect(run("CL.mustRead && !CL.applying")).toBe(true);
        }
        disk.keys.delete("pad");
        run("SAVE.liteUntil=0");
        expect(execute()).toBe(success);
      } else {
        expect(result, label).toBe(full ? success : 1);
        if (!full) {
          expect(disk.warning).toBe("GHOST LAPS NOT SAVED");
          expect(run("SAVE.liteUntil>Date.now()")).toBe(true);
        } else expect(disk.warning).toBeUndefined();
      }
      const expectedGhost = auto && (label === "lite" || label === "legacy" || label === "short") ? {} : laps;
      expect(main(disk)).toMatchObject({ cr: 550000, gen: 5, char2: candidate });
      expect(main(disk).ghost).toEqual(expectedGhost);
      if (mode === "restore") {
        expect(mirror(disk, "u1").cloudBase).toMatchObject({ rev: 10, protected: true, char2: candidate });
        expect(JSON.parse(disk.keys.get(CLOUD)).pendingPair).toBeUndefined();
      } else expect(mirror(disk, "u1").cloudBase).toEqual(confirmedBase(A));
      expect(mirror(disk, "u1")).toMatchObject({ pending: null, char2: candidate });
      expect(disk.keys.has(TRANSFER)).toBe(false);
      const restart = boot(disk, "u1");
      expect(restart("char2MirrorRecover();save.char2")).toEqual(candidate);
      expect(restart("save.ghost")).toEqual(expectedGhost);
      for (const [key, value] of Object.entries(island)) expect(disk.keys.get(key)).toBe(value);
    }
  });
}

test("a guest with no mirror keeps the default or surviving legacy outfit on denied Apply", () => {
  for (const entries of [{}, { [MAIN]: JSON.stringify(oldSave) }]) {
    const disk = makeStorage(entries), run = boot(disk);
    const outfit = run("save.outfit");
    expect(outfit).toBe(entries[MAIN] ? "stripe" : run("OUTFITS[0].id"));
    disk.quota = 0;
    expect(run("commitChar2Appearance(" + JSON.stringify(A) + ")")).toBe("storage");
    expect(run("save.outfit")).toBe(outfit);
    expect(run("save.char2")).toBeUndefined();
    expect(Object.fromEntries(disk.keys)).toEqual(entries);
    disk.quota = capacity;
    expect(run("commitChar2Appearance(" + JSON.stringify(A) + ")")).toBe("saved");
    expect(mirror(disk, "guest").char2).toEqual(A);
  }
});

test("a crash before promotion recovers the old bytes on either side of releasing the reservation", () => {
  for (const writes of [3, 4]) {
    const { disk, execute } = quotaSession("restore");
    const before = new Map(disk.keys);
    disk.crashAfter = disk.writes + writes;
    execute();
    expect(disk.keys.has(TRANSFER)).toBe(true);
    disk.crashAfter = Infinity;
    const reload = boot(disk, "u1");
    expect(reload("char2TransferRecover()")).toBe(true);
    expect(disk.keys).toEqual(before);
  }
});
