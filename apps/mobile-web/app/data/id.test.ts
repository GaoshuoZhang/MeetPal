import { test } from "node:test";
import assert from "node:assert/strict";
import { newDraftId } from "./id.ts";

test("LAN HTTP can create independent UUID drafts without crypto.randomUUID", (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "crypto")!;
  const secureCrypto = crypto;
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    value: { getRandomValues: secureCrypto.getRandomValues.bind(secureCrypto) },
  });
  t.after(() => Object.defineProperty(globalThis, "crypto", original));
  const ids = new Set(Array.from({ length: 20 }, () => newDraftId()));
  assert.equal(ids.size, 20);
  for (const id of ids)
    assert.match(
      id,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
});
