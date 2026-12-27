const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test, expect } = require("@playwright/test");

const root = path.resolve(__dirname, "..");
const core = fs.readFileSync(path.join(root, "js/core.js"), "utf8");
const screens = fs.readFileSync(path.join(root, "js/screens.js"), "utf8");
const bootSource = core.slice(0, core.indexOf("/* "+"================================================================ RENDERER"));
const restoreSource = screens.slice(screens.indexOf("function clApply("), screens.indexOf("// this device's save goes"));
const payloadSource = screens.slice(screens.indexOf("const clPayload"), screens.indexOf("function clSummary"));
const reconcileSource = screens.slice(screens.indexOf("function clReconcile("), screens.indexOf("// With the same completed shifts"));
const legacy = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/save-2026-10-27.json"), "utf8")).raw;
const oldSave = { v: 3, outfit: "stripe", cr: 234567, owned: ["golf"], ghost: { south: { c: "golf", t: 60, d: [1, 2, 3, 4, 1, 2, 3, 4] } } };
const appearance = {
  v: 1,
  body: "masc",
  shirt: "coral",
  outfit: { hair: "crop", top: "default", outer: "none", bottom: "default", shoes: "loafers" },
  colors: { hair: "espresso", top: "default", outer: "olive", bottom: "navy", shoes: "espresso" },
};
const future = { extras: { note: "coast 🌊", pieces: [3, true, null] }, v: 9, body: "new-body", outfit: { hair: "unknown-hair" } };

function game(raw = null, withoutHasOwn = false) {
  const storage = { disk: raw, limit: Infinity, tries: [], now: 1000, other: new Map() };
  const globals = {
    TextEncoder,
    Date: class extends Date { static now() { return storage.now; } },
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
    document: { createElement: () => ({ getContext: () => ({ getExtension: () => null }) }) },
    THREE: {},
    // the main save is the disk; the 5B appearance mirrors (js/core.js) are kept apart from it
    localStorage: {
      getItem: (key) => (key === "port-meridien-v1" ? storage.disk : storage.other.has(key) ? storage.other.get(key) : null),
      removeItem(key) { storage.other.delete(key); },
      get length() { return storage.other.size; },
      key: (i) => [...storage.other.keys()][i] ?? null,
      setItem(key, next) {
        if (key !== "port-meridien-v1") { storage.other.set(key, next); return; }
        storage.tries.push(next);
        if (Buffer.byteLength(next) > storage.limit) throw new Error("QuotaExceededError");
        storage.disk = next;
      },
    },
    window: { __cloudNoReload: true },
    clearTimeout() {},
    homeClean: () => ({}),
    homeProgress: () => null,
    clPickShow() {},
    clUpload: () => "uploaded",
    clSaveMeta() {},
    clOwn() {},
    clAt: () => 0,
    clSet() {},
    clChanged() { throw new Error("Unexpected cloud scheduling"); },
  };
  const context = vm.createContext(globals);
  const run = (source) => vm.runInContext(source, context);
  if (withoutHasOwn) run("Object.hasOwn = undefined");
  run(bootSource);
  run(restoreSource);
  run(payloadSource);
  run(reconcileSource);
  return { storage, run };
}

test("fresh, legacy, and v3 ghost saves match the golden bytes from 638a98c", () => {
  const inputs = [
    [null, "18311283296b966d906211fa7545c40f7df422eaebc958a38d3e834fcb581f51"],
    [legacy, "1d6116949c7580ba3fc52b300ef124a85e6d75a5ba0a49b8445678780dfeaf55"],
    [JSON.stringify(oldSave), "5bee396fe828ef5515feb07fe5c0a7c9b56a1c370af4b974702754aaaed43494"],
  ];
  for (const [raw, digest] of inputs) {
    const { storage, run } = game(raw);
    expect(run("persist()")).toBe(2);
    expect(createHash("sha256").update(storage.disk).digest("hex")).toBe(digest);
  }
});

test("a Cargo Van ghost survives loading and saving the Cedar Heights Descent time trial", () => {
  const vanGhost = { south: { ...oldSave.ghost.south, c: "van" } };
  const { storage, run } = game(JSON.stringify({ ...oldSave, rec: { south: vanGhost.south.t }, ghost: vanGhost }));
  expect(run("save.ghost")).toEqual(vanGhost);
  expect(run("save.rec.south")).toBe(vanGhost.south.t);
  expect(run("persist()")).toBe(2);
  expect(JSON.parse(storage.disk).ghost).toEqual(vanGhost);
  expect(game(storage.disk).run("save.ghost")).toEqual(vanGhost);
});

