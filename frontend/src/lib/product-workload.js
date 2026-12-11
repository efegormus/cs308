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
