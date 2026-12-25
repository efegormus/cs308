import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useAuth } from "../auth/AuthProvider.jsx";
import { useSessionExpiry } from "../auth/useSessionExpiry.js";
import PurchaseAccess from "../components/PurchaseAccess.jsx";
import { CheckoutSteps } from "../components/CheckoutSteps.js";
import PurchaseLines from "../components/PurchaseLines.jsx";
import { ErrorState, LoadingState } from "../components/RequestStates.js";
import Button from "../components/ui/Button.jsx";
import Input from "../components/ui/Input.jsx";
import { loginHref } from "../lib/auth-utils.js";
import { browserAttemptStore } from "../lib/checkout-attempt.js";
import { checkoutMessage, checkoutNextStep } from "../lib/checkout-errors.js";
import { validateCard } from "../lib/checkout-form.js";
import { JUST_PLACED } from "../lib/order-placed.js";
import { profileHref } from "../lib/profile-form.js";
import { fetchQuote, needsCompleteProfile, recoverPurchase, submitCheckout } from "../lib/purchase-api.js";
import { formatPrice } from "../lib/product-display.js";
import { normalizeRequestError } from "../lib/request-errors.js";
import { useRequest } from "../lib/useRequest.js";
import "../styles/request-states.css";
import "../styles/checkout-steps.css";