// PM-S1-05: a stored "__proto__" key (JSON.parse makes it an own key) must not become the ghost dictionary's prototype
test("a __proto__ key in stored ghost laps is dropped instead of replacing the dictionary's prototype", () => {
  const raw = JSON.stringify(oldSave).replace('"ghost":{', '"ghost":{"__proto__":{"c":"golf","t":45,"d":[5,6,7,8,5,6,7,8]},');
  expect(Object.keys(JSON.parse(raw).ghost)).toEqual(["__proto__", "south"]);
  const { storage, run } = game(raw);
  expect(run("Object.getPrototypeOf(save.ghost) === Object.prototype")).toBe(true);
  expect(run("Object.keys(save.ghost)")).toEqual(["south"]);
  expect(run("['c', 't', 'd'].filter((k) => k in save.ghost)")).toEqual([]);
  expect(run("persist()")).toBe(2);
  expect(JSON.parse(storage.disk).ghost).toEqual(oldSave.ghost);
});

test("existing char2 stays opaque through boot, both full writers, and the cloud payload", () => {
  const unknownField = { unrelated: true };
  for (const char2 of [future, { ...appearance, shirt: "future-shirt", outfit: { outer: "default" } }]) {
    const { storage, run } = game(JSON.stringify({ ...oldSave, char2, unknownField }));
    expect(run("JSON.stringify(save.char2)")).toBe(JSON.stringify(char2));
    expect(run("persist()")).toBe(2);
    expect(run("persistFull()")).toBe(2);
    expect(run("SAVE.gen")).toBe(2);
    expect(run("SAVE.liteUntil")).toBe(0);
    expect(JSON.stringify(JSON.parse(storage.disk).char2)).toBe(JSON.stringify(char2));
    expect(JSON.parse(storage.disk).ghost).toEqual(oldSave.ghost);
    expect(JSON.parse(storage.disk).unknownField).toEqual(unknownField);
    const payload = JSON.parse(run("JSON.stringify(clPayload(save))"));
    expect(JSON.stringify(payload.char2)).toBe(JSON.stringify(char2));
    expect(payload.ghost).toBeUndefined();
    expect(payload.gen).toBeUndefined();
  }
});

test("with the clock put back, the next save tries to keep the ghost laps again", () => {
  const { storage, run } = game(JSON.stringify({ ...oldSave, char2: future }));
  storage.limit = Buffer.byteLength(run("JSON.stringify({ ...save, ghost: {}, gen: 1 })"));
  expect(run("persist()")).toBe(1);
  expect(run("SAVE.liteUntil")).toBe(301000);
  storage.limit = Infinity;
  storage.now = 1000 - 3600000;
  expect(run("persist()")).toBe(2);
  expect(JSON.parse(storage.disk).ghost).toEqual(oldSave.ghost);
});

test("lite retry retains char2 and follows the existing ghost, generation, and cooldown rules", () => {
  const raw = JSON.stringify({ ...oldSave, char2: future });
  const { storage, run } = game(raw);
  storage.limit = Buffer.byteLength(run("JSON.stringify({ ...save, ghost: {}, gen: 1 })"));
  expect(run("persist()")).toBe(1);
  expect(run("SAVE.liteUntil")).toBe(301000);
  expect(storage.tries).toHaveLength(2);
  expect(JSON.parse(storage.disk)).toMatchObject({ char2: future, ghost: {}, gen: 1 });

  storage.limit = Infinity;
  expect(run("persist()")).toBe(1);
  expect(storage.tries).toHaveLength(3);
  expect(JSON.parse(storage.disk)).toMatchObject({ char2: future, ghost: {}, gen: 2 });
  storage.now = 301000;
  expect(run("persist()")).toBe(2);
  expect(JSON.parse(storage.disk)).toMatchObject({ char2: future, ghost: oldSave.ghost, gen: 3 });
  expect(run("SAVE.liteUntil")).toBe(0);
});

test("backup restore and reload retain the exact valid char2 and disk ghosts", () => {
  const backup = JSON.stringify({ v: 3, cr: 765432, owned: ["golf"], outfit: "club", char2: future });
  for (const nonDestructive of [false, true]) {
    const { storage, run } = game(JSON.stringify(oldSave));
    run("CL = { timer: 0, meta: {}, nonDestructive: " + nonDestructive + " }");
    run("clApply({ rev: 8 }, " + backup + ")");
    expect(run("CL.meta.rev")).toBe(8);
    expect(JSON.parse(storage.disk)).toMatchObject({ char2: future, ghost: oldSave.ghost, cr: 765432, gen: 1 });
    const reloaded = game(storage.disk);
    expect(reloaded.run("persist()")).toBe(2);
    expect(JSON.stringify(JSON.parse(reloaded.storage.disk).char2)).toBe(JSON.stringify(future));
    expect(JSON.parse(reloaded.storage.disk).gen).toBe(2);
  }
});

