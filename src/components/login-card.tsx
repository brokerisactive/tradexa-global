import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { GROK_PROVIDERS, authClient, signIn } from "@/lib/auth/client";
import { claimDesk } from "@/lib/orders.functions";

export type Door = "client" | "staff";

const DOOR_KEY = "tradexa-door";

export function rememberDoor(door: Door) {
  try {
    sessionStorage.setItem(DOOR_KEY, door);
  } catch {
    /* storage unavailable */
  }
}

export function peekDoor(): Door | null {
  try {
    const value = sessionStorage.getItem(DOOR_KEY);
    return value === "client" || value === "staff" ? value : null;
  } catch {
    return null;
  }
}

export function clearDoor() {
  try {
    sessionStorage.removeItem(DOOR_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function DoorChooser() {
  return (
    <div className="w-full max-w-3xl">
      <div className="flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-xl bg-primary font-display text-lg text-primary-fg">
          T
        </span>
        <div>
          <p className="text-xs font-medium tracking-widest text-primary uppercase">Tradexa Global</p>
          <h1 className="font-display text-4xl leading-none">Choose a door</h1>
        </div>
      </div>
      <p className="mt-3 max-w-md text-sm text-muted">
        Clients and staff sign in in different places. A client book never opens the staff desk.
      </p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Link
          to="/login/client"
          className="rounded-2xl border border-border bg-surface p-5 hover:border-primary"
        >
          <p className="text-xs font-medium tracking-widest text-primary uppercase">Client</p>
          <h2 className="mt-2 font-display text-3xl leading-none">Your book</h2>
          <p className="mt-3 text-sm text-muted">
            Open an account or sign in to cash, positions, and your own orders.
          </p>
          <span className="mt-5 inline-flex h-11 items-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-fg">
            Client sign in
          </span>
        </Link>
        <Link
          to="/login/staff"
          className="rounded-2xl border border-border bg-surface p-5 hover:border-primary"
        >
          <p className="text-xs font-medium tracking-widest text-muted uppercase">Staff</p>
          <h2 className="mt-2 font-display text-3xl leading-none">The desk</h2>
          <p className="mt-3 text-sm text-muted">
            Admin and customer care. Every client, every order, care notes.
          </p>
          <span className="mt-5 inline-flex h-11 items-center rounded-xl border border-border px-4 text-sm font-medium">
            Staff sign in
          </span>
        </Link>
      </div>
    </div>
  );
}

export function LoginCard({ door }: { door: Door }) {
  const staff = door === "staff";
  const [mode, setMode] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prefix = staff ? "staff" : "client";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    rememberDoor(door);
    try {
      if (mode === "up") {
        const result = await authClient.signUp.email({
          name: name.trim(),
          email: email.trim(),
          password,
          callbackURL: "/",
        });
        if (result.error) throw new Error(result.error.message || "Could not create that account.");
        if (staff) await claimDesk();
      } else {
        const result = await authClient.signIn.email({
          email: email.trim(),
          password,
          callbackURL: "/",
        });
        if (result.error) throw new Error(result.error.message || "Those details did not match.");
        if (staff) await claimDesk();
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-5">
      <div className="flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-xl bg-primary font-display text-lg text-primary-fg">
          T
        </span>
        <div>
          <p className="text-xs font-medium tracking-widest text-primary uppercase">
            {staff ? "Staff door" : "Client door"}
          </p>
          <h1 className="font-display text-3xl leading-none">{staff ? "The desk" : "Your book"}</h1>
        </div>
      </div>
      <p className="mt-3 text-sm text-muted">
        {staff
          ? "Admin and customer care only. A client account will not open this desk."
          : "Sign in to your own cash and orders. Staff use the other door."}
      </p>
      <div className="mt-4 grid gap-2">
        {GROK_PROVIDERS.map((provider) => (
          <button
            key={provider.providerId}
            type="button"
            onClick={() => {
              rememberDoor(door);
              void signIn(provider.providerId, { callbackURL: "/" });
            }}
            className="h-11 rounded-xl border border-border text-sm hover:bg-surface-2"
          >
            Continue with {provider.label}
          </button>
        ))}
      </div>
      <form onSubmit={(event) => void submit(event)} className="mt-4 grid gap-2">
        {mode === "up" && (
          <>
            <label className="text-xs text-muted" htmlFor={`${prefix}-name`}>
              Name
            </label>
            <input
              id={`${prefix}-name`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
              required
            />
          </>
        )}
        <label className="text-xs text-muted" htmlFor={`${prefix}-email`}>
          Email
        </label>
        <input
          id={`${prefix}-email`}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
          required
        />
        <label className="text-xs text-muted" htmlFor={`${prefix}-password`}>
          Password
        </label>
        <input
          id={`${prefix}-password`}
          type="password"
          autoComplete={mode === "up" ? "new-password" : "current-password"}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          minLength={8}
          className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
          required
        />
        {error && <p className="text-sm text-down">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="mt-1 h-11 rounded-xl bg-primary font-medium text-primary-fg disabled:opacity-40"
        >
          {busy
            ? "Working…"
            : mode === "up"
              ? staff
                ? "Create staff account"
                : "Open account"
              : "Sign in"}
        </button>
      </form>
      <button
        type="button"
        onClick={() => {
          setMode((current) => (current === "in" ? "up" : "in"));
          setError(null);
        }}
        className="mt-3 text-sm text-muted hover:text-fg"
      >
        {mode === "up"
          ? "Already have an account? Sign in"
          : staff
            ? "Setting up the desk? Create the first admin"
            : "New here? Open an account"}
      </button>
      <p className="mt-4 border-t border-border pt-3 text-sm text-muted">
        {staff ? "Looking for your own book?" : "Work the desk?"}{" "}
        <Link to={staff ? "/login/client" : "/login/staff"} className="text-fg hover:text-primary">
          {staff ? "Client door" : "Staff door"}
        </Link>
      </p>
    </div>
  );
}
