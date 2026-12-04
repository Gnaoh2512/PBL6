import "./TableCardHeader.css";

/**
 * The one header every staff table card uses, all on a single row:
 *
 *   [icon  Title (count)]   [ search ]  [ filter ]  [ filter ]              [extra actions] [⟳ Làm mới]
 *
 * - icon + title are on the left, styled by .hc-card-title. Pages with a single table pass NO title:
 *   the header is then just filters + refresh.
 * - filters / search (children) sit right next to the title and stretch evenly
 *   (give a search box wrapClassName="tc-grow" so it gets more room than the selects)
 * - the refresh button is always on the far right (shown when `onRefresh` is passed)
 * - on narrow screens the filters drop to their own row below the title/refresh
 */
export default function TableCardHeader({ icon, title, subtitle = null, count, onRefresh, loading = false, actions = null, children = null }) {
  return (
    <div className="hc-card-header tc-head">
      {(title || subtitle) && (
        <div className="tc-titles">
          {title && (
            <div className="hc-card-title">
              {icon && <i className={`bi ${icon}`}></i>}
              <span>{title}</span>
              {count != null && <span className="tc-count">{count}</span>}
            </div>
          )}
          {subtitle && <div className="tc-sub">{subtitle}</div>}
        </div>
      )}
      {children && <div className="tc-filters m-fields">{children}</div>}
      {(actions || onRefresh) && (
        <div className="tc-head-actions">
          {actions}
          {onRefresh && (
            <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={onRefresh} disabled={loading}>
              <i className={`bi bi-arrow-clockwise ${loading ? "tc-spin" : ""}`}></i> Làm mới
            </button>
          )}
        </div>
      )}
    </div>
  );
}