test("invalid, unsafe and oversized records are omitted on boot and backup writes", () => {
  for (const rawChar2 of [
    "null", "[]", "{}", '{"v":0}', '{"v":1.5}', '{"v":"1"}', '{"v":9007199254740992}',
    '{"v":1,"nested":[{"constructor":0}]}', '{"v":1,"nested":{"__proto__":{}}}',
    '{"v":1,"prototype":null}', JSON.stringify({ v: 2, note: "🌊".repeat(511) }),
  ]) {
    const raw = JSON.stringify(oldSave).slice(0, -1) + ',"char2":' + rawChar2 + "}";
    const local = game(raw);
    expect(local.run("persist()")).toBe(2);
    const backup = game(JSON.stringify(oldSave));
    backup.run("CL = { timer: 0, meta: {} }");
    backup.run("clApply({ rev: 8 }, JSON.parse(" + JSON.stringify(raw) + "))");
    for (const { storage } of [local, backup]) {
      const value = JSON.parse(storage.disk);
      expect(value.char2, rawChar2).toBeUndefined();
      expect(value).toMatchObject({ cr: oldSave.cr, outfit: "stripe", ghost: oldSave.ghost, gen: 1 });
    }
  }
  const atLimit = { v: 4, note: "x".repeat(2031) };
  expect(Buffer.byteLength(JSON.stringify(atLimit))).toBe(2048);
  const exact = game(JSON.stringify({ ...oldSave, char2: atLimit }));
  expect(exact.run("persist()")).toBe(2);
  expect(JSON.parse(exact.storage.disk).char2).toEqual(atLimit);
});

test("the v1 reader drops malformed fields, preserves future IDs and retains slot colors", () => {
  const { run } = game();
  const input = { ...appearance, body: "not-a-body", shirt: "light",
    outfit: { hair: "wave_42", top: "too long".repeat(4), outer: "default", bottom: "none", shoes: "constructor" },
    colors: { hair: "future-palette", top: 55, outer: "olive", shoes: "espresso" },
    extension: { keep: 4 } };
  expect(run("char2Clean(" + JSON.stringify(input) + ")")).toEqual({
    v: 1, shirt: "light", outfit: { hair: "wave_42" },
    colors: { hair: "future-palette", outer: "olive", shoes: "espresso" }, extension: { keep: 4 },
  });
  expect(run("char2Clean(" + JSON.stringify(future) + ")")).toEqual(future);
});

test("render fallback leaves unknown IDs and opaque future versions intact in storage", () => {
  const { run } = game();
  const input = { ...appearance, outfit: { ...appearance.outfit, hair: "wave_42" },
    colors: { ...appearance.colors, hair: "unavailable-color" } };
  run("const stored = " + JSON.stringify(input));
  run("const availability = { styles: { hair: new Set(['crop']), shoes: new Set(['loafers']) }, colors: new Set(['espresso', 'navy', 'olive']), fallback: " + JSON.stringify(appearance) + " }");
  const resolved = run("char2ResolveForRender(stored, availability)");
  expect(resolved).toEqual(appearance);
  expect(run("stored")).toEqual(input);
  expect(run("char2ResolveForRender(" + JSON.stringify(future) + ", availability)")).toBeNull();
});

test("legacy recipes include their palette, preserve the legacy outfit and migrate only once", () => {
  const { run } = game();
  run("const recipes = " + JSON.stringify({
    palms: { ...appearance, shirt: "light" },
    stripe: appearance,
    club: { ...appearance, shirt: "dark" },
  }));
  for (const [outfit, shirt] of [["palms", "light"], ["stripe", "coral"], ["club", "dark"]]) {
    run("save.outfit = " + JSON.stringify(outfit));
    expect(run("char2FromLegacy(save, recipes)")).toEqual({ ...appearance, shirt });
    expect(run("save.outfit")).toBe(outfit);
    expect(run("Object.hasOwn(save, 'char2')")).toBe(false);
    expect(run("char2FromLegacy({ ...save, char2: char2FromLegacy(save, recipes) }, {})")).toEqual({ ...appearance, shirt });
  }
  expect(run("char2FromLegacy({ ...save, char2: " + JSON.stringify(future) + " }, recipes)")).toEqual(future);
});