function Checkout({ account }) {
  const { csrfToken, refreshCsrf, cartMergeConflicts } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [attempts] = useState(() => browserAttemptStore(account.id));
  const read = useRequest();
  const payment = useRequest();
  useSessionExpiry(read.error, payment.error);
  const form = useRef(null);
  const submitting = useRef(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const alertRef = useRef(null);

  const load = useCallback(async () => {
    // Reloading starts over: the last purchase error and its recovery button no longer apply (SCRUM-206).
    payment.reset();
    setUncertain(false);
    setNeedsReview(false);
    const result = await read.run(async ({ signal }) => {
      const previous = attempts.get();
      if (previous?.submitted) {
        const receipt = await recoverPurchase(previous.key, { signal });
        if (receipt) return { receipt };
      }
      let quote;
      try {
        quote = await fetchQuote({ signal });
      } catch (failure) {
        if (needsCompleteProfile(failure)) return { profileIncomplete: true };
        throw failure;
      }
      signal.throwIfAborted();
      attempts.forQuote(quote);
      return { quote };
    });
    if (result.status === "success" && result.data.profileIncomplete) {
      // A legacy account without tax ID or address: complete it first, then come back here (SCRUM-103).
      navigate(profileHref(`${location.pathname}${location.search}`), { replace: true });
    } else if (result.status === "success" && result.data.receipt) {
      attempts.clear();
      navigate(`/order-confirmation?orderId=${result.data.receipt.orderId}`, { replace: true, state: JUST_PLACED });
    }
  }, [attempts, location.pathname, location.search, navigate, payment.reset, read.run]);
  useEffect(() => { void load(); return read.cancel; }, [load, read.cancel]);

  async function purchase(event) {
    event.preventDefault();
    const quote = read.data?.quote;
    if (submitting.current || !quote) return;
    const inputs = form.current.elements;
    // The form has noValidate: each wrong field gets its own message and the first one takes focus (SCRUM-206).
    const errors = validateCard({ number: inputs.number.value, expiryMonth: inputs.expiryMonth.value,
      expiryYear: inputs.expiryYear.value, securityCode: inputs.securityCode.value });
    setFieldErrors(errors);
    const firstInvalid = Object.keys(errors)[0];
    if (firstInvalid) { inputs[firstInvalid].focus(); return; }
    submitting.current = true;
    const card = { number: inputs.number.value.trim(), expiryMonth: Number(inputs.expiryMonth.value),
      expiryYear: Number(inputs.expiryYear.value), securityCode: inputs.securityCode.value };
    const attempt = attempts.forQuote(quote);
    attempts.submitted();
    try {
      const result = await payment.run(async ({ signal }) => {
        const token = await csrfToken();
        try {
          return await submitCheckout(attempt, card, token, { signal });
        } catch (failure) {
          // The profile lost its tax ID or address after the quote (a 409 is definite: nothing was charged).
          if (needsCompleteProfile(failure)) return { profileIncomplete: true };
          throw failure;
        }
      });
      if (result.status === "success" && result.data.profileIncomplete) {
        attempts.clear();
        navigate(profileHref(`${location.pathname}${location.search}`));
      } else if (result.status === "success") {
        attempts.clear();
        navigate(`/order-confirmation?orderId=${result.data.orderId}`, { state: JUST_PLACED });
      } else if (result.status === "error") {
        // A 400 can mean the CSRF token is stale. Fetch a new one so the shopper's next, deliberate submit can
        // succeed. The failed request is never sent again by itself (payment idempotency, SCRUM-113).
        if (result.error.status === 400) await refreshCsrf();
        const definite = [400, 402, 409].includes(result.error.status);
        if (definite) attempts.clear();
        setUncertain(!definite);
        if ([401, 403].includes(result.error.status)) read.reset();
        if ([401, 403, 409].includes(result.error.status)) setNeedsReview(true);
      }
      // A cancelled request (navigation/unmount) keeps its submitted key for recovery on the next visit.
    } finally {
      inputs.number.value = "";
      inputs.securityCode.value = "";
      submitting.current = false;
    }
  }
  const quote = read.data?.quote;
  const busy = payment.status === "loading";
  const showForm = quote && !needsReview;
  // A purchase error shows next to the button that caused it, scrolled into view and focused so it is not missed.
  const paymentFailure = payment.error && normalizeRequestError(payment.error).kind !== "cancelled" ? payment.error : null;
  useEffect(() => {
    if (!paymentFailure || !alertRef.current) return;
    alertRef.current.scrollIntoView({ block: "center" });
    alertRef.current.focus({ preventScroll: true });
  }, [paymentFailure, showForm]);
  const nextStep = checkoutNextStep(paymentFailure);
  const failurePanel = (paymentFailure || uncertain || needsReview) && <div className="checkout-alert" ref={alertRef} tabIndex={-1}>
    <ErrorState error={paymentFailure} message={checkoutMessage(paymentFailure)} />
    {paymentFailure?.status === 401 && <p><Link to={loginHref(location)}>Log in again</Link></p>}
    {nextStep && <p><Link to={nextStep.to}>{nextStep.label}</Link></p>}
    {(uncertain || needsReview) && <p>
      <Button id="retry" variant="secondary" disabled={busy || read.status === "loading"} onClick={load}>
        {uncertain ? "Check purchase status" : "Reload checkout"}
      </Button>
    </p>}
  </div>;
  return <>
    {cartMergeConflicts.length > 0 && <p role="status">Some guest selections need review. <Link to="/cart">Review your cart</Link> before purchasing.</p>}
    {(read.status === "idle" || read.status === "loading") && <LoadingState label="Loading checkout…" />}
    <ErrorState error={read.error} message={checkoutMessage(read.error)} onRetry={load} />
    {read.error?.status === 401 && <p><Link to={loginHref(location)}>Log in again</Link></p>}
    {read.error?.status === 409 && <p><Link to={checkoutNextStep(read.error).to}>{checkoutNextStep(read.error).label}</Link></p>}
    {!showForm && failurePanel}
    {showForm && <form id="checkout-form" ref={form} onSubmit={purchase} noValidate
      onInput={event => setFieldErrors(current => current[event.target.name] ? { ...current, [event.target.name]: undefined } : current)}>
      <section className="purchase-card" aria-labelledby="summary-heading">
        <h2 id="summary-heading">Your order</h2>
        <p id="customer">{quote.name} · {quote.email} · Tax ID: {quote.taxId}</p>
        <p id="address" className="snapshot-address">{quote.address}</p>
        <PurchaseLines items={quote.items} />
        <p className="purchase-total">Total: <span id="total">{formatPrice(quote.total)}</span></p>
      </section>
      <section className="purchase-card" aria-labelledby="payment-heading">
        <h2 id="payment-heading">Mock payment</h2>
        <p id="payment-help">Use test card 4242424242424242, a future expiry and a 3-digit code. No real payment is taken. Use 4000000000000002 for a declined payment.</p>
        <fieldset className="purchase-fields" disabled={busy}>
          <legend className="visually-hidden">Test payment details</legend>
          <Input className="wide" label="Test card number" error={fieldErrors.number}
            id="number" name="number" inputMode="numeric" autoComplete="off" pattern="[0-9]{13,19}" minLength="13" maxLength="19" aria-describedby="payment-help" required />
          <Input label="Expiry month" error={fieldErrors.expiryMonth} id="expiry-month" name="expiryMonth" type="number" min="1" max="12" required />
          <Input label="Expiry year" error={fieldErrors.expiryYear} id="expiry-year" name="expiryYear" type="number" min={new Date().getFullYear()} max={new Date().getFullYear() + 20} required />
          <Input label="Test security code" error={fieldErrors.securityCode}
            id="security-code" name="securityCode" inputMode="numeric" autoComplete="cc-csc" pattern="[0-9]{3,4}" minLength="3" maxLength="4" required />
        </fieldset>
        <button id="purchase" className="ui-button purchase-submit" type="submit" disabled={busy}>
          {busy ? "Confirming mock payment…" : "Confirm mock payment"}
        </button>
        {failurePanel}
      </section>
    </form>}
  </>;
}

export default function CheckoutPage() {
  return <div className="route-page catalog-page purchase-page">
    <title>Checkout | Siesta</title>
    <main id="main-content" className="purchase-layout">
      <CheckoutSteps current="checkout" />
      <h1>Checkout</h1>
      <p className="intro">Review your items and delivery address before confirming your purchase.</p>
      <PurchaseAccess role="Customer" heading="h2">{account => <Checkout key={account.id} account={account} />}</PurchaseAccess>
    </main>
  </div>;
}
