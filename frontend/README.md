# LeeTKOB Frontend

React 18 + TypeScript + Vite. UI tiếng Việt cho luồng TA / Sinh viên / Admin (thông tin) của LeeTKOB, gọi trực tiếp backend đang deploy (`https://lethanhcong.click`). Không mock runtime, không sửa backend.

## Chạy

```bash
npm ci
npm run dev        # http://localhost:5173/ui/  (proxy /v1 /version /demo -> LEETKOB_API_BASE, mặc định https://lethanhcong.click, TLS bật)
npm run typecheck
npm run lint
npm test
npm run build      # dist/ với base /ui/
```

Đổi đích proxy dev: `LEETKOB_API_BASE=https://host npm run dev` (bắt buộc https). Token do bạn tự dán ở màn Kết nối; chỉ ở bộ nhớ.

## Trang (hash routes, `/ui/#/...`)

`/connect`, `/ta/overview`, `/ta/create`, `/ta/reviews`, `/ta/publish`, `/student/work`, `/student/submissions`, `/admin/info`, `/help`. Request inspector (chỉ đọc, không có token) ở cuối trang.

## Chỉ dùng 7 route nghiệp vụ

POST `/v1/labs`, GET `/v1/labs/{id}`, POST `/v1/labs/{id}/submissions`, GET `/v1/submissions/{uuid}`, GET `/v1/labs/{id}/reviews`, POST `/v1/reviews/{id}/decision`, POST `/v1/labs/{id}/publish` + GET `/version` tĩnh. Auth probe lúc kết nối: GET `/v1/labs/999999` (401 = token sai; 404/403 = token được chấp nhận, KHÔNG xác nhận role).

## API còn thiếu (UI không giả lập)

login/me, danh sách lab/bài nộp, xem đề lab cho sinh viên, source đầy đủ, tên sinh viên, điểm sau công bố, quản trị tài khoản/lớp.

## Tích hợp

- Build trong frontend/ và phục vụ nội dung dist/ từ /opt/leetkob/www/ui/. Caddy phục vụ static assets cùng origin với API.
- CI gốc: thêm job riêng `cd frontend && npm ci && npm run lint && npm run typecheck && npm test && npm run build`; loại `frontend/**` khỏi eslint/prettier gốc (hoặc dùng `frontend/.prettierrc.json`, `.prettierignore`).
- `src/fixtures/*` là bản sao byte-for-byte của fixture official (`s09.cpp` chứa comment tấn công checker: chỉ hiển thị như text). `sort-merge-public.json` là tập con (statement + constraints) cho sinh viên.
- CSP-safe: JS/CSS ngoài, không inline/eval/CDN/font ngoài.
