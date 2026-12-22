import { getSiteData, updateSiteData } from "./github";
import { getOffsetTehranJalali, isScheduledCleanupDay, pruneFinishedMakeups } from "./jalali";

export interface CleanupResult {
  removedCount: number;
  remainingCount: number;
  todayNormalized: string;
}

/**
 * Removes finished makeup classes (`date < today` in Asia/Tehran) from
 * `data/site-data.json`, which simultaneously clears them from the GitHub file,
 * Telegram bot panel, and GitHub Pages site UI.
 */
export async function cleanupFinishedMakeups(
  env: Env,
  referenceNowMs = Date.now()
): Promise<CleanupResult> {
  const today = getOffsetTehranJalali(0, referenceNowMs);
  const { data } = await getSiteData(env);
  const preCheck = pruneFinishedMakeups(data.makeups, today.jdn);

  if (preCheck.removed.length === 0) {
    console.log(
      JSON.stringify({
        message: "Cleanup skipped; no finished makeup classes found",
        today: today.normalized,
        remainingCount: data.makeups.length
      })
    );
    return {
      removedCount: 0,
      remainingCount: data.makeups.length,
      todayNormalized: today.normalized
    };
  }

  let removedIds: string[] = [];
  let remainingCount = 0;

  await updateSiteData(
    env,
    (siteData) => {
      const result = pruneFinishedMakeups(siteData.makeups, today.jdn);
      removedIds = result.removed.map((m) => m.id);
      remainingCount = result.kept.length;
      siteData.makeups = result.kept;
    },
    `bot: 3-day cleanup ${preCheck.removed.length} finished makeup classes (${today.normalized})`
  );

  console.log(
    JSON.stringify({
      message: "Cleaned up finished makeup classes",
      today: today.normalized,
      removedCount: removedIds.length,
      remainingCount,
      removedIds
    })
  );

  return {
    removedCount: removedIds.length,
    remainingCount,
    todayNormalized: today.normalized
  };
}

/**
 * Executes automatic cleanup only when today falls on the 3-day schedule.
 */
export async function runScheduledCleanupIfDue(
  env: Env,
  referenceNowMs = Date.now()
): Promise<CleanupResult | { skipped: true; todayNormalized: string }> {
  const today = getOffsetTehranJalali(0, referenceNowMs);
  if (!isScheduledCleanupDay(today.jdn)) {
    console.log(
      JSON.stringify({
        message: "Scheduled cleanup skipped; not a 3-day cleanup day",
        today: today.normalized
      })
    );
    return { skipped: true, todayNormalized: today.normalized };
  }

  return cleanupFinishedMakeups(env, referenceNowMs);
}
