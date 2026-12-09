import { useId, useRef, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../auth/AuthProvider.jsx";
import { addCartItem } from "../lib/cart-api.js";
import {
  addToCartError, canStep, maxAddQuantity, quantityLimitNote, quantityProblem, quantityToAdd, settledQuantityText, stepQuantity
} from "../lib/add-to-cart.js";
import { bumpBadge, flightStart, flyTo, holdBadge } from "../lib/fly.js";
import { reducedMotion } from "../lib/motion.js";
import { CART_FLIGHT_SIZE, PRODUCT_MOTION } from "../lib/product-motion.js";
import Button from "./ui/Button.jsx";
import Input from "./ui/Input.jsx";
import "../styles/add-to-cart.css";

// The "Add to cart" box of the product page (SCRUM-70). An out-of-stock product gets a disabled button; the server
// checks the stock again, so a stale page can never put more in the cart than exists. The quantity box keeps the text
// the customer types and is only set to a valid amount when it loses focus (SCRUM-163), so deleting the 1 and typing
// 5 gives 5. While the box is empty or 0 the button is disabled.
// SCRUM-185: the box sits in a pill between − and +, which stop at 1 and at maxAddQuantity; after a step the number
// slides in from below (more) or from above (less). On "Add to cart" a 48px copy of the product picture
// (flightSource) flies to the header's cart icon and the cart bubble bumps when it lands; a failed add stops it.
export default function AddToCart({ product, flightSource }) {
  const { csrfToken, refreshCsrf } = useAuth();
  const max = maxAddQuantity(product.stockQuantity);
  const [quantityText, setQuantityText] = useState("1");
  const noteId = useId();
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(null); // The cart after the last successful add.
  const [error, setError] = useState(null);
  const [spoken, setSpoken] = useState("");
  const field = useRef(null);
  const addButton = useRef(null);

  if (max === 0) {
    return (
      <div className="add-to-cart">
        <Button unavailable>Out of stock</Button>
      </div>
    );
  }

  const quantity = quantityToAdd(quantityText, max);
  const limitNote = quantityLimitNote(quantityText, max);
  const problem = quantityProblem(quantityText);

  function step(delta) {
    if (!canStep(quantityText, delta, max)) return;
    const next = stepQuantity(quantityText, delta, max);
    setQuantityText(next);
    setSpoken(`Quantity ${next}`);
    const input = field.current?.querySelector("input");
    if (input && typeof input.animate === "function" && !reducedMotion()) {
      input.animate([
        { transform: `translateY(${delta > 0 ? 60 : -60}%)`, opacity: 0 },
        { transform: "translateY(0)", opacity: 1 }
      ], { duration: PRODUCT_MOTION.quantitySlide, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    }
  }

  function startFlight() {
    const picture = flightSource?.();
    if (!picture) return null;
    const copy = picture.tagName === "IMG" ? Object.assign(new Image(), { src: picture.currentSrc || picture.src, alt: "" })
      : picture.cloneNode(true);
    copy.removeAttribute?.("style");
    copy.className = "fly-picture";
    return flyTo({
      badge: "cart", copy, duration: PRODUCT_MOTION.cartFlight, size: CART_FLIGHT_SIZE,
      fromRect: flightStart(picture.getBoundingClientRect(), addButton.current?.getBoundingClientRect(),
        { width: window.innerWidth, height: window.innerHeight })
    });
  }

  async function add() {
    if (quantity === null) return;
    setQuantityText(String(quantity));
    setBusy(true);
    setError(null);
    setAdded(null);
    const flight = startFlight();
    const release = flight ? holdBadge("cart") : null;
    try {
      let cart;
      try {
        cart = await addCartItem(product.id, quantity, await csrfToken());
      } catch (failure) {
        // A token from before a login or logout is refused with 400: get a new one and try once more.
        if (failure?.status !== 400) throw failure;
        await refreshCsrf();
        cart = await addCartItem(product.id, quantity, await csrfToken());
      }
      setAdded(cart);
      // The bubble bumps when the copy lands; the button is free again at once.
      if (flight) void flight.landed.then(() => release(true));
      else bumpBadge("cart");
    } catch (failure) {
      flight?.cancel();
      release?.(false);
      setError(addToCartError(failure?.status));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="add-to-cart">
      <div className="quantity-pill" role="group" aria-label="Quantity selector">
        <button type="button" className="quantity-step" aria-label="Decrease quantity"
          disabled={busy || !canStep(quantityText, -1, max)} onClick={() => step(-1)}>
          <span aria-hidden="true">−</span>
        </button>
        <div ref={field} className="quantity-window">
          <Input className="add-to-cart-quantity" label="Quantity" hideLabel type="number" inputMode="numeric" min="1" max={max}
            value={quantityText} disabled={busy} aria-describedby={limitNote ? noteId : undefined} error={problem}
            onChange={event => {
              setQuantityText(event.target.value);
              // The old "Added to your cart" no longer describes what the box holds once it holds something unusable.
              if (quantityProblem(event.target.value)) setAdded(null);
            }}
            onBlur={() => setQuantityText(settledQuantityText(quantityText, max))} />
        </div>
        <button type="button" className="quantity-step" aria-label="Increase quantity"
          disabled={busy || !canStep(quantityText, 1, max)} onClick={() => step(1)}>
          <span aria-hidden="true">+</span>
        </button>
        <span className="ui-visually-hidden" aria-live="polite">{spoken}</span>
      </div>
      <span ref={addButton} className="add-to-cart-button">
        <Button onClick={add} disabled={busy || quantity === null}>{busy ? "Adding…" : "Add to cart"}</Button>
      </span>
      {limitNote && <p id={noteId} className="add-to-cart-note">{limitNote}</p>}
      {added && (
        <p role="status" className="add-to-cart-ok">
          Added to your cart ({added.itemCount} {added.itemCount === 1 ? "item" : "items"} in total).{" "}
          <Link to="/cart">View cart</Link>
        </p>
      )}
      {error && <p role="alert" className="add-to-cart-error">{error}</p>}
    </div>
  );
}
