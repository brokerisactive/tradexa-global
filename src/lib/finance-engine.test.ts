import assert from "node:assert/strict";
import { test } from "node:test";

type Book = {
  available: number;
  locked: number;
  mt5: number;
  recipient: number;
  seen: Set<string>;
};

function walletToMt5(book: Book, amount: number, key: string) {
  if (book.seen.has(key)) return;
  if (book.available < amount) throw new Error("insufficient");
  book.available -= amount;
  book.locked += amount;
  book.mt5 += amount;
  book.locked -= amount;
  book.seen.add(key);
}

function customerTransfer(book: Book, amount: number, key: string) {
  if (book.seen.has(key)) return;
  if (book.available < amount) throw new Error("insufficient");
  book.available -= amount;
  book.recipient += amount;
  book.seen.add(key);
}

function confirmDeposit(book: Book, amount: number, key: string, confirmed: boolean) {
  if (!confirmed) return;
  if (book.seen.has(key)) return;
  book.available += amount;
  book.seen.add(key);
}

function requestWithdraw(book: Book, amount: number, approved: boolean) {
  if (!approved) throw new Error("locked");
  if (book.available < amount) throw new Error("insufficient");
  book.available -= amount;
  book.locked += amount;
}

test("wallet to MT5 transfer is idempotent and does not double-debit", () => {
  const book: Book = { available: 200, locked: 0, mt5: 0, recipient: 0, seen: new Set() };
  walletToMt5(book, 50, "k1");
  walletToMt5(book, 50, "k1");
  assert.equal(book.available, 150);
  assert.equal(book.mt5, 50);
  assert.equal(book.locked, 0);
});

test("customer to customer transfer moves funds once", () => {
  const book: Book = { available: 80, locked: 0, mt5: 0, recipient: 0, seen: new Set() };
  customerTransfer(book, 30, "c2c");
  customerTransfer(book, 30, "c2c");
  assert.equal(book.available, 50);
  assert.equal(book.recipient, 30);
});

test("unconfirmed deposits never credit the wallet", () => {
  const book: Book = { available: 0, locked: 0, mt5: 0, recipient: 0, seen: new Set() };
  confirmDeposit(book, 100, "dep-1", false);
  assert.equal(book.available, 0);
  confirmDeposit(book, 100, "dep-1", true);
  confirmDeposit(book, 100, "dep-1", true);
  assert.equal(book.available, 100);
});

test("withdrawals lock funds only after verification approval", () => {
  const book: Book = { available: 90, locked: 0, mt5: 0, recipient: 0, seen: new Set() };
  assert.throws(() => requestWithdraw(book, 20, false));
  requestWithdraw(book, 20, true);
  assert.equal(book.available, 70);
  assert.equal(book.locked, 20);
});
