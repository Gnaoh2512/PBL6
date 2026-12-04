"""Build immutable Azure Bay production grounding catalog (`azure-bay-production-2026-12-02-v1`).

Combines:
- All 42 verified hotel policy facts (31 question rules) migrated from the audited
  10-policy Azure Bay policy suite (`POL-01`..`POL-10`) with exact Unicode spans
  re-bound onto `knowledge/policies/approved/pol-01..pol-10.md`.
- 7 database-grounded catalog facts (7 question rules) bound directly to
  `knowledge/faq/general.md`, `knowledge/faq/room-catalog.md`, and
  `knowledge/services/usage-guide.md` (verified against `dummy_data.sql` V4:
  4 room types, 15 active services in 4 categories, 4 loyalty tiers; zero
  unverified facilities such as swimming pool, gym, or parking).

Supports both `--retrieval-mode bm25` (offline SQLite FTS5 snapshot) and
`--retrieval-mode hybrid` (paired FTS5 + Qdrant snapshot).
"""

import argparse
import copy
import json
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from app.azure_bay_preflight import ReadOnlyPairedIndex  # noqa: E402
from app.indexing import ChunkingConfig, EmbeddingProfile  # noqa: E402
from app.ingestion.snapshot import ROOT  # noqa: E402
from app.ingestion.snapshot import build as build_bm25_snapshot  # noqa: E402
from app.orchestration.verification.artifacts import source_view  # noqa: E402
from app.orchestration.verification.catalog import (  # noqa: E402
    VerifiedCatalog,
    canonical,
    digest,
    review_hash,
)
from app.orchestration.verification.publisher import build_source_receipts  # noqa: E402
from app.retrieval.index import KnowledgeIndex  # noqa: E402
from app.schemas.verification import CatalogData, QuestionRule, Source, Template  # noqa: E402

POLICY_TODAY = date(2026, 12, 2)
POLICY_CATALOG_SPEC = ROOT / "knowledge/policies/approved/policy-catalog-spec.json"
BASE_DEMO_CATALOG = POLICY_CATALOG_SPEC
DEFAULT_RELEASE = "azure-bay-production-2026-12-02-v1"
AUTHORITY = "user-azure-bay"
DECISION_ID = "dec-azure-bay-production-2026-12-02-v1"
OLD_QUALIFIER = "azure-bay-only"
NEW_QUALIFIER = "azure-bay-official"
OLD_SUBJECT = "demo-hotel"
NEW_SUBJECT = "azure-bay-hotel"

