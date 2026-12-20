export default function Kpi({ label, value, note, tone }) {
  return (
    <div className="kpi">
      <dt>{label}</dt>
      <dd className={`kpi-value num ${tone ? `tone-${tone}` : ""}`}>{value}</dd>
      {note && <dd className="kpi-note">{note}</dd>}
    </div>
  );
}

