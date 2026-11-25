/** A number field that only hands its value on once the user is done: on
 *  Enter, on leaving the field, or after a short pause. While typing ("1" on
 *  the way to "12") or holding a spin arrow, nothing reruns; a value handed on
 *  at every keystroke reran the analysis each time, and the heavy redraw kept
 *  the browser's spin arrows repeating, so the numbers ran away. */

import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number;
  /** Called with a valid number inside [min, max] once the user is done. */
  onCommit: (v: number) => void;
  min?: number;
  max?: number;
  /** Pause after the last change before the value is handed on, ms. */
  delay?: number;
}

export default function DeferredNumberInput({
  value,
  onCommit,
  min,
  max,
  delay = 700,
  onBlur,
  onKeyDown,
  ...rest
}: Props) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  const [shownFor, setShownFor] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // A value changed elsewhere shows, unless the user is typing in the field.
  if (value !== shownFor && !focused) {
    setShownFor(value);
    setText(String(value));
  }

  const commit = (raw: string) => {
    clearTimeout(timer.current);
    const v = parseFloat(raw.replace(',', '.'));
    if (!Number.isFinite(v) || (min != null && v < min) || (max != null && v > max)) return false;
    if (v !== value) onCommit(v);
    return true;
  };

  return (
    <input
      {...rest}
      type="number"
      min={min}
      max={max}
      value={text}
      onFocus={(e) => {
        setFocused(true);
        rest.onFocus?.(e);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => commit(raw), delay);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit(text);
        onKeyDown?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        // Not a valid number: back to the value in use.
        if (!commit(text)) setText(String(value));
        onBlur?.(e);
      }}
    />
  );
}
