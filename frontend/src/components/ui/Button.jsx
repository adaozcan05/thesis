import "./Button.css";

export default function Button({
  children,
  variant = "default", // "default" | "primary" | "danger" | "ghost" | "icon"
  size = "md",         // "sm" | "md" | "lg"
  disabled = false,
  loading = false,
  className = "",
  ...props
}) {
  return (
    <button
      className={`btn btn-${variant} btn-${size} ${loading ? "btn-loading" : ""} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <span className="btn-spinner" />}
      {children}
    </button>
  );
}
