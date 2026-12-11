import { useCallback, useEffect, useMemo } from "react";
import { Link } from "react-router";
import ProductCard from "../components/ProductCard.jsx";
import HomeCategoryVisual from "../components/HomeCategoryVisual.jsx";
import { ErrorState, SkeletonState } from "../components/RequestStates.js";
import { fetchCategories, fetchProducts, isValidProduct } from "../lib/catalog-api.js";
import { productCountLabel } from "../lib/category-display.js";
import { categoryCards, dealProducts, heroProducts, popularProducts } from "../lib/home-sections.js";
import { safeImageUrl } from "../lib/product-display.js";
import { useRequest } from "../lib/useRequest.js";
import "../styles/products.css";
import "../styles/request-states.css";

function isValidCategory(category) {
  return Number.isInteger(category?.id) && typeof category.name === "string";
}

// The home page (SCRUM-143, TA feedback): a hero with a "Start shopping" button, the category cards, the deals and
// the popular products. One request loads the categories and one loads every product in popularity order; each
// section is cut from that list by lib/home-sections.js. The hero text and button show at once, before any request.
export default function HomePage() {
  const { status, data, error, run } = useRequest();

  const load = useCallback(() => run(
    async ({ signal }) => {
      const [categories, products] = await Promise.all([
        fetchCategories({ signal }),
        fetchProducts({ signal, sort: "popularity", order: "desc" })
      ]);
      return { categories, products };
    },
    { validate: ({ categories, products }) => categories.every(isValidCategory) && products.every(isValidProduct) }
  ), [run]);

  useEffect(() => { load(); }, [load]);

  const sections = useMemo(() => {
    if (status !== "success") return null;
    const deals = dealProducts(data.products);
    return {
      cards: categoryCards(data.categories, data.products),
      deals,
      popular: popularProducts(data.products, deals),
      hero: heroProducts(data.products, 3, data.categories)
    };
  }, [status, data]);
  const loading = status === "idle" || status === "loading";

  return (
    <div className="route-page home-page">
      <title>Siesta</title>
      <main id="main-content">
        <section className="home-hero" aria-labelledby="home-hero-title">
          <div className="home-hero-text">
            <p className="home-hero-eyebrow">Phones, laptops, audio and more</p>
            <h1 id="home-hero-title">Your next device is already here</h1>
            <p className="home-hero-lead">
              Top brands with clear prices and stock you can see before you buy.
            </p>
            <div className="home-hero-actions">
              <Link className="ui-button home-hero-start" to="/products">Start shopping</Link>
              {sections?.deals.length > 0 && <a className="ui-button ui-button--secondary" href="#deals">See the deals</a>}
            </div>
            <ul className="home-hero-notes" aria-label="Shopping features">
              <li><span aria-hidden="true">✓</span> Stock visibility</li>
              <li><span aria-hidden="true">✓</span> PDF invoices</li>
              <li><span aria-hidden="true">✓</span> Order tracking</li>
            </ul>
          </div>
          <div className="home-hero-visual" aria-hidden="true">
            {sections?.hero.map((product, index) => (
              <img key={product.id} className={`home-hero-shot home-hero-shot--${index + 1}`}
                src={safeImageUrl(product.imageUrl) ?? undefined} alt="" />
            ))}
          </div>
        </section>

        {loading && <SkeletonState label="Loading the store…" rows={3} />}
        <ErrorState error={error} onRetry={load} />

        {sections && sections.cards.length === 0 && (
          <p className="home-empty">No products available yet. Please check back soon.</p>
        )}

        {sections && sections.cards.length > 0 && (
          <section className="home-section" aria-labelledby="home-categories-title">
            <div className="home-section-head">
              <div className="home-section-copy">
                <h2 id="home-categories-title">Shop by category</h2>
                <p>Find the right device for your everyday.</p>
              </div>
              <Link to="/products">All products</Link>
            </div>
            <ul className="home-category-grid">
              {sections.cards.map(card => (
                <li key={card.id}>
                  <Link className="home-category-card" to={card.href}>
                    <HomeCategoryVisual card={card} />
                    <span className="home-category-copy">
                      <span className="home-category-name">{card.name}</span>
                      <span className="home-category-count">{productCountLabel(card.count)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {sections && sections.deals.length > 0 && (
          <section id="deals" className="home-section catalog-page" aria-labelledby="home-deals-title">
            <div className="home-section-head">
              <div className="home-section-copy">
                <h2 id="home-deals-title">Deals</h2>
                <p>Discounted products, biggest savings first.</p>
              </div>
            </div>
            <ul className="product-grid">
              {sections.deals.map(product => <ProductCard key={product.id} product={product} showDiscount />)}
            </ul>
          </section>
        )}

        {sections && sections.popular.length > 0 && (
          <section className="home-section catalog-page" aria-labelledby="home-popular-title">
            <div className="home-section-head">
              <div className="home-section-copy">
                <h2 id="home-popular-title">Popular right now</h2>
                <p>Explore the products customers are choosing.</p>
              </div>
              <Link to="/products">See all products</Link>
            </div>
            <ul className="product-grid">
              {sections.popular.map(product => <ProductCard key={product.id} product={product} />)}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
