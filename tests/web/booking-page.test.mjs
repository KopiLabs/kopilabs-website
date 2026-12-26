// node --test --experimental-strip-types tests/web/booking-page.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanUrl, readPage, readShopfront, socialOf } from "../../src/lib/shopfronts.ts";

test("only normal web addresses are kept", () => {
  assert.equal(cleanUrl(" instagram.com/kopi "), "https://instagram.com/kopi");
  assert.equal(cleanUrl("https://forms.gle/a?b=1&c=2"), "https://forms.gle/a?b=1&c=2");
  for (const bad of ["", "javascript:alert(1)", "data:text/html,x", "https://a:b@c.com", "two words.com", "localhost", "http://127.0.0.1/", `a.com/${"x".repeat(300)}`])
    assert.equal(cleanUrl(bad), null, bad);
});

test("whatever is saved can be drawn", () => {
  for (const raw of [null, undefined, 7, "x", [], { line: 5, links: "x" }, { links: [null, 3, { url: "javascript:alert(1)" }] }])
    assert.deepEqual(readPage(raw), { line: "", links: [] });
  assert.equal(readPage({ links: Array(9).fill({ name: "a", url: "a.com" }) }).links.length, 5);
  for (const old of ["simple", "stall", undefined, "toString"]) assert.equal(readShopfront(old), "clean");
  assert.equal(readShopfront("night"), "night");
});

test("social links are recognised by their real address", () => {
  assert.equal(socialOf("https://www.instagram.com/x").id, "instagram");
  assert.equal(socialOf("https://youtu.be/x").id, "youtube");
  assert.equal(socialOf("https://notinstagram.com/x"), null);
});
