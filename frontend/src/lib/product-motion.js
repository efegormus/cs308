// Motion constants of the product page (SCRUM-185); the product card will use the flights too (SCRUM-184).
// Components read the timings from here, and ProductDetail puts them on its root as CSS custom properties
// (productMotionVars), so no duration is written twice. prefers-reduced-motion: reduce turns all of it off.

/** Durations and delays in milliseconds. */
export const PRODUCT_MOTION = Object.freeze({
  heartFlight: 800,   // the heart flying to the header's wishlist icon
  cartFlight: 850,    // the 48px picture flying to the header's cart icon
  noteLife: 3600,     // a short note under the heart, from showing to gone
  noteFade: 900,      // the note's slow fade at the end of its life
  quantitySlide: 180, // the quantity sliding in after − or +
  press: 120,         // a pressed button shrinking
  barGrow: 700,       // a rating distribution bar growing from the left
  barStagger: 70,     // the gap between two bars
  commentRise: 260,   // a review card rising into place
  starPop: 300        // a clicked star bouncing
});

/** The 48px picture that flies to the cart. */
export const CART_FLIGHT_SIZE = 48;

/** The flight's two curves: x eases in, y eases out, so the path bends. */
export const FLIGHT_EASE_X = "cubic-bezier(0.55, 0, 1, 0.45)";
export const FLIGHT_EASE_Y = "cubic-bezier(0, 0.55, 0.45, 1)";

/** Where in the note's life its fade starts, as a keyframe percentage (keyframe offsets cannot be custom properties,
 *  so the stylesheet writes this number; a test keeps the two equal). */
export function noteFadeStartPercent() {
  return Math.round((1 - PRODUCT_MOTION.noteFade / PRODUCT_MOTION.noteLife) * 100);
}

/** The constants as CSS custom properties for a style prop, for example { "--product-note-life": "3600ms" }. */
export function productMotionVars() {
  return {
    "--product-note-life": `${PRODUCT_MOTION.noteLife}ms`,
    "--product-quantity-slide": `${PRODUCT_MOTION.quantitySlide}ms`,
    "--product-press": `${PRODUCT_MOTION.press}ms`,
    "--product-bar-grow": `${PRODUCT_MOTION.barGrow}ms`,
    "--product-bar-stagger": `${PRODUCT_MOTION.barStagger}ms`,
    "--product-comment-rise": `${PRODUCT_MOTION.commentRise}ms`,
    "--product-star-pop": `${PRODUCT_MOTION.starPop}ms`
  };
}
