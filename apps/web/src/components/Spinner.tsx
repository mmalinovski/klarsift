"use client";

interface SpinnerProps {
  label?: string;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<SpinnerProps["size"]>, string> = {
  xs: "vex-spinner-xs",
  sm: "vex-spinner-sm",
  md: "vex-spinner-md",
  lg: "vex-spinner-lg",
};

/**
 * Accessible indeterminate loading spinner built on the native <progress> element.
 * Respects prefers-reduced-motion and Windows High Contrast / forced-colors mode.
 */
export function Spinner({
  label = "Loading",
  size = "sm",
  className = "",
}: SpinnerProps) {
  return (
    <progress
      aria-label={label}
      className={`vex-spinner ${SIZE_CLASSES[size]} ${className}`.trim()}
    />
  );
}
