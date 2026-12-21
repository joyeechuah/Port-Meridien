"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const PROJECT_ID = "demo-port-meridien-rules";
const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST;

if (!EMULATOR_HOST || !/^(127\.0\.0\.1|localhost):\d+$/.test(EMULATOR_HOST)) {
  throw new Error(
    `Refusing to run Firestore rules tests without a local FIRESTORE_EMULATOR_HOST (got ${JSON.stringify(EMULATOR_HOST)}). ` +
      "Run via local Firebase Firestore emulator only."
  );
}

const BASE = `http://${EMULATOR_HOST}`;
const DOC_BASE = `${BASE}/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const COMMIT_URL = `${DOC_BASE}:commit`;

function makeMockJwt(uid, provider = "google.com") {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      iss: `https://securetoken.google.com/${PROJECT_ID}`,
      aud: PROJECT_ID,
      auth_time: now,
      user_id: uid,
      sub: uid,
      iat: now,
      exp: now + 3600,
      firebase: { identities: {}, sign_in_provider: provider },
    })
  ).toString("base64url");
  return `${header}.${payload}.`;
}

function authHeader(who) {
  if (!who) return {};
  if (who === "owner") return { Authorization: "Bearer owner" };
  return { Authorization: `Bearer ${makeMockJwt(who.uid, who.provider)}` };
}

async function loadRules() {
  const source = fs.readFileSync(path.join(ROOT, "firestore.rules"), "utf8");
  const res = await fetch(`${BASE}/emulator/v1/projects/${PROJECT_ID}:securityRules`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content: source }] } }),
  });
  const text = await res.text();
  assert.equal(res.status, 200, `Failed to load firestore.rules into emulator: ${res.status} ${text}`);
}

