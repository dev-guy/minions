import React, { useRef, type ComponentPropsWithoutRef } from "react";

type NumberStepperProps = Omit<ComponentPropsWithoutRef<"input">, "type"> & {
  stepLabel: string;
};

export function NumberStepper({
  stepLabel,
  step = 1,
  ...inputProps
}: NumberStepperProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  function nudge(direction: -1 | 1) {
    const input = inputRef.current;
    if (!input || input.matches(":disabled") || input.readOnly) return;
    const previous = input.value;
    // Let the native input enforce the step grid and min/max. Notify React
    // and the parent form just as a typed edit would.
    if (direction === -1) input.stepDown();
    else input.stepUp();
    if (input.value !== previous) {
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  const disabled = inputProps.disabled || inputProps.readOnly || step === "any";
  // Size the field to the longest value it can hold, so a 2-digit setting
  // doesn't get the same wide box as a 7-digit one.
  // With no max, leave room for free entry.
  const digits =
    inputProps.max == null
      ? 6
      : Math.max(
          3,
          String(inputProps.max).length,
          String(inputProps.min ?? "").length,
        );

  return (
    <span
      className="number-stepper"
      style={{ "--number-stepper-digits": digits } as React.CSSProperties}
    >
      <button
        type="button"
        className="secondary number-stepper-button"
        aria-label={`Decrease ${stepLabel}`}
        disabled={disabled}
        onClick={() => nudge(-1)}
      >
        <span aria-hidden="true">−</span>
      </button>
      <input
        {...inputProps}
        ref={inputRef}
        type="number"
        inputMode={inputProps.inputMode ?? "numeric"}
        step={step}
      />
      <button
        type="button"
        className="secondary number-stepper-button"
        aria-label={`Increase ${stepLabel}`}
        disabled={disabled}
        onClick={() => nudge(1)}
      >
        <span aria-hidden="true">+</span>
      </button>
    </span>
  );
}
