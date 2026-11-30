// Cargo Van traffic-to-player handoff & multiplayer peer representation contract test.
// Adapted from Codex's independent review reproduction (cargo-van-contract-repro.spec.js),
// plus procedural-peer fallback verification when ?models=glb is not enabled.
const { test, expect } = require("./support/game");

test("taken Cargo Van keeps its driving profile and peer representation", async ({ game, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await game.open({ path: "/index.html?models=glb" });
  await game.driveOut();
  await game.park();
  await page.waitForFunction(() => __T.TRAFFIC.some((t) => t.c.glbKind === "van"));
  const result = await game.eval(() => {
    const T = __T;
    const now = () => ({ name: T.curCar().md, top: T.curCar().top, acc: T.curCar().acc, grip: T.curCar().grip });
    T.footExit();
    const t = T.TRAFFIC.find((t) => t.c.glbKind === "van");
    t.e = T.EDGES[0]; t.v = 0; t.wx = T.P.x + 4; t.wz = T.P.z; t.yaw = T.P.h;
    const originalPaint = t.c.bodyM.color.getHex();
    const taken = T.takeTraffic(t), id = T.curId, record = T.carById(id);
    const expected = { name: record.md, top: record.top, acc: record.acc, grip: record.grip };
    const driving = now();
    const localSkin = T.pc.glbShape, localPaint = T.pc.bodyM.color.getHex();
    const exit = T.footExit();
    T.FOOT.x = T.P.x; T.FOOT.z = T.P.z;
    const entry = T.footEnter();
    const reentryId = T.curId, afterReentry = now();
    const packet = T.netState();
    const peer = { key: "", model: null };
    T.netModel(peer, packet);
    const receivedSkin = peer.model?.car?.glbShape;
    const receivedGlbActive = peer.model?.car?.glbActive;
    const receivedId = peer.model?.car?.id;
    T.netDropModel(peer);
    T.streetReset();
    return {
      taken, id, expected, driving, exit, entry, reentryId, afterReentry, sent: packet.c,
      receivedSkin, receivedGlbActive, receivedId, localSkin, paintMatches: originalPaint === localPaint,
      cleaned: !T.STREET.has(id) && !T.carMeshes[id], savedAsOwned: T.save.owned.includes(id) || T.save.cur === id,
    };
  });
  expect(result).toMatchObject({
    taken: true, exit: true, entry: true, reentryId: result.id, sent: "van",
    localSkin: "van", receivedGlbActive: true, receivedId: "van", paintMatches: true, cleaned: true, savedAsOwned: false,
  });
  expect(result.driving).toEqual(result.expected);
  expect(result.afterReentry).toEqual(result.expected);
  expect(result.receivedSkin).toBe("van");
});

test("peer receiving a Cargo Van packet without ?models=glb uses the sedan procedural fallback instead of hatchback", async ({ game }) => {
  await game.open();
  await game.driveOut();
  const r = await game.eval(() => {
    const T = __T;
    const peer = { key: "", model: null };
    T.netModel(peer, { m: 0, c: "van", p: 0xedece6 });
    const out = {
      id: peer.model?.car?.id,
      shape: peer.model?.car?.shape,
      glbShape: peer.model?.car?.glbShape,
      glbActive: peer.model?.car?.glbActive,
    };
    T.netDropModel(peer);
    return out;
  });
  expect(r).toEqual({ id: "van", shape: "sedan", glbShape: "van", glbActive: false });
});

test("unknown and Object.prototype vehicle IDs safely fall back to the default car in carById() and netModel()", async ({ game }) => {
  await game.open();
  await game.driveOut();
  const r = await game.eval(() => {
    const T = __T;
    const badIds = [
      "constructor", "toString", "valueOf", "hasOwnProperty", "isPrototypeOf",
      "propertyIsEnumerable", "toLocaleString", "__proto__", "__defineGetter__",
      "__defineSetter__", "__lookupGetter__", "__lookupSetter__", "unknown-car-id", "",
    ];
    const fallbackId = T.CARS[0].id;
    const badLookup = [];
    const badPeer = [];
    for (const id of badIds) {
      const cd = T.carById(id);
      if (!cd || cd.id !== fallbackId || !cd.shape) badLookup.push({ id, got: typeof cd, shape: cd && cd.shape });
      const peer = { key: "", model: null };
      try {
        T.netModel(peer, { m: 0, c: id, p: 0x336699 });
        if (!peer.model || !peer.model.car || peer.model.car.id !== fallbackId || !peer.model.car.shape) {
          badPeer.push({ id, gotId: peer.model?.car?.id, shape: peer.model?.car?.shape });
        }
      } catch (e) {
        badPeer.push({ id, err: String(e) });
      } finally {
        T.netDropModel(peer);
      }
    }
    return { badLookup, badPeer };
  });
  expect(r.badLookup).toEqual([]);
  expect(r.badPeer).toEqual([]);
});
