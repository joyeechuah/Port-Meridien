// Exercise the shipped read, upload, mirror and session handlers with a controlled account.
const fs = require("node:fs");
const vm = require("node:vm");
const { test, expect } = require("@playwright/test");
const core = fs.readFileSync(require.resolve("../js/core.js"), "utf8");
const screens = fs.readFileSync(require.resolve("../js/screens.js"), "utf8");
function part(start, end) {
  const i = screens.indexOf(start), j = screens.indexOf(end, i);
  if (i < 0 || j < 0) throw Error(start);
  return screens.slice(i, j);
}
const key = "port-meridien-char2:u1", main = "port-meridien-v1", meta = "port-meridien-cloud";
const local = { v: 7, label: "A 🌊" };
function session(enabled = false) {
  const values = new Map(), calls = [];
  let finish, denyMeta = false;
  const ad = {
    put(uid, data, rev, expected, protect, current) {
      calls.push({ uid, data, rev, expected, protect, current });
      return new Promise(resolve => { finish = resolve; });
    },
  };
  const ctx = vm.createContext({
    TextEncoder, ad, CLOUD_KEY: meta, window: { __cloudNoReload: true }, THREE: {}, crypto: { randomUUID: () => "attempt" },
    document: { createElement: () => ({ getContext: () => ({ getExtension: () => null }) }) },
    addEventListener() {}, matchMedia: () => ({ matches: false }), clearTimeout() {},
    localStorage: {
      getItem: k => values.get(k) ?? null, removeItem: k => values.delete(k),
      key: i => Array.from(values.keys())[i], get length() { return values.size; },
      setItem(k, v) { if (denyMeta && k === meta) throw Error("quota"); values.set(k, v); },
    },
    clRender() {}, clSet: st => { ctx.status = st; }, clChanged() {}, clPickShow() {},
    clSummary: () => ({}), homeProgress: () => null, needsKey: () => "", clAt: d => d.at,
    clWork() {}, clNeeds() {}, wantsSync: () => false, homeClean: v => v, clErr: String, clOff: () => false,
  });
  const run = s => vm.runInContext(s, ctx);
  run(core.slice(0, core.indexOf("/* " + "================================================================ RENDERER")));
  run([
    part("const CL_PREFS", "function clSummary"),
    part("const CL_PROTECTED_PUBLISH", "function clAdapter").replace("= false;", "= " + enabled + ";"),
    part("function clSaveMeta(", "CL={meta:"), part("const clOwn=", "// the appearance this owner"),
    part("function clForUser(", "function clConnect("), part("function clReconcile(", "// With the same completed"),
    part("function clApply(", "// a backup after"),
  ].join("\n"));
  run('CL={session:{},user:{uid:"u1"},meta:{uid:"u1",owner:"u1",rev:0},observed:null,ad};clSaveMeta()');
  run('save.char2=' + JSON.stringify(local) + '; saveWriteFull()');
  values.set(key, JSON.stringify({ v: 1, owner: "u1", rev: 1, char2: local, outfit: "palms", pending: null }));
  return { values, calls, ctx, run, finish: r => finish(r), deny: () => { denyMeta = true; } };
}
test("the shipped build keeps new appearance publication disabled", () => {
  expect(screens).toContain("const CL_PROTECTED_PUBLISH = false;");
  const s = session();
  s.run("clReconcile(null)");
  expect(s.calls).toHaveLength(0);
  expect(s.ctx.status).toBe("pending");
});
test("a pinned backup serializes requests and only confirms its own mirror", async () => {
  const s = session(true);
  const done = s.run("clReconcile(null)");
  s.run("clUpload(0)");
  expect(s.calls).toHaveLength(1);
  expect(s.calls[0]).toMatchObject({ uid: "u1", protect: true, rev: 0, expected: "absent" });
  const payload = JSON.parse(s.calls[0].data.save);
  expect(payload.char2).toEqual(local);
  expect(payload).not.toHaveProperty("ghost");
  expect(payload).not.toHaveProperty("char2Receipt");
  s.finish({ ok: true, rev: 1 });
  await done;
  expect(JSON.parse(s.values.get(key)).cloudBase).toEqual({ rev: 1, protected: true, mirrorRev: 1, outfit: "palms", char2: local });
});
for (const change of ["edit", "ABA", "mirror", "tab", "metadata"]) {
  test("a late acknowledgement cannot grant eviction evidence after " + change, async () => {
    const s = session(true);
    const done = s.run("clReconcile(null)");
    if (change === "edit") s.run("save.cr++; saveWriteFull()");
    if (change === "ABA") s.run("CL.session={}; CL.busy=false; CL.meta.rev=10");
    if (change === "mirror") s.values.set(key, JSON.stringify({ ...JSON.parse(s.values.get(key)), rev: 2 }));
    if (change === "tab") s.run("tabIdle=true");
    if (change === "metadata") s.deny();
    else expect(s.calls[0].current()).toBe(false);
    s.finish({ ok: true, rev: 1 });
    await done;
    expect(JSON.parse(s.values.get(key)).cloudBase).toBeUndefined();
    expect(s.ctx.status).not.toBe("synced");
    if (change === "ABA") expect(s.run("CL.meta.rev")).toBe(10);
  });
}
test("a lost acknowledgement is recovered by a matching server read without a second put", async () => {
  const s = session(true);
  const done = s.run("clReconcile(null)");
  const doc = { ...s.calls[0].data, rev: 1, at: 123, char2Guard: 1, char2WriterRev: 1 };
  s.finish({ stale: true });
  await done;
  s.ctx.ad.get = async () => doc;
  await s.run("clReadAccount()");
  expect(s.calls).toHaveLength(1);
  expect(JSON.parse(s.values.get(key)).cloudBase).toMatchObject({ rev: 1, protected: true, char2: local });
});

