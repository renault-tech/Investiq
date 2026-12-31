export function Logo({ size = 30 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="flex items-center justify-center flex-shrink-0 font-bold tracking-[-.05em] bg-[var(--accent)] text-[var(--on-accent)]"
      style={{ width: size, height: size, borderRadius: size * 0.3, fontSize: size * 0.44 }}
    >
      iQ
    </span>
  );
}
