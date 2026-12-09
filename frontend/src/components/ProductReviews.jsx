import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../auth/AuthProvider.jsx";
import { useSessionExpiry } from "../auth/useSessionExpiry.js";
import { fetchCustomerReview, fetchProductReviews, reviewInput, submitReview } from "../lib/reviews-api.js";
import { characterCount, COMMENT_MAX, initials, ratingWord, reviewDate } from "../lib/rating-summary.js";
import { useRequest } from "../lib/useRequest.js";
import ProductRatingSummary, { StarMeter } from "./ProductRatingSummary.jsx";
import { ErrorState, SkeletonState } from "./RequestStates.js";
import Button from "./ui/Button.jsx";
import Input from "./ui/Input.jsx";
import "../styles/reviews.css";

// The rating of the review form (SCRUM-185): five real radio buttons drawn as stars, so the arrow keys move between
// them. Hovering fills the stars up to the pointer, a click makes the chosen star bounce, and the word for the rating
// (Poor … Excellent) stands next to them. A rating is optional, so "Clear" takes it back.
function StarInput({ value, onChange, disabled }) {
  const name = useId();
  const legendId = useId();
  const [hover, setHover] = useState(0);
  const [pop, setPop] = useState(0);
  const chosen = value === "" ? 0 : Number(value);
  const shown = hover || chosen;
  return (
    <fieldset className="star-input" role="radiogroup" aria-labelledby={legendId} disabled={disabled}>
      <legend id={legendId} className="ui-field-label">Rating (optional)</legend>
      <div className="star-input-row">
        <div className="star-input-stars" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map(star => (
            <label key={star} className={star <= shown ? "star-input-star is-on" : "star-input-star"} onMouseEnter={() => setHover(star)}>
              <input type="radio" name={name} value={star} checked={chosen === star}
                aria-label={`${star} ${star === 1 ? "star" : "stars"}, ${ratingWord(star)}`}
                onChange={() => { onChange(String(star)); setPop(count => count + 1); }} />
              <span key={chosen === star ? `pop-${pop}` : "still"} className={chosen === star && pop > 0 ? "star-input-glyph is-popping" : "star-input-glyph"}
                aria-hidden="true">★</span>
            </label>
          ))}
        </div>
        <span className="star-input-word" aria-hidden="true">{ratingWord(shown)}</span>
        {chosen > 0 && <button type="button" className="star-input-clear" onClick={() => { onChange(""); setHover(0); }}>Clear rating</button>}
      </div>
    </fieldset>
  );
}

// Gray placeholder blocks for the summary card while the first page of reviews loads (the list has its own).
function SummarySkeleton() {
  return (
    <div className="rating-summary is-loading" aria-hidden="true">
      <span className="skeleton-bar rating-skeleton-number" />
      <span className="skeleton-bar rating-skeleton-line" />
      {[0, 1, 2, 3, 4].map(index => <span key={index} className="skeleton-bar rating-skeleton-bar" />)}
    </div>
  );
}

