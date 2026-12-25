import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../auth/AuthProvider.jsx";
import { useSessionExpiry } from "../../auth/useSessionExpiry.js";
import { formatRate, plural } from "../../lib/admin-format.js";
import { createDiscount, fetchSalesProducts, setProductPrice } from "../../lib/sales-pricing-api.js";
import {
  buildDiscountRequest, isSelectable, isUnpriced, keepSelectable, MAX_NAME_LENGTH, parsePercent, parsePrice, previewRows,
  pricingFailureMessage, selectionState, toggleAllShown, toggleSelection, visibleProducts
} from "../../lib/sales-pricing.js";
import { formatPrice } from "../../lib/product-display.js";
import { useRequest } from "../../lib/useRequest.js";
import { ErrorState } from "../RequestStates.js";
import Button from "../ui/Button.jsx";
import Input from "../ui/Input.jsx";
import Sheet from "../ui/Sheet.jsx";
import Table from "../ui/Table.js";
import { ToastRegion, useToasts } from "../ui/Toast.jsx";
import { PencilIcon, PercentIcon, XIcon } from "./icons.jsx";

const WRITE_TIMEOUT_MS = 15000;
const QUICK_RATES = ["10", "15", "20"];
const EMPTY_FORM = { name: "", percent: "", startsAt: "", endsAt: "" };
const merge = (previous, next) => [...new Map([...(previous ?? []), ...next].map(item => [item.id, item])).values()];

// The header checkbox, which shows "some selected" as the browser's mixed state.
function SelectAll({ state, onChange }) {
  const box = useRef(null);
  useEffect(() => { if (box.current) box.current.indeterminate = state === "some"; }, [state]);
  return <input ref={box} type="checkbox" className="admin-check" checked={state === "all"} onChange={onChange}
    aria-label="Select all products shown" />;
}

