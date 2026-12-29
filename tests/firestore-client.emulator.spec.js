// Opt in only with the Firestore emulator. The game and SDK are the shipped versions.
// The existing game fixture serves Firebase scripts from npm and blocks external traffic.
const { test, expect } = require("./support/game");
const { randomUUID } = require("node:crypto");

const host = process.env.FIRESTORE_EMULATOR_HOST;
test.skip(!host, "Local Firestore emulator only. See docs/RULES_RELEASE.md.");
// The shipping CSP does not allow a second loopback origin for the emulator.
test.use({ bypassCSP: true, permissions: ["local-network-access"] });

async function connect(game, uid, returning = false) {
  if (!/^127\.0\.0\.1:\d+$/.test(host)) throw Error("Expected a loopback emulator");
  await game.eval(async ({ uid, port, returning }) => {
    await fbLoad("firebase-app-compat.js");
    await Promise.all([fbLoad("firebase-auth-compat.js"), fbLoad("firebase-firestore-compat.js")]);
    const app = window.firebase.initializeApp({ projectId: "demo-port-meridien-rules" });
    app.firestore().useEmulator("127.0.0.1", port, {
      mockUserToken: { sub: uid, firebase: { sign_in_provider: "google.com" } },
    });
    // Only the popup and remembered identity are simulated. fbAdapter still runs
    // its own server get, transaction, server timestamp and current-user check.
    const auth = {
      currentUser: returning ? { uid } : null,
      onAuthStateChanged(fn) { queueMicrotask(() => fn(this.currentUser)); return () => {}; },
      async signInWithPopup() { this.currentUser = { uid }; return { user: this.currentUser }; },
    };
    Object.defineProperty(app, "auth", { value: () => auth });
    window.__cloudNoReload = true;
    __T.CL.ad = fbAdapter();
    await __T.CL.ad.init();
    clRender();
    if (returning) await clConnect(false);
  }, { uid, port: Number(host.split(":")[1]), returning });
  if (!returning) {
    const options = game.page.locator("#gMore");
    if (await options.isVisible()) await options.click();
    await game.page.locator("#gCloud").click();
    await game.page.locator("#clIn").click();
  }
}

test("unguarded client creates, updates, reconnects and restores the first backup on a clean device", async ({ game, page }) => {
  const uid = "release-" + randomUUID();
  // Fixed daylight keeps the simulated clock from editing the save during a transaction.
  await game.open({ save: { v: 3, todMode: 1, cr: 345678, owned: ["golf", "mini"] } });
  await connect(game, uid);
  await expect(page.locator("#gCloud")).toHaveText(/^BACKED UP/, { timeout: 30000 });
  const read = () => game.eval(async uid => {
    const { rev, save, ...rest } = await __T.CL.ad.get(uid);
    return { rev, cr: JSON.parse(save).cr, fields: Object.keys(rest).sort() };
  }, uid);
  expect(await read()).toEqual({ rev: 1, cr: 345678, fields: ["at", "summary", "v"] });
  await game.eval(async () => { __T.save.cr += 100; __T.persist(); await clSync(); });
  expect(await read()).toEqual({ rev: 2, cr: 345778, fields: ["at", "summary", "v"] });
  await expect(page.locator("#gCloud")).toHaveText(/^BACKED UP/);
  await game.reload();
  await connect(game, uid, true);
  expect(await game.eval(() => [__T.CL.st, __T.save.cr])).toEqual(["synced", 345778]);

  // Fresh device with no progress or account metadata, on the same emulator account.
  await page.goto("/404.html");
  await page.evaluate(() => localStorage.clear());
  await game.open();
  await connect(game, uid);
  await page.waitForFunction(() => !!window.__cloudApplied, null, { timeout: 15000 });
  await game.reload();
  expect(await game.eval(() => [__T.save.cr, __T.save.owned])).toEqual([345778, ["golf", "mini"]]);
});

test("a phone in automatic time backs up unguarded progress while the clock runs", async ({ game, page }) => {
  const uid = "phone-" + randomUUID();
  await page.setViewportSize({ width: 390, height: 844 });
  await game.open({ save: { v: 3, cr: 120000, owned: ["golf"] } });
  await connect(game, uid);
  // A new tick during the transaction can already have queued another save.
  // Check the server and the acknowledged revision independently of the label.
  await expect.poll(() => game.eval(() => __T.CL.meta.rev), { timeout: 30000 }).toBe(1);
  expect(await game.eval(async uid => {
    const doc = await __T.CL.ad.get(uid);
    return [doc.rev, JSON.parse(doc.save).cr, __T.CL.meta.at > 0];
  }, uid)).toEqual([1, 120000, true]);
});

