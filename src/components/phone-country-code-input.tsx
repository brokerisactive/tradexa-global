import { sanitizeDialCodeInput } from "@/lib/phone";

export function PhoneCountryCodeInput({
  value,
  onChange,
  invalid = false,
  id,
}: {
  value: string;
  onChange: (digits: string) => void;
  invalid?: boolean;
  id?: string;
}) {
  return (
    <div
      className={`flex h-11 items-center rounded-xl border bg-surface-2 px-3 outline-none focus-within:border-primary ${
        invalid ? "border-down" : "border-border"
      }`}
    >
      <span className="pr-1 text-sm text-fg" aria-hidden="true">
        +
      </span>
      <input
        id={id}
        value={value}
        onChange={(event) => onChange(sanitizeDialCodeInput(event.target.value))}
        onPaste={(event) => {
          event.preventDefault();
          onChange(sanitizeDialCodeInput(event.clipboardData.getData("text")));
        }}
        inputMode="numeric"
        autoComplete="tel-country-code"
        pattern="[0-9]*"
        maxLength={4}
        aria-label="Phone country code"
        aria-invalid={invalid || undefined}
        className="h-full min-w-0 flex-1 bg-transparent outline-none"
        required
      />
    </div>
  );
}
