"use strict";

// Run with database.rules.json loaded in the Firebase Realtime Database emulator.

const test = require("node:test");
const assert = require("node:assert/strict");
const { initializeApp, deleteApp } = require("firebase/app");
const { getDatabase, connectDatabaseEmulator, ref, set, get, remove } = require("firebase/database");

const projectId = "demo-port-meridien-rules";
const host = /^127\.0\.0\.1:(\d+)$/.exec(process.env.FIREBASE_DATABASE_EMULATOR_HOST || "");
if (!host) throw new Error("Run these rules tests against a local Realtime Database emulator.");

const uid = "room-rules-test";
const app = initializeApp({ projectId, databaseURL: "https://" + projectId + "-default-rtdb.firebaseio.com" });
const database = getDatabase(app);
connectDatabaseEmulator(database, "127.0.0.1", Number(host[1]), { mockUserToken: { sub: uid } });

const slot = ref(database, "rooms/K7PM/players/0");
const roomRecord = { uid, n: "Player", o: "palms", m: 3, x: 0, y: 0, z: 0, h: 0, v: 0 };
test.after(() => deleteApp(app));

test("an authenticated player can create, update, and release their slot", { timeout: 20_000 }, async () => {
  await assert.rejects(get(ref(database)), /permission[_ ]denied/i);
  const first = { ...roomRecord, t: Date.now() };
  await set(slot, first);
  assert.deepEqual((await get(slot)).val(), first);

  // A twelve-unit Unicode nickname and a device clock a minute ahead of the server.
  const next = {
    ...roomRecord, n: "Inês O'Neil_", o: "stripe", t: Date.now() + 60_000, m: 0,
    c: "golf", p: 0, q: [0, 0, 0, 1],
  };
  assert.equal(next.n.length, 12);
  await set(slot, next);
  assert.deepEqual((await get(slot)).val(), next);

  const supplementaryName = { ...first, n: "\u{10400} Name" };
  await set(slot, supplementaryName);
  assert.deepEqual((await get(slot)).val(), supplementaryName);

  await remove(slot);
  assert.equal((await get(slot)).exists(), false);
});
