import React from "react";
import Paginated from "./TablePagination";
import { renderServiceStatusBadge } from "./ServiceStatusBadge";
import { formatVND, formatDateTime } from "../../services/api";
import "./ServiceHistoryList.css";

/**
 * Table of the services a guest has used during a stay (roomy, plain header).
 * items: usage rows ({ serviceName, categoryName, status, quantity, totalAmount, unitPrice, loyaltyBenefit, ... })
 * showUnitPrice: adds an "Đơn giá" column.
 * variant: "folio" = blue header, tighter cells, service + status take the free width (guest services bill).
 */
export default function ServiceHistoryList({ items = [], showUnitPrice = false, variant = "default" }) {
  return (
    <Paginated items={items}>
      {(pageRows, pager) => (
        <>
          <div className="u-scroll-x">
            <table className={`svc-history-table${variant === "folio" ? " is-folio" : ""}`}>
              <thead>
                <tr>
                  <th>Dịch vụ</th>
                  <th>Trạng thái</th>
                  <th className="col-qty">SL</th>
                  {showUnitPrice && <th className="col-money">Đơn giá</th>}
                  <th className="col-money">Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((u, idx) => {
                  const canceled = u.status === "CANCELED" || u.status === "CANCELLED";
                  const isBenefit = Boolean(u.loyaltyBenefit);
                  const total = u.totalAmount || u.totalPrice;
                  const unit = u.unitPrice || u.unitPriceApplied;
                  const when = u.usedAt || u.orderTime;
                  return (
                    <tr key={u.usageId ?? `benefit-${u.serviceRequestId ?? idx}`}>
                      <td className="col-name">
                        <div className="svc-history-name">
                          <span>{u.serviceName || u.benefitName}</span>
                          {isBenefit && (
                            <span className="hc-badge hc-badge-primary">
                              <i className="bi bi-gem"></i> Đặc quyền
                            </span>
                          )}
                        </div>
                        <div className="svc-history-meta">
                          {u.categoryName && <span>{u.categoryName} · </span>}
                          {when ? formatDateTime(when) : ""}
                        </div>
                      </td>
                      <td className="col-status">{renderServiceStatusBadge(u.status)}</td>
                      <td className="col-qty">{u.quantity ?? 1}</td>
                      {showUnitPrice && <td className="col-money">{isBenefit ? "—" : formatVND(unit)}</td>}
                      <td className="col-money">
                        <span className={`svc-history-amount ${canceled ? "is-canceled" : ""}`} title={canceled ? "Dịch vụ đã hủy, không tính tiền" : undefined}>
                          {isBenefit ? <span className={canceled ? "" : "u-text-success"}>Miễn phí</span> : formatVND(total)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {pager}
        </>
      )}
    </Paginated>
  );
}
