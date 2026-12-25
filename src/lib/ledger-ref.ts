export function makeLedgerRef(now = new Date(), entropy = Math.random()) {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let n = Math.floor(entropy * 1_000_000_000);
  let suffix = "";
  for (let i = 0; i < 6; i += 1) {
    suffix = alphabet[n % alphabet.length] + suffix;
    n = Math.floor(n / alphabet.length);
  }
  return `TX-${y}${m}${d}-${suffix}`;
}

export function convertAmount(amount: number, rate: number) {
  return Math.round(amount * rate * 10000) / 10000;
}