test("candidate writes preserve unrelated fields and reject incomplete drafts and future replacements", () => {
  const { run, storage } = game(JSON.stringify(oldSave));
  run("const draft = " + JSON.stringify(appearance));
  expect(run("buildChar2Candidate({ ...save, futureField: 1 }, draft)").futureField).toBe(1);
  expect(run("commitChar2Appearance({ ...draft, shirt: 'mauve' })")).toBe("invalid");
  expect(run("buildChar2Candidate({ ...save, char2: " + JSON.stringify(future) + " }, draft)")).toBeNull();
  expect(storage.tries).toHaveLength(0);
  expect(run("tabIdle = true; commitChar2Appearance(draft)")).toBe("blocked");
  expect(run("tabIdle = false; CL = { applying: true }; commitChar2Appearance(draft)")).toBe("blocked");
  expect(storage.tries).toHaveLength(0);
  expect(run("CL = { applying: false }; commitChar2Appearance(draft)")).toBe("saved");
  expect(JSON.parse(storage.disk)).toMatchObject({ char2: appearance, outfit: "stripe", ghost: oldSave.ghost, gen: 1 });
  expect(run("draft.colors.top = 'sand'; save.char2.colors.top")).toBe("default");
});

test("at the legacy quota boundary a candidate fails once without touching the save or lite timer", () => {
  const { storage, run } = game(JSON.stringify(oldSave));
  expect(run("persist()")).toBe(2);
  const previous = storage.disk;
  storage.limit = Buffer.byteLength(run("JSON.stringify({ ...save, gen: 2 })"));
  expect(run("commitChar2Appearance(" + JSON.stringify(appearance) + ")")).toBe("storage");
  expect(storage.disk).toBe(previous);
  expect(storage.tries).toHaveLength(2);
  expect(run("[SAVE.gen, SAVE.liteUntil, Object.hasOwn(save, 'char2')]")).toEqual([1, 0, false]);
  expect(run("persist()")).toBe(2);
  expect(JSON.parse(storage.disk)).toMatchObject({ ghost: oldSave.ghost, gen: 2 });
});

test("passive char2 needs its exact extra bytes and can reach the current lite fallback sooner", () => {
  const ghost = { south: { c: "golf", t: 60, d: Array(800).fill(12.5) } };
  const legacyInput = { ...oldSave, ghost };
  const extendedInput = { ...legacyInput, char2: future };
  const baseline = game(JSON.stringify(legacyInput));
  expect(baseline.run("persist()")).toBe(2);
  const legacyBytes = Buffer.byteLength(baseline.storage.disk);
  const extended = game(JSON.stringify(extendedInput));
  expect(extended.run("persist()")).toBe(2);
  const extendedBytes = Buffer.byteLength(extended.storage.disk);
  expect(extendedBytes - legacyBytes).toBe(Buffer.byteLength(',"char2":' + JSON.stringify(future)));

  for (const limit of [legacyBytes, extendedBytes - 1, extendedBytes]) {
    const { storage, run } = game(JSON.stringify(extendedInput));
    storage.limit = limit;
    const lite = limit < extendedBytes;
    expect(run("persist()")).toBe(lite ? 1 : 2);
    expect(JSON.parse(storage.disk)).toMatchObject({ char2: future, gen: 1, ghost: lite ? {} : ghost });
    expect(run("SAVE.liteUntil")).toBe(lite ? 301000 : 0);
  }
});

test("a retained appearance uses the existing ownership prompt before upload to another account", () => {
  const legacyDevice = game();
  expect(legacyDevice.run("CL = { other: true }; clReconcile(null)")).toBe("uploaded");
  const withAppearance = game(JSON.stringify({ v: 3, char2: future }));
  expect(withAppearance.run("CL = { other: true, user: {uid: 'u2'}, meta: {owner: 'u1'} }; clReconcile(null); CL.pick")).toMatchObject({ doc: null, cloud: null, stage: "transfer" });
  expect(withAppearance.run("CL = { other: false }; clReconcile(null)")).toBe("uploaded");
});

test("save and cloud ownership checks work when Object.hasOwn is missing", () => {
  const original = game(legacy, true);
  expect(original.run("persist()")).toBe(2);
  expect(createHash("sha256").update(original.storage.disk).digest("hex"))
    .toBe("1d6116949c7580ba3fc52b300ef124a85e6d75a5ba0a49b8445678780dfeaf55");
  expect(original.run("persistFull()")).toBe(2);

  const fresh = game(null, true);
  expect(fresh.run("clFresh(save)")).toBe(true);
  const existing = game(JSON.stringify({ ...oldSave, char2: future }), true);
  expect(existing.run("clFresh(save)")).toBe(false);
  expect(existing.run("persist()")).toBe(2);
  expect(existing.run("persistFull()")).toBe(2);
  expect(JSON.parse(existing.storage.disk).char2).toEqual(future);
});
