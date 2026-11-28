"use client";

export function OpenOnboard({ children, className }: { children: string; className?: string }) {
  return (
    <button
      className={className}
      type="button"
      onClick={() => window.dispatchEvent(new Event("pulso-onboard"))}
    >
      {children}
    </button>
  );
}