test("a matching read recovers a lost look acknowledgement after Auto time advances without a second put", async () => {
  const s = session(true);
  s.run("save.todMode=0;save.tod=8.5;saveWriteFull()");
  const done = s.run("clReconcile(null)");
  const doc = { ...s.calls[0].data, rev: 1, at: 123, char2Guard: 1, char2WriterRev: 1 };
  s.finish({ stale: true });
  await done;
  s.run("save.tod=9");
  s.ctx.ad.get = async () => doc;
  s.ctx.ad.put = () => { throw Error("Unexpected second put after a clock tick"); };
  await s.run("clReadAccount()");
  expect(s.ctx.status).toBe("synced");
  expect(s.run("save.tod")).toBe(9);
  expect(JSON.parse(s.values.get(key)).cloudBase).toMatchObject({ rev: 1, protected: true, char2: local });
});

test("a matching read after an in-flight edit backs up the later progress against the acknowledged version", async () => {
  const s = session();
  s.values.delete(key);
  s.run("delete save.char2;saveWriteFull()");
  const first = s.run("clReconcile(null)");
  s.finish({ ok: true, rev: 1, doc: { ...s.calls[0].data, rev: 1, at: 100 } });
  await first;
  const second = s.run("save.cr+=100;saveWriteFull();clUpload(1)");
  const sent = { ...s.calls[1].data, rev: 2, at: 200 };
  s.run("save.cr+=5000;saveWriteFull()");
  s.finish({ ok: true, rev: 2, doc: sent });
  await second;
  expect(s.run("CL.mustRead")).toBe(true);
  expect(s.run("CL.meta.rev")).toBe(1);
  s.ctx.ad.get = async () => sent;
  s.ctx.ad.put = async (uid, data, rev, expected) => {
    s.calls.push({ uid, data, rev, expected });
    return { ok: true, rev: 3, doc: { ...data, rev: 3, at: 300 } };
  };
  await s.run("clReadAccount()");
  expect(s.calls).toHaveLength(3);
  expect(s.calls[2]).toMatchObject({ uid: "u1", rev: 2, expected: "2@200" });
  expect(JSON.parse(s.calls[2].data.save).cr).toBe(JSON.parse(sent.save).cr + 5000);
  expect(s.ctx.status).toBe("synced");
});

test("a second restart after an unchanged startup checkpoint still restores newer account progress", () => {
  const s = session(true);
  s.run('CL.meta.diskGen=SAVE.gen;CL.meta.rev=5;CL.meta.prog="other";SAVE.bootGen=SAVE.gen;SAVE.bootProg=clProg(save);CL.st="connecting";clSaveMeta()');
  s.run('persist()');
  const stored = JSON.parse(s.values.get(main));
  const metaAfter = JSON.parse(s.values.get(meta));
  expect(stored.gen).toBe(2);
  expect(metaAfter.diskGen).toBe(stored.gen);
  s.run('CL.meta=JSON.parse(localStorage.getItem(CLOUD_KEY));SAVE.bootGen=SAVE.gen;SAVE.bootProg=clProg(save)');
  expect(s.run('clProgressChoice(clProg(save),5)')).toBe("acc");
});

test("a foreign legacy-device transfer keeps the old owner's appearance even without a mirror", () => {
  const s = session();
  s.values.delete(key);
  s.run('CL.user={uid:"u2"};CL.meta.uid="u2";CL.other=true;clSaveMeta()');
  s.run('clReconcile(null)');
  expect(s.run('CL.pick.stage')).toBe("transfer");
  expect(s.values.has(key)).toBe(false);
  s.run('CL.pick=null;clReconcile(null,{transfer:"dev"})');
  expect(JSON.parse(s.values.get(key))).toMatchObject({ owner:"u1", char2:local, outfit:"palms" });
  expect(JSON.parse(s.values.get("port-meridien-char2:u2"))).toMatchObject({ owner:"u2", char2:local, outfit:"palms" });
  expect(JSON.parse(s.values.get(meta)).owner).toBe("u2");
  expect(s.calls).toHaveLength(0);
});

test("a delayed choice never follows a recreated document with the same revision", async () => {
  const s = session();
  const remote = s.run("clPayload(save)");
  remote.char2 = { v: 9, label: "account" };
  const doc = { save: JSON.stringify(remote), rev: 3, at: { seconds: 123, nanoseconds: 1000 } };
  s.ctx.doc = doc;
  s.run("clReconcile(doc)");
  s.ctx.ad.get = async () => ({ ...doc, at: { seconds: 123, nanoseconds: 2000 } });
  await s.run('const pick=CL.pick;CL.pick=null;clReadAccount({pick,choice:{look:"acc"}})');
  expect(s.run("CL.pick.stage")).toBe("look");
  expect(s.calls).toHaveLength(0);
  expect(JSON.parse(s.values.get(main)).char2).toEqual(local);
});

test("recreated same-revision progress cannot be silently replaced by a local edit", () => {
  const s = session(true);
  const remote = s.run("clPayload(save)");
  remote.cr += 12000;
  s.ctx.remote = { save: JSON.stringify(remote), rev: 2, at: {seconds: 15, nanoseconds: 2000} };
  s.run('CL.meta.version="2@15.1000";CL.meta.rev=2;CL.meta.prog=clProg(save);save.cr+=1000;saveWriteFull();clReconcile(remote)');
  expect(s.calls).toHaveLength(0);
  expect(s.run("CL.pick.stage")).toBe("game");
});