# Exact substring anchors for the 42 migrated policy facts against knowledge/policies/approved/*.md
POLICY_SPAN_ANCHORS: dict[str, str] = {
    "pol01-min-stay-nights-v1": "Ngày trả phải sau ngày nhận, tối thiểu một đêm",
    "pol01-rooms-per-request-v1": "Mỗi yêu cầu chọn một phòng",
    "pol01-hold-window-v1": "Cửa sổ giữ chỗ kết thúc tại lúc tạo đơn +15 phút (UTC+07:00).",
    "pol01-late-arrival-after-22-v1": (
        "Đến sau 22:00 cần thỏa thuận tiếp nhận trước; không có lời hứa tiếp nhận 24/7."
    ),
    "pol01-modify-quote-validity-v1": "Báo giá hiệu lực 15 phút từ lúc phát hành.",
    "pol02-standard-hours-v1": (
        "giờ UTC+07:00: nhận từ 14:00 ngày đến, trả không muộn hơn 12:00 ngày đi."
    ),
    "pol02-early-checkin-06-10-v1": "Từ 06:00 đến trước 10:00: 50%",
    "pol02-early-checkin-10-14-v1": "từ 10:00 đến trước 14:00: 30%",
    "pol02-late-checkout-12-15-v1": "sau 12:00 đến 15:00 tính 30%",
    "pol02-late-checkout-15-18-v1": "sau 15:00 đến 18:00 tính 50%",
    "pol03-deposit-rate-v1": (
        "Cọc bằng 30% tổng tiền phòng sau giảm phòng/voucher được chấp nhận, "
        "trước thuế/dịch vụ, làm tròn HALF_UP đến VND nguyên."
    ),
    "pol03-demo-tax-rate-v1": (
        "Thuế GTGT (Tax) = làm tròn HALF_UP[10% × (G+S+E)] đến VND nguyên, trước giảm hóa đơn."
    ),
    "pol04-cancel-3days-plus-v1": "d≥3: hoàn 100%",
    "pol04-cancel-1-2days-v1": "d=1 hoặc 2: 50%",
    "pol04-cancel-same-day-v1": "d≤0 nhưng chưa nhận phòng: 0% của phần cọc hiệu dụng",
    "pol05-refund-review-sla-v1": "Mục tiêu kiểm tra ≤3 ngày làm việc từ mốc hồ sơ đủ",
    "pol05-refund-dispatch-sla-v1": (
        "mục tiêu gửi lệnh ≤5 ngày làm việc từ mốc được người có thẩm quyền duyệt."
    ),
    "pol06-infant-counts-as-guest-v1": "Mỗi người, kể cả trẻ sơ sinh, tính một chỗ.",
    "pol06-min-representative-age-v1": (
        "Người đại diện phải đủ 18 tuổi tại ngày nhận phòng, người dưới 18 cần giám hộ đi cùng."
    ),
    "pol07-pets-allowed-default-v1": "Mặc định không tiếp nhận thú cưng trong booking thông thường.",
    "pol08-in-stay-requires-checkin-v1": (
        "Dịch vụ trong kỳ lưu trú cần booking đã thực nhận phòng; "
        "trước nhận phòng như Airport Transfer do nhân viên xử lý riêng."
    ),
    "pol08-cancel-service-before-start-v1": (
        "Được nhân viên xác nhận hủy trước bắt đầu: không thu hoặc hoàn phần trả trước, "
        "gồm thuế đã thu tương ứng, tách khỏi phí hủy phòng."
    ),
    "pol09-complaint-ack-sla-v1": "Mục tiêu xác nhận tiếp nhận ≤24 giờ liên tục",
    "pol09-complaint-direction-sla-v1": (
        "hướng xử lý ≤3 ngày làm việc từ mốc nhận, kể cả hồ sơ còn thiếu."
    ),
    "pol09-complaint-conclusion-sla-v1": "Mục tiêu kết luận ban đầu ≤7 ngày làm việc từ mốc đủ.",
    "pol10-log-retention-v1": (
        "Theo UTC+07:00, log gốc đã làm sạch tối đa 14 ngày liên tục từ lúc log được tạo."
    ),
    "pol10-backup-retention-v1": (
        "Bản sao lưu dữ liệu (DB/snapshot/backup) không chứa log được lưu giữ tối đa "
        "30 ngày lịch theo chu kỳ vận hành (hết ngày địa phương UTC+07:00)"
    ),
    "pol10-restore-copy-retention-v1": (
        "Bản sao tạm để khôi phục tối đa 24 giờ từ lúc tạo và không vượt hạn gốc "
        "sớm nhất của dữ liệu bên trong."
    ),
    "pol01-arrival-before-creation-v1": (
        "Booking thông thường chỉ nhận ngày đến sau ngày tạo; ngày đến trước ngày tạo bị từ chối."
    ),
    "pol01-same-day-auto-confirmed-v1": (
        "Cùng ngày hoặc walk-in cần nhân viên xác nhận giờ tiếp nhận, phòng, báo giá "
        "và thanh toán. Chưa có cutoff cố định: không mặc định còn phòng hoặc được nhận trước 22:00"
    ),
    "pol01-modify-quote-version-deadline-v1": (
        "Báo giá hiệu lực 15 phút từ lúc phát hành. Khách phải chấp nhận đúng phiên bản "
        "báo giá và đủ khoản bổ sung theo thời điểm giao dịch đáng tin trước hạn; "
        "bằng hạn là quá hạn. Không dùng chấp nhận phiên bản báo giá cũ cho phiên bản báo giá mới."
    ),
    "pol01-expired-modify-quote-original-v1": (
        "Từ chối, không chấp nhận hoặc hết hạn thiếu tiền/chấp nhận: bỏ riêng phần sửa, "
        "không tự hủy/phạt booking gốc. Khoản bổ sung chưa được áp dụng là tiền chưa phân bổ, "
        "hoàn sau xác minh, không phí hủy"
    ),
    "pol01-cancel-while-modify-pending-v1": (
        "Sửa chưa có hiệu lực: hủy trên ngày đến/cọc/phiên bản gốc và chấm dứt báo giá "
        "đang chờ. Sửa đã có hiệu lực: dùng ngày đến/cọc/phiên bản đã chốt. Không thu hai phí hủy."
    ),
    "pol03-deposit-discount-basis-v1": (
        "Cọc=làm tròn HALF_UP[30%×max(G−A_room,0)] VND nguyên, không dùng A_bill thay A_room."
    ),
    "pol03-demo-invoice-formula-v1": (
        "Ví dụ G=1.700.000, S=360.000, E=0: toàn bộ giảm 100.000 VND là giảm phòng, "
        "A_room=A_bill=100.000, A_other=0. Tax=206.000, Bill=2.166.000, cọc=480.000; "
        "nếu đã nộp cọc đó thì còn thu 1.686.000."
    ),
    "pol03-advance-vs-overpayment-v1": (
        "Ứng trước vượt cọc yêu cầu khác với thu thừa hóa đơn: phần ứng trước có thể "
        "giữ làm khoản ứng trước cho Bill nếu khách đồng ý."
    ),
    "pol03-modify-increase-topup-v1": (
        "D_held là cọc phòng khả dụng: tiền thực đã thu còn giữ, không tính phần đã hoàn "
        "và không tính phần đã dành cho lệnh hoàn hoặc chỉ thị tài chính khác. "
        "Không dùng tiền dịch vụ/phí tự bù cọc. Cần bổ sung=max(D_new−D_held,0); "
        "không thu cọc cũ lần hai."
    ),
    "pol03-modify-decrease-excess-v1": (
        "Trước hiệu lực, khách ghi trong chấp nhận báo giá lựa chọn hoàn cọc dư không phí hủy "
        "hoặc giữ ứng trước cho hóa đơn mới; chưa chọn thì nhân viên xin xác nhận, "
        "chưa áp phần sửa."
    ),
    "pol08-express-laundry-unit-v1": (
        "Express Laundry 3kg ID 3 theo package. Gói 3kg không phải giá mỗi Kg"
    ),
    "pol08-express-laundry-example-price-v1": (
        "Ví dụ hai package laundry giá 120.000/package: trước thuế 240.000, "
        "thuế GTGT 10% là 24.000, tổng 264.000; không phải hai Kg."
    ),
    "pol09-early-departure-vs-supply-failure-v1": (
        "Khách sạn không cung cấp phần lưu trú chưa dùng: quản lý xác minh để hoàn toàn bộ "
        "tiền phòng phần đó đã thu, không phí hủy; dịch vụ đã dùng đối soát riêng, "
        "không tự tặng nâng hạng/dịch vụ.\n"
        "- Rời sớm vì lý do cá nhân sau nhận phòng không tự hoàn các đêm đã xác nhận "
        "hoặc áp bảng hủy trước nhận; quản lý có thể duyệt ngoại lệ có lý do."
    ),
    "pol03-modify-increase-deadline-conditions-v1": (
        "Báo giá hiệu lực 15 phút từ lúc phát hành, UTC+07:00. Phải chấp nhận đúng phiên bản "
        "báo giá và đủ bổ sung theo thời điểm sự kiện có chứng cứ đáng tin trước hạn; "
        "bằng hạn là quá hạn. Không phải bổ sung thì không tạo giao dịch 0."
    ),
}

