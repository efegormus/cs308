// Formats of the sales manager panel (SCRUM-172). Pure, so Node can test it. Text is English; money is tr-TR
// ("₺1.474.000"); dates are short English ("28 Nov 2026", "Nov 27") with no seconds ("19:51"). Month and weekday names
// come from fixed lists, not Intl, so they never change with the browser's ICU data (en-GB writes "Sept" in some).
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const wholeLira = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 0, minimumFractionDigits: 0 });

/** An amount in whole Turkish lira: "₺1.474.000" (KPIs, chart, summaries). Tables keep formatPrice with kuruş. */
export function formatMoney(value) {
  return wholeLira.format(Math.round(value));
}

const trimmed = (value, digits) => value.toFixed(digits).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");

/** A chart axis value: "₺1.5M", "₺1.25M", "₺500K", "₺2.5K", "₺750", "₺0"; negatives get a minus sign. */
export function formatAxis(value) {
  const size = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (size >= 1e6) return `${sign}₺${trimmed(size / 1e6, size >= 1e7 ? 0 : 2)}M`;
  if (size >= 1e3) return `${sign}₺${trimmed(size / 1e3, size >= 1e4 ? 0 : 1)}K`;
  return size === 0 ? "₺0" : `${sign}₺${Math.round(size)}`;
}

/** A discount rate (0.1, 0.125) as "10%", "12.5%". The percent sign comes last, everywhere in the panel. */
export function formatRate(rate) {
  return `${Math.round(rate * 10000) / 100}%`;
}

/** The calendar parts of an instant in a time zone (undefined: the browser's own). */
export function dateParts(value, timeZone) {
  const date = value instanceof Date ? value : new Date(value);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short"
  }).formatToParts(date).map(part => [part.type, part.value]));
  return {
    year: Number(parts.year), month: Number(parts.month), day: Number(parts.day),
    hour: Number(parts.hour) % 24, minute: Number(parts.minute), weekday: WEEKDAYS.indexOf(parts.weekday)
  };
}

const pad = number => String(number).padStart(2, "0");

/** "2026-11-28": the day an instant falls on in a time zone, as a sortable key. */
export const dayKey = (value, timeZone) => {
  const { year, month, day } = dateParts(value, timeZone);
  return `${year}-${pad(month)}-${pad(day)}`;
};
/** "28 Nov 2026" */
export const formatDay = (value, timeZone) => {
  const { year, month, day } = dateParts(value, timeZone);
  return `${day} ${MONTHS[month - 1]} ${year}`;
};
/** "Nov 27" */
export const formatShortDay = (value, timeZone) => {
  const { month, day } = dateParts(value, timeZone);
  return `${MONTHS[month - 1]} ${day}`;
};
/** "Fri, Nov 27" */
export const formatWeekdayDay = (value, timeZone) => {
  const { month, day, weekday } = dateParts(value, timeZone);
  return `${WEEKDAYS[weekday]}, ${MONTHS[month - 1]} ${day}`;
};
/** "19:51" (24-hour, no seconds) */
export const formatTime = (value, timeZone) => {
  const { hour, minute } = dateParts(value, timeZone);
  return `${pad(hour)}:${pad(minute)}`;
};

/** A UTC report day ("2026-11-27") as an instant, for the formats above with timeZone "UTC". */
export const utcDay = isoDay => new Date(`${isoDay}T00:00:00Z`);

/** "1 product", "6 products", "0 invoices". */
export function plural(count, word, many = `${word}s`) {
  return `${count} ${count === 1 ? word : many}`;
}
