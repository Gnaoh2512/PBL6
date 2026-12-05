import "./DetailModal.css";

/**
 * Building blocks for the staff detail modals so maintenance, service-request and room-cleaning
 * details all share one layout: progress steps, info tiles, text blocks.
 */

/** steps: [{ label, icon }], current: index of the active step. Pass `canceled` to hide the line of progress. */
export function DetailSteps({ steps, current, label = "Tiến độ xử lý" }) {
  return (
    <ol className="dm-steps" aria-label={label}>
      {steps.map((step, i) => (
        <li key={step.label} className={`dm-step ${i <= current ? "is-done" : ""} ${i === current ? "is-current" : ""}`} aria-current={i === current ? "step" : undefined}>
          <span className="dm-step-dot">
            <i className={`bi ${i < current ? "bi-check-lg" : step.icon}`}></i>
          </span>
          {step.label}
        </li>
      ))}
    </ol>
  );
}

export function DetailTiles({ children }) {
  return <div className="dm-tiles">{children}</div>;
}

/** One tile: icon + small label + value. `wide` spans both columns. */
export function DetailTile({ icon, label, children, wide = false, title }) {
  return (
    <div className="dm-tile" style={wide ? { gridColumn: "1 / -1" } : undefined}>
      <div className="dm-tile-icon">
        <i className={`bi ${icon}`}></i>
      </div>
      <div className="dm-tile-body">
        <div className="dm-label">{label}</div>
        <div className="dm-value" title={title}>
          {children}
        </div>
      </div>
    </div>
  );
}

/** Person tile: round initial instead of an icon (empty = dashed circle). */
export function DetailPersonTile({ label, name, emptyText = "Chưa phân công", wide = true }) {
  return (
    <div className="dm-tile" style={wide ? { gridColumn: "1 / -1" } : undefined}>
      <div className={`dm-avatar ${name ? "" : "is-empty"}`}>{name ? String(name).trim().charAt(0).toUpperCase() : <i className="bi bi-person-dash"></i>}</div>
      <div className="dm-tile-body">
        <div className="dm-label">{label}</div>
        <div className="dm-value">{name || emptyText}</div>
      </div>
    </div>
  );
}

/** Text block with a coloured left edge. tone: "" | "success" | "danger" */
export function DetailBlock({ label, icon, tone = "", children }) {
  return (
    <div className={`dm-block ${tone ? `is-${tone}` : ""}`}>
      <div className="dm-label">
        {icon && <i className={`bi ${icon}`}></i>} {label}
      </div>
      <p>{children}</p>
    </div>
  );
}
