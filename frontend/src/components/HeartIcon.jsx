// The wishlist heart (the header's outline): the product page's heart and the product card's heart draw it.
export default function HeartIcon({ size = 24 }) {
  return (
    <svg className="wishlist-heart" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" stroke="currentColor"
        strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}
