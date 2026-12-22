import test from "node:test";
import assert from "node:assert/strict";
import {
  CLEANUP_ANCHOR_JDN,
  CLEANUP_INTERVAL_DAYS,
  getOffsetTehranJalali,
  isScheduledCleanupDay,
  parseJalaliDate,
  pruneFinishedMakeups
} from "../worker/src/jalali.ts";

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

test("cron 30 20 * * * UTC maps to 00:00 Asia/Tehran and triggers strictly once every 3 solar days", () => {
  assert.equal(CLEANUP_INTERVAL_DAYS, 3);

  // Anchor UTC timestamp: 2026-12-23 20:30:00 UTC === 2026-12-24 00:00:00 Asia/Tehran (1405/10/03)
  const startUtcMs = Date.UTC(2026, 11, 23, 20, 30, 0);
  const startTehran = getOffsetTehranJalali(0, startUtcMs);
  assert.equal(startTehran.normalized, "1405/10/03");
  assert.equal(startTehran.jdn, CLEANUP_ANCHOR_JDN);

  // Check across 35 consecutive days (spanning Bahman/Esfand month boundaries as well):
  const dueIndices = [];
  for (let dayOffset = 0; dayOffset < 35; dayOffset += 1) {
    const tickMs = startUtcMs + dayOffset * 24 * 60 * 60 * 1000;
    const tehran = getOffsetTehranJalali(0, tickMs);
    if (isScheduledCleanupDay(tehran.jdn)) {
      dueIndices.push(dayOffset);
    }
  }

  assert.deepEqual(dueIndices, [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33]);
});
