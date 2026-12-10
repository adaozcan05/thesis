/** The masthead every page opens with: a kicker line, the title, a one-line standfirst and actions. */
export default function PageHeader({ kicker, title, children, actions }) {
  return (
    <header className="masthead">
      <div className="masthead-text">
        {kicker && <p className="kicker">{kicker}</p>}
        <h1>{title}</h1>
        {children && <p className="standfirst">{children}</p>}
      </div>
      {actions && <div className="masthead-actions">{actions}</div>}
    </header>
  );
}