TEMPLATE_TEXT_CLEANUPS = (
    ("chịu thuế demo 10%", "chịu thuế GTGT 10%"),
    ("thuế demo 10%", "thuế GTGT 10%"),
    (
        "Thuế hóa đơn demo áp dụng mức ",
        "Thuế GTGT hóa đơn áp dụng mức ",
    ),
    ("; không phải chính sách thuế pháp lý thực tế", ""),
    (
        "DB/snapshot/backup demo không chứa log được lưu tối đa ",
        "Bản sao lưu dữ liệu (DB/snapshot/backup) không chứa log được lưu tối đa ",
    ),
    ("sau ngày kết thúc demo do nhóm ghi nhận", "theo chu kỳ vận hành"),
    (
        "Giá minh họa trong dữ liệu giả lập là ",
        "Ví dụ minh họa theo danh mục hệ thống là ",
    ),
    ("không phải báo giá live hiện tại", "đơn giá thực tế lấy từ hệ thống backend"),
)

_COMMON_FORBIDDEN_CATALOG_TERMS = [
    "ho boi",
    "be boi",
    "gym",
    "bai do xe",
    "gia bao nhieu",
    "bao nhieu tien",
    "bang gia",
    "con phong",
    "phong trong",
    "huy phong",
    "hoan tien",
    "thu cung",
    "dat coc",
    "booking cua toi",
]


