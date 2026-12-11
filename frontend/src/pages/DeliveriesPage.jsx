import { Navigate } from "react-router";

// Keep existing bookmarks working while delivery management lives in one panel.
export default function DeliveriesPage() {
  return <Navigate to="/manage/deliveries" replace />;
}
