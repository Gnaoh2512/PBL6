# 🏨 PBL6 – Hotel Management System

## 🔑 Tài khoản mặc định

| Username | Password | Vai trò |
|---|---|---|
| `admin` | `123456` | ADMIN |
| `manager` | `123456` | MANAGER |
| `reception1` | `123456` | RECEPTIONIST |
| `housekeeping1` | `123456` | HOUSEKEEPING |
| `maintenance1` | `123456` | MAINTENANCE |
| `service1` | `123456` | SERVICE_STAFF |
| `customer1` | `123456` | CUSTOMER |
| `customer2` | `123456` | CUSTOMER |

> Mật khẩu chung cho toàn bộ tài khoản mẫu (từ `dummy_data.sql`): `123456`. **Đổi mật khẩu** trước khi triển khai production.

> **Trợ lý AI Azure Bay:** widget góc dưới bên phải cho FAQ, phòng/giá, dịch vụ, booking cá nhân và chính sách (D1–D4 + multi-intent). Xem [hướng dẫn AI Service (HTML)](./ai-service/README.html), [kiến trúc](ai-service/docs/architecture.md), [bố cục](ai-service/docs/UI.md) và [hướng dẫn repository](AGENTS.md).

Hệ thống quản lý khách sạn bao gồm ba thành phần chính:

| Thành phần | Công nghệ | Mô tả |
|---|---|---|
| **BE** (Backend) | Spring Boot 4.x + MySQL | REST API, xác thực JWT, serve React SPA |
| **FE** (Frontend) | React 19 + Vite + Bootstrap 5 | Giao diện người dùng |
| **ai-service** | Tài liệu thiết kế | Trợ lý khách sạn RAG (chưa có implementation) |

> **Cách làm việc hằng ngày (Development):** Chạy BE ở cổng `9090` và FE dev server ở cổng `3000` (`npm run dev`).
> Vite tự động proxy `/api/*` → `9090`, nên bạn chỉ cần mở **http://localhost:3000**.
>
> **Khi cần demo / deploy:** Build FE vào thư mục `static` của BE bằng `npm run build-prod`,
> sau đó chỉ cần chạy BE — toàn bộ ứng dụng phục vụ tại **http://localhost:9090**.

---

## 📋 Yêu cầu cài đặt

| Công cụ | Phiên bản tối thiểu | Ghi chú |
|---|---|---|
| JDK | 21+ | Spring Boot 4 yêu cầu Java 21 |
| Maven | 3.9+ (hoặc dùng `mvnw` đi kèm) | |
| Node.js | 18+ | Kèm npm |
| MySQL | 8.0+ | |
| Python | 3.12+ | Chỉ cần khi triển khai AI service |

---

## ⚙️ 1. Chuẩn bị cơ sở dữ liệu

### 1.1 Tạo database

```sql
-- Chạy file SQL có sẵn trong thư mục gốc dự án
source hotel_management.sql
```

Hoặc từ terminal:

```bash
mysql -u root -p < hotel_management.sql
```

File `hotel_management.sql` sẽ tự tạo database `hotel_management` nếu chưa tồn tại.

### 1.2 Dữ liệu mẫu (seed data)

Khi BE khởi động lần đầu, class `DataInitializer` sẽ tự động chèn dữ liệu mẫu
(loại phòng, tài khoản admin, v.v.) nếu database đang trống.

---

## 🔧 2. Backend (BE)

### 2.1 Cấu hình biến môi trường

Sao chép file `.env.example` thành `.env` trong thư mục `BE/`:

```bash
cp BE/.env.example BE/.env
```

Sau đó chỉnh sửa `BE/.env` theo thông tin thực tế của bạn:

```env
DB_HOST=localhost
DB_PORT=3306
DB_NAME=hotel_management
DB_USERNAME=root
DB_PASSWORD=<mật_khẩu_mysql_của_bạn>
JWT_SECRET=404E635266556A586E3272357538782F413F4428472B4B6250645367566B5970
SEPAY_API_KEY=<api_key_sepay_nếu_có>
SERVER_PORT=9090
```

> **Lưu ý:** File `.env` đã được thêm vào `.gitignore`, **không commit** file này lên git.

### 2.2 Chạy Backend

Từ thư mục `BE/`:

```bash
# Dùng Maven Wrapper (không cần cài Maven toàn cục)
.\mvnw.cmd spring-boot:run        # Windows
./mvnw spring-boot:run            # Linux/Mac
```

Hoặc nếu đã cài Maven:

```bash
mvn spring-boot:run
```

Backend sẽ khởi động tại: **http://localhost:9090**

### 2.3 Kiểm tra

```bash
curl http://localhost:9090/api/health
```

---

## 🎨 3. Frontend (FE)

### 3.1 Cài dependencies

```bash
cd FE
npm install
```

### 3.2 Chạy FE (Development — cách làm việc hằng ngày)

```bash
npm run dev
```

Mở trình duyệt tại **http://localhost:3000**.

Vite tự động proxy mọi request `/api/*` sang BE tại `http://localhost:9090` — bạn không cần cấu hình gì thêm.

> ⚠️ **Lưu ý:** BE phải đang chạy ở cổng `9090` trước, nếu không các API call sẽ thất bại.

### 3.3 Build cho Production / Demo (tích hợp vào BE)

> Chỉ dùng khi cần demo hoặc triển khai. Trong lúc phát triển bình thường, **dùng `npm run dev`** như trên.

```bash
npm run build-prod
```

Lệnh này sẽ:
1. Build React app ra thư mục `dist/`
2. Tự động sao chép toàn bộ nội dung vào `BE/src/main/resources/static/`

