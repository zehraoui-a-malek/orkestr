import test from "node:test";
import assert from "node:assert/strict";

import {
  currentMonth,
  draftRating,
  leaderboard,
  monthOf,
  recordDeliveryRating,
  rewardProgress,
  summarizeDriverMonth,
} from "../src/services/rewardsService.js";
import { DEFAULT_REWARD_RULES } from "../src/lib/rewards.js";

const ORDER = {
  id: "ord-1",
  reference: "CMD-001",
  assignedDriverId: "drv-1",
  assignedDate: "2026-12-03",
  deadlineDate: "2026-12-03",
  deliveredAt: "2026-12-03T15:00:00.000Z",
  status: "delivered",
};

test("a clean on-time delivery earns five stars", () => {
  const rating = draftRating(ORDER, { alerts: [], inspectionPassed: true });
  assert.equal(rating.starsEarned, 5);
  assert.equal(rating.late, false);
  assert.deepEqual(rating.reasons.map((r) => r.delta), [0, 0]);
});

test("a late delivery loses two stars", () => {
  const rating = draftRating(
    { ...ORDER, deadlineDate: "2026-12-01" },
    { alerts: [], inspectionPassed: true }
  );
  assert.equal(rating.late, true);
  assert.equal(rating.starsEarned, 3);
});

test("each distinct violation costs one star, on the delivery day only", () => {
  const sameDay = draftRating(ORDER, {
    alerts: [
      { driverId: "drv-1", rule: "speeding", title: "Speed limit exceeded", date: "2026-12-03" },
      // Duplicate rule on the same day must not deduct twice.
      { driverId: "drv-1", rule: "speeding", title: "Speed limit exceeded", date: "2026-12-03" },
      { driverId: "drv-1", rule: "off_route", title: "Approved-route deviation", date: "2026-12-03" },
      // Another driver's alert must be ignored.
      { driverId: "drv-2", rule: "night_driving", title: "Night driving", date: "2026-12-03" },
      // A different day must be ignored.
      { driverId: "drv-1", rule: "night_driving", title: "Night driving", date: "2026-11-30" },
    ],
    inspectionPassed: true,
  });
  assert.equal(sameDay.starsEarned, 3);
  assert.deepEqual(sameDay.violations.sort(), ["off_route", "speeding"]);
});

test("a failed inspection costs two stars", () => {
  const rating = draftRating(ORDER, { alerts: [], inspectionPassed: false });
  assert.equal(rating.starsEarned, 3);
});

test("stars never go below zero", () => {
  const rating = draftRating(
    { ...ORDER, deadlineDate: "2026-12-01" },
    {
      alerts: [
        { driverId: "drv-1", rule: "a", title: "A", date: "2026-12-03" },
        { driverId: "drv-1", rule: "b", title: "B", date: "2026-12-03" },
        { driverId: "drv-1", rule: "c", title: "C", date: "2026-12-03" },
      ],
      inspectionPassed: false,
    }
  );
  assert.equal(rating.starsEarned, 0);
});

test("an order without a driver gets no rating", () => {
  assert.equal(draftRating({ ...ORDER, assignedDriverId: null }), null);
});

test("recordDeliveryRating is idempotent", () => {
  const data = { deliveryRatings: [] };
  const first = recordDeliveryRating(data, ORDER, { inspectionPassed: true });
  const second = recordDeliveryRating(data, ORDER, { inspectionPassed: true });
  assert.equal(data.deliveryRatings.length, 1);
  assert.equal(first.id, second.id);
});

test("monthOf survives missing or malformed timestamps", () => {
  assert.equal(monthOf("2026-12-03T10:00:00Z"), "2026-12");
  assert.equal(monthOf(null), null);
  assert.equal(monthOf("nope"), null);
});

test("monthly summary aggregates stars and picks the reached tier", () => {
  const data = {
    rewardRules: DEFAULT_REWARD_RULES,
    deliveryRatings: [
      { driverId: "drv-1", month: "2026-12", starsEarned: 5, violations: [], deliveredAt: "2026-12-03T10:00:00Z" },
      { driverId: "drv-1", month: "2026-12", starsEarned: 3, violations: ["speeding"], deliveredAt: "2026-12-02T10:00:00Z" },
      { driverId: "drv-1", month: "2026-11", starsEarned: 5, violations: [], deliveredAt: "2026-11-30T10:00:00Z" },
    ],
  };

  const summary = summarizeDriverMonth(data, "drv-1", "2026-12");
  assert.equal(summary.totalStars, 8);
  assert.equal(summary.deliveries, 2);
  assert.equal(summary.averageStars, 4);
  assert.equal(summary.reached, null);
  assert.equal(summary.next.id, "rr-1");
  assert.ok(summary.progress > 0 && summary.progress < 1);
});

test("rewardProgress reports the highest reached tier and the next one", () => {
  const progress = rewardProgress(55, DEFAULT_REWARD_RULES);
  assert.equal(progress.reached.id, "rr-2");
  assert.equal(progress.next.id, "rr-3");
  assert.equal(progress.starsToNext, 65);
  assert.ok(progress.progress > 0 && progress.progress < 1);
});

test("the leaderboard sorts by stars and keeps every driver", () => {
  const data = {
    rewardRules: DEFAULT_REWARD_RULES,
    drivers: [
      { id: "drv-1", name: "Karim", providerId: "prv-1" },
      { id: "drv-2", name: "Sofiane", providerId: "prv-1" },
    ],
    providers: [{ id: "prv-1", name: "Bejaia Logistics" }],
    deliveryRatings: [
      { driverId: "drv-1", month: currentMonth(), starsEarned: 5, violations: [], deliveredAt: new Date().toISOString() },
      { driverId: "drv-2", month: currentMonth(), starsEarned: 3, violations: [], deliveredAt: new Date().toISOString() },
    ],
  };
  const board = leaderboard(data);
  assert.equal(board[0].driverId, "drv-1");
  assert.equal(board[0].providerName, "Bejaia Logistics");
  assert.equal(board.length, 2);
});