def _db_catalog_additions() -> tuple[list[dict], list[dict], list[dict], list[dict]]:
    """Return (predicates, facts, templates, question_rules) grounded in dummy_data.sql V4."""
    predicates = [
        {
            "id": "hotel_room_types_catalog",
            "valueKind": "enum",
            "enumValues": ["standard_deluxe_suite_vip"],
            "units": [],
            "cardinality": "single",
        },
        {
            "id": "rooms_have_wifi",
            "valueKind": "boolean",
            "enumValues": [],
            "units": [],
            "cardinality": "single",
        },
        {
            "id": "room_special_amenities_catalog",
            "valueKind": "enum",
            "enumValues": ["vip_seaview_deluxe_balcony_suite_bathtub"],
            "units": [],
            "cardinality": "single",
        },
        {
            "id": "loyalty_program_tiers",
            "valueKind": "enum",
            "enumValues": ["seashell_starfish_coral_pearl"],
            "units": [],
            "cardinality": "single",
        },
        {
            "id": "fb_services_catalog",
            "valueKind": "enum",
            "enumValues": ["breakfast_inroom_welcome_tea_minibar"],
            "units": [],
            "cardinality": "single",
        },
        {
            "id": "wellness_services_catalog",
            "valueKind": "enum",
            "enumValues": ["spa_massage_sauna_yoga"],
            "units": [],
            "cardinality": "single",
        },
        {
            "id": "transport_services_catalog",
            "valueKind": "enum",
            "enumValues": ["airport_motorbike_citytour"],
            "units": [],
            "cardinality": "single",
        },
    ]

    specs = [
        {
            "factId": "cat-room-types-v1",
            "bindingId": "bind-cat-room-types-v1",
            "factKey": "catalog.room_types_and_capacities",
            "predicate": "hotel_room_types_catalog",
            "value": {"kind": "enum", "data": "standard_deluxe_suite_vip"},
            "sectionId": "FAQ-01",
            "anchor": (
                "Azure Bay có 4 hạng phòng trong cơ sở dữ liệu: `Standard` (sức chứa `2` khách), "
                "`Deluxe` (sức chứa `2` khách), `Suite` (sức chứa `3` khách) và `VIP` "
                "(sức chứa `2` khách)."
            ),
            "templateKey": "tmpl-cat-room-types-v1",
            "valueLabel": (
                "Standard (2 khách), Deluxe (2 khách), Suite (3 khách) và VIP (2 khách)"
            ),
            "prefix": " Azure Bay hiện có 4 hạng phòng trong danh mục hệ thống: ",
            "suffix": (
                ". Tổng số người lưu trú (kể cả trẻ sơ sinh) phải nằm trong sức chứa của hạng phòng; "
                "để kiểm tra phòng trống và giá theo ngày, vui lòng cung cấp ngày nhận/trả và số khách."
            ),
            "rule": {
                "bindingKey": "q-cat-room-types",
                "aliases": [
                    "Khách sạn có những hạng phòng nào?",
                    "Khách sạn có những loại phòng nào?",
                    "Azure Bay có mấy hạng phòng?",
                    "Sức chứa các hạng phòng như thế nào?",
                ],
                "patterns": [
                    {
                        "patternId": "p-cat-room-types",
                        "allOf": [
                            ["hang phong", "loai phong"],
                            ["nao", "may", "suc chua", "bao nhieu nguoi", "danh muc"],
                        ],
                        "noneOf": [
                            *_COMMON_FORBIDDEN_CATALOG_TERMS,
                            "wifi",
                            "huong bien",
                            "ban cong",
                            "bon tam",
                            "lounge",
                            "minibar",
                            "dich vu",
                            "spa",
                            "hoi vien",
                            "loyalty",
                        ],
                        "requiredParams": [],
                        "disallowedParams": [],
                        "asciiFold": True,
                    }
                ],
            },
        },
        {
            "factId": "cat-room-wifi-v1",
            "bindingId": "bind-cat-room-wifi-v1",
            "factKey": "catalog.room_wifi_availability",
            "predicate": "rooms_have_wifi",
            "value": {"kind": "boolean", "data": True},
            "sectionId": "FAQ-02",
            "anchor": (
                "Cả 4 hạng phòng (`Standard`, `Deluxe`, `Suite` và `VIP`) đều ghi nhận tiện nghi "
                "`Wi-Fi` trong bảng `room_type`."
            ),
            "templateKey": "tmpl-cat-room-wifi-v1",
            "valueLabel": "Có",
            "prefix": " ",
            "suffix": (
                " — cả 4 hạng phòng (Standard, Deluxe, Suite và VIP) tại Azure Bay đều có Wi-Fi "
                "theo danh mục hệ thống. Mật khẩu Wi-Fi không công khai trong tài liệu và được "
                "cung cấp tại lễ tân hoặc trong phòng khi nhận phòng."
            ),
            "rule": {
                "bindingKey": "q-cat-room-wifi",
                "aliases": [
                    "Phòng có Wi-Fi không?",
                    "Hạng phòng nào có Wi-Fi?",
                    "Khách sạn có Wi-Fi không?",
                    "Wi-Fi ở các hạng phòng như thế nào?",
                ],
                "patterns": [
                    {
                        "patternId": "p-cat-room-wifi",
                        "allOf": [["wifi", "wi-fi", "wi fi"]],
                        "noneOf": [
                            *_COMMON_FORBIDDEN_CATALOG_TERMS,
                            "mat khau",
                            "password",
                            "toc do",
                        ],
                        "requiredParams": [],
                        "disallowedParams": [],
                        "asciiFold": True,
                    }
                ],
            },
        },
        {
            "factId": "cat-room-special-amenities-v1",
            "bindingId": "bind-cat-room-special-amenities-v1",
            "factKey": "catalog.room_special_amenities",
            "predicate": "room_special_amenities_catalog",
            "value": {"kind": "enum", "data": "vip_seaview_deluxe_balcony_suite_bathtub"},
            "sectionId": "FAQ-03",
            "anchor": (
                "- Hạng `VIP` (ID `4`) ghi nhận hướng biển (`sea view`) và quyền sử dụng lounge "
                "(`lounge access`).\n"
                "- Hạng `Deluxe` (ID `2`) ghi nhận ban công (`balcony`) và `minibar`.\n"
                "- Hạng `Suite` (ID `3`) ghi nhận khu vực tiếp khách (`living area`) và bồn tắm "
                "(`bathtub`)."
            ),
            "templateKey": "tmpl-cat-room-special-amenities-v1",
            "valueLabel": (
                "VIP có hướng biển và quyền sử dụng lounge; Deluxe có ban công và minibar; "
                "Suite có khu vực tiếp khách và bồn tắm; Standard có Wi-Fi, TV và điều hòa"
            ),
            "prefix": " Theo danh mục tiện nghi phòng Azure Bay: ",
            "suffix": (
                ". Tình trạng phòng trống và giá cụ thể luôn được kiểm tra trực tiếp từ hệ thống."
            ),
            "rule": {
                "bindingKey": "q-cat-room-special-amenities",
                "aliases": [
                    "Phòng nào có hướng biển?",
                    "Hạng phòng nào có ban công?",
                    "Phòng nào có bồn tắm?",
                    "Hạng phòng nào có lounge access?",
                    "Tiện nghi từng hạng phòng gồm những gì?",
                ],
                "patterns": [
                    {
                        "patternId": "p-cat-room-special-amenities",
                        "allOf": [
                            ["phong", "hang phong", "loai phong", "tien nghi"],
                            [
                                "huong bien",
                                "view bien",
                                "sea view",
                                "ban cong",
                                "balcony",
                                "bon tam",
                                "bathtub",
                                "lounge",
                                "minibar",
                                "tien nghi",
                            ],
                        ],
                        "noneOf": [
                            *_COMMON_FORBIDDEN_CATALOG_TERMS,
                            "wifi",
                            "dich vu",
                            "spa",
                            "sauna",
                            "hoi vien",
                            "loyalty",
                        ],
                        "requiredParams": [],
                        "disallowedParams": [],
                        "asciiFold": True,
                    }
                ],
            },
        },
        {
            "factId": "cat-loyalty-tiers-v1",
            "bindingId": "bind-cat-loyalty-tiers-v1",
            "factKey": "catalog.loyalty_tiers_overview",
            "predicate": "loyalty_program_tiers",
            "value": {"kind": "enum", "data": "seashell_starfish_coral_pearl"},
            "sectionId": "FAQ-04",
            "anchor": ("Hệ thống ghi nhận 4 hạng hội viên theo điểm tích lũy (`loyalty_tier`):"),
            "templateKey": "tmpl-cat-loyalty-tiers-v1",
            "valueLabel": (
                "Seashell (từ 0 điểm: 1 Welcome Drink & Fruit Basket/năm), "
                "Starfish (từ 10 điểm: giảm 5% tiền phòng, 1 Breakfast Set/ngày), "
                "Coral (từ 30 điểm: giảm 10% tiền phòng, 1 Breakfast Set/ngày, "
                "1 Express Laundry 3kg/tháng, 2 Sauna & Jacuzzi/tháng) và "
                "Pearl (từ 80 điểm: giảm 15% tiền phòng, 2 Breakfast Set/ngày, "
                "2 Express Laundry 3kg/tháng, 2 Airport Transfer/năm, 1 Spa Session/năm)"
            ),
            "prefix": " Chương trình hội viên Azure Bay gồm 4 hạng: ",
            "suffix": (
                ". Quyền lợi áp dụng riêng theo đúng hạng hiện tại, không cộng dồn giữa các hạng."
            ),
            "rule": {
                "bindingKey": "q-cat-loyalty-tiers",
                "aliases": [
                    "Chương trình hội viên có những hạng nào?",
                    "Các hạng thành viên Loyalty của khách sạn là gì?",
                    "Ưu đãi hội viên Seashell Starfish Coral Pearl như thế nào?",
                    "Hạng Pearl được ưu đãi gì?",
                ],
                "patterns": [
                    {
                        "patternId": "p-cat-loyalty-tiers",
                        "allOf": [
                            [
                                "hoi vien",
                                "thanh vien",
                                "loyalty",
                                "seashell",
                                "starfish",
                                "coral",
                                "pearl",
                            ],
                        ],
                        "noneOf": [
                            *_COMMON_FORBIDDEN_CATALOG_TERMS,
                            "diem cua toi",
                            "hang cua toi",
                            "tai khoan cua toi",
                        ],
                        "requiredParams": [],
                        "disallowedParams": [],
                        "asciiFold": True,
                    }
                ],
            },
        },
        {
            "factId": "cat-fb-services-v1",
            "bindingId": "bind-cat-fb-services-v1",
            "factKey": "catalog.fb_services_overview",
            "predicate": "fb_services_catalog",
            "value": {"kind": "enum", "data": "breakfast_inroom_welcome_tea_minibar"},
            "sectionId": "SVC-01",
            "anchor": (
                "Nhóm dịch vụ `Food and Beverage` (`category_id=1`) ghi nhận 5 dịch vụ "
                "đang hoạt động:"
            ),
            "templateKey": "tmpl-cat-fb-services-v1",
            "valueLabel": (
                "Breakfast Set (person), In-room Dining (order), "
                "Welcome Drink & Fruit Basket (set), Afternoon Tea Set (set) và "
                "Minibar Refreshment Package (package)"
            ),
            "prefix": " Nhóm Ẩm thực & Đồ uống (Food and Beverage) của Azure Bay gồm 5 dịch vụ: ",
            "suffix": (
                ". Các dịch vụ ẩm thực không mặc định bao gồm miễn phí trong giá phòng "
                "trừ khi có quyền lợi hội viên hoặc voucher riêng."
            ),
            "rule": {
                "bindingKey": "q-cat-fb-services",
                "aliases": [
                    "Khách sạn có bữa sáng không?",
                    "Khách sạn có dịch vụ ăn uống tại phòng không?",
                    "Nhóm dịch vụ ẩm thực có những gì?",
                    "Có trà chiều hay bữa sáng không?",
                ],
                "patterns": [
                    {
                        "patternId": "p-cat-fb-services",
                        "allOf": [
                            [
                                "bua sang",
                                "an sang",
                                "breakfast",
                                "in-room dining",
                                "tra chieu",
                                "afternoon tea",
                                "am thuc",
                                "food and beverage",
                            ],
                        ],
                        "noneOf": [
                            *_COMMON_FORBIDDEN_CATALOG_TERMS,
                            "thuc don",
                            "menu",
                            "gio phuc vu",
                            "may gio",
                            "mien phi khong",
                            "hoi vien",
                            "loyalty",
                        ],
                        "requiredParams": [],
                        "disallowedParams": [],
                        "asciiFold": True,
                    }
                ],
            },
        },
        {
            "factId": "cat-wellness-services-v1",
            "bindingId": "bind-cat-wellness-services-v1",
            "factKey": "catalog.wellness_services_overview",
            "predicate": "wellness_services_catalog",
            "value": {"kind": "enum", "data": "spa_massage_sauna_yoga"},
            "sectionId": "SVC-04",
            "anchor": (
                "Nhóm dịch vụ `Wellness` (`category_id=4`) ghi nhận 4 dịch vụ đang hoạt động:"
            ),
            "templateKey": "tmpl-cat-wellness-services-v1",
            "valueLabel": (
                "Spa Session (session), Foot & Neck Massage 45 phút (session), "
                "Sauna & Jacuzzi Access (person) và Yoga & Meditation Morning Class (session)"
            ),
            "prefix": " Nhóm Chăm sóc sức khỏe (Wellness) của Azure Bay gồm 4 dịch vụ trong hệ thống: ",
            "suffix": (". Hệ thống hiện không ghi nhận hồ bơi hay phòng tập gym."),
            "rule": {
                "bindingKey": "q-cat-wellness-services",
                "aliases": [
                    "Khách sạn có dịch vụ spa không?",
                    "Khách sạn có sauna hoặc jacuzzi không?",
                    "Có lớp yoga buổi sáng hoặc massage không?",
                    "Nhóm dịch vụ chăm sóc sức khỏe Wellness gồm những gì?",
                ],
                "patterns": [
                    {
                        "patternId": "p-cat-wellness-services",
                        "allOf": [
                            ["spa", "massage", "sauna", "jacuzzi", "yoga", "wellness"],
                        ],
                        "noneOf": [
                            *_COMMON_FORBIDDEN_CATALOG_TERMS,
                            "gio mo cua",
                            "may gio",
                            "hoi vien",
                            "loyalty",
                        ],
                        "requiredParams": [],
                        "disallowedParams": [],
                        "asciiFold": True,
                    }
                ],
            },
        },
        {
            "factId": "cat-transport-services-v1",
            "bindingId": "bind-cat-transport-services-v1",
            "factKey": "catalog.transport_services_overview",
            "predicate": "transport_services_catalog",
            "value": {"kind": "enum", "data": "airport_motorbike_citytour"},
            "sectionId": "SVC-03",
            "anchor": (
                "Nhóm dịch vụ `Transportation` (`category_id=3`) ghi nhận 3 dịch vụ đang hoạt động:"
            ),
            "templateKey": "tmpl-cat-transport-services-v1",
            "valueLabel": (
                "Airport Transfer (đưa đón sân bay, theo trip), "
                "Motorbike Rental Full Day (thuê xe máy theo ngày) và "
                "Private City Tour Car 4 Hours (xe riêng tham quan thành phố 4 giờ, theo trip)"
            ),
            "prefix": " Nhóm Đưa đón & Di chuyển (Transportation) của Azure Bay gồm 3 dịch vụ: ",
            "suffix": (
                ". Dịch vụ trước khi nhận phòng như Airport Transfer cần nhân viên xác nhận lịch và báo giá riêng."
            ),
            "rule": {
                "bindingKey": "q-cat-transport-services",
                "aliases": [
                    "Khách sạn có dịch vụ đưa đón sân bay không?",
                    "Có dịch vụ thuê xe máy không?",
                    "Khách sạn có xe tham quan thành phố không?",
                    "Nhóm dịch vụ di chuyển Transportation có những gì?",
                ],
                "patterns": [
                    {
                        "patternId": "p-cat-transport-services",
                        "allOf": [
                            [
                                "dua don san bay",
                                "don san bay",
                                "airport transfer",
                                "thue xe may",
                                "motorbike",
                                "city tour",
                                "xe tham quan",
                                "transportation",
                            ],
                        ],
                        "noneOf": [
                            *_COMMON_FORBIDDEN_CATALOG_TERMS,
                            "gio mo cua",
                            "hoi vien",
                            "loyalty",
                        ],
                        "requiredParams": [],
                        "disallowedParams": [],
                        "asciiFold": True,
                    }
                ],
            },
        },
    ]

    facts = []
    templates = []
    rules = []
    for item in specs:
        facts.append(
            {
                "schemaVersion": "d1-fact-1",
                "factId": item["factId"],
                "factVersion": "1",
                "factKey": item["factKey"],
                "subjectId": NEW_SUBJECT,
                "predicate": item["predicate"],
                "value": item["value"],
                "unit": None,
                "qualifierIds": [NEW_QUALIFIER],
                "timeScope": {"kind": "none"},
                "validity": {
                    "validFrom": POLICY_TODAY.isoformat(),
                    "validThrough": None,
                    "timeZone": "Asia/Ho_Chi_Minh",
                },
                "provenance": {
                    "bindings": [
                        {
                            "bindingId": item["bindingId"],
                            "factId": item["factId"],
                            "sectionId": item["sectionId"],
                            "_anchor": item["anchor"],
                        }
                    ]
                },
                "renderer": {
                    "key": item["templateKey"],
                    "version": "1",
                    "ordinal": 0,
                    "hash": "",
                },
            }
        )
        templates.append(
            {
                "key": item["templateKey"],
                "version": "1",
                "segments": [
                    {"kind": "qualifier", "qualifierId": NEW_QUALIFIER, "text": None},
                    {"kind": "literal", "qualifierId": None, "text": item["prefix"]},
                    {"kind": "value", "qualifierId": None, "text": None},
                    {"kind": "literal", "qualifierId": None, "text": item["suffix"]},
                ],
                "valueLabels": [{"value": item["value"], "text": item["valueLabel"]}],
                "unitText": None,
                "scopeText": None,
            }
        )
        rules.append(
            {
                "bindingKey": item["rule"]["bindingKey"],
                "aliases": item["rule"]["aliases"],
                "patterns": item["rule"]["patterns"],
                "requirements": [
                    {
                        "factKey": item["factKey"],
                        "subjectId": NEW_SUBJECT,
                        "unit": None,
                        "qualifierIds": [NEW_QUALIFIER],
                        "timeScope": {"kind": "none"},
                    }
                ],
                "permittedFactKeys": [item["factKey"]],
            }
        )
    return predicates, facts, templates, rules


