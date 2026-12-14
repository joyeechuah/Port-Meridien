const fs = require("node:fs");
const vm = require("node:vm");
const { test, expect } = require("@playwright/test");

const core = fs.readFileSync(require.resolve("../js/core.js"), "utf8");
const screens = fs.readFileSync(require.resolve("../js/screens.js"), "utf8");
const section = (source, start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));

const appearance = {
  v: 1,
  body: "masc",
  shirt: "light",
  outfit: { hair: "default", top: "default", outer: "none", bottom: "default", shoes: "default" },
  colors: { hair: "default", top: "default", outer: "default", bottom: "default", shoes: "default" },
};
const palms = { outfit: "palms", char2: appearance };
const stripe = { outfit: "stripe", char2: appearance };
const future = { outfit: "club", char2: { v: 9, variant: { layers: ["coat", { trim: "blue" }] } } };

function harness(local = { outfit: "palms" }, other = false, base = undefined) {
  const calls = [];
  const save = { owned: ["golf"], cr: 500, ...local };
  const context = vm.createContext({
    TextEncoder,
    save,
    CL: { user: { uid: "account" }, other, meta: { rev: 1, owner: other ? "prior-owner" : "account" } },
    SAVE: { bootGen: 4, gen: 4 },
    clFresh: () => false,
    clProg: () => "same progress",
    clSet: (state) => { context.CL.st = state; },
    clPickShow: () => calls.push("choice"),
    show: (element, visible) => calls.push([element, visible]),
    clOwn: () => calls.push("ownership"),
    clSaveMeta: () => calls.push("metadata"),
    clApply: () => calls.push("restore"),
    clUpload: () => calls.push("upload"),
    clAt: () => 0,
    clWork: () => 2,
    clNeeds: () => 2,
    photoDayClean: () => ({ day: 0, count: 0 }),
    char2MirrorRead: () => base ? { state: "ok", m: { cloudBase: base } } : { state: "none" },
  });
  vm.runInContext([
    section(core, "const OUTFITS=", "// what each of the four needs"),
    section(core, "const CHAR2_SLOTS", "function char2FromLegacy("),
    section(screens, "function clCanon(", "function clHash("),
    section(screens, "function clReconcile(", "// With the same completed shifts"),
  ].join("\n"), context);
  return {
    calls,
    context,
    classify(sv, protectedBackup = false) {
      return vm.runInContext("clAppearancePair(sv, protectedBackup)", Object.assign(context, { sv, protectedBackup }));
    },
    decide(localPair, accountPair, baselinePair, fresh = false) {
      return vm.runInContext("clResolveAppearance(localPair, accountPair, baselinePair, fresh)",
        Object.assign(context, { localPair, accountPair, baselinePair, fresh }));
    },
    reconcile(appearance, protectedBackup = false) {
      const cloud = { owned: ["golf"], cr: 500, ...appearance };
      const doc = { rev: 2, save: JSON.stringify(cloud), ...(protectedBackup ? { char2Guard: 1, char2WriterRev: 2 } : {}) };
      vm.runInContext("clReconcile(doc)", Object.assign(context, { doc }));
    },
  };
}

test("classifies complete supported and bounded opaque pairs without normalizing their stored records", () => {
  const { classify } = harness();
  expect(classify(palms, true)).toEqual({ kind: "supported", ...palms });
  expect(classify(future, true)).toEqual({ kind: "opaque", ...future });
  expect(classify(future, true).char2).toBe(future.char2);
  const futureV1 = { ...palms, char2: { ...palms.char2, shirt: "future-shirt" } };
  expect(classify(futureV1, true)).toEqual({ kind: "opaque", ...futureV1 });
  const partial = { outfit: "stripe", char2: { v: 1, shirt: "light" } };
  expect(classify(partial)).toEqual({ kind: "opaque", ...partial });
  expect(classify(partial, true).kind).toBe("invalid");
  expect(classify({ outfit: "stripe" })).toEqual({ kind: "legacy", outfit: "stripe", char2: null });
  expect(classify({ outfit: "stripe" }, true).kind).toBe("invalid");
  expect(classify({ outfit: "stripe", char2: { v: 1, shirt: "unknown" } }, true).kind).toBe("invalid");
});

