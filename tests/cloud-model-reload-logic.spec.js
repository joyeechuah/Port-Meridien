const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("a failed full save after merging deferred cloud progress cancels Model Detail reload", () => {
  const screens = fs.readFileSync(path.join(__dirname, "../js/screens.js"), "utf8");
  const start = screens.indexOf("function modelApplyReload(");
  const end = screens.indexOf('$("pModels").onclick=modelsOpen;', start);
  const calls = [];
  const mode = {
    CL: { deferredDoc: {}, meta: { rev: 3 }, other: true },
    modelReloading: false,
    modelGhostsRemoved: false,
    modelDraft: "vehicles",
    modelError: "",
    MODEL_MODES: { classic: { title: "Classic" }, vehicles: { title: "Vehicles" } },
    modelPrefGet: () => "classic",
    modelPrefSet: () => { calls.push("preference"); return { ok: true }; },
    persistFull: () => {
      calls.push("save");
      return calls.filter((call) => call === "save").length === 1 ? 2 : 0;
    },
    clSaveMeta: () => calls.push("metadata"),
    modelFlushDeferredAuthorized: (writeMeta = true) => {
      calls.push("merge");
      mode.CL.deferredDoc = null;
      mode.CL.meta.rev = 4;
      mode.CL.other = false;
      if (writeMeta) mode.clSaveMeta();
    },
    modelsRender() {},
    $: () => ({ focus() {} }),
    modelBuildReloadUrl: () => "http://example.test/",
    location: { href: "http://example.test/", reload: () => calls.push("reload") },
  };
  vm.runInNewContext(screens.slice(start, end) + "\nmodelApplyReload();", mode);
  expect(calls).toEqual(["save", "merge", "save"]);
  expect(mode.modelError).toMatch(/reload cancelled/i);
  expect(mode.modelReloading).toBe(false);
  expect(mode.CL).toMatchObject({ meta: { rev: 3 }, other: true, retryFull: true, mustRead: true });
});
