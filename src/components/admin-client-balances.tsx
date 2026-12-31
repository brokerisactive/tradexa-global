import { WalletAmount } from "@/components/wallet-amount";
import type { ReferredClient } from "@/lib/admin-clients.server";
import type { CurrencyMt5Total, CurrencyWalletTotal } from "@/lib/client-balances";

export function RefreshBalancesButton({
  busy,
  onRefresh,
}: {
  busy: boolean;
  onRefresh: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onRefresh}
      disabled={busy}
      className="inline-flex h-11 items-center rounded-xl border border-border px-4 text-sm disabled:opacity-40"
    >
      {busy ? "Refreshing…" : "Refresh balances"}
    </button>
  );
}

export function CurrencyTotalsSummary({
  title,
  walletTotals,
  mt5Totals,
}: {
  title: string;
  walletTotals: CurrencyWalletTotal[];
  mt5Totals: CurrencyMt5Total[];
}) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <h2 className="font-display text-xl">{title}</h2>
      {walletTotals.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No Real wallet balances yet.</p>
      ) : (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {walletTotals.map((row) => (
            <li key={row.currency} className="rounded-xl border border-border px-3 py-2 text-sm">
              <p className="text-xs text-muted">{row.currency} Real wallet</p>
              <p>
                Available <WalletAmount amount={row.available} kind="real" currency={row.currency} />
              </p>
              <p className="text-xs text-muted">
                Locked <WalletAmount amount={row.locked} kind="real" currency={row.currency} />
              </p>
            </li>
          ))}
        </ul>
      )}
      {mt5Totals.length > 0 && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {mt5Totals.map((row) => (
            <li key={`mt5-${row.currency}`} className="rounded-xl border border-border px-3 py-2 text-sm">
              <p className="text-xs text-muted">{row.currency} Real MT5</p>
              <p>
                Balance <WalletAmount amount={row.balance} kind="real" currency={row.currency} />
              </p>
              <p className="text-xs text-muted">
                Equity <WalletAmount amount={row.equity} kind="real" currency={row.currency} />
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ClientBalanceColumns({ client }: { client: ReferredClient }) {
  return (
    <div className="grid gap-2 text-sm sm:grid-cols-3">
      <div>
        <p className="text-xs text-muted">Real wallet</p>
        {client.walletBalances.length === 0 ? (
          <p className="text-muted">No wallet rows yet</p>
        ) : (
          <ul className="mt-1 grid gap-1">
            {client.walletBalances.map((row) => (
              <li key={row.currency}>
                {row.currency}{" "}
                <WalletAmount amount={row.available} kind="real" currency={row.currency} />
                <span className="text-xs text-muted">
                  {" "}
                  · locked <WalletAmount amount={row.locked} kind="real" currency={row.currency} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <p className="text-xs text-muted">Real MT5</p>
        {client.realMt5Accounts.length === 0 ? (
          <p className="text-muted">No Real MT5 account</p>
        ) : (
          <ul className="mt-1 grid gap-1">
            {client.realMt5Accounts.map((account) => (
              <li key={account.id}>
                {account.login} · {account.currency}{" "}
                <WalletAmount amount={account.balance} kind="real" currency={account.currency} />
                <span className="text-xs text-muted">
                  {" "}
                  · equity <WalletAmount amount={account.equity} kind="real" currency={account.currency} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <p className="text-xs text-muted">Demo</p>
        <p>
          <WalletAmount amount={client.demoCash} kind="demo" />
        </p>
      </div>
    </div>
  );
}

export function ClientBalanceDetail({ client }: { client: ReferredClient }) {
  return (
    <div className="mt-4 grid gap-4">
      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-display text-xl">Current Real wallet</h2>
        {client.walletBalances.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No wallet currency rows yet.</p>
        ) : (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {client.walletBalances.map((row) => (
              <li key={row.currency} className="rounded-xl border border-border px-3 py-2 text-sm">
                <p className="text-xs text-muted">{row.currency}</p>
                <p>
                  Available <WalletAmount amount={row.available} kind="real" currency={row.currency} />
                </p>
                <p className="text-xs text-muted">
                  Locked <WalletAmount amount={row.locked} kind="real" currency={row.currency} />
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-display text-xl">Real MT5 accounts</h2>
        {client.realMt5Accounts.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No Real MT5 accounts yet.</p>
        ) : (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {client.realMt5Accounts.map((account) => (
              <li key={account.id} className="rounded-xl border border-border px-3 py-2 text-sm">
                <p className="text-xs text-muted">
                  {account.login} · {account.currency}
                </p>
                <p>
                  Balance <WalletAmount amount={account.balance} kind="real" currency={account.currency} />
                </p>
                <p className="text-xs text-muted">
                  Equity <WalletAmount amount={account.equity} kind="real" currency={account.currency} />
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-display text-xl">Demo</h2>
        <p className="mt-2 text-sm">
          <WalletAmount amount={client.demoCash} kind="demo" />
        </p>
      </section>
    </div>
  );
}
