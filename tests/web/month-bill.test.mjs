// node --test --experimental-strip-types tests/web/month-bill.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { addMonth, billsFor, isMonth, itemsFor, monthRef, readAmount } from "../../src/lib/month-bill.ts";

const TZ = "Asia/Singapore";
const b = (over) => ({ id: "x", contact: "p", student: "Ravi", service: "Piano", cents: 6000, start: "2027-01-04T08:00:00Z", status: "confirmed", ...over });

test("adds up each customer's month, child by child", () => {
  const [one] = billsFor([b(), b({ start: "2027-01-11T08:00:00Z" }), b({ student: "Anu", cents: 4550, status: "no_show" })], "2027-01", TZ);
  assert.equal(one.total, 16550); assert.equal(one.count, 3); assert.equal(one.missed, 1);
  assert.deepEqual(one.lines[0], { description: "Piano for Ravi, January 2027 (4, 11 Jan)", quantity: 2, cents: 6000 });
});

test("the day on the invoice is the day in Singapore", () => {
  assert.match(billsFor([b({ start: "2026-12-31T17:00:00Z" })], "2027-01", TZ)[0].lines[0].description, /\(1 Jan\)/);
});

test("the worked-out amount is itemised, a typed one is a single line", () => {
  const [one] = billsFor([b(), b({ student: "Anu" })], "2027-01", TZ);
  assert.equal(itemsFor(one, 12000, "2027-01", "Lessons").length, 2);
  assert.deepEqual(itemsFor(one, 20000, "2027-01", "Lessons"), [{ description: "Lessons for Ravi and Anu, January 2027", quantity: 1, cents: 20000 }]);
});

test("descriptions always fit, and months and amounts are read strictly", () => {
  const long = billsFor([b({ service: "S".repeat(150), student: "N".repeat(80) })], "2027-01", TZ)[0];
  assert.ok(long.lines[0].description.length <= 200);
  assert.equal(monthRef("2027-01"), "Monthly invoice: January 2027"); assert.equal(addMonth("2026-12", 1), "2027-01"); assert.equal(addMonth("2027-01", -1), "2026-12");
  for (const bad of ["2027-13", "2027-1", "x", null]) assert.equal(isMonth(bad), false);
  assert.equal(readAmount("$1,200.5"), 120050); assert.equal(readAmount("45.5"), 4550);
  for (const bad of ["", "0", "-5", "abc", "1.234", "1e5"]) assert.equal(readAmount(bad), null, bad);
});