function Reviews({ productId, account, authReady }) {
  const { csrfToken, refreshCsrf } = useAuth();
  const publicRead = useRequest(); const privateRead = useRequest(); const mutation = useRequest();
  useSessionExpiry(privateRead.error, mutation.error);
  const [comments, setComments] = useState([]); const [cursor, setCursor] = useState(null);
  const [summary, setSummary] = useState(null); // the last loaded ratings; kept while "More comments" loads
  const [rating, setRating] = useState(""); const [comment, setComment] = useState("");
  const [notice, setNotice] = useState(""); const [validation, setValidation] = useState("");
  const locked = useRef(false);
  const load = useCallback(async (afterId = 0) => {
    const result = await publicRead.run(({ signal }) => fetchProductReviews(productId, { signal, afterId }));
    if (result.status === "success") {
      setComments(previous => afterId === 0 ? result.data.comments : [...previous, ...result.data.comments]);
      setCursor(result.data.nextAfterId);
      setSummary(result.data);
    }
  }, [productId, publicRead.run]);
  const loadOwn = useCallback(() => privateRead.run(({ signal }) => fetchCustomerReview(productId, { signal })), [productId, privateRead.run]);
  useEffect(() => { void load(); return () => publicRead.cancel(); }, [load, publicRead.cancel]);
  useEffect(() => {
    if (authReady && account?.role === "Customer") void loadOwn();
    return () => privateRead.cancel();
  }, [account?.id, account?.role, authReady, loadOwn, privateRead.cancel]);
  async function send(event) {
    event.preventDefault(); if (locked.current) return;
    const input = reviewInput(rating, comment, privateRead.data);
    if (!input) { setValidation("Choose a rating or enter a comment of at most 2000 characters."); return; }
    locked.current = true; setValidation(""); setNotice("");
    const result = await mutation.run(async ({ signal }) => submitReview(productId, input, await csrfToken(), { signal }));
    if (result.status === "success") {
      setRating(""); setComment("");
      setNotice(input.comment ? "Rating saved if provided. Your comment is waiting for approval." : "Your rating is now visible.");
      await Promise.all([loadOwn(), load()]);
    } else if (result.error?.status === 400) await refreshCsrf();
    else if (result.error?.status === 409) await loadOwn();
    locked.current = false;
  }
  const own = privateRead.status === "success" ? privateRead.data : null;
  const busy = mutation.status === "loading";
  const firstLoad = publicRead.status === "loading" && summary === null;
  return <section id="reviews" className="product-reviews" aria-labelledby="reviews-title">
    <h2 id="reviews-title">Customer reviews</h2>
    <div className="reviews-layout">
      <div className="reviews-aside">
        {firstLoad && <SummarySkeleton />}
        {summary && <ProductRatingSummary reviews={summary} />}
        <p className="reviews-rule">Only customers with a delivered order can rate and review this product. Ratings appear
          at once; comments appear after approval.</p>
      </div>
      <div className="reviews-main">
        {firstLoad && <SkeletonState label="Loading reviews…" rows={2} />}
        <ErrorState error={publicRead.error} onRetry={() => load(cursor ?? 0)} />
        <ul className="review-comments">{comments.map((c, index) => (
          <li key={c.id} className="review-comment" style={{ "--comment-index": index % 20 }}>
            <div className="review-head">
              <span className="review-avatar" aria-hidden="true">{initials(c.authorName)}</span>
              <span className="review-meta">
                <strong className="review-author">{c.authorName}</strong>
                <span className="review-date">{reviewDate(c.createdAt)}</span>
              </span>
              <span className="review-verified">Verified purchase</span>
            </div>
            <p className="review-body">{c.body}</p>
          </li>
        ))}</ul>
        {summary && comments.length === 0 && <p className="review-empty">No comments yet.</p>}
        {cursor !== null && <Button variant="secondary" className="review-more" disabled={publicRead.status === "loading"}
          onClick={() => load(cursor)}>{publicRead.status === "loading" ? "Loading…" : "More comments"}</Button>}
        {authReady && !account && <div className="review-login">
          <p><Link to={`/login?returnUrl=${encodeURIComponent(`/product?id=${productId}#reviews`)}`}>Log in</Link> to review a delivered purchase.</p>
        </div>}
        {account?.role === "Customer" && <>
          {privateRead.status === "loading" && <SkeletonState label="Checking your delivered purchases…" rows={1} />}
          <ErrorState error={privateRead.error} onRetry={loadOwn} />
          <ErrorState error={mutation.error} />
          {notice && <p role="status" className="review-notice">{notice}</p>}
          {own?.rating !== null && own?.rating !== undefined && <p className="own-rating">
            <StarMeter percent={own.rating * 20} />Your rating: {own.rating} / 5</p>}
          {own?.comment && <div className="own-comment"><p>Your comment: {own.comment.body}</p>
            <p className={`review-status review-status--${own.comment.status.toLowerCase()}`}>{own.comment.status === "Pending" ? "Waiting for approval" : `Status: ${own.comment.status}`}</p></div>}
          {own && !own.eligible && <p className="review-note">You can rate or comment after your purchase has been delivered.</p>}
          {own && (own.canRate || own.canComment) && <form onSubmit={send} className="review-form">
            <h3>Rate / Comment</h3>
            {own.canRate && <StarInput value={rating} onChange={setRating} disabled={busy} />}
            {own.canComment && <Input multiline label="Comment (optional)" id="review-comment" maxLength={COMMENT_MAX} value={comment}
              hint={characterCount(comment)} onChange={e => setComment(e.target.value)} disabled={busy} />}
            <p>Ratings appear immediately. Comments appear publicly after product manager approval.</p>
            {validation && <p role="alert">{validation}</p>}
            <Button type="submit" className="review-submit" disabled={busy}>{busy ? "Submitting…" : "Submit review"}</Button>
          </form>}
        </>}
      </div>
    </div>
  </section>;
}

export default function ProductReviews({ productId }) {
  const { account, authReady } = useAuth();
  return <Reviews key={`${productId}:${account?.id ?? "guest"}`} productId={productId} account={account} authReady={authReady} />;
}
