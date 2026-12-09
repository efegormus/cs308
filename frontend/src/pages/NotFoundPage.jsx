// SCRUM-205: the page for an address that no route matches (the catch-all route in App.jsx). It sits inside the normal
// site layout, so the header and footer are there, and gives two ways back: the home page and all products.
import { Link } from "react-router";
import "../styles/request-states.css";

export default function NotFoundPage() {
  return <div className="route-page catalog-page not-found-page">
    <title>Page not found | Siesta</title>
    <main id="main-content" className="purchase-layout">
      <div className="request-state request-state--empty">
        <h1 className="empty-title">Page not found</h1>
        <p className="empty-text">We could not find the page you asked for. The address may be misspelled or the page may have moved.</p>
        <p>
          <Link className="ui-button" to="/">Go to the home page</Link>{" "}
          <Link className="ui-button" to="/products">Browse all products</Link>
        </p>
      </div>
    </main>
  </div>;
}
