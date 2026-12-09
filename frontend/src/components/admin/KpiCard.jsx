import { useEffect, useState } from "react";
import Card from "../ui/Card.jsx";
import { formatKpi, startCountUp } from "../../lib/count-up.js";
import { MOTION, reducedMotion } from "../../lib/motion.js";
import { changeNote, changeSpeech, changeText, changeTone, sparklinePath } from "../../lib/sales-overview.js";

// One KPI card (SCRUM-124). Card `index` rises in index × kpiStagger ms after the first, and its value counts from 0
// once the card starts to rise. Reduced motion shows the final value at once. Screen readers get the final value only:
// the counting number is aria-hidden. A value of null (not loaded yet, or its request failed) shows "—".
//
// The sales Overview (SCRUM-172) adds: an icon in a tinted box (`icon`, colored by `color`, a token name), a badge
// with the change against the previous period (`change`, with `higherIsBad` for refunds and `days` for its wording),
// a sparkline of the daily values (`trend`, only where the data is daily) and `hero` for the corner glow.
export default function KpiCard({ label, value, kind = "count", hint, index = 0, icon, color = "accent", change, higherIsBad, days, trend, hero }) {
  const [shown, setShown] = useState(() => reducedMotion() || value === null ? value : 0);
  useEffect(() => {
    if (value === null) { setShown(null); return undefined; }
    const reduced = reducedMotion();
    let cancel = () => {};
    const timer = setTimeout(() => { cancel = startCountUp(value, setShown, { reduced }); },
      reduced ? 0 : index * MOTION.kpiStagger);
    return () => { clearTimeout(timer); cancel(); };
  }, [value, index]);

  const text = number => number === null ? "—" : formatKpi(number, kind);
  const rich = Boolean(icon);
  const classes = ["admin-kpi", rich ? "admin-kpi--rich" : null, hero ? "admin-kpi--hero" : null].filter(Boolean).join(" ");
  const tone = changeTone(change, { higherIsBad });
  const path = trend?.length ? sparklinePath(trend) : "";

  return <Card as="article" className={classes} style={{ "--i": index, "--kpi-c": `var(--${color})` }}>
    {rich
      ? <div className="admin-kpi-top"><span className="admin-icon-box">{icon}</span><h3 className="admin-kpi-label">{label}</h3></div>
      : <h3 className="admin-kpi-label">{label}</h3>}
    <p className="admin-kpi-value">
      <span aria-hidden="true">{text(shown)}</span>
      <span className="admin-sr">{text(value)}</span>
    </p>
    {rich && (change || path) && <div className="admin-kpi-foot">
      {change ? <p className={`admin-kpi-change admin-kpi-change--${tone}`}>
        <span aria-hidden="true">{changeText(change)} {changeNote(change, days) && <small>{changeNote(change, days)}</small>}</span>
        <span className="admin-sr">{changeSpeech(change, days)}</span>
      </p> : <span />}
      {path && <svg className="admin-kpi-spark" viewBox="0 0 96 30" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>}
    </div>}
    {hint && <p className="admin-kpi-hint">{hint}</p>}
  </Card>;
}
