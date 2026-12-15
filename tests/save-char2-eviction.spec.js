const { test, expect, SAVE_KEY } = require("./support/game");

const look = {
  v: 1, body: "masc", shirt: "dark",
  outfit: { hair: "crop", top: "default", outer: "none", bottom: "default", shoes: "loafers" },
  colors: { hair: "espresso", top: "default", outer: "olive", bottom: "navy", shoes: "espresso" },
  extension: { note: "海" },
};
const backup = {
  v: 3, rev: 1, char2Guard: 1, char2WriterRev: 1,
  summary: { cr: 450000, cars: 1, lvl: 1, found: 0, cups: 0, mods: 0 },
  save: JSON.stringify({ v: 3, cr: 450000, owned: ["golf"], outfit: "stripe", char2: look }),
};

// Ordinary CI uses the same document in memory. Release runs read it through
// real rules with a synthetic Google identity, exclusively on a local emulator.
async function readBackup(uid) {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) return backup;
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host)) throw Error("Local emulator required");
  const firebase = require("firebase/compat/app");
  require("firebase/compat/firestore");
  const app = firebase.initializeApp({ projectId: "demo-port-meridien-rules" }, uid);
  const db = app.firestore();
  try {
    db.useEmulator(host.split(":")[0], Number(host.split(":")[1]),
      { mockUserToken: { sub: uid, firebase: { sign_in_provider: "google.com" } } });
    const ref = db.doc("saves/" + uid);
    await ref.set({ ...backup, at: firebase.firestore.FieldValue.serverTimestamp() });
    const doc = (await ref.get({ source: "server" })).data();
    expect(doc.save).toBe(backup.save);
    return { ...doc, at: doc.at.toMillis() };
  } finally {
    await db.terminate();
    await app.delete();
  }
}

async function cleared(page, game, denied, account = null) {
  await game.seed({ v: 3, cr: 777777, outfit: "club", char2: look });
  await page.evaluate(() => {
    localStorage.setItem("port-meridien-char2:guest", "lost");
    localStorage.setItem("port-meridien-cloud", JSON.stringify({ uid: "former" }));
  });
  // Ask Chromium to evict the origin outside the game. No real profile is used.
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("Storage.clearDataForOrigin", { origin: new URL(page.url()).origin, storageTypes: "local_storage" });
  } finally {
    await session.detach();
  }
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  await page.addInitScript(({ denied, account }) => {
    window.__deny = denied;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (window.__deny && this === localStorage) throw new DOMException("Denied", "QuotaExceededError");
      return set.call(this, key, value);
    };
    window.__cloudNoReload = true;
    window.__puts = 0;
    window.__cloudAdapter = {
      init: async () => null,
      signIn: async () => ({ uid: account.uid, name: "Quota test" }),
      get(uid) {
        if (uid !== account.uid) throw Error("Wrong owner");
        if (window.__read) return Promise.resolve(account.doc);
        return new Promise(resolve => { window.__read = () => resolve(account.doc); });
      },
      put() { window.__puts++; throw Error("Unexpected upload"); },
    };
  }, { denied, account });
  await game.open();
  expect(await page.evaluate(() => __T.save.char2)).toBeUndefined();
  expect(await page.evaluate(() => __T.CL.meta.owner || null)).toBeNull();
}

