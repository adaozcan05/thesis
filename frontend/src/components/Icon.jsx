// aria-hidden, so icon-only buttons need an aria-label
export default function Icon({ name, filled = false, className = "" }) {
  return (
    <span className={`icon ${filled ? "icon-filled" : ""} ${className}`} aria-hidden="true">
      {name}
    </span>
  );
}
