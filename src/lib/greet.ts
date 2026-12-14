/** Greeting and long date in Sri Lanka time, shared by the three overviews. */
export function greeting(now = new Date()) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Colombo", hour: "numeric", hourCycle: "h23" }).format(now));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export const longDate = (now = new Date()) =>
  now.toLocaleDateString("en-GB", { timeZone: "Asia/Colombo", weekday: "long", day: "numeric", month: "long", year: "numeric" });

export const weekday = (now = new Date()) => now.toLocaleDateString("en-GB", { timeZone: "Asia/Colombo", weekday: "long" });
export const dayMonthYear = (now = new Date()) => now.toLocaleDateString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "long", year: "numeric" });