// The sales manager's pricing screen (SCRUM-156; API: docs/sales-pricing-api.md), laid out as a work list in
// SCRUM-172: a "Needs a price" / "All products" switch and a search, a table whose prices are edited in place (the
// pencil; products with no price have the box open), and a bulk bar once products are ticked, whose "Create discount"
// opens a side sheet with the form and a live preview. Running discounts are listed and cancelled on Discounts. The
// server checks everything again: a row changes only after the server answered, and a write is never retried by itself.
export default function SalesPricing() {
  const { csrfToken } = useAuth();
  const productsRead = useRequest();
  const [expired, setExpired] = useState(null);
  useSessionExpiry(productsRead.error, expired);
  const toasts = useToasts();

  const [products, setProducts] = useState(null);
  const [productCursor, setProductCursor] = useState(null);
  const [view, setView] = useState("unpriced");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [rowErrors, setRowErrors] = useState({});
  const [saving, setSaving] = useState(null);
  const [selected, setSelected] = useState([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [sheetError, setSheetError] = useState("");
  const [applying, setApplying] = useState(false);
  const pencils = useRef({});

  const loadProducts = useCallback(async (afterId = 0) => {
    const result = await productsRead.run(({ signal }) => fetchSalesProducts({ afterId, signal }));
    if (result.status !== "success") return;
    setProducts(previous => afterId === 0 || !previous ? result.data.products : merge(previous, result.data.products));
    // A fresh first page: drop ticks on products that can no longer join a discount.
    if (afterId === 0) setSelected(current => keepSelectable(current, result.data.products));
    setProductCursor(result.data.nextAfterId);
  }, [productsRead.run]);

  useEffect(() => { void loadProducts(); return () => productsRead.cancel(); }, [loadProducts, productsRead.cancel]);

  const failed = error => {
    if (error?.status === 401) setExpired(error);
    return pricingFailureMessage(error);
  };

  function closeEditor(product, { focus = true } = {}) {
    setEditing(previous => previous.filter(id => id !== product.id));
    setDrafts(previous => ({ ...previous, [product.id]: undefined }));
    setRowErrors(previous => ({ ...previous, [product.id]: "" }));
    // The box is gone: the focus goes back to the row's pencil.
    if (focus) requestAnimationFrame(() => pencils.current[product.id]?.focus());
  }

  async function savePrice(event, product) {
    event.preventDefault();
    const price = parsePrice(drafts[product.id]);
    if (price === null) {
      setRowErrors(previous => ({ ...previous, [product.id]: "Use a price above 0 with at most 2 decimals." }));
      return;
    }
    setSaving(product.id);
    setRowErrors(previous => ({ ...previous, [product.id]: "" }));
    try {
      const token = await csrfToken();
      const updated = await setProductPrice(product.id, price, token, { signal: AbortSignal.timeout(WRITE_TIMEOUT_MS) });
      setProducts(previous => previous.map(row => row.id === updated.id ? updated : row));
      closeEditor(product, { focus: !isUnpriced(product) });
      toasts.show(`Price saved: ${updated.name} is now ${formatPrice(updated.listPrice)}.`, { tone: "success" });
    } catch (error) {
      setRowErrors(previous => ({ ...previous, [product.id]: failed(error) }));
      if (error?.status === 404) void loadProducts();
    } finally {
      setSaving(null);
    }
  }

  const rate = parsePercent(form.percent);
  const visible = useMemo(() => visibleProducts(products ?? [], { view, search }), [products, view, search]);
  const preview = useMemo(() => previewRows(products ?? [], selected, rate), [products, selected, rate]);
  const headerState = selectionState(visible, selected);

  function openSheet() {
    setForm({ ...EMPTY_FORM });
    setSheetError("");
    setFormErrors({});
    setSheetOpen(true);
  }

  async function applyDiscount(event) {
    event.preventDefault();
    setSheetError("");
    const built = buildDiscountRequest({ ...form, productIds: selected });
    setFormErrors(built.ok ? {} : built.errors);
    if (!built.ok) return;
    setApplying(true);
    try {
      const token = await csrfToken();
      const created = await createDiscount(built.request, token, { signal: AbortSignal.timeout(WRITE_TIMEOUT_MS) });
      const count = plural(built.request.productIds.length, "product");
      toasts.show(created.status === "Scheduled" ? `Discount scheduled for ${count}` : `Discount applied to ${count}`, { tone: "success" });
      setSelected([]);
      setForm(EMPTY_FORM);
      setSheetOpen(false);
      void loadProducts(); // the shown prices changed
    } catch (error) {
      setSheetError(failed(error));
    } finally {
      setApplying(false);
    }
  }

  function priceCell(row) {
    if (isUnpriced(row)) return <span className="admin-price-missing">No price</span>;
    if (row.discountRate > 0) return <span className="admin-price">
      <span className="admin-sr">List price </span><s className="admin-price-was">{formatPrice(row.listPrice)}</s>
      <span className="admin-sr">, now </span><b>{formatPrice(row.price)}</b>
      <span className="admin-price-off">−{formatRate(row.discountRate)}</span>
    </span>;
    return <b className="admin-price">{formatPrice(row.price)}</b>;
  }

  // The Price column holds the price and its pencil; the editor takes the pencil's place in the same cell, so the table
  // keeps three columns and fits a 375px screen. Unpriced rows keep their "No price" badge above the open editor.
  function priceEditCell(row) {
    const unpriced = isUnpriced(row);
    const open = unpriced || editing.includes(row.id);
    if (!open) return <div className="admin-price-cell">
      {priceCell(row)}
      <button ref={element => { pencils.current[row.id] = element; }} type="button" className="admin-icon-button"
        aria-label={`Edit price for ${row.name}`} onClick={() => setEditing(previous => [...previous, row.id])}>
        <PencilIcon size={18} />
      </button>
    </div>;
    return <div className="admin-price-cell admin-price-cell--open">
      {unpriced && priceCell(row)}
      <form className="admin-row-edit" noValidate onSubmit={event => savePrice(event, row)}
        onKeyDown={event => { if (event.key === "Escape" && !unpriced) { event.preventDefault(); closeEditor(row); } }}>
        <Input label={`New price for ${row.name}`} hideLabel inputMode="decimal" autoComplete="off" className="admin-price-field"
          value={drafts[row.id] ?? ""} placeholder={unpriced ? "0.00" : String(row.listPrice)} autoFocus={!unpriced}
          error={rowErrors[row.id] || undefined} errorRole="alert"
          onChange={event => setDrafts(previous => ({ ...previous, [row.id]: event.target.value }))} />
        <span className="admin-row-edit-actions">
          <Button type="submit" variant="secondary" disabled={saving === row.id || !(drafts[row.id] ?? "").trim()}>
            {saving === row.id ? "Saving…" : "Save"}
          </Button>
          {!unpriced && <button type="button" className="admin-icon-button" aria-label={`Cancel editing the price of ${row.name}`}
            onClick={() => closeEditor(row)}><XIcon size={18} /></button>}
        </span>
      </form>
    </div>;
  }

  const productColumns = [
    { key: "select", header: <SelectAll state={headerState} onChange={() => setSelected(previous => toggleAllShown(previous, visible))} />,
      render: row => <input type="checkbox" className="admin-check" checked={selected.includes(row.id)} disabled={!isSelectable(row)}
        aria-label={`Select ${row.name}`} onChange={() => setSelected(previous => toggleSelection(previous, row.id))} /> },
    { key: "name", header: "Product", rowHeader: true, render: row => <span className="admin-product-name">
      {row.name}{row.isActive ? "" : <span className="admin-product-inactive"> (inactive)</span>}
      <span className="admin-product-model">{row.model}</span>
    </span> },
    { key: "price", header: "Price", align: "end", render: priceEditCell }
  ];

  const loading = productsRead.status === "loading";
  const unpricedCount = (products ?? []).filter(isUnpriced).length;
  const selectedText = selected.length ? `${plural(selected.length, "product")} selected` : "";
  return <>
    <header className="admin-section-head">
      <h1 tabIndex={-1}>Pricing</h1>
      <p className="admin-lead">Set prices, then tick products to discount them. A discount changes the price shoppers pay while
        it runs; the list price stays as you set it. Running discounts are on <Link to="/manage/discounts">Discounts</Link>.</p>
    </header>

    <section className="admin-card admin-pricing" aria-labelledby="pricing-products">
      <h2 id="pricing-products" className="admin-sr">Products</h2>
      <div className="admin-pricing-toolbar">
        <div className="admin-segment" role="group" aria-label="Show">
          <button type="button" aria-pressed={view === "unpriced"} onClick={() => setView("unpriced")}>
            Needs a price{products ? ` (${unpricedCount})` : ""}
          </button>
          <button type="button" aria-pressed={view === "all"} onClick={() => setView("all")}>All products</button>
        </div>
        <Input label="Search products" hideLabel type="search" placeholder="Search name or model" value={search}
          className="admin-pricing-search" onChange={event => setSearch(event.target.value)} />
      </div>
      <p className="admin-sr" role="status" aria-live="polite">{selectedText}</p>
      {selected.length > 0 && <div className="admin-bulk">
        <p aria-hidden="true">{selectedText}</p>
        <Button variant="secondary" onClick={() => setSelected([])}>Clear</Button>
        <Button onClick={openSheet}><PercentIcon size={18} /> Create discount</Button>
      </div>}
      <ErrorState error={productsRead.error} onRetry={() => loadProducts(0)} retrying={loading} />
      <Table columns={productColumns} rows={visible} loading={loading && !products} failed={!!productsRead.error} className="admin-pricing-table"
        caption={view === "unpriced" ? "Products without a price" : "All products"} loadingLabel="Loading products…"
        emptyText={view === "unpriced" ? "Every loaded product has a price." : "No product matches."} />
      {productCursor !== null && products && <Button variant="secondary" className="admin-more" disabled={loading}
        onClick={() => loadProducts(productCursor)}>Load more products</Button>}
    </section>

    <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={`Discount for ${plural(selected.length, "product")}`}
      footer={<>
        <Button variant="secondary" onClick={() => setSheetOpen(false)}>Cancel</Button>
        <Button type="submit" form="discount-form" disabled={applying}>{applying ? "Applying…" : "Apply discount"}</Button>
      </>}>
      <form id="discount-form" className="admin-sheet-form" onSubmit={applyDiscount} noValidate>
        {sheetError && <div className="request-state request-state--error" role="alert"><p>{sheetError}</p></div>}
        <Input label="Name" value={form.name} maxLength={MAX_NAME_LENGTH} error={formErrors.name}
          onChange={event => setForm(previous => ({ ...previous, name: event.target.value }))} />
        <div className="admin-rate">
          <Input label="Discount (%)" inputMode="decimal" placeholder="20" value={form.percent} error={formErrors.rate}
            onChange={event => setForm(previous => ({ ...previous, percent: event.target.value }))} />
          <div className="admin-chips" role="group" aria-label="Quick discount">
            {QUICK_RATES.map(value => <button key={value} type="button" className="admin-chip" aria-pressed={form.percent === value}
              onClick={() => setForm(previous => ({ ...previous, percent: value }))}>{value}%</button>)}
          </div>
        </div>
        <Input label="Starts (optional)" type="datetime-local" value={form.startsAt} error={formErrors.startsAt} hint="Leave empty to start now."
          onChange={event => setForm(previous => ({ ...previous, startsAt: event.target.value }))} />
        <Input label="Ends" type="datetime-local" value={form.endsAt} error={formErrors.endsAt}
          onChange={event => setForm(previous => ({ ...previous, endsAt: event.target.value }))} />
        {formErrors.productIds && <p className="ui-field-error" role="alert">{formErrors.productIds}</p>}
        <section className="admin-preview" aria-labelledby="discount-preview">
          <h3 id="discount-preview">New prices</h3>
          {preview.length === 0 ? <p className="admin-panel-empty">Tick products in the table to see their new prices.</p>
            : <ul>{preview.map(row => <li key={row.id}>
              <span className="admin-preview-name">{row.name}
                {row.higherDiscountRate && <small className="admin-product-model">
                  A higher {formatRate(row.higherDiscountRate)} discount is already running; shoppers currently pay {formatPrice(row.currentPrice)}.
                  The preview shows this rate alone; the best running discount wins while campaigns overlap.
                </small>}
              </span>
              <span className="admin-price">
                <span className="admin-sr">List price </span><s className="admin-price-was">{formatPrice(row.listPrice)}</s>
                <span className="admin-sr">, new price </span><b>{row.newPrice === null ? "—" : formatPrice(row.newPrice)}</b>
              </span>
            </li>)}</ul>}
        </section>
      </form>
    </Sheet>
    <ToastRegion toasts={toasts.items} onDismiss={toasts.dismiss} />
  </>;
}
