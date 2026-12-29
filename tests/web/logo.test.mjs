// node --test --experimental-strip-types tests/web/logo.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { logoType, logoUrl } from "../../src/lib/logo.ts";

const A = "10000000-0000-0000-0000-00000000000a", B = "10000000-0000-0000-0000-00000000000b", F = "50000000-0000-0000-0000-000000000001";
process.env.SUPABASE_URL = "https://db.test";

test("only a file in the business's own folder is shown", () => {
  assert.equal(logoUrl(A, { logo: `${A}/${F}.png` }), `https://db.test/storage/v1/object/public/business-logos/${A}/${F}.png`);
  for (const bad of [null, "x", {}, { logo: 7 }, { logo: `${B}/${F}.png` }, { logo: `${A}/${F}.svg` }, { logo: `${A}/../${F}.png` }, { logo: "https://evil.test/x.png" }, { logo: `${A}/${F}.png?x` }])
    assert.equal(logoUrl(A, bad), null, JSON.stringify(bad));
});

test("a file is judged by its first bytes, not its name", () => {
  const bytes = (...b) => new Uint8Array([...b, ...Array(12).fill(0)]);
  assert.equal(logoType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)).ext, "png");
  assert.equal(logoType(bytes(0xff, 0xd8, 0xff, 0xe0)).ext, "jpg");
  assert.equal(logoType(new TextEncoder().encode("RIFF0000WEBPVP8 ")).ext, "webp");
  for (const bad of ["<svg xmlns=", "RIFF0000WAVEfmt ", "", "%PDF-1.7"]) assert.equal(logoType(new TextEncoder().encode(bad)), null, bad);
});
