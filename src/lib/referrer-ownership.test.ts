import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";

describe("referrer code ownership", () => {
  it("keeps Customer views free of a Customer-owned referrer code", () => {
    const files = [
      "src/components/customer-dashboard.tsx",
      "src/components/customer-settings.tsx",
      "src/components/customer-wallet.tsx",
      "src/components/customer-accounts.tsx",
      "src/lib/dashboard.types.ts",
    ];
    for (const file of files) {
      const text = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
      assert.equal(/referrer code/i.test(text), false, file);
      assert.equal(/referrerCode/.test(text), false, file);
    }
  });
});