test("compares each complete pair against the same canonical baseline", () => {
  const { classify, decide } = harness();
  const [base, local, account] = [palms, stripe, future].map((pair) => classify(pair));
  const reordered = classify({ outfit: "club", char2: { variant: { layers: ["coat", { trim: "blue" }] }, v: 9 } });
  expect(decide(base, account, base)).toBe("account");
  expect(decide(local, base, base)).toBe("local");
  expect(decide(account, reordered, base)).toBe("same");
  expect(decide(local, account, base)).toBe("choice");
  expect(decide(local, account, null)).toBe("choice");
  expect(decide(classify({ outfit: "palms" }), account, null, true)).toBe("account");
});

test("legacy absence preserves an existing appearance and leaves changed fallback outfits for a choice", () => {
  const { classify, decide } = harness();
  const local = classify(palms);
  expect(decide(local, classify({ outfit: "palms" }), null)).toBe("local");
  expect(decide(local, classify({ outfit: "stripe" }), local)).toBe("choice");
});

test("a protected backup with no readable appearance holds reconciliation in recovery", () => {
  const { calls, context, reconcile } = harness(stripe);
  reconcile({ outfit: "stripe" }, true);
  expect(context.CL).toMatchObject({ st: "error", mustRead: true, meta: { rev: 1, owner: "account" } });
  expect(context.save).toMatchObject(stripe);
  expect(calls).toEqual([]);
});

test("a divergent protected appearance holds both copies before reconciling equal progress", () => {
  const { calls, context, reconcile } = harness(stripe, false, { rev: 1, mirrorRev: 1, ...palms });
  reconcile(future, true);
  expect(context.CL).toMatchObject({ mustRead: true, meta: { rev: 1, owner: "account" } });
  expect(context.save).toMatchObject(stripe);
  expect(calls).toEqual(["choice"]);
  expect(context.CL.pick.stage).toBe("look");
});

test("an existing account with equal gameplay still requires a choice for prior-owner progress", () => {
  const { calls, context, reconcile } = harness({ outfit: "palms" }, true);
  reconcile({ outfit: "stripe" });
  expect(context.CL).toMatchObject({
    st: "conflict", other: true, meta: { rev: 1, owner: "prior-owner" },
    pick: { cloud: { outfit: "stripe" } },
  });
  expect(calls).toEqual(["choice"]);
});

test("a newly held appearance read clears a previous progress choice", () => {
  const { calls, context, reconcile } = harness(stripe);
  context.CL.pick = { doc: { rev: 1 }, cloud: palms };
  reconcile({ outfit: "stripe" }, true);
  expect(context.CL.pick).toBeNull();
  expect(calls).toEqual([["cloudPick", false]]);
});

test("a fresh unowned browser adopts an unprotected account pair through the restore entry point", () => {
  const { calls, context, reconcile } = harness({ outfit: "palms" });
  context.CL.meta.owner = null;
  context.SAVE.bootGen = 0;
  context.clFresh = () => true;
  reconcile(future);
  expect(calls).toEqual(["restore"]);
});

test("Model Detail leaves a deferred owner or appearance choice to normal reconciliation", () => {
  for (const [other, candidate] of [[true, { outfit: "stripe" }], [false, future]]) {
    const { calls, context } = harness({ outfit: "palms" }, other);
    const doc = { rev: 8, save: JSON.stringify({ owned: ["golf"], cr: 500, ...candidate }) };
    context.CL.deferredDoc = doc;
    vm.runInContext(section(screens, "function modelFlushDeferredAuthorized(", "function modelGuardEndCancel(") +
      "\nmodelFlushDeferredAuthorized();", context);
    expect(context.CL.deferredDoc).toBe(doc);
    expect(context.CL.meta.rev).toBe(1);
    expect(calls).toEqual([]);
  }
});

test("a matching unprotected pair without a mirror requires durable adoption before upload", () => {
  const { calls, context, reconcile } = harness(future);
  reconcile({ outfit: "club", char2: { variant: { layers: ["coat", { trim: "blue" }] }, v: 9 } });
  expect(context.CL).toMatchObject({ mustRead: false, meta: { rev: 1, owner: "account" } });
  expect(context.save.char2).toBe(future.char2);
  expect(calls).toEqual(["restore"]);
});
