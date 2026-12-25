import { Link } from "react-router";
import { accountLabel, accountPath, roleName, rolesInWords } from "../lib/role-routes.js";
import "../styles/no-access.css";

// SCRUM-243: what a signed-in visitor with the wrong role sees instead of a page or an admin section. Nothing of the
// page is loaded or shown; the server answers 403 to the same account anyway. The link leads to the role's own page.
// `as` is the heading level: h1 when the page has no heading of its own, h2 under a page title.
export default function NoAccess({ roles, role, as: Heading = "h1" }) {
  const own = accountLabel(role);
  return <section className="no-access" role="alert" aria-labelledby="no-access-title">
    <Heading id="no-access-title" className="no-access-title">No access</Heading>
    <p>A {[].concat(roles).join(" or ")} account is required for this page.</p>
    <p className="no-access-detail">
      This page is for {rolesInWords(roles)}. You are signed in as a {roleName(role)}, so nothing on it is shown.
    </p>
    {own && <Link className="ui-button no-access-link" to={accountPath(role)}>Go to {own}</Link>}
  </section>;
}
