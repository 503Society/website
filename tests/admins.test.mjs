import test from "node:test";
import assert from "node:assert/strict";
import {
  addAdminUser,
  getAdminList,
  getHeadAdminIds,
  isAdminUser,
  isHeadAdminUser,
  normalizeTelegramUserId,
  parseUserIdList,
  removeAdminUser
} from "../worker/src/admins.ts";

function createMemoryKv() {
  const store = new Map();
  return {
    async get(key, type) {
      if (!store.has(key)) return null;
      const raw = store.get(key);
      if (type === "json") {
        return JSON.parse(raw);
      }
      return raw;
    },
    async put(key, value) {
      store.set(key, String(value));
    }
  };
}

function makeEnv(overrides = {}) {
  return {
    ADMIN_USER_IDS: "9140854753,1365254153",
    HEAD_ADMIN_USER_IDS: "1365254153",
    BOT_STATE_KV: createMemoryKv(),
    ...overrides
  };
}

test("normalizeTelegramUserId and parseUserIdList handle whitespace, separators, and Persian digits", () => {
  assert.equal(normalizeTelegramUserId("۱۳۶۵۲۵۴۱۵۳"), "1365254153");
  assert.equal(normalizeTelegramUserId(9140854753), "9140854753");
  assert.equal(normalizeTelegramUserId("0"), null);
  assert.equal(normalizeTelegramUserId("-123"), null);
  assert.equal(normalizeTelegramUserId("abc123"), null);

  assert.deepEqual(
    parseUserIdList("9140854753, ۱۳۶۵۲۵۴۱۵۳; 9140854753 invalid"),
    ["9140854753", "1365254153"]
  );
});

test("initializes admin list from ADMIN_USER_IDS and HEAD_ADMIN_USER_IDS", async () => {
  const env = makeEnv();
  const list = await getAdminList(env);

  assert.deepEqual(list, ["1365254153", "9140854753"]);
  assert.deepEqual(getHeadAdminIds(env), ["1365254153"]);
  assert.equal(isHeadAdminUser(env, 1365254153), true);
  assert.equal(isHeadAdminUser(env, 9140854753), false);
  assert.equal(await isAdminUser(env, 9140854753), true);
  assert.equal(await isAdminUser(env, 1365254153), true);
  assert.equal(await isAdminUser(env, 777777), false);
});

test("head admin can add new admins (including Persian digits) and remove non-head admins", async () => {
  const env = makeEnv();

  const addRes = await addAdminUser(env, "۵۵۵۶۶۶۷۷۷");
  assert.equal(addRes.status, "added");
  assert.equal(addRes.id, "555666777");
  assert.equal(await isAdminUser(env, "555666777"), true);

  const dupRes = await addAdminUser(env, "555666777");
  assert.equal(dupRes.status, "exists");

  // Removing a seeded non-head admin works and persists across reads
  const remSeedRes = await removeAdminUser(env, "9140854753");
  assert.equal(remSeedRes.status, "removed");
  assert.equal(await isAdminUser(env, 9140854753), false);
  assert.deepEqual(await getAdminList(env), ["1365254153", "555666777"]);

  // Removing the added admin also works
  const remAddedRes = await removeAdminUser(env, 555666777);
  assert.equal(remAddedRes.status, "removed");
  assert.deepEqual(await getAdminList(env), ["1365254153"]);
});

test("head admin cannot be removed from panel", async () => {
  const env = makeEnv();
  const res = await removeAdminUser(env, "1365254153");
  assert.equal(res.status, "protected_head_admin");
  assert.equal(await isAdminUser(env, 1365254153), true);
});

test("changing ADMIN_USER_IDS secret refreshes KV seed automatically", async () => {
  const kv = createMemoryKv();
  const envV1 = makeEnv({
    BOT_STATE_KV: kv,
    ADMIN_USER_IDS: "7757463865,1365254153"
  });
  assert.deepEqual(await getAdminList(envV1), ["1365254153", "7757463865"]);

  const envV2 = makeEnv({
    BOT_STATE_KV: kv,
    ADMIN_USER_IDS: "9140854753,1365254153"
  });
  assert.deepEqual(await getAdminList(envV2), ["1365254153", "9140854753"]);
  assert.equal(await isAdminUser(envV2, 7757463865), false);
  assert.equal(await isAdminUser(envV2, 9140854753), true);
});
