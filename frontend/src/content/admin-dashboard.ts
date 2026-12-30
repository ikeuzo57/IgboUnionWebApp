// Wording for the Executive Dashboard.
export const TITLE = "Executive Dashboard";
export const INTRO = "Overview of union activities and key metrics";
export const AS_OF_TODAY = "As of today. The date range does not change this.";
export const GROWTH_NOTE = "Members who had joined by each month's end. Members who have left are not taken away, because the date each one became inactive is not recorded.";
export const DUES_NOTE = "Collected is approved payments received in the range. Total Goal is everything charged in the range (registration, Superfund and dues). Payments toward earlier charges also count as collected, so Pending can read lower than what members still owe in all.";
export const SMALL_GROUP = "What was charged, what is pending and the percentage are not shown when fewer than 5 members were charged in the range: a total for one or two people would show what they owe. Choose a longer range to see them.";
export const BEST_NOTE = "General meetings in the range, by how many members were present. Money per event is not recorded.";
export const UNAVAILABLE = "The dashboard could not be loaded right now. Please try again in a moment.";
export const BAD_RANGE = "That date range could not be used, so this year is shown.";

export const ACTIVITY_TEXT = {
  dues_payment: (name: string | null) => `Dues payment received from ${name ?? "a member"}`,
  new_member: (name: string | null) => `New member registered: ${name ?? "a member"}`,
  attendance: (title: string | null) => `Attendance recorded for ${title ?? "a meeting"}`,
  event: (title: string | null) => `Event published: ${title ?? "an event"}`,
  album: (title: string | null) => `Album published: ${title ?? "an album"}`,
  sponsor: (title: string | null) => `Sponsor published: ${title ?? "a sponsor"}`,
} as const;
