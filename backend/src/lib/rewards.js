/**
 * Reward-tier defaults.
 *
 * Kept in `lib/` so both the seed and the pure rewards service can import it
 * without a circular dependency. Admins edit these at runtime; the seed copies
 * them into the JSON store.
 */
export const DEFAULT_REWARD_RULES = [
  {
    id: "rr-1",
    starsRequired: 30,
    rewardType: "other",
    rewardValue: 0,
    label: "Priority parking spot for the month",
  },
  {
    id: "rr-2",
    starsRequired: 50,
    rewardType: "money",
    rewardValue: 5000,
    label: "5 000 DA monthly bonus",
  },
  {
    id: "rr-3",
    starsRequired: 120,
    rewardType: "money",
    rewardValue: 15000,
    label: "15 000 DA quarterly bonus",
  },
];
