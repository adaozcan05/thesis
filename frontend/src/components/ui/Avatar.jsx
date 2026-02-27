import "./Avatar.css";

export default function Avatar({
  name = "",
  url,
  size = "md", // "sm" | "md" | "lg"
  className = "",
}) {
  const initial = name?.[0]?.toUpperCase() || "?";

  if (url) {
    return (
      <img
        className={`avatar avatar-${size} ${className}`}
        src={url}
        alt={name}
      />
    );
  }

  return (
    <span className={`avatar avatar-${size} avatar-initial ${className}`}>
      {initial}
    </span>
  );
}