Sau khi build xong, **chỉ cần chạy BE** và truy cập **http://localhost:9090** — không cần chạy FE riêng.

> BE có `SpaRedirectController` tự động forward tất cả các route không phải `/api/**` về `index.html`,
> cho phép React Router hoạt động đúng khi refresh trang.

---

## 🤖 4. AI Service (`ai-service/`)

Thư mục hiện chứa tài liệu thiết kế trợ lý khách sạn RAG, chưa có implementation để cài đặt
hoặc chạy. Xem [`ai-service/README.md`](./ai-service/README.md) và
[`ai-service/docs/`](./ai-service/docs/).

---

## 🚀 5. Quy trình khởi động đầy đủ

### Môi trường phát triển (3 terminal riêng biệt)

```
Terminal 1 – Database
  └─ Đảm bảo MySQL đang chạy & database hotel_management đã được import

Terminal 2 – Backend
  └─ cd BE && .\mvnw.cmd spring-boot:run
      → http://localhost:9090

Terminal 3 – Frontend
  └─ cd FE && npm run dev
      → http://localhost:3000
```

### Môi trường Production / Demo (1 cổng duy nhất)

```bash
# Bước 1: Build FE vào static của BE
cd FE && npm run build-prod

# Bước 2: Chạy BE
cd ../BE && .\mvnw.cmd spring-boot:run

# Truy cập toàn bộ ứng dụng tại:
http://localhost:9090
```

---

## 📁 6. Cấu trúc thư mục

```
PBL6-2026/
├── BE/                         # Spring Boot Backend
│   ├── .env                    # Biến môi trường (KHÔNG commit)
│   ├── .env.example            # Template biến môi trường
│   ├── pom.xml
│   ├── mvnw / mvnw.cmd         # Maven Wrapper
│   ├── API_DOC_FOR_BE.md       # Tài liệu API nội bộ BE
│   ├── API_DOCUMENTATION_FOR_FE.md  # Tài liệu API cho FE
│   └── src/
│       └── main/
│           ├── java/com/example/pbl6/
│           │   ├── config/
│           │   │   ├── SpaRedirectController.java  # Forward route → React
│           │   │   ├── BankConfig.java
│           │   │   └── DataInitializer.java        # Seed data
│           │   ├── controller/
│           │   ├── service/
│           │   ├── repository/
│           │   ├── entity/
│           │   ├── dto/
│           │   ├── security/    # JWT Filter, SecurityConfig
│           │   └── exception/
│           └── resources/
│               ├── application.properties
│               └── static/      # ← FE build output (auto-generated)
│
├── FE/                         # React + Vite Frontend
│   ├── package.json
│   ├── vite.config.js          # Proxy /api → 9090, build → BE/static
│   └── src/
│
├── ai-service/                 # Tài liệu thiết kế trợ lý khách sạn RAG
│   ├── AGENTS.md
│   ├── README.md
│   └── docs/
│
├── hotel_management.sql        # Schema & migration SQL
└── README.md                   # File này
```

---

## 🔑 7. Tài khoản mặc định

Sau khi import `schema_v4_clean.sql` và `dummy_data.sql` (hoặc chạy `init_database.ps1`), hệ thống có sẵn các tài khoản mặc định với mật khẩu chung `123456`:

| Username | Password | Vai trò |
|---|---|---|
| `admin` | `123456` | ADMIN |
| `manager` | `123456` | MANAGER |
| `reception1` | `123456` | RECEPTIONIST |
| `housekeeping1` | `123456` | HOUSEKEEPING |
| `maintenance1` | `123456` | MAINTENANCE |
| `service1` | `123456` | SERVICE_STAFF |
| `customer1` | `123456` | CUSTOMER |
| `customer2` | `123456` | CUSTOMER |

> Tài khoản mặc định chỉ dùng cho môi trường phát triển. **Đổi mật khẩu** trước khi triển khai production.

---

## 🌐 8. Cổng dịch vụ

| Service | Cổng |
|---|---|
| Backend (Spring Boot) | `9090` |
| Frontend Dev Server (Vite) | `3000` |
| MySQL | `3306` |

---

## 📝 9. Tài liệu API

- **API cho FE:** [`BE/API_DOCUMENTATION_FOR_FE.md`](./BE/API_DOCUMENTATION_FOR_FE.md)
- **API nội bộ BE:** [`BE/API_DOC_FOR_BE.md`](./BE/API_DOC_FOR_BE.md)
- **AI Service (Markdown):** [`ai-service/README.md`](./ai-service/README.md)
- **AI Service (HTML Guide):** [`ai-service/README.html`](./ai-service/README.html)

---

## ❓ Xử lý lỗi thường gặp

### BE không start được — lỗi kết nối database

```
Communications link failure
```
→ Kiểm tra MySQL đang chạy, và giá trị `DB_HOST`, `DB_PORT`, `DB_PASSWORD` trong `BE/.env`.

### BE không đọc được `.env`

→ Đảm bảo file `.env` nằm đúng trong thư mục `BE/` (cùng cấp với `pom.xml`).
Dự án dùng thư viện `dotenv-java` để tự động load file này.

### FE gọi API bị lỗi CORS hoặc 404

→ Kiểm tra BE đã chạy ở cổng `9090`. Vite chỉ proxy trong môi trường `dev`;
nếu build production thì FE chạy trực tiếp trên BE, không cần proxy.

### React Router bị 404 khi refresh trang (production)

→ `SpaRedirectController` đã xử lý vấn đề này. Nếu vẫn gặp lỗi, kiểm tra
FE đã được build vào đúng thư mục `BE/src/main/resources/static/`.
