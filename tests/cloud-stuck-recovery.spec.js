const { test, expect } = require("./support/game");
const journalKey = "port-meridien-char2-transfer";
const mainKey = "port-meridien-v1";

async function openRecovery(game, page) {
  const old = { v: 3, gen: 4, cr: 234567, xp: 12000, owned: ["golf"], outfit: "stripe" };
  const receipt = { owner: "next", id: "switch", rev: 1 };
  const candidate = { ...old, gen: 5, cr: 333000, xp: 75000, char2Receipt: receipt, char2: { v: 8 } };
  const base = { v: 1, owner: "next", rev: 0, char2: null, pending: null };
  const journal = {
    v: 1, receipt, previousMain: JSON.stringify(old), previousMirror: null,
    previousMeta: JSON.stringify({ uid: "next", owner: "first", rev: 0 }),
    nextMain: JSON.stringify(candidate), nextMeta: JSON.stringify({ uid: "next", owner: "next", rev: 5, rehash: true }),
    stagedMirror: JSON.stringify({ ...base, pending: { id: receipt.id, base: 0, rev: 1, char2: candidate.char2 } }),
    promotedMirror: JSON.stringify({ ...base, rev: 1, char2: candidate.char2, outfit: "stripe", transferId: receipt.id }),
  };
  await game.seed({ ...candidate, cr: 555000 });
  await page.evaluate(([key, j]) => {
    localStorage.setItem(key, JSON.stringify(j));
    localStorage.setItem("port-meridien-cloud", j.previousMeta);
    localStorage.setItem("port-meridien-char2:next", j.stagedMirror);
  }, [journalKey, journal]);
  await page.addInitScript(() => {
    window.__warnings = [];
    document.addEventListener("DOMContentLoaded", () => new MutationObserver(ms => {
      for (const m of ms) for (const n of m.addedNodes) {
        if (n.querySelector?.("b")?.textContent === "PROGRESS NOT SAVED") window.__warnings.push(n.textContent);
      }
    }).observe(document.getElementById("toasts"), { childList: true }));
    window.__reads = [];
    window.__cloudAdapter = {
      init: async () => ({ uid: "next" }),
      get: uid => { window.__reads.push(uid); return new Promise(() => {}); },
      put: () => { throw Error("Unexpected upload during recovery"); },
    };
  });
  await game.open({ realFonts: true });
  await expect(page.locator("#cloudPick")).toBeVisible();
}

for (const [width, height] of [[1280, 720], [390, 844], [844, 390]]) {
  test("stuck transfer dialog at " + width + "x" + height, async ({ game, page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await openRecovery(game, page);
    const chooser = page.locator("#cloudPick");
    await expect(chooser).toContainText("555,000");
    await expect(chooser).toContainText("234,567");
    await expect(page.locator("#pCloud")).toContainText("NOT SAVED");
    expect(await page.evaluate(() => window.__warnings)).toEqual([expect.stringContaining("until you choose")]);
    expect(await page.evaluate(() => window.__reads)).toEqual([]);
    for (const id of ["cpkKeepDev", "cpkKeepAcc"]) {
      const button = page.locator("#" + id);
      await expect(button).toBeInViewport({ ratio: 1 });
      await button.click({ trial: true });
    }
    expect(await chooser.locator(".card").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(chooser.locator("#cpkP")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("recovery-" + width + ".png") });
    if (width === 390) {
      await page.evaluate(k => localStorage.setItem(k, "{damaged"), journalKey);
      await page.locator("#cpkKeepAcc").click();
      await expect(chooser).toContainText("changed");
      await expect(page.locator("#cpkKeepAcc")).toBeHidden();
      expect(await page.evaluate(k => localStorage.getItem(k), journalKey)).toBe("{damaged");
      await page.evaluate(() => {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) {
          if (k.endsWith("-transfer-archive")) throw new DOMException("Full", "QuotaExceededError");
          return set.call(this, k, v);
        };
      });
      await page.locator("#cpkKeepDev").click();
      await expect(chooser).toContainText("without a backup");
      expect(await page.evaluate(k => localStorage.getItem(k), journalKey)).toBe("{damaged");
    }
    const rollback = width === 844;
    await Promise.all([page.waitForEvent("load"), page.locator(rollback ? "#cpkKeepAcc" : "#cpkKeepDev").click()]);
    await game.boot();
    expect(await page.evaluate(k => localStorage.getItem(k), journalKey)).toBeNull();
    expect(await page.evaluate(() => window.__reads)).toEqual(["next"]);
    expect(await page.evaluate(() => __T.persist())).toBe(2);
    expect(await page.evaluate(k => JSON.parse(localStorage.getItem(k)).cr, mainKey)).toBe(rollback ? 234567 : 555000);
  });
}
