import { basedOnText, ratingBars, starFillPercent } from "../lib/rating-summary.js";

// Five stars, gold up to `percent` over gray ones (SCRUM-185). Decoration: the number next to them is the value.
export function StarMeter({ percent, className = "" }) {
  return (
    <span className={className ? `star-meter ${className}` : "star-meter"} aria-hidden="true">
      <span className="star-meter-base">★★★★★</span>
      <span className="star-meter-fill" style={{ width: `${percent}%` }}>★★★★★</span>
    </span>
  );
}

// The summary card of the reviews section (SCRUM-185): the average, partly filled stars, "Based on N ratings" and the
// bars from 5 to 1 star (ratingDistribution, SCRUM-195), which grow from the left when the page loads. Without
// ratings it is an empty card. `reviews` is the loaded GET /api/products/{id}/reviews.
export default function ProductRatingSummary({ reviews }) {
  if (reviews.ratingCount === 0) {
    return (
      <div className="rating-summary is-empty">
        <StarMeter percent={0} />
        <p className="rating-summary-empty">No ratings yet</p>
        <p className="rating-summary-hint">Ratings from customers who received this product will appear here.</p>
      </div>
    );
  }
  const average = reviews.averageRating;
  return (
    <div className="rating-summary">
      <p className="rating-summary-average">
        <span className="rating-summary-number">{average.toFixed(1)}</span>
        <span className="ui-visually-hidden"> out of 5</span>
      </p>
      <StarMeter percent={starFillPercent(average)} className="is-large" />
      <p className="rating-summary-count">{basedOnText(reviews.ratingCount)}</p>
      <ul className="rating-bars" aria-label="Ratings per star">
        {ratingBars(reviews.ratingDistribution, reviews.ratingCount).map((bar, index) => (
          <li key={bar.star} className="rating-bar" style={{ "--bar-index": index }}>
            <span className="rating-bar-star" aria-hidden="true">{bar.star} ★</span>
            <span className="rating-bar-track" aria-hidden="true">
              <span className="rating-bar-fill" style={{ width: `${bar.percent}%` }} />
            </span>
            <span className="rating-bar-count" aria-hidden="true">{bar.count}</span>
            <span className="ui-visually-hidden">{`${bar.star} ${bar.star === 1 ? "star" : "stars"}: ${bar.count} (${bar.percent}%)`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
