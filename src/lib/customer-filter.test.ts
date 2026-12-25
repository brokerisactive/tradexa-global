import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { filterCustomersByAdmin, parseCustomerAdminFilter } from "./customer-filter.ts";

const rows = [
  { id: "a", adminUserId: "admin-1" },
  { id: "b", adminUserId: "admin-2" },
  { id: "c", adminUserId: null },
];

describe("customer admin filter", () => {
  it("parses All, Unreferred, and a specific Admin", () => {
    assert.equal(parseCustomerAdminFilter(undefined), "all");
    assert.equal(parseCustomerAdminFilter("unreferred"), "unreferred");
    assert.equal(parseCustomerAdminFilter("admin-1"), "admin-1");
  });

  it("filters Customers by linked Admin", () => {
    assert.deepEqual(
      filterCustomersByAdmin(rows, "all").map((row) => row.id),
      ["a", "b", "c"],
    );
    assert.deepEqual(
      filterCustomersByAdmin(rows, "unreferred").map((row) => row.id),
      ["c"],
    );
    assert.deepEqual(
      filterCustomersByAdmin(rows, "admin-1").map((row) => row.id),
      ["a"],
    );
  });
});
