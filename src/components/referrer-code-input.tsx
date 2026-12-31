import { forwardRef, useRef, type ChangeEvent } from "react";
import { normalizeReferrerCode, referrerCursorAfterNormalize } from "@/lib/referrer-code";

export const ReferrerCodeInput = forwardRef<
  HTMLInputElement,
  {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    className?: string;
    required?: boolean;
    invalid?: boolean;
  }
>(function ReferrerCodeInput({ value, onChange, placeholder, className, required, invalid }, forwardedRef) {
  const innerRef = useRef<HTMLInputElement>(null);

  function setRefs(node: HTMLInputElement | null) {
    innerRef.current = node;
    if (typeof forwardedRef === "function") forwardedRef(node);
    else if (forwardedRef) forwardedRef.current = node;
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const raw = event.target.value;
    const cursor = event.target.selectionStart ?? raw.length;
    const next = normalizeReferrerCode(raw);
    const nextCursor = referrerCursorAfterNormalize(raw, cursor);
    onChange(next);
    requestAnimationFrame(() => {
      innerRef.current?.setSelectionRange(nextCursor, nextCursor);
    });
  }

  return (
    <input
      ref={setRefs}
      value={value}
      onChange={handleChange}
      placeholder={placeholder}
      className={className}
      required={required}
      aria-invalid={invalid || undefined}
      autoCapitalize="characters"
      autoCorrect="off"
      spellCheck={false}
      inputMode="text"
    />
  );
});
