# Cấu hình Push FCM (Thông báo đẩy khi tắt hẳn App) — ĐÃ KÍCH HOẠT

Hệ thống Push Notification qua **Firebase Cloud Messaging (`thermoguard-cc628`)** đã được cấu hình hoàn tất từ A–Z:

1. **Phía App Flutter & Native Android**:
   - Đã nạp cấu hình client `google-services.json` (`com.example.laptrinhdidong`) vào `3_Frontend_Flutter/.env`, `android/app/google-services.json` và `android/app/src/main/res/values/strings.xml`.
   - Đã gắn kênh âm thanh & rung mức khẩn cấp `thermoguard_alerts_v1` vào `AndroidManifest.xml` để hệ điều hành Android tự đánh thức chuông/rung ngay cả khi App đã bị vuốt tắt hoàn toàn.

2. **Phía Máy chủ Cloud (.NET 9 & MySQL)**:
   - Khóa `Firebase Service Account` đã được nạp bảo mật trực tiếp vào bảng `PushConfigs` trên cơ sở dữ liệu **Clever Cloud MySQL** (không lưu khóa bí mật lên GitHub).
   - Danh sách điện thoại đăng ký nhận thông báo được lưu bền vững trong bảng `PushDeviceTokens`, không bị mất khi máy chủ Render khởi động lại.

## Cách thử nghiệm trên điện thoại
1. Trên Android Studio, bấm nút **Stop (ô vuông đỏ)** rồi bấm **Run (tam giác xanh)** để cài bản APK mới có SDK Firebase vào máy (không dùng Hot Reload).
2. Mở App, đăng nhập tài khoản → vào tab **Tài khoản → Thông báo đẩy (khi tắt App)**.
3. App sẽ báo *"Đã hẹn gửi sau 10s — hãy VUỐT TẮT HẲN App ngay bây giờ để thử!"* → Bạn vuốt đóng hẳn App khỏi màn hình đa nhiệm (hoặc khóa màn hình điện thoại) và đợi vài giây sẽ thấy điện thoại rung & nổ chuông thông báo!
