import { useRef, type ChangeEvent } from "react";
import { normalizeReferrerCode, referrerCursorAfterNormalize } from "@/lib/referrer-code";

export function ReferrerCodeInput({
  value,
  onChange,
  placeholder,
  className,
  required,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  required?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const raw = event.target.value;
    const cursor = event.target.selectionStart ?? raw.length;
    const next = normalizeReferrerCode(raw);
    const nextCursor = referrerCursorAfterNormalize(raw, cursor);
    onChange(next);
    requestAnimationFrame(() => {
      ref.current?.setSelectionRange(nextCursor, nextCursor);
    });
  }

  return (
    <input
      ref={ref}
      value={value}
      onChange={handleChange}
      placeholder={placeholder}
      className={className}
      required={required}
      autoCapitalize="characters"
      autoCorrect="off"
      spellCheck={false}
      inputMode="text"
    />
  );
}
