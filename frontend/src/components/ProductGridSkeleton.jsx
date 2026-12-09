import "../styles/request-states.css";

// SCRUM-176: grey placeholder cards while the products load, in the same grid as the real cards so nothing jumps when
// they arrive. They are decoration only (aria-hidden); the page's status line already says "Loading products…".
export default function ProductGridSkeleton({ count = 6 }) {
  return (
    <ul className="product-grid product-grid--skeleton" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <li key={index}>
          <div className="product-card product-card--skeleton ui-card">
            <span className="skeleton-bar skeleton-bar--media" />
            <span className="skeleton-bar skeleton-bar--title" />
            <span className="skeleton-bar skeleton-bar--text" />
            <span className="skeleton-bar skeleton-bar--price" />
          </div>
        </li>
      ))}
    </ul>
  );
}