// What the rules release is for: a job with working hours saves Life 2 data, which these rules take only with its proof.
test("a shift at a new job backs up with a fresh proof each time, reaches a clean device, and survives the jobs being switched off again", async ({ game, page }) => {
  const uid = "career-" + randomUUID();
  await page.addInitScript(() => { window.__life2Careers = sessionStorage.getItem("jobsOff") !== "1"; });
  await game.open({ save: { v: 3, todMode: 1, tod: 8.5, cr: 345678, owned: ["golf", "mini"] } });
  await connect(game, uid);
  await expect(page.locator("#gCloud")).toHaveText(/^BACKED UP/, { timeout: 30000 });
  const read = () => game.eval(async uid => {
    const doc = await __T.CL.ad.get(uid), sv = JSON.parse(doc.save), job = sv.careers?.jobs.boatyard;
    return { rev: doc.rev, guard: doc.life2Guard, fresh: doc.life2WriterRev === doc.rev, cr: sv.cr, active: sv.careers?.active, shifts: job?.shifts };
  }, uid);
  expect(await read()).toEqual({ rev: 1, guard: undefined, fresh: false, cr: 345678, active: undefined, shifts: undefined });

  await game.driveOut();
  const cr = await game.eval(async () => {
    window.__DTMAX = 1e-9;
    for (const t of TRAFFIC) { t.e = null; t.lost = false; t.wx = t.wz = 1e6; }
    const at = QUAY.boatyard;
    P.x = at.x - 6; P.z = at.z; P.v = P.vx = P.vz = 0; footExit();
    Object.assign(FOOT, { x: at.x, z: at.z, y: footGround(at.x, at.z), v: 0 });
    Object.assign(NEEDS, { energy: 90, hunger: 80, fun: 60, social: 60 });
    careerOpen("boatyard"); careerTake("boatyard");
    if (!careerStart("boatyard")) throw Error("The shift did not start: " + careerWhy("boatyard"));
    for (let i = 0; SHIFT.on && i < 2000; i++) { driveUpdate(1 / 60); if (SHIFT.gap <= 0 && SHIFT.list[SHIFT.i]) { careerPress(SHIFT.list[SHIFT.i].tool); careerRelease(); } }
    careerClose(); __T.persist(); await clSync(); return save.cr;
  });
  expect(cr).toBeGreaterThan(345678);
  const first = await read();
  expect(first).toEqual({ rev: first.rev, guard: 1, fresh: true, cr, active: "boatyard", shifts: 1 });
  await game.eval(async () => { __T.save.cr += 100; __T.persist(); await clSync(); });
  const second = await read();
  expect(second).toEqual({ rev: first.rev + 1, guard: 1, fresh: true, cr: cr + 100, active: "boatyard", shifts: 1 });

  // A clean device on the same account gets the job back. Then the jobs are switched off again: the record stays
  // and backups go on, so turning the feature off is safe once accounts hold its data.
  await page.goto("/404.html");
  await page.evaluate(() => localStorage.clear());
  await game.open();
  await connect(game, uid);
  await page.waitForFunction(() => !!window.__cloudApplied, null, { timeout: 15000 });
  await game.reload();
  expect(await game.eval(() => [save.cr, careerActive(), careerJob("boatyard").shifts])).toEqual([cr + 100, "boatyard", 1]);
  await page.evaluate(() => sessionStorage.setItem("jobsOff", "1"));
  await game.reload();
  await connect(game, uid, true);
  await game.eval(async () => { __T.save.cr += 100; __T.persist(); await clSync(); });
  expect(await game.eval(() => [LIFE2_CAREERS, __T.CL.st])).toEqual([false, "synced"]);
  const last = await read();
  expect(last).toEqual({ rev: last.rev, guard: 1, fresh: true, cr: cr + 200, active: "boatyard", shifts: 1 });
  expect(last.rev).toBeGreaterThan(second.rev);
});

// Repeat in an isolated checkout of 6909554 (see the runbook). That build has
// neither guard and really attempts the old transaction after reading revision 2.
if (process.env.PM_CACHED_BUILD === "6909554") {
  for (const kind of ["char2", "life2"]) {
    test("cached build shows the rejected " + kind + " backup", async ({ game, page }) => {
      const uid = "cached-" + randomUUID();
      await game.open({ save: { v: 3, todMode: 1, cr: 345678, owned: ["golf", "mini"] } });
      await connect(game, uid);
      await expect(page.locator("#gCloud")).toHaveText(/^BACKED UP/, { timeout: 30000 });
      // A second device adds a proof to the same opaque save. No feature switch is enabled.
      await game.eval(async ({ kind, uid }) => {
        await window.firebase.firestore().doc("saves/" + uid).update({
          [kind + "Guard"]: 1, [kind + "WriterRev"]: 2, rev: 2,
          at: window.firebase.firestore.FieldValue.serverTimestamp(),
        });
        await clReadAccount();
      }, { kind, uid });
      expect(await game.eval(() => __T.CL.meta.rev)).toBe(2);
      const denied = page.waitForResponse(r => r.status() === 403 &&
        r.url().startsWith("http://" + host + "/") && r.url().includes("documents:commit"), { timeout: 15000 });
      game.allowErrors.push(/^console error: Failed to load resource: the server responded with a status of 403 \(Forbidden\)$/);
      await Promise.all([denied, game.eval(async () => { __T.save.cr += 100; __T.persist(); await clSync(); })]);
      await expect(page.locator("#gCloud")).toHaveText(/^NOT BACKED UP/);
      await expect(page.locator("#clStat")).toHaveText(/\S/);
      expect(await game.eval(async uid => {
        const doc = await __T.CL.ad.get(uid);
        return [doc.rev, JSON.parse(doc.save).cr, __T.save.cr];
      }, uid)).toEqual([2, 345678, 345778]);
    });
  }
}
