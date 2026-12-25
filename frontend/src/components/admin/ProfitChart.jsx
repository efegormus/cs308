import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatAxis, formatMoney, formatWeekdayDay, utcDay } from "../../lib/admin-format.js";
import { MOTION, reducedMotion, startTween } from "../../lib/motion.js";
import {
  chartFrame, chartScales, chartSummary, dayLabels, hasTrend, labelHidden, labelledDays, MIN_TREND_DAYS, nearestDayIndex, pillTop, profitHighlights,
  salesDayCount, SERIES, stackedPaths, tooltipPosition
} from "../../lib/profit-report.js";
import { formatPrice } from "../../lib/product-display.js";
import { ErrorState } from "../RequestStates.js";
import Table from "../ui/Table.js";

const TICK_FACTORS = [1, 2, 2.5, 5, 10];
const ROWS = [
  { key: "revenue", label: "Revenue", swatch: "profit" },
  { key: "cost", label: "Cost", swatch: "cost" },
  { key: "profit", label: "Profit", swatch: "profit-band" }
];

// Measures the chart's own width, so the SVG is drawn in real pixels: text keeps its size and the hover box is
// placed exactly. Below 448px the chart switches to its compact frame (chartFrame).
function useWidth(ref) {
  const [width, setWidth] = useState(720);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const measure = () => { if (element.clientWidth > 0) setWidth(Math.round(element.clientWidth)); };
    measure();
    if (typeof ResizeObserver !== "function") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

// Net revenue per day as a stacked area chart (SCRUM-87, redrawn in SCRUM-172; data: docs/profit-report-api.md). The
// soft red band is cost, the green band on it is profit, and their top edge is net revenue. The Overview loads the
// report and passes it in. Hover, touch or the arrow keys pick a day: the crosshair, the two points and the numbers
// glide there in 260ms (at once with reduced motion). Every day is also in the table under the chart.
export default function ProfitChart({ report, loading, error, onRetry, period }) {
  const body = useRef(null);
  const tip = useRef(null);
  const svg = useRef(null);
  const width = useWidth(body);
  const frame = chartFrame(width);
  const ids = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [active, setActive] = useState(null);
  const [shown, setShown] = useState(null);
  const shownRef = useRef(null);
  const cancelTween = useRef(() => {});

  const series = report?.days ?? [];
  const dayLabel = dayLabels(series);
  const scales = useMemo(() => series.length ? chartScales(series, { ...frame, target: 6, factors: TICK_FACTORS }) : null,
    [report, frame.width, frame.compact]);
  const paths = useMemo(() => scales ? stackedPaths(series, scales) : null, [scales]);
  const highlights = useMemo(() => profitHighlights(series), [report]);
  // One or two days, or days with sales, draw one sharp spike, not a trend: say so and show the table instead (SCRUM-191).
  const salesDays = salesDayCount(series);
  const short = series.length > 0 && series.length < MIN_TREND_DAYS;
  const sparse = short || (salesDays > 0 && !hasTrend(series));
  const plotBottom = frame.height - frame.bottom;
  const pill = pillTop(plotBottom);

  // A new period clears the hover.
  useEffect(() => { setActive(null); }, [report]);

  // Glide to the chosen day; with reduced motion (or the first day picked) it jumps.
  useEffect(() => {
    cancelTween.current();
    if (active === null || !scales || !series[active]) {
      shownRef.current = null;
      setShown(null);
      return;
    }
    const day = series[active];
    const target = { x: scales.x(active), revenue: day.revenue, cost: day.cost, profit: day.profit };
    cancelTween.current = startTween(shownRef.current, target, values => { shownRef.current = values; setShown(values); },
      { duration: MOTION.chartHover, reduced: reducedMotion() });
    return () => cancelTween.current();
  }, [active, scales]);

  // The hover box is placed after it is drawn, when its size is known.
  useLayoutEffect(() => {
    const box = tip.current;
    if (!box || !shown || !scales) return;
    const place = tooltipPosition({ x: shown.x, anchorY: scales.y(shown.revenue), width: frame.width,
      boxWidth: box.offsetWidth, boxHeight: box.offsetHeight, pill });
    box.style.left = `${place.left}px`;
    box.style.top = `${place.top}px`;
  });

  function pick(event) {
    const box = svg.current?.getBoundingClientRect();
    if (!box || !scales || box.width === 0) return;
    setActive(nearestDayIndex(series, (event.clientX - box.left) * (frame.width / box.width), scales));
  }
  function keyDown(event) {
    if (!series.length) return;
    if (event.key === "Escape") { setActive(null); return; }
    const last = series.length - 1;
    const next = event.key === "ArrowRight" ? (active === null ? 0 : Math.min(last, active + 1))
      : event.key === "ArrowLeft" ? (active === null ? last : Math.max(0, active - 1))
      : event.key === "Home" ? 0 : event.key === "End" ? last : null;
    if (next === null) return;
    event.preventDefault();
    setActive(next);
  }

  const tableColumns = [
    { key: "date", header: "Day (UTC)", rowHeader: true, render: row => dayLabel(row.date) },
    ...SERIES.map(item => ({ key: item.key, header: item.label, align: "end", render: row => formatPrice(row[item.key]) }))
  ];
  const day = active === null ? null : series[active];
  const crossX = shown?.x ?? null;
  const values = shown && <>
    {ROWS.map(row => <span key={row.key} className="admin-chart-tip-row">
      <span className="admin-chart-tip-name"><i className={`admin-chart-swatch admin-chart-swatch--${row.swatch}`} aria-hidden="true" />{row.label}</span>
      <b>{formatMoney(shown[row.key])}</b>
    </span>)}
  </>;

  return <section className="admin-card admin-chart" aria-labelledby="profit-heading">
    <div className="admin-chart-head">
      <h2 id="profit-heading">Revenue, cost and profit</h2>
      <p className="admin-chart-lead">{period} (UTC). Cost is 50% of the price unless the product has its own cost.</p>
    </div>
    <div ref={body} className="admin-chart-body">
    <ErrorState error={error} onRetry={onRetry} retrying={loading} />
    {loading && !report && <Table columns={tableColumns} loading loadingLabel="Loading the chart…" />}
    {report && <>
      <ul className="admin-chart-legend" aria-label="Totals">
        <li><i className="admin-chart-swatch admin-chart-swatch--profit" aria-hidden="true" />Net revenue <b>{formatMoney(report.revenue)}</b></li>
        <li><i className="admin-chart-swatch admin-chart-swatch--cost" aria-hidden="true" />Cost <b>{formatMoney(report.cost)}</b></li>
        <li><i className="admin-chart-swatch admin-chart-swatch--profit-band" aria-hidden="true" />Profit <b>{formatMoney(report.profit)}</b></li>
      </ul>
      {highlights && highlights.best.date === highlights.worst.date
        ? <p className="admin-chart-note">Sales or refunds on {dayLabel(highlights.best.date)} only ({formatMoney(highlights.best.profit)} profit).</p>
        : highlights ? <p className="admin-chart-note">Best day {dayLabel(highlights.best.date)} ({formatMoney(highlights.best.profit)} profit);
        weakest day {dayLabel(highlights.worst.date)} ({formatMoney(highlights.worst.profit)}).</p>
        : <p className="admin-chart-note" role="status">No sales in this period.</p>}
      {sparse && <p className="admin-chart-sparse" role="status">
        {short ? `A trend needs at least ${MIN_TREND_DAYS} days.`
          : `Not enough data to draw a trend: only ${salesDays} ${salesDays === 1 ? "day" : "days"} with sales in this period.`} The numbers are in the table below.
      </p>}
      {/* Compact: the numbers sit in a fixed row above the plot, so they never cover the title or the legend. */}
      {!sparse && frame.compact && <p className="admin-chart-row" aria-hidden="true">
        {day && shown ? <><strong key={active} className="admin-chart-roll">{formatWeekdayDay(utcDay(day.date), "UTC")}</strong>{values}</>
          : <span className="admin-chart-row-hint">Touch the chart to read a day.</span>}
      </p>}
      {!sparse && <div className="admin-chart-plot">
        <svg ref={svg} width={frame.width} height={frame.height} viewBox={`0 0 ${frame.width} ${frame.height}`} role="img" tabIndex={0}
          aria-label={chartSummary(report)} onPointerMove={pick} onPointerDown={pick} onPointerLeave={event => { if (event.pointerType !== "touch") setActive(null); }}
          onKeyDown={keyDown} onBlur={() => setActive(null)}>
          <defs>
            {["cost", "profit"].map(name => <linearGradient key={name} id={`${ids}-${name}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: `var(--chart-${name})`, stopOpacity: "var(--chart-fill-top)" }} />
              <stop offset="1" style={{ stopColor: `var(--chart-${name})`, stopOpacity: 0 }} />
            </linearGradient>)}
            <radialGradient id={`${ids}-halo`}>
              <stop offset="0" stopColor="currentColor" stopOpacity="0.45" />
              <stop offset="1" stopColor="currentColor" stopOpacity="0" />
            </radialGradient>
            <clipPath id={`${ids}-reveal`}>
              <rect key={`${report.from}-${report.to}-${frame.width}`} className="admin-chart-reveal" x="0" y="0" width={frame.width} height={frame.height} />
            </clipPath>
            <clipPath id={`${ids}-above`}><path d={paths.aboveCost} /></clipPath>
          </defs>
          {scales.ticks.map(tick => <g key={tick}>
            <line className="admin-chart-grid" x1={frame.left} x2={frame.width - frame.right} y1={scales.y(tick)} y2={scales.y(tick)} />
            <text className="admin-chart-tick" x={frame.left - 10} y={scales.y(tick)} textAnchor="end" dominantBaseline="middle">{formatAxis(tick)}</text>
          </g>)}
          <g clipPath={`url(#${ids}-reveal)`}>
            <path className="admin-chart-area" d={paths.costArea} fill={`url(#${ids}-cost)`} />
            <path className="admin-chart-area" d={paths.profitArea} fill={`url(#${ids}-profit)`} clipPath={`url(#${ids}-above)`} />
            <path className="admin-chart-line admin-chart-line--cost" d={paths.costLine} />
            <path className="admin-chart-line admin-chart-line--revenue" d={paths.revenueLine} />
          </g>
          {labelledDays(series.length, frame.labels).map(index => <text key={index}
            className={labelHidden(scales.x(index), crossX) ? "admin-chart-tick admin-chart-xtick is-hidden" : "admin-chart-tick admin-chart-xtick"}
            x={scales.x(index)} y={pill + 13} textAnchor={index === 0 && series.length > 1 ? "start" : index === series.length - 1 && series.length > 1 ? "end" : "middle"}>
            {dayLabel(series[index].date)}
          </text>)}
          {shown && <g aria-hidden="true">
            <line className="admin-chart-cross" x1={shown.x} x2={shown.x} y1={frame.top} y2={plotBottom} />
            {[["revenue", "profit"], ["cost", "cost"]].map(([key, color]) => <g key={key} className={`admin-chart-dot admin-chart-dot--${color}`}
              transform={`translate(${shown.x} ${scales.y(shown[key])})`}>
              <circle r="14" fill={`url(#${ids}-halo)`} />
              <circle r="5" className="admin-chart-dot-core" />
            </g>)}
          </g>}
        </svg>
        {shown && day && !frame.compact && <div ref={tip} className="admin-chart-tip" aria-hidden="true">
          <strong className="admin-chart-tip-head"><span key={active} className="admin-chart-roll">{formatWeekdayDay(utcDay(day.date), "UTC")}</span></strong>
          {values}
        </div>}
        {shown && day && <span className="admin-chart-pill" aria-hidden="true" style={{ left: `${shown.x}px`, top: `${pill}px` }}>
          <span key={active} className="admin-chart-roll">{dayLabel(day.date)}</span>
        </span>}
        {/* Screen readers hear the chosen day once, with its final numbers. */}
        <p className="admin-sr" role="status">{day ? `${formatWeekdayDay(utcDay(day.date), "UTC")}: revenue ${formatMoney(day.revenue)}, cost ${formatMoney(day.cost)}, profit ${formatMoney(day.profit)}` : ""}</p>
      </div>}
      <details className="admin-chart-table" open={sparse}>
        <summary>Show the numbers as a table</summary>
        <Table columns={tableColumns} rows={series} rowKey={row => row.date} caption="Revenue, cost and profit per day" />
      </details>
    </>}
    </div>
  </section>;
}
