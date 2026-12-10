/** A Material Symbols glyph. Decorative: pair it with visible text or an aria-label on the button. */
export default function Icon({ name, filled = false, className = "" }) {
  return (
    <span className={`icon ${filled ? "icon-filled" : ""} ${className}`} aria-hidden="true">
      {name}
    </span>
  );
}
