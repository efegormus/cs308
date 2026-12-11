import test from "node:test";
import assert from "node:assert/strict";
import { DELIVERY_CHANGED, deliveryPreview, deliveryAction, deliveryAddress, isDeliveryConflict } from "./product-workload.js";

test("preview counts only the two pending delivery states",()=>{
  assert.deepEqual(deliveryPreview([{status:"Processing"},{status:"InTransit"},{status:"Processing"},{status:"Delivered"},{status:"Cancelled"}]),{processing:2,inTransit:1});
});
test("an empty preview does not invent counts",()=>assert.deepEqual(deliveryPreview(),{processing:0,inTransit:0}));
test("shipping requires the server capability and processing status",()=>{
  assert.deepEqual(deliveryAction({status:"Processing",canShip:true}),{status:"InTransit",label:"Mark in transit"});
  assert.equal(deliveryAction({status:"Processing",canShip:false}),null);
});
test("delivery requires the server capability and in-transit status",()=>{
  assert.deepEqual(deliveryAction({status:"InTransit",canDeliver:true}),{status:"Delivered",label:"Mark delivered"});
  assert.equal(deliveryAction({status:"InTransit",canDeliver:false}),null);
});
test("terminal or inconsistent states never offer a mutation",()=>{
  for(const status of ["Delivered","Cancelled","Unknown"])assert.equal(deliveryAction({status,canShip:true,canDeliver:true}),null);
  assert.equal(deliveryAction({status:"Processing",canDeliver:true}),null);
});


test("old demo address labels are hidden without altering a real shipping address", () => {
  assert.equal(deliveryAddress("Demo address, Istanbul"), "Istanbul");
  assert.equal(deliveryAddress("Second demo address, Istanbul"), "Istanbul");
  assert.equal(deliveryAddress("Atatürk Mahallesi, Örnek Sokak 12, İstanbul"), "Atatürk Mahallesi, Örnek Sokak 12, İstanbul");
  assert.equal(deliveryAddress("Demo Street 12, Istanbul"), "Demo Street 12, Istanbul");
});

test("only a 409 counts as a delivery changed somewhere else (SCRUM-222)", () => {
  assert.equal(isDeliveryConflict({ status: 409 }), true);
  for (const error of [{ status: 400 }, { status: 404 }, { status: 500 }, null, undefined]) assert.equal(isDeliveryConflict(error), false);
  assert.match(DELIVERY_CHANGED, /list was refreshed/);
});
