# THERMOGUARD WEB PLATFORM (React 19 + TypeScript + Vite)

Giao diện Web quản trị và giám sát IoT đa nền tảng của hệ thống **ThermoGuard**, đồng bộ 100% dữ liệu thời gian thực (polling 3 giây) với **App Flutter** và **Backend C# ASP.NET Core (.NET 9)**.

## 1. Chạy phát triển trên máy (Development)
```powershell
cd 5_Frontend_Web
npm install
npm run dev
```
Mở trình duyệt tại: `http://localhost:5173`
- Mặc định Web kết nối trực tiếp tới Cloud Backend: `https://mondidong.onrender.com`
- Đăng nhập bằng tài khoản `admin / password123` hoặc tài khoản trên App Flutter của bạn.

## 2. Build & Đồng bộ lên Backend C# (Render Cloud)
```powershell
cd 5_Frontend_Web
npm run build
Remove-Item ..\2_Backend_CSharp\ThermoGuard.Api\wwwroot -Recurse -Force -ErrorAction SilentlyContinue
Copy-Item .\dist ..\2_Backend_CSharp\ThermoGuard.Api\wwwroot -Recurse -Force
```
Sau khi `git push`, Render sẽ tự build `Dockerfile` và phục vụ giao diện Web trực tiếp tại `https://mondidong.onrender.com` (Swagger API vẫn giữ nguyên tại `/swagger`).
