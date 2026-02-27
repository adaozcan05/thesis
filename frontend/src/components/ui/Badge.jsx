import "./Badge.css";

export default function Badge({
  children,
  variant = "default", // "default" | "accent" | "success" | "danger" | "owner" | "admin" | "editor" | "viewer"
  size = "sm",         // "sm" | "md"
  className = "",
}) {
  return (
    <span className={`badge badge-${variant} badge-${size} ${className}`}>
      {children}
    </span>
  );
}