for (const denied of [false, true]) {
  test("cleared guest storage, denied=" + denied, async ({ page, game }) => {
    await cleared(page, game, denied);
    expect(await page.evaluate(() => __T.save.outfit)).not.toBe("club");
    expect(await page.evaluate(() => __T.persist())).toBe(denied ? 0 : 2);
    if (denied) expect(await game.readSave()).toBeNull();
    else expect((await game.readSave()).char2).toBeUndefined();
    expect(await page.evaluate(() => window.__puts)).toBe(0);
  });

  test("cleared signed-in storage, denied=" + denied, async ({ page, game }) => {
    if (denied) await page.setViewportSize({ width: 390, height: 844 });
    const uid = "quota-" + require("node:crypto").randomUUID();
    await cleared(page, game, denied, { uid, doc: await readBackup(uid) });
    await page.evaluate(() => { void __T.clConnect(true); });
    await page.waitForFunction(() => !!window.__read, null, { timeout: 5000 });
    await expect(page.locator("#gCloud")).toContainText("CHECKING YOUR CLOUD SAVE");
    expect(await page.evaluate(() => __T.save.char2)).toBeUndefined();
    await page.evaluate(() => window.__read());
    if (denied) {
      await expect(page.locator("#clStat")).toContainText("Cloud save found. Browser storage is unavailable.");
      expect(await game.readSave()).toBeNull();
      expect(await page.evaluate(() => __T.save.char2)).toBeUndefined();
      await page.evaluate(() => { window.__deny = false; document.getElementById("clNow").click(); });
    }
    await expect(page.locator("#clStat")).toContainText("Appearance restored from cloud");
    expect(await game.readSave()).toMatchObject({ cr: 450000, outfit: "stripe", char2: look });
    const result = await page.evaluate(uid => ({
      mirror: JSON.parse(localStorage.getItem("port-meridien-char2:" + uid)),
      owner: JSON.parse(localStorage.getItem("port-meridien-cloud")).owner,
      transfer: localStorage.getItem("port-meridien-char2-transfer"),
      puts: window.__puts,
    }), uid);
    expect(result).toMatchObject({ owner: uid, puts: 0, transfer: null,
      mirror: { owner: uid, pending: null, char2: look, cloudBase: { protected: true, char2: look } } });
  });
}

test("measure the browser quota separately and clear it on a fresh origin", async ({ page }) => {
  await page.goto("/404.html");
  const bytes = await page.evaluate(key => {
    localStorage.clear();
    let low = 0, high = 16 * 1024 ** 2;
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2);
      try { localStorage.setItem(key, "海".repeat(mid)); low = mid; }
      catch (e) { if (e.name !== "QuotaExceededError") throw e; high = mid; }
    }
    const size = (key.length + localStorage.getItem(key).length) * 2;
    localStorage.clear();
    return size;
  }, SAVE_KEY);
  console.log("Observed UTF-16 storage bytes including key", bytes);
  expect(bytes).toBeGreaterThan(0);
  expect(bytes).toBeLessThan(32 * 1024 ** 2);
  await page.reload();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("unchanged unprotected look resumes gameplay backup after a successful local retry", async ({ page, game }) => {
  await cleared(page, game, false);
  const result = await page.evaluate(async look => {
    const { CL, save, persist, clUpload } = __T;
    const uid = "quota-resume";
    CL.user = { uid };
    CL.meta = { uid, owner: uid, rev: 1, prog: __T.clProg(save) };
    CL.observed = { rev: 1, save: JSON.stringify({ ...save, char2: look }) };
    const sent = [];
    CL.ad.put = async (owner, data, rev) => {
      sent.push({ owner, save: JSON.parse(data.save) });
      return { ok: true, rev: rev + 1 };
    };
    save.char2 = look;
    localStorage.setItem("port-meridien-cloud", JSON.stringify(CL.meta));
    localStorage.setItem("port-meridien-char2:" + uid, JSON.stringify({
      v: 1, owner: uid, rev: 1, char2: look, outfit: save.outfit, pending: null,
    }));
    persist();
    save.cr += 500;
    window.__deny = true;
    const failed = persist();
    await clUpload(1);
    const blocked = CL.mustRead && sent.length === 0;
    window.__deny = false;
    const saved = __T.persistFull();
    // Retry through reconciliation against the same unprotected account pair.
    CL.ad.get = async () => CL.observed;
    await __T.clSync();
    return { failed, blocked, saved, sent, cr: save.cr, status: CL.st };
  }, look);
  expect(result).toMatchObject({ failed: 0, blocked: true, saved: 2, status: "synced" });
  expect(result.sent).toHaveLength(1);
  expect(result.sent[0]).toMatchObject({ owner: "quota-resume", save: { cr: result.cr, char2: look } });
});
