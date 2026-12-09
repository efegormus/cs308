// The reviews section of the product page (SCRUM-185). Pure helpers, so Node can test them.

export const COMMENT_MAX = 2000;
export const RATING_WORDS = Object.freeze(["Poor", "Fair", "Good", "Very good", "Excellent"]);

/** The word for a 1–5 rating, or "" when there is none. */
export function ratingWord(value) {
  return Number.isInteger(value) && value >= 1 && value <= 5 ? RATING_WORDS[value - 1] : "";
}

/** How much of the five stars is gold for an average, in percent (0–100, one decimal). */
export function starFillPercent(average) {
  if (!Number.isFinite(average)) return 0;
  return Math.round(Math.min(Math.max(average, 0), 5) * 200) / 10;
}

/**
 * The distribution bars, 5 stars first: { star, count, percent }. percent is the share of all ratings, rounded to a
 * whole number; with no ratings every bar is 0.
 */
export function ratingBars(distribution, total) {
  return [5, 4, 3, 2, 1].map(star => {
    const value = distribution?.[String(star)];
    const count = Number.isSafeInteger(value) && value >= 0 ? value : 0;
    return { star, count, percent: total > 0 ? Math.round((count / total) * 100) : 0 };
  });
}

/** "Based on 1 rating" / "Based on 12 ratings". */
export function basedOnText(count) {
  return `Based on ${count} ${count === 1 ? "rating" : "ratings"}`;
}

/** Up to two initials for the avatar: first letters of the first and last word ("Ayşe Kaya" → "AK"), "?" for none. */
export function initials(name) {
  const words = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = Array.from(words[0])[0];
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : "";
  return (first + last).toLocaleUpperCase("tr-TR");
}

/** The counter under the comment box, for example "12 / 2000". */
export function characterCount(text, max = COMMENT_MAX) {
  return `${String(text ?? "").length} / ${max}`;
}

/** The date of a review card, for example "7 Dec 2026"; "" for an unreadable date. */
export function reviewDate(iso) {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(time);
}