async function clearFirestore() {
  const res = await fetch(`${BASE}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, {
    method: "DELETE",
  });
  assert.equal(res.status, 200, `Failed to clear emulator database: ${res.status}`);
}

function toValue(v) {
  if (v === null) return { nullValue: null };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (v && v._ts) return { timestampValue: v._ts };
  if (v && typeof v === "object") {
    const fields = {};
    for (const [k, val] of Object.entries(v)) fields[k] = toValue(val);
    return { mapValue: { fields } };
  }
  throw new Error(`Unsupported Firestore value: ${typeof v}`);
}

function makeDocFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) fields[k] = toValue(v);
  return fields;
}

async function getDoc(docPath, who) {
  return fetch(`${DOC_BASE}/${docPath}`, { headers: authHeader(who) });
}

async function deleteDoc(docPath, who) {
  return fetch(`${DOC_BASE}/${docPath}`, { method: "DELETE", headers: authHeader(who) });
}

async function writeDoc(docPath, data, who, { serverAt = true, partial = false } = {}) {
  const name = `projects/${PROJECT_ID}/databases/(default)/documents/${docPath}`;
  const write = {
    update: { name, fields: makeDocFields(data) },
  };
  if (partial) write.updateMask = { fieldPaths: Object.keys(data) };
  if (serverAt) {
    write.updateTransforms = [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }];
  }
  return fetch(COMMIT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeader(who) },
    body: JSON.stringify({ writes: [write] }),
  });
}

function validPayload(rev, overrides = {}) {
  return {
    save: JSON.stringify({ v: 3, cr: 120000, owned: ["golf"], xp: 0 }),
    v: 3,
    summary: { cr: 120000, cars: 1, lvl: 1, found: 0, cups: 0, mods: 0 },
    rev,
    ...overrides,
  };
}

const u1 = { uid: "u1", provider: "google.com" };
const u2 = { uid: "u2", provider: "google.com" };
const u1Anon = { uid: "u1", provider: "anonymous" };

test.before(async () => {
  await loadRules();
});

test.beforeEach(async () => {
  await clearFirestore();
});

test("owner can create, read, update with sequential rev, and delete their own backup", async () => {
  assert.equal((await writeDoc("saves/u1", validPayload(1), u1)).status, 200);
  const read1 = await getDoc("saves/u1", u1);
  assert.equal(read1.status, 200);
  const body1 = await read1.json();
  assert.equal(body1.fields.rev.integerValue, "1");

  assert.equal((await writeDoc("saves/u1", validPayload(2, { summary: { cr: 150000.5, cars: 2, lvl: 3, found: 4, cups: 1, mods: 1 } }), u1)).status, 200);
  assert.equal((await deleteDoc("saves/u1", u1)).status, 200);
  assert.equal((await getDoc("saves/u1", u1)).status, 404);
});

test("cross-account, signed-out, and anonymous clients are denied read, write, and delete", async () => {
  assert.equal((await writeDoc("saves/u1", validPayload(1), "owner")).status, 200);

  for (const actor of [null, u2, u1Anon]) {
    assert.equal((await getDoc("saves/u1", actor)).status, 403, `read must be denied for ${JSON.stringify(actor)}`);
    assert.equal((await writeDoc("saves/u1", validPayload(2), actor)).status, 403, `update must be denied for ${JSON.stringify(actor)}`);
    assert.equal((await deleteDoc("saves/u1", actor)).status, 403, `delete must be denied for ${JSON.stringify(actor)}`);
  }
  assert.equal((await writeDoc("saves/u2", validPayload(1), null)).status, 403);
  assert.equal((await writeDoc("saves/u1", validPayload(1), u1Anon)).status, 403);
  assert.equal((await writeDoc("other/doc", validPayload(1), u1)).status, 403);
});

test("revision handling and schema validation reject stale rev, skipped rev, forged timestamp, empty save, and invalid summary", async () => {
  // Create must start at rev 1
  assert.equal((await writeDoc("saves/u1", validPayload(2), u1)).status, 403);
  // Empty save rejected
  assert.equal((await writeDoc("saves/u1", validPayload(1, { save: "" }), u1)).status, 403);
  // Forged client timestamp rejected
  assert.equal((await writeDoc("saves/u1", validPayload(1, { at: { _ts: "2026-01-01T00:00:00.000Z" } }), u1, { serverAt: false })).status, 403);
  // Invalid v rejected
  assert.equal((await writeDoc("saves/u1", validPayload(1, { v: 11 }), u1)).status, 403);
  assert.equal((await writeDoc("saves/u1", validPayload(1, { v: 0 }), u1)).status, 403);
  // Extra top-level field rejected
  assert.equal((await writeDoc("saves/u1", validPayload(1, { extra: true }), u1)).status, 403);
  // Extra or mistyped summary fields rejected
  assert.equal((await writeDoc("saves/u1", validPayload(1, { summary: { cr: 1, cars: 1, lvl: 1, found: 0, cups: 0, mods: 0, hack: 1 } }), u1)).status, 403);
  assert.equal((await writeDoc("saves/u1", validPayload(1, { summary: { cr: "100", cars: 1, lvl: 1, found: 0, cups: 0, mods: 0 } }), u1)).status, 403);
  assert.equal((await writeDoc("saves/u1", validPayload(1, { summary: { cr: 100, cars: 1.5, lvl: 1, found: 0, cups: 0, mods: 0 } }), u1)).status, 403);

  // Valid create at rev 1
  assert.equal((await writeDoc("saves/u1", validPayload(1), u1)).status, 200);
  // Stale rev 1 and skipped rev 3 rejected
  assert.equal((await writeDoc("saves/u1", validPayload(1), u1)).status, 403);
  assert.equal((await writeDoc("saves/u1", validPayload(3), u1)).status, 403);
  // Sequential rev 2 accepted
  assert.equal((await writeDoc("saves/u1", validPayload(2), u1)).status, 200);
});

test("existing pre-wave2 backups remain readable, updatable, and deletable by their owner only", async () => {
  // Seed an existing v2 backup (with legacy summary fields / arbitrary prior payload) bypassing rules
  assert.equal(
    (
      await writeDoc(
        "saves/u1",
        {
          save: JSON.stringify({ v: 2, cr: 60000, owned: ["golf"] }),
          v: 2,
          summary: { cr: 60000, cars: 1, lvl: 1, found: 0, cups: 0, mods: 0 },
          rev: 4,
          at: { _ts: "2026-11-01T00:00:00.000Z" },
        },
        "owner",
        { serverAt: false }
      )
    ).status,
    200
  );

  // Owner can read the existing backup
  const res = await getDoc("saves/u1", u1);
  assert.equal(res.status, 200);
  // Cross-account and signed-out cannot read or delete it
  assert.equal((await getDoc("saves/u1", u2)).status, 403);
  assert.equal((await getDoc("saves/u1", null)).status, 403);
  assert.equal((await deleteDoc("saves/u1", u2)).status, 403);
  // Owner can update existing backup at rev 5 (next revision)
  assert.equal((await writeDoc("saves/u1", validPayload(5), u1)).status, 200);
  // Owner can delete existing backup
  assert.equal((await deleteDoc("saves/u1", u1)).status, 200);
});

test("opaque char2 round-trips only inside the owner save string at sequential revisions", async () => {
  const char2 = {
    v: 7,
    shirt: "future-palette",
    outfit: { hair: "future-style" },
    extension: { label: "coast 🌊" },
  };
  const save = JSON.stringify({ v: 3, cr: 120000, owned: ["golf"], xp: 0, char2 });
  const payload = validPayload(1, { save });
  assert.equal((await writeDoc("saves/u1", { ...payload, char2 }, u1)).status, 403);
  assert.equal((await writeDoc("saves/u1", { ...payload, summary: { ...payload.summary, char2 } }, u1)).status, 403);
  assert.equal((await writeDoc("saves/u1", payload, u1)).status, 200);
  assert.equal((await writeDoc("saves/u1", payload, u1)).status, 403);
  assert.equal((await writeDoc("saves/u1", { ...payload, rev: 2 }, u2)).status, 403);
  assert.equal((await getDoc("saves/u1", u2)).status, 403);
  assert.equal((await writeDoc("saves/u1", { ...payload, rev: 2 }, u1)).status, 200);
  const backup = await getDoc("saves/u1", u1);
  assert.equal(backup.status, 200);
  const { fields } = await backup.json();
  assert.equal(fields.rev.integerValue, "2");
  assert.equal(fields.save.stringValue, save);
});

test("protected saves resist old whole and partial writers and remain owner deletable", async () => {
  const key = "saves/u1";
  const legacy = validPayload(1);
  const appearance = { ...JSON.parse(legacy.save), outfit: "stripe", char2: { v: 7, label: "🌊" } };
  const save = JSON.stringify(appearance);
  const guarded = rev => validPayload(rev, { save, char2Guard: 1, char2WriterRev: rev });
  assert.equal((await writeDoc(key, legacy, u1)).status, 200);
  assert.equal((await writeDoc(key, guarded(2), u1)).status, 200);
  const secondDevice = { ...u1 };
  const before = (await (await getDoc(key, secondDevice)).json()).fields;
  const rev = Number(before.rev.integerValue) + 1;
  for (const old of [validPayload(rev), validPayload(rev, { save })]) {
    for (const partial of [false, true]) {
      assert.equal((await writeDoc(key, old, secondDevice, { partial })).status, 403);
      assert.deepEqual((await (await getDoc(key, u1)).json()).fields, before);
    }
  }
  for (const change of [{ char2Guard: 2 }, { char2WriterRev: 2 }, { char2WriterRev: "3" }]) {
    assert.equal((await writeDoc(key, { ...guarded(rev), ...change }, u1)).status, 403);
  }
  for (const actor of [u1Anon, u2, null]) {
    assert.equal((await writeDoc(key, guarded(rev), actor)).status, 403);
    assert.equal((await getDoc(key, actor)).status, 403);
    assert.equal((await deleteDoc(key, actor)).status, 403);
  }
  assert.equal((await writeDoc(key, guarded(rev), u1)).status, 200);
  assert.equal((await deleteDoc(key, u1)).status, 200);
});

test("protected creation requires both fields and the exclusive UTF-8 cap", async () => {
  const put = async extra => (await writeDoc("saves/u1", validPayload(1, extra), u1)).status;
  assert.equal(await put({ char2Guard: 1 }), 403);
  assert.equal(await put({ char2WriterRev: 1 }), 403);
  const proof = { char2Guard: 1, char2WriterRev: 1 };
  const save = "🌊".repeat(224999) + "abc";
  assert.equal(Buffer.byteLength(save), 899999);
  assert.equal(await put({ ...proof, save: save + "d" }), 403);
  assert.equal(await put({ ...proof, save }), 200);
});

test("the game transaction checks the observed timestamp even on delete and recreation at revision one", async () => {
  const firebase = require("firebase/compat/app");
  require("firebase/compat/firestore");
  const app = firebase.initializeApp({ projectId: PROJECT_ID }, "step2");
  const db = app.firestore();
  const [host, port] = EMULATOR_HOST.split(":");
  db.useEmulator(host, Number(port), { mockUserToken: { sub: "u1", firebase: { sign_in_provider: "google.com" } } });
  try {
    const js = fs.readFileSync(path.join(ROOT, "js/screens.js"), "utf8");
    const code = js.slice(js.indexOf("function clVersion("), js.indexOf("function clAdapter("));
    const { clVersion, clTransaction } = new Function("window", code + "\nreturn { clVersion, clTransaction };")({ firebase });
    const ref = db.doc("saves/u1");
    const data = validPayload(1, { save: JSON.stringify({ cr: 120000, owned: ["golf"], outfit: "stripe", char2: { v: 7 } }) });
    delete data.rev;
    const put = (version, current = true) => clTransaction(db, ref, data, version, true, () => current);
    assert.equal((await put(clVersion(null))).ok, true);
    const first = (await ref.get()).data();
    assert.equal(first.char2WriterRev, 1);
    assert.equal((await put(clVersion(null))).ok, false);
    await ref.delete();
    assert.equal((await put(clVersion(first))).doc, null);
    await put(clVersion(null));
    const conflict = await put(clVersion(first));
    assert.equal(conflict.ok, false);
    assert.equal(conflict.doc.rev, 1);
    assert.equal((await put(clVersion(conflict.doc), false)).ok, false);
    assert.equal((await put(clVersion(conflict.doc))).rev, 2);
    assert.equal((await ref.get()).data().char2WriterRev, 2);
  } finally {
    await db.terminate();
    await app.delete();
  }
});

test("Life 2 requires a fresh writer proof independently of appearance", async () => {
  const put = async (rev, proof) => (await writeDoc("saves/u1", validPayload(rev, proof), u1)).status;
  const proof = rev => ({ life2Guard: 1, life2WriterRev: rev });
  assert.equal(await put(1, { life2Guard: 1 }), 403);
  assert.equal(await put(1, { life2WriterRev: 1 }), 403);
  assert.equal(await put(1, proof(1)), 200);
  assert.equal(await put(2, {}), 403);
  assert.equal(await put(2, proof(1)), 403);
  assert.equal(await put(2, { ...proof(2), char2Guard: 1, char2WriterRev: 2 }), 200);
  assert.equal(await put(3, proof(3)), 403);
  assert.equal(await put(3, { char2Guard: 1, char2WriterRev: 3 }), 403);
});

for (const guard of ["char2", "life2", "both"]) {
  test(`mixed devices: ${guard} survives a cached writer and the current proofs still advance`, async () => {
    const key = "saves/u1", second = { ...u1 };
    const guarded = rev => validPayload(rev, {
      ...(guard === "life2" ? {} : { char2Guard: 1, char2WriterRev: rev }),
      ...(guard === "char2" ? {} : { life2Guard: 1, life2WriterRev: rev }),
    });
    // Both devices used the same unguarded document before the upgrade.
    assert.equal((await getDoc(key, u1)).status, 404);
    assert.equal((await writeDoc(key, validPayload(1), u1)).status, 200);
    assert.equal((await writeDoc(key, validPayload(2), second)).status, 200);
    assert.equal((await writeDoc(key, guarded(3), u1)).status, 200);
    const read = async () => {
      const res = await getDoc(key, second);
      assert.equal(res.status, 200);
      return (await res.json()).fields;
    };
    const protectedDoc = await read();
    assert.equal(protectedDoc.rev.integerValue, "3");
    for (const partial of [false, true]) {
      // Even knowing the next revision, an old client cannot drop or just echo the proof.
      const attempts = [validPayload(4), { ...guarded(3), rev: 4 }];
      if (guard === "both") attempts.push(
        validPayload(4, { char2Guard: 1, char2WriterRev: 4 }),
        validPayload(4, { life2Guard: 1, life2WriterRev: 4 })
      );
      for (const payload of attempts) {
        assert.equal((await writeDoc(key, { ...payload, save: "replacement" }, second, { partial })).status, 403);
        assert.deepEqual(await read(), protectedDoc);
      }
    }
    assert.equal((await writeDoc(key, guarded(4), u1)).status, 200);
    assert.equal((await read()).rev.integerValue, "4");
  });
}
