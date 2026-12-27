import type { AlertItem, Station } from '../types/models';

// Export any Recharts container's SVG element directly to a crisp 2x PNG image
export function downloadChartAsPng(container: HTMLElement | null, filename: string) {
  if (!container) return false;
  const svg = container.querySelector('svg');
  if (!svg) return false;

  const clone = svg.cloneNode(true) as SVGSVGElement;
  const rect = svg.getBoundingClientRect();
  const w = Math.max(600, Math.round(rect.width));
  const h = Math.max(300, Math.round(rect.height));
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

  const isLight = document.documentElement.classList.contains('light-mode');
  const bgColor = isLight ? '#FFFFFF' : '#0F151D';

  const serialized = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const img = new Image();
  img.onload = () => {
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, w, h);
      const a = document.createElement('a');
      a.download = filename.endsWith('.png') ? filename : `${filename}.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
    }
    URL.revokeObjectURL(url);
  };
  img.src = url;
  return true;
}

// Generate Multi-Station Executive A4 Report (Print / Save as PDF)
export function openMultiStationExecutiveReportA4(params: {
  stations: Station[];
  alerts: AlertItem[];
  estKwh: number;
  estCostVnd: number;
  wattage: number;
}) {
  const { stations, alerts, estKwh, estCostVnd, wattage } = params;
  const nowStr = new Date().toLocaleString('vi-VN', { hour12: false });
  const onlineCount = stations.filter((s) => s.online).length;
  const openAlerts = alerts.filter((a) => !a.is_resolved).length;

  const stationRows = stations
    .map(
      (s, i) => `
      <tr>
        <td style="text-align:center">${i + 1}</td>
        <td><b>${s.name}</b><br/><span style="color:#475569;font-size:11px">${s.device_code || 'Node'}</span></td>
        <td style="text-align:center">${s.online ? 'ONLINE' : 'OFFLINE'} (${s.status})</td>
        <td style="text-align:center">${s.air_temp != null ? s.air_temp.toFixed(1) + '°C' : '--'}</td>
        <td style="text-align:center">${s.air_hum != null ? s.air_hum.toFixed(1) + '%' : '--'}</td>
        <td style="text-align:center">${s.probe_temp != null ? s.probe_temp.toFixed(1) + '°C' : '--'}</td>
        <td style="text-align:center">${s.tds != null ? s.tds + ' ppm' : '--'}</td>
        <td style="text-align:center">${s.relay_state ? 'BẬT' : 'TẮT'} (${s.relay_mode})</td>
        <td style="text-align:center">${s.stats24h?.n ?? '--'}</td>
      </tr>`
    )
    .join('');

  const alertRows = alerts
    .slice(0, 15)
    .map(
      (a, i) => `
      <tr>
        <td style="text-align:center">${i + 1}</td>
        <td>${a.device_name || '#' + a.device_id}</td>
        <td style="text-align:center"><b>${a.level}</b></td>
        <td>${a.message}</td>
        <td style="text-align:center">${a.created_at || '--'}</td>
        <td style="text-align:center">${a.is_resolved ? 'Đã xử lý' : 'Đang mở'}</td>
      </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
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
  <div class="sub">Thời điểm kết xuất: ${nowStr} · Dữ liệu đồng bộ trực tiếp từ Clever Cloud MySQL</div>

  <div class="kpi">
    <div class="kpi-box"><div class="lbl">Tổng số trạm</div><div class="val">${stations.length} trạm</div></div>
    <div class="kpi-box"><div class="lbl">Đang trực tuyến</div><div class="val">${onlineCount}/${stations.length}</div></div>
    <div class="kpi-box"><div class="lbl">Cảnh báo mở / Tổng</div><div class="val">${openAlerts} / ${alerts.length}</div></div>
    <div class="kpi-box"><div class="lbl">Điện năng ước tính (${wattage}W)</div><div class="val">${estKwh.toFixed(2)} kWh</div></div>
  </div>

  <h2>1. Bảng Tổng hợp Thông số Tức thời Các Trạm IoT</h2>
  <table>
    <thead>
      <tr>
        <th>STT</th><th>Tên trạm / Mã mạch</th><th>Trạng thái</th><th>Nhiệt KK</th><th>Độ ẩm</th><th>Nước DS18</th><th>TDS</th><th>Rơ-le</th><th>Mẫu 24h</th>
      </tr>
    </thead>
    <tbody>${stationRows}</tbody>
  </table>

  <h2>2. Ước tính Tiêu thụ Năng lượng Cơ cấu Chấp hành (24 giờ qua)</h2>
  <p>Dựa trên số chu kỳ đóng mạch Rơ-le và công suất tải định mức <b>${wattage} W</b>, tổng điện năng tiêu thụ ước tính đạt <b>${estKwh.toFixed(3)} kWh</b> (tương đương khoảng <b>${Math.round(estCostVnd).toLocaleString('vi-VN')} VNĐ</b> theo đơn giá 2.500 đ/kWh).</p>

  <h2>3. Danh sách Sự cố & Cảnh báo Gần đây (Tối đa 15 sự cố mới nhất)</h2>
  <table>
    <thead>
      <tr><th>STT</th><th>Trạm</th><th>Mức độ</th><th>Nội dung cảnh báo</th><th>Thời gian</th><th>Trạng thái</th></tr>
    </thead>
    <tbody>${alertRows || '<tr><td colspan="6" style="text-align:center">Không ghi nhận cảnh báo nào.</td></tr>'}</tbody>
  </table>

  <div class="sig">
    <div><b>Sinh viên thực hiện</b><br/><i>(Ký và ghi rõ họ tên)</i><br/><br/><br/><b>Nguyễn Hải Hậu</b></div>
    <div><b>Giảng viên hướng dẫn</b><br/><i>(Ký và ghi rõ họ tên)</i><br/><br/><br/><b>ThS. Trần Gia Huy</b></div>
  </div>
</body>
</html>`;

  const w = window.open('', '_blank', 'width=960,height=800');
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
  }
}
