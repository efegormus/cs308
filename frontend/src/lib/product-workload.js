// Counts refer to the dashboard preview, not a claim about unloaded deliveries.
export function deliveryPreview(deliveries = []) {
  return deliveries.reduce((counts, item) => {
    if (item.status === "Processing") counts.processing += 1;
    if (item.status === "InTransit") counts.inTransit += 1;
    return counts;
  }, { processing: 0, inTransit: 0 });
}

export function deliveryAction(delivery) {
  if (delivery.canShip && delivery.status === "Processing") return { status: "InTransit", label: "Mark in transit" };
  if (delivery.canDeliver && delivery.status === "InTransit") return { status: "Delivered", label: "Mark delivered" };
  return null;
}


// Older fixtures contain a placeholder rather than a street address. Keep the actual location;
// never rewrite a real customer's shipping address or the stored purchase snapshot.
export function deliveryAddress(address) {
  const sample = /^(?:Second\s+)?Demo address,\s*(.+)$/i.exec(address.trim());
  return sample ? sample[1] : address;
}

// SCRUM-222: a 409 on a delivery step means another tab or manager moved it first. The page reloads the list (a read
// only; the step itself is never sent again) and shows this sentence instead of the generic conflict text.
export const DELIVERY_CHANGED = "This delivery changed somewhere else. The list was refreshed.";

export function isDeliveryConflict(error) {
  return error?.status === 409;
}
