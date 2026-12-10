# Hướng dẫn bật Push FCM (thông báo khi tắt App)

Code đã xong. Bạn chỉ cần làm 3 bước cấu hình (khoảng 10 phút, miễn phí).

## Bước 1 — Tạo project Firebase
1. Vào https://console.firebase.google.com → **Add project** → đặt tên `thermoguard` → tắt Google Analytics → Create.
2. Trong project: **Project settings (⚙️)** → tab **General** → **Add app** → chọn biểu tượng **Android**.
   - **Android package name**: `com.example.laptrinhdidong`
   - Bấm **Register app**, tải file `google-services.json` (không cần bỏ vào dự án).

## Bước 2 — Điền 4 giá trị vào `3_Frontend_Flutter/.env`
Mở file `google-services.json` vừa tải, copy:

| Biến trong `.env` | Lấy ở đâu trong `google-services.json` |
|---|---|
| `FIREBASE_PROJECT_ID` | `project_info.project_id` |
| `FIREBASE_SENDER_ID` | `project_info.project_number` |
| `FIREBASE_APP_ID` | `client[0].client_info.mobilesdk_app_id` |
| `FIREBASE_API_KEY` | `client[0].api_key[0].current_key` |

## Bước 3 — Cho máy chủ Render quyền gửi Push
1. Firebase Console → **Project settings** → tab **Service accounts** → **Generate new private key** → tải file JSON.
2. Trên Render: service `mondidong` → **Environment** → **Add Environment Variable**
   - Key: `FIREBASE_SERVICE_ACCOUNT_JSON`
   - Value: dán **toàn bộ nội dung** file JSON vừa tải
3. Bấm **Save** (Render tự khởi động lại).

> ⚠️ File service account là khóa bí mật. **Không commit** lên GitHub.

## Cách kiểm tra
1. Chạy lại App (Stop → Run, không dùng Hot Reload), đăng nhập, cho phép thông báo.
2. Vào **Tài khoản → Thông báo đẩy (khi tắt App)** → App báo "hẹn gửi sau 15 giây".
3. Trong 15 giây đó, **vuốt tắt hẳn App** → điện thoại sẽ rung/chuông kèm thông báo.
4. Kiểm tra trạng thái server: `GET https://mondidong.onrender.com/api/push/status` → `configured: true`.
