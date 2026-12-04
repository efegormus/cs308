import { useId, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../auth/AuthProvider.jsx";
import { addCartItem } from "../lib/cart-api.js";
import {
  addToCartError, maxAddQuantity, quantityLimitNote, quantityToAdd, settledQuantityText
} from "../lib/add-to-cart.js";
import Button from "./ui/Button.jsx";
import Input from "./ui/Input.jsx";
import "../styles/add-to-cart.css";

// The "Add to cart" box of the product page (SCRUM-70). An out-of-stock product gets a disabled button; the server
// checks the stock again, so a stale page can never put more in the cart than exists. The quantity box keeps the text
// the customer types and is only set to a valid amount when it loses focus (SCRUM-163), so deleting the 1 and typing
// 5 gives 5. While the box is empty or 0 the button is disabled.
export default function AddToCart({ product }) {
  const { csrfToken, refreshCsrf } = useAuth();
  const max = maxAddQuantity(product.stockQuantity);
  const [quantityText, setQuantityText] = useState("1");
  const noteId = useId();
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(null); // The cart after the last successful add.
  const [error, setError] = useState(null);

  if (max === 0) {
    return (
      <div className="add-to-cart">
        <Button unavailable>Out of stock</Button>
      </div>
    );
  }

  const quantity = quantityToAdd(quantityText, max);
  const limitNote = quantityLimitNote(quantityText, max);

  async function add() {
    if (quantity === null) return;
    setQuantityText(String(quantity));
    setBusy(true);
    setError(null);
    setAdded(null);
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
    } catch (failure) {
      setError(addToCartError(failure?.status));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="add-to-cart">
      <Input className="add-to-cart-quantity" label="Quantity" type="number" inputMode="numeric" min="1" max={max}
        value={quantityText} disabled={busy} aria-describedby={limitNote ? noteId : undefined}
        onChange={event => setQuantityText(event.target.value)}
        onBlur={() => setQuantityText(settledQuantityText(quantityText, max))} />
      <Button onClick={add} disabled={busy || quantity === null}>{busy ? "Adding…" : "Add to cart"}</Button>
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
