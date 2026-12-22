import test from "node:test";
import assert from "node:assert/strict";
import { getOffsetTehranJalali, parseJalaliDate, pruneFinishedMakeups } from "../worker/src/jalali.ts";

test("pruneFinishedMakeups removes only classes strictly before todayJdn (ticked as done)", () => {
  const today = parseJalaliDate("1405/09/25");
  assert.ok(today);

  const items = [
    { id: "m1", date: "1405/09/23", title: "old 1" },
    { id: "m2", date: "1405/09/24", title: "old 2" },
    { id: "m3", date: "1405/09/25", title: "today" },
    { id: "m4", date: "1405/09/28", title: "future" }
  ];

  const { kept, removed } = pruneFinishedMakeups(items, today.jdn);
  assert.deepEqual(removed.map((x) => x.id), ["m1", "m2"]);
  assert.deepEqual(kept.map((x) => x.id), ["m3", "m4"]);
});

test("cron 30 20 * * 5 UTC maps to Saturday 00:00 Asia/Tehran and picks Saturday as today", () => {
  // Friday 2026-12-25 20:30:00 UTC === Saturday 2026-12-26 00:00:00 Asia/Tehran (1405/10/05)
  const friday2030UtcMs = Date.UTC(2026, 11, 25, 20, 30, 0);
  const tehran = getOffsetTehranJalali(0, friday2030UtcMs);
  assert.equal(tehran.weekday, "شنبه");
  assert.equal(tehran.normalized, "1405/10/05");
});
