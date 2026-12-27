function u(s,n){if(!s)return!1;const l=s.querySelector("svg");if(!l)return!1;const d=l.cloneNode(!0),h=l.getBoundingClientRect(),a=Math.max(600,Math.round(h.width)),r=Math.max(300,Math.round(h.height));d.setAttribute("width",String(a)),d.setAttribute("height",String(r)),d.setAttribute("xmlns","http://www.w3.org/2000/svg");const g=document.documentElement.classList.contains("light-mode")?"#FFFFFF":"#0F151D",p=new XMLSerializer().serializeToString(d),b=new Blob([p],{type:"image/svg+xml;charset=utf-8"}),c=URL.createObjectURL(b),i=new Image;return i.onload=()=>{const e=document.createElement("canvas");e.width=a*2,e.height=r*2;const o=e.getContext("2d");if(o){o.fillStyle=g,o.fillRect(0,0,e.width,e.height),o.scale(2,2),o.drawImage(i,0,0,a,r);const m=document.createElement("a");m.download=n.endsWith(".png")?n:`${n}.png`,m.href=e.toDataURL("image/png"),m.click()}URL.revokeObjectURL(c)},i.src=c,!0}function x(s){const{stations:n,alerts:l,estKwh:d,estCostVnd:h,wattage:a}=s,r=new Date().toLocaleString("vi-VN",{hour12:!1}),v=n.filter(t=>t.online).length,g=l.filter(t=>!t.is_resolved).length,p=n.map((t,e)=>{var o;return`
      <tr>
        <td style="text-align:center">${e+1}</td>
        <td><b>${t.name}</b><br/><span style="color:#475569;font-size:11px">${t.device_code||"Node"}</span></td>
        <td style="text-align:center">${t.online?"ONLINE":"OFFLINE"} (${t.status})</td>
        <td style="text-align:center">${t.air_temp!=null?t.air_temp.toFixed(1)+"°C":"--"}</td>
        <td style="text-align:center">${t.air_hum!=null?t.air_hum.toFixed(1)+"%":"--"}</td>
        <td style="text-align:center">${t.probe_temp!=null?t.probe_temp.toFixed(1)+"°C":"--"}</td>
        <td style="text-align:center">${t.tds!=null?t.tds+" ppm":"--"}</td>
        <td style="text-align:center">${t.relay_state?"BẬT":"TẮT"} (${t.relay_mode})</td>
        <td style="text-align:center">${((o=t.stats24h)==null?void 0:o.n)??"--"}</td>
      </tr>`}).join(""),b=l.slice(0,15).map((t,e)=>`
      <tr>
        <td style="text-align:center">${e+1}</td>
        <td>${t.device_name||"#"+t.device_id}</td>
        <td style="text-align:center"><b>${t.level}</b></td>
        <td>${t.message}</td>
        <td style="text-align:center">${t.created_at||"--"}</td>
        <td style="text-align:center">${t.is_resolved?"Đã xử lý":"Đang mở"}</td>
      </tr>`).join(""),c=`<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>Báo cáo Tổng hợp Toàn Hệ thống ThermoGuard IoT</title>
  <style>
    @page { size: A4; margin: 18mm 16mm 18mm 22mm; }
    body { font-family: "Times New Roman", serif; color: #000; font-size: 13pt; line-height: 1.45; margin: 0; }
    .hdr { display: flex; justify-content: space-between; text-align: center; margin-bottom: 16px; }
    .hdr div { width: 48%; }
    h1 { text-align: center; font-size: 16pt; margin: 14px 0 4px; text-transform: uppercase; }
    .sub { text-align: center; font-style: italic; font-size: 12pt; margin-bottom: 16px; }
    .kpi { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
    .kpi-box { border: 1px solid #000; padding: 8px 10px; text-align: center; }
    .kpi-box .lbl { font-size: 10.5pt; color: #334155; }
    .kpi-box .val { font-size: 14pt; font-weight: bold; margin-top: 3px; }
    h2 { font-size: 13.5pt; margin: 16px 0 6px; border-bottom: 1px solid #000; padding-bottom: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 11.5pt; margin-bottom: 14px; }
    th, td { border: 1px solid #000; padding: 5px 6px; }
    th { background: #EAEAEA; font-weight: bold; }
    .sig { display: flex; justify-content: space-between; margin-top: 28px; text-align: center; }
    .sig div { width: 42%; }
    .no-print { text-align: center; padding: 12px; background: #0F172A; color: #fff; margin-bottom: 16px; }
    .no-print button { padding: 8px 18px; border-radius: 8px; border: none; background: #38BDF8; color: #04131D; font-weight: bold; cursor: pointer; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="no-print">
    <button onclick="window.print()">🖨️ In hoặc Lưu file PDF chuẩn A4</button>
  </div>
  <div class="hdr">
    <div>
      <b>TRƯỜNG ĐẠI HỌC CÔNG NGHỆ TP. HỒ CHÍ MINH</b><br/>
      Khoa Công nghệ Thông tin · Hệ thống ThermoGuard IoT
    </div>
    <div>
      <b>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</b><br/>
      <u>Độc lập - Tự do - Hạnh phúc</u>
    </div>
  </div>
  <h1>BÁO CÁO TỔNG HỢP VẬN HÀNH TOÀN HỆ THỐNG ĐA TRẠM</h1>
  <div class="sub">Thời điểm kết xuất: ${r} · Dữ liệu đồng bộ trực tiếp từ Clever Cloud MySQL</div>

  <div class="kpi">
    <div class="kpi-box"><div class="lbl">Tổng số trạm</div><div class="val">${n.length} trạm</div></div>
    <div class="kpi-box"><div class="lbl">Đang trực tuyến</div><div class="val">${v}/${n.length}</div></div>
    <div class="kpi-box"><div class="lbl">Cảnh báo mở / Tổng</div><div class="val">${g} / ${l.length}</div></div>
    <div class="kpi-box"><div class="lbl">Điện năng ước tính (${a}W)</div><div class="val">${d.toFixed(2)} kWh</div></div>
  </div>

  <h2>1. Bảng Tổng hợp Thông số Tức thời Các Trạm IoT</h2>
  <table>
    <thead>
      <tr>
        <th>STT</th><th>Tên trạm / Mã mạch</th><th>Trạng thái</th><th>Nhiệt KK</th><th>Độ ẩm</th><th>Nước DS18</th><th>TDS</th><th>Rơ-le</th><th>Mẫu 24h</th>
      </tr>
    </thead>
    <tbody>${p}</tbody>
  </table>

  <h2>2. Ước tính Tiêu thụ Năng lượng Cơ cấu Chấp hành (24 giờ qua)</h2>
  <p>Dựa trên số chu kỳ đóng mạch Rơ-le và công suất tải định mức <b>${a} W</b>, tổng điện năng tiêu thụ ước tính đạt <b>${d.toFixed(3)} kWh</b> (tương đương khoảng <b>${Math.round(h).toLocaleString("vi-VN")} VNĐ</b> theo đơn giá 2.500 đ/kWh).</p>

  <h2>3. Danh sách Sự cố & Cảnh báo Gần đây (Tối đa 15 sự cố mới nhất)</h2>
  <table>
    <thead>
      <tr><th>STT</th><th>Trạm</th><th>Mức độ</th><th>Nội dung cảnh báo</th><th>Thời gian</th><th>Trạng thái</th></tr>
    </thead>
    <tbody>${b||'<tr><td colspan="6" style="text-align:center">Không ghi nhận cảnh báo nào.</td></tr>'}</tbody>
  </table>

  <div class="sig">
    <div><b>Sinh viên thực hiện</b><br/><i>(Ký và ghi rõ họ tên)</i><br/><br/><br/><b>Nguyễn Hải Hậu</b></div>
    <div><b>Giảng viên hướng dẫn</b><br/><i>(Ký và ghi rõ họ tên)</i><br/><br/><br/><b>ThS. Trần Gia Huy</b></div>
  </div>
</body>
</html>`,i=window.open("","_blank","width=960,height=800");i&&(i.document.open(),i.document.write(c),i.document.close())}export{u as d,x as o};