def _replace_tokens(obj):
    if isinstance(obj, dict):
        return {k: _replace_tokens(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_replace_tokens(v) for v in obj]
    if obj == OLD_QUALIFIER:
        return NEW_QUALIFIER
    if obj == OLD_SUBJECT:
        return NEW_SUBJECT
    return obj


def _find_exact_span(excerpt: str, anchor: str, fact_id: str) -> list[list[int]]:
    pos = excerpt.find(anchor)
    if pos < 0:
        raise ValueError(f"Anchor not found for {fact_id}: {anchor!r}")
    if excerpt.find(anchor, pos + 1) >= 0:
        raise ValueError(f"Anchor is ambiguous for {fact_id}: {anchor!r}")
    return [[pos, pos + len(anchor)]]


def _clean_template_text(text: str | None) -> str | None:
    if text is None:
        return None
    for old, new in TEMPLATE_TEXT_CLEANUPS:
        text = text.replace(old, new)
    return text


def build_production_catalog(
    *,
    retrieval_mode: str = "bm25",
    root: Path = ROOT,
    today: date = POLICY_TODAY,
    base_catalog_path: Path = POLICY_CATALOG_SPEC,
    release: str = DEFAULT_RELEASE,
    index=None,
) -> tuple[dict, bytes, bytes, Path | None]:
    base_data = json.loads(base_catalog_path.read_text(encoding="utf-8"))
    snapshot_dir: Path | None = None
    if index is None:
        if retrieval_mode == "hybrid":
            index = ReadOnlyPairedIndex(
                "production",
                None,
                None,
                root=root,
                profile=EmbeddingProfile(),
                chunking=ChunkingConfig(),
                source_pack="d1_fixture",
            )
        else:
            snapshot_dir = build_bm25_snapshot("production", today, root=root)
            index = KnowledgeIndex(snapshot_dir, "production", today, root=root)

    _, mode, snapshot, _, evidence = source_view(index, today)
    assert mode == "production", f"Expected production mode, got {mode}"
    raw_sources, _ = build_source_receipts(
        index, today, authority_ref=AUTHORITY, decision_id=DECISION_ID
    )
    approved_sources = json.loads(raw_sources)["sources"]
    ev_by_section = {e.sectionId: e for e in evidence}
    src_by_doc = {s["documentId"]: s for s in approved_sources}

    data = _replace_tokens(copy.deepcopy(base_data))
    data["mode"] = "production"
    data["catalogVersion"] = release
    data["snapshotId"] = snapshot
    data["sources"] = approved_sources
    data["questionRulesVersion"] = "1"
    data["reviewedChunkHashes"] = {e.citationId: digest(e.excerpt.encode()) for e in evidence}
    data["reviewDeclarations"] = {e.citationId: "complete" for e in evidence}

    # Clean production qualifier text & merge new DB-catalog additions
    new_predicates, new_facts, new_templates, new_rules = _db_catalog_additions()
    data["vocabulary"]["predicates"].extend(new_predicates)
    qualifier = data["vocabulary"]["qualifiers"][0]
    qualifier["rendererToken"] = "[Azure Bay]"
    qualifier["supportBindingIds"] = [
        *qualifier["supportBindingIds"],
        *[f["provenance"]["bindings"][0]["bindingId"] for f in new_facts],
    ]

    for tmpl in data["templates"]:
        for seg in tmpl["segments"]:
            seg["text"] = _clean_template_text(seg.get("text"))
    data["templates"].extend(new_templates)
    data["facts"].extend(new_facts)
    data["questionRules"].extend(new_rules)

    tmpl_by_key = {t["key"]: t for t in data["templates"]}
    for item in data["facts"]:
        item["validity"] = {
            "validFrom": today.isoformat(),
            "validThrough": None,
            "timeZone": "Asia/Ho_Chi_Minh",
        }
        for binding in item["provenance"]["bindings"]:
            section_id = binding["sectionId"]
            ev = ev_by_section[section_id]
            src = src_by_doc[ev.documentId]
            anchor = binding.pop("_anchor", None) or POLICY_SPAN_ANCHORS[item["factId"]]
            binding["documentId"] = src["documentId"]
            binding["sourceVersion"] = src["sourceVersion"]
            binding["sourceRef"] = src["sourceRef"]
            binding["sourceSha256"] = src["sourceSha256"]
            binding["snapshotId"] = snapshot
            binding["citationId"] = ev.citationId
            binding["chunkId"] = ev.chunkId
            binding["excerptSha256"] = digest(ev.excerpt.encode())
            binding["spans"] = _find_exact_span(ev.excerpt, anchor, item["factId"])

        tmpl = tmpl_by_key[item["renderer"]["key"]]
        tmpl_obj = Template.model_validate_json(json.dumps(tmpl, ensure_ascii=False))
        item["renderer"]["hash"] = digest(tmpl_obj)
        item["approval"] = {
            "status": "approved",
            "decisionId": DECISION_ID,
            "authorityRef": AUTHORITY,
            "reviewedContentSha256": review_hash(
                item, vocabulary=data["vocabulary"], template=tmpl
            ),
        }

    data["questionRules"] = [
        QuestionRule.model_validate_json(json.dumps(rule, ensure_ascii=False)).model_dump(
            mode="json", by_alias=True
        )
        for rule in data["questionRules"]
    ]
    data["approval"] = {
        "status": "approved",
        "decisionId": DECISION_ID,
        "authorityRef": AUTHORITY,
        "reviewedContentSha256": review_hash(data),
    }
    raw_catalog = canonical(data)

    parsed = CatalogData.model_validate_json(raw_catalog)
    sources_objs = tuple(
        Source.model_validate_json(json.dumps(s, ensure_ascii=False)) for s in approved_sources
    )
    VerifiedCatalog(
        lambda: raw_catalog,
        expected_hash=digest(raw_catalog),
        authorities=frozenset({AUTHORITY}),
        source_reader=lambda: sources_objs,
    )
    assert parsed.mode == "production"
    assert len(parsed.facts) == 49
    assert len(parsed.questionRules) == 38
    assert len(parsed.templates) == 49
    assert len(parsed.sources) == 14
    return data, raw_catalog, raw_sources, snapshot_dir


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release", default=DEFAULT_RELEASE)
    parser.add_argument("--retrieval-mode", choices=["bm25", "hybrid"], default="bm25")
    parser.add_argument("--force", action="store_true", default=False)
    args = parser.parse_args(argv)

    out_dir = ROOT / ".local/grounding/production" / args.release
    if out_dir.exists() and not args.force:
        raise SystemExit(f"Release directory already exists (immutable): {out_dir}")

    data, raw_catalog, raw_sources, snapshot_dir = build_production_catalog(
        retrieval_mode=args.retrieval_mode,
        release=args.release,
    )
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "catalog.json").write_bytes(raw_catalog)
    (out_dir / "sources.json").write_bytes(raw_sources)

    print(
        json.dumps(
            {
                "mode": "production",
                "retrieval_mode": args.retrieval_mode,
                "release": args.release,
                "snapshot_id": data["snapshotId"],
                "snapshot_path": str(snapshot_dir.relative_to(ROOT).as_posix())
                if snapshot_dir
                else ".local/paired-index/production/active.json",
                "sources": len(data["sources"]),
                "chunks": len(data["reviewedChunkHashes"]),
                "facts": len(data["facts"]),
                "questionRules": len(data["questionRules"]),
                "templates": len(data["templates"]),
                "catalog_path": f".local/grounding/production/{args.release}/catalog.json",
                "catalog_sha256": digest(raw_catalog),
                "sources_path": f".local/grounding/production/{args.release}/sources.json",
                "sources_sha256": digest(raw_sources),
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
