// node --test --experimental-strip-types tests/web/inbox-door.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { inboxDoor } from "../../src/lib/inbox-door.ts";

const A = "10000000-0000-0000-0000-00000000000a", B = "10000000-0000-0000-0000-00000000000b";
const C = "30000000-0000-0000-0000-0000000000a1";

test("a member is switched to the business and shown the chat", () => {
  assert.deepEqual(inboxDoor([A, B], B, C), { business: B, path: `/dashboard/inbox?c=${C}` });
  assert.deepEqual(inboxDoor([A], A.toUpperCase(), null), { business: A, path: "/dashboard/inbox" });
});

test("a non-member can't switch: the picker, no business set", () => {
  assert.deepEqual(inboxDoor([A], B, C), { business: null, path: "/dashboard/choose" });
  assert.deepEqual(inboxDoor([], A, C), { business: null, path: "/dashboard/choose" });
});

test("a bad business or chat id is never used", () => {
  for (const bad of [null, "", "x", `${A}x`, `${A}' or 1=1`, "../dashboard"])
    assert.equal(inboxDoor([A], bad, C).business, null);
  assert.equal(inboxDoor([A], A, "../../x").path, "/dashboard/inbox");
});
