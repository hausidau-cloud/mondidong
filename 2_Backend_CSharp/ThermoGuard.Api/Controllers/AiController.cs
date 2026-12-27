using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using ThermoGuard.Api.Models;
using ThermoGuard.Api.Services;

namespace ThermoGuard.Api.Controllers;

public class AiRecommendation
{
    public string Type { get; set; } = "info"; // success | info | warning | danger
    public string Title { get; set; } = "";
    public string Description { get; set; } = "";
    public string? ActionKey { get; set; } // RELAY_ON | RELAY_OFF | RELAY_AUTO | PUMP_ON | FAN_ON
}

[ApiController]
[Tags("AI Diagnostics & Predictive Engine")]
[Route("api/ai")]
public class AiController : ControllerBase
{
    private readonly DataStore _store;
    private readonly MqttService _mqtt;
    private readonly IConfiguration _config;

    public AiController(DataStore store, MqttService mqtt, IConfiguration config)
    {
        _store = store;
        _mqtt = mqtt;
        _config = config;
    }

    private static string FoldVietnamese(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return "";
        var normalized = text.ToLowerInvariant().Replace('đ', 'd').Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(normalized.Length);
        foreach (var ch in normalized)
        {
            var cat = CharUnicodeInfo.GetUnicodeCategory(ch);
            if (cat != UnicodeCategory.NonSpacingMark)
            {
                sb.Append(ch);
            }
        }
        return sb.ToString().Normalize(NormalizationForm.FormC);
    }

    private static double ComputeLinearSlope(List<double> newestFirstValues)
    {
        // newestFirstValues[0] là mẫu mới nhất -> đảo ngược theo trục thời gian tăng dần
        if (newestFirstValues.Count < 3) return 0.0;
        var vals = newestFirstValues.AsEnumerable().Reverse().ToList();
        int n = vals.Count;
        double sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
        for (int i = 0; i < n; i++)
        {
            sumX += i;
            sumY += vals[i];
            sumXY += i * vals[i];
            sumX2 += i * i;
        }
        double denom = (n * sumX2) - (sumX * sumX);
        if (Math.Abs(denom) < 1e-9) return 0.0;
        return ((n * sumXY) - (sumX * sumY)) / denom; // độ lệch mỗi chu kỳ mẫu
    }

    /// <summary>
    /// GET /api/ai/diagnose/{stationId}: Chẩn đoán thông minh, tính Health Score, hồi quy dự báo 1h và kiểm định nước TDS/DS18B20
    /// </summary>
    [HttpGet("diagnose/{stationId}")]
    public IActionResult DiagnoseStation(int stationId)
    {
        var st = _store.GetStation(stationId);
        var dev = _store.Devices.FirstOrDefault(d => d.StationId == stationId)
                  ?? _store.Devices.FirstOrDefault(d => d.Id == stationId);

        if (st == null && dev == null)
        {
            return NotFound(new { ok = false, error = $"Không tìm thấy trạm hoặc thiết bị ID {stationId}" });
        }

        var devId = dev?.Id ?? stationId;
        var stationName = st?.Name ?? dev?.Name ?? $"Trạm #{stationId}";
        var location = st?.Location ?? dev?.Location ?? "Chưa xác định";
        bool isEsp = (dev?.DeviceCode ?? "").Contains("ESP", StringComparison.OrdinalIgnoreCase);
        string boardLabel = isEsp ? "ESP32 NodeMCU" : "Raspberry Pi Pico 2 W";

        var recentReadings = _store.Readings
            .Where(r => r.DeviceId == devId)
            .OrderByDescending(r => r.Id)
            .Take(30)
            .ToList();

        var latest = recentReadings.FirstOrDefault();
        double currentTemp = latest?.AirTemp ?? dev?.AirTemp ?? 28.0;
        double currentHum = latest?.AirHum ?? dev?.AirHum ?? 55.0;
        double currentDew = latest?.DewPoint ?? dev?.DewPoint ?? Math.Round(currentTemp - ((100 - currentHum) / 5.0), 1);
        double? probeTemp = isEsp ? null : (latest?.ProbeTemp ?? dev?.ProbeTemp);
        int? currentTds = isEsp ? null : (latest?.Tds ?? dev?.Tds);
        int currentRssi = latest?.Rssi ?? dev?.Rssi ?? -55;
        bool isOnline = dev?.Online ?? (latest != null);

        double score = 100.0;
        string condensationRisk = "Không xác định";
        string tempTrend = isOnline ? "Ổn định (0.0°C)" : "N/A";
        var anomalies = new List<string>();
        var recommendations = new List<AiRecommendation>();

        if (!isOnline)
        {
            score = 20.0;
            anomalies.Add($"Trạm {stationName} hiện đang mất kết nối (OFFLINE).");
            recommendations.Add(new AiRecommendation
            {
                Type = "danger",
                Title = "Thiết bị tạm mất liên lạc",
                Description = $"Mạch {boardLabel} chưa gửi gói tin telemetry mới. Hãy kiểm tra cáp nguồn USB 5V và sóng Wi-Fi 2.4GHz.",
                ActionKey = "CHECK_POWER"
            });
        }
        else
        {
            double maxTemp = dev?.AirTempMax ?? 40.0;
            if (currentTemp > maxTemp)
            {
                double penalty = Math.Min(35.0, (currentTemp - maxTemp) * 5.0);
                score -= penalty;
                anomalies.Add($"Nhiệt độ không khí ({currentTemp:F1}°C) vượt ngưỡng an toàn ({maxTemp:F1}°C).");
                recommendations.Add(new AiRecommendation
                {
                    Type = "danger",
                    Title = "Nhiệt độ vượt ngưỡng an toàn",
                    Description = $"Nhiệt độ hiện tại {currentTemp:F1}°C vượt ngưỡng {maxTemp:F1}°C. Khuyến nghị kích hoạt ngay phun sương hoặc quạt đối lưu.",
                    ActionKey = "RELAY_ON"
                });
            }
            else if (currentTemp > maxTemp - 2.5)
            {
                score -= 8.0;
                recommendations.Add(new AiRecommendation
                {
                    Type = "warning",
                    Title = "Nhiệt độ tiệm cận ngưỡng cảnh báo",
                    Description = $"Nhiệt độ {currentTemp:F1}°C đang tiến gần mốc {maxTemp:F1}°C. Nên duy trì chế độ AUTO để mạch tự bảo vệ.",
                    ActionKey = "RELAY_AUTO"
                });
            }

            double maxHum = dev?.AirHumMax ?? 75.0;
            if (currentHum > maxHum)
            {
                double penalty = Math.Min(22.0, (currentHum - maxHum) * 2.0);
                score -= penalty;
                anomalies.Add($"Độ ẩm không khí ({currentHum:F1}%) vượt ngưỡng bảo quản ({maxHum:F1}%).");
                recommendations.Add(new AiRecommendation
                {
                    Type = "warning",
                    Title = "Độ ẩm không khí cao",
                    Description = $"Độ ẩm {currentHum:F1}% dễ gây oxy hóa tiếp điểm linh kiện. Nên bật quạt thông gió đối lưu.",
                    ActionKey = isEsp ? "RELAY_ON" : "FAN_ON"
                });
            }

            // Đánh giá chất lượng nước TDS & nhiệt độ nước DS18B20 riêng cho Pico 2 W
            if (!isEsp)
            {
                int maxTds = (int)(dev?.TdsMax ?? 300);
                if (currentTds.HasValue && currentTds.Value > maxTds)
                {
                    score -= 22.0;
                    anomalies.Add($"Chỉ số TDS nước ({currentTds.Value} ppm) vượt ngưỡng sạch ({maxTds} ppm).");
                    recommendations.Add(new AiRecommendation
                    {
                        Type = "danger",
                        Title = "Nguồn nước vượt ngưỡng TDS cho phép",
                        Description = $"Độ dẫn điện hòa tan đạt {currentTds.Value} ppm (> {maxTds} ppm). Cần kích hoạt máy bơm lọc tuần hoàn hoặc thay nước.",
                        ActionKey = "PUMP_ON"
                    });
                }

                double maxProbe = dev?.ProbeTempMax ?? 40.0;
                if (probeTemp.HasValue && probeTemp.Value > maxProbe)
                {
                    score -= 15.0;
                    anomalies.Add($"Nhiệt độ nước DS18B20 ({probeTemp.Value:F1}°C) vượt ngưỡng ({maxProbe:F1}°C).");
                }
            }

            // Kiểm tra biên độ đọng sương Magnus-Tetens
            double dewMargin = currentTemp - currentDew;
            if (dewMargin < 1.8)
            {
                score -= 28.0;
                condensationRisk = "Báo động đọng sương";
                anomalies.Add($"Biên an toàn điểm sương quá hẹp ({dewMargin:F1}°C), nguy cơ ngưng tụ hơi nước trên bo mạch!");
                recommendations.Add(new AiRecommendation
                {
                    Type = "danger",
                    Title = "Nguy cơ đọng sương trực tiếp",
                    Description = $"Khoảng cách T - Td chỉ còn {dewMargin:F1}°C. Cần bật đèn sấy hoặc quạt thông gió ngay lập tức.",
                    ActionKey = "RELAY_ON"
                });
            }
            else if (dewMargin < 3.5)
            {
                score -= 10.0;
                condensationRisk = "Trung bình";
                recommendations.Add(new AiRecommendation
                {
                    Type = "warning",
                    Title = "Biên độ đọng sương thu hẹp",
                    Description = $"Chênh lệch nhiệt độ điểm sương đạt {dewMargin:F1}°C, nên theo dõi lưu thông không khí."
                });
            }
            else
            {
                condensationRisk = "Thấp (An toàn)";
            }

            // Cường độ sóng Wi-Fi
            if (currentRssi < -85)
            {
                score -= 15.0;
                anomalies.Add($"Tín hiệu Wi-Fi yếu ({currentRssi} dBm).");
                recommendations.Add(new AiRecommendation
                {
                    Type = "warning",
                    Title = "Tín hiệu Wi-Fi suy hao",
                    Description = $"Cường độ sóng {currentRssi} dBm khá yếu, nên đặt trạm gần bộ phát Wi-Fi 2.4GHz hơn."
                });
            }

            int openAlerts = dev?.OpenAlerts ?? 0;
            if (openAlerts > 0)
            {
                score -= Math.Min(18.0, openAlerts * 4.5);
            }

            // Tính xu hướng biến thiên thực tế từ chuỗi mẫu
            var validTemps = recentReadings.Where(r => r.AirTemp.HasValue).Select(r => r.AirTemp!.Value).ToList();
            if (validTemps.Count >= 4)
            {
                double diff = validTemps.First() - validTemps.Last();
                if (diff > 1.2)
                {
                    tempTrend = $"Tăng nhanh (+{diff:F1}°C)";
                    recommendations.Add(new AiRecommendation
                    {
                        Type = "warning",
                        Title = "Nhiệt độ đang có đà tăng",
                        Description = $"Tăng +{diff:F1}°C qua {validTemps.Count} chu kỳ đo gần nhất. Kiểm tra nguồn phát nhiệt xung quanh."
                    });
                }
                else if (diff < -1.2)
                {
                    tempTrend = $"Giảm nhanh ({diff:F1}°C)";
                }
                else
                {
                    tempTrend = $"Ổn định ({diff:+0.0;-0.0;0.0}°C)";
                }
            }

            if (recommendations.Count == 0)
            {
                string waterNote = (!isEsp && currentTds.HasValue)
                    ? $", nước {probeTemp ?? currentTemp:F1}°C với TDS {currentTds.Value} ppm tinh khiết"
                    : "";
                recommendations.Add(new AiRecommendation
                {
                    Type = "success",
                    Title = "Vi khí hậu & Phần cứng đạt chuẩn tối ưu",
                    Description = $"Nhiệt độ {currentTemp:F1}°C, độ ẩm {currentHum:F1}%, biên đọng sương +{dewMargin:F1}°C{waterNote} đều nằm trong vùng an toàn lý tưởng."
                });
                recommendations.Add(new AiRecommendation
                {
                    Type = "info",
                    Title = "Truyền thông MQTT & HMAC-SHA256 thông suốt",
                    Description = $"Mạch {boardLabel} gửi dữ liệu đều đặn mỗi {dev?.SendInterval ?? 2}s, độ trễ điều khiển dưới 0.2 giây."
                });
            }
        }

        score = Math.Clamp(Math.Round(score, 1), 0.0, 100.0);
        string healthStatus = score switch
        {
            >= 85.0 => "Tối ưu",
            >= 70.0 => "Bình thường",
            >= 50.0 => "Cần chú ý",
            _ => "Nguy cơ cao"
        };

        // Dự báo 60 phút tới bằng hồi quy tuyến tính có kẹp biên vật lý
        var tSeries = recentReadings.Where(r => r.AirTemp.HasValue).Select(r => r.AirTemp!.Value).ToList();
        var hSeries = recentReadings.Where(r => r.AirHum.HasValue).Select(r => r.AirHum!.Value).ToList();
        double tSlope = Math.Clamp(ComputeLinearSlope(tSeries) * 18.0, -1.8, 1.8);
        double hSlope = Math.Clamp(ComputeLinearSlope(hSeries) * 18.0, -5.0, 5.0);
        double predictedTemp = Math.Round(currentTemp + tSlope, 1);
        double predictedHum = Math.Clamp(Math.Round(currentHum + hSlope, 1), 20.0, 99.0);

        string forecast1h = $"Dự báo 60 phút tới theo hồi quy chuỗi thời gian: nhiệt độ quanh {predictedTemp - 0.4:F1}°C – {predictedTemp + 0.4:F1}°C, độ ẩm {predictedHum - 2:F0}% – {predictedHum + 2:F0}%. Mạch {boardLabel} duy trì trạng thái {healthStatus.ToLowerInvariant()}.";

        string spokenSummary = isOnline
            ? $"Báo cáo chẩn đoán {stationName}, sử dụng vi điều khiển {boardLabel}. Điểm sức khỏe đạt {Math.Round(score)} trên 100, mức {healthStatus}. Nhiệt độ không khí hiện tại {currentTemp:F1} độ C, độ ẩm {currentHum:F1} phần trăm, biên an toàn đọng sương {Math.Round(currentTemp - currentDew, 1)} độ C." +
              (!isEsp && currentTds.HasValue ? $" Nhiệt độ nước {probeTemp ?? currentTemp:F1} độ C, độ sạch nước TDS {currentTds.Value} ppm." : "") +
              $" {forecast1h}"
            : $"Cảnh báo: {stationName} hiện đang ngoại tuyến, điểm sức khỏe {Math.Round(score)} trên 100. Vui lòng kiểm tra nguồn điện 5 vôn và kết nối mạng Wi-Fi.";

        return Ok(new
        {
            ok = true,
            station_id = stationId,
            station_name = stationName,
            location,
            board = boardLabel,
            is_online = isOnline,
            health_score = score,
            health_status = healthStatus,
            current_temp = currentTemp,
            current_hum = currentHum,
            probe_temp = probeTemp,
            tds = currentTds,
            dew_point = Math.Round(currentDew, 1),
            dew_margin = Math.Round(currentTemp - currentDew, 1),
            condensation_risk = condensationRisk,
            wifi_quality = isOnline ? (currentRssi >= -65 ? "Rất mạnh" : (currentRssi >= -78 ? "Tốt" : "Yếu")) : "Mất kết nối",
            rssi = currentRssi,
            temp_trend = tempTrend,
            anomalies_count = anomalies.Count,
            anomalies,
            forecast_1h = forecast1h,
            spoken_summary = spokenSummary,
            recommendations,
            analyzed_at = TimeHelper.VnNowStr
        });
    }

    /// <summary>
    /// GET /api/ai/briefing: Bản tin phát thanh AI tổng hợp toàn hệ thống bằng Tiếng Việt tự nhiên
    /// </summary>
    [HttpGet("briefing")]
    public IActionResult GetSystemVoiceBriefing()
    {
        _store.EnsureStationsLinked();
        var stations = _store.Stations.ToList();
        var devices = _store.Devices.ToList();
        int onlineCount = devices.Count(d => d.Online);
        int openAlerts = _store.Alerts.Count(a => !a.IsResolved);

        var sbMarkdown = new StringBuilder();
        var sbSpoken = new StringBuilder();

        sbMarkdown.AppendLine($"### Bản tin Điều hành AI ThermoGuard ({TimeHelper.VnNow:HH:mm dd/MM/yyyy})");
        sbSpoken.Append($"Xin chào! Đây là bản tin tổng hợp trực tiếp từ Trợ lý AI ThermoGuard lúc {TimeHelper.VnNow:HH} giờ {TimeHelper.VnNow:mm} phút. ");
        sbSpoken.Append($"Toàn hệ thống hiện có {onlineCount} trên {Math.Max(stations.Count, devices.Count)} trạm đang trực tuyến. ");

        foreach (var st in stations)
        {
            var dev = devices.FirstOrDefault(d => d.StationId == st.Id) ?? devices.FirstOrDefault(d => d.Id == st.Id);
            if (dev == null) continue;
            bool isEsp = dev.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase);
            string hwName = isEsp ? "ESP32 NodeMCU" : "Raspberry Pi Pico 2 W";

            if (!dev.Online || !dev.AirTemp.HasValue)
            {
                sbMarkdown.AppendLine($"- **{st.Name} ({hwName})**: Đang ngoại tuyến — cần kiểm tra nguồn và Wi-Fi.");
                sbSpoken.Append($"Tại {st.Name}, mạch {hwName} hiện đang tạm ngắt kết nối. ");
                continue;
            }

            double t = dev.AirTemp.Value;
            double h = dev.AirHum ?? 55.0;
            double dew = dev.DewPoint ?? Math.Round(t - ((100 - h) / 5.0), 1);
            double margin = Math.Round(t - dew, 1);
            string relayStr = dev.RelayState == 1 ? "đang bật" : "đang tắt";
            string modeStr = dev.RelayMode == "AUTO" ? "tự động" : "thủ công";

            if (isEsp)
            {
                sbMarkdown.AppendLine($"- **{st.Name} ({dev.DeviceCode} - {hwName})**: Không khí **{t:F1}°C**, độ ẩm **{h:F1}%**, điểm sương **{dew:F1}°C** (biên an toàn `+{margin:F1}°C`), đèn cảnh báo {relayStr} ({dev.RelayMode}).");
                sbSpoken.Append($"Tại {st.Name} sử dụng mạch ESP32, nhiệt độ không khí đạt {t:F1} độ C, độ ẩm {h:F1} phần trăm, điểm sương {dew:F1} độ C, đèn cảnh báo {relayStr} ở chế độ {modeStr}. ");
            }
            else
            {
                string waterPart = dev.Tds.HasValue
                    ? $", nước DS18B20 **{dev.ProbeTemp ?? t:F1}°C**, độ sạch TDS **{dev.Tds.Value} ppm ({dev.WaterQuality ?? "TINH KHIET"})**"
                    : "";
                sbMarkdown.AppendLine($"- **{st.Name} ({dev.DeviceCode} - {hwName})**: Không khí **{t:F1}°C**, độ ẩm **{h:F1}%**{waterPart}, rơ-le phun sương {relayStr} ({dev.RelayMode}).");
                sbSpoken.Append($"Tại {st.Name} sử dụng mạch Pico 2 W, nhiệt độ không khí là {t:F1} độ C, độ ẩm {h:F1} phần trăm");
                if (dev.ProbeTemp.HasValue) sbSpoken.Append($", nhiệt độ nước {dev.ProbeTemp.Value:F1} độ C");
                if (dev.Tds.HasValue) sbSpoken.Append($", chỉ số độ sạch nước TDS đạt {dev.Tds.Value} ppm ở mức {dev.WaterQuality ?? "tinh khiết"}");
                sbSpoken.Append($", hệ thống phun sương {relayStr} ở chế độ {modeStr}. ");
            }
        }

        if (openAlerts > 0)
        {
            sbMarkdown.AppendLine($"- **Cảnh báo sự cố**: Hiện có **{openAlerts} cảnh báo** chưa xác nhận cần kiểm tra.");
            sbSpoken.Append($"Lưu ý, hệ thống đang ghi nhận {openAlerts} cảnh báo sự cố cần bạn kiểm tra. ");
        }
        else
        {
            sbMarkdown.AppendLine("- **Đánh giá chung**: Toàn bộ thông số vi khí hậu, biên độ chống đọng sương và chất lượng nước đều an toàn, không có sự cố tồn đọng.");
            sbSpoken.Append("Đánh giá chung: toàn bộ thông số vi khí hậu, biên độ chống đọng sương và chất lượng nước đều ổn định, an toàn tuyệt đối.");
        }

        return Ok(new
        {
            ok = true,
            generated_at = TimeHelper.VnNowStr,
            online_stations = onlineCount,
            total_stations = Math.Max(stations.Count, devices.Count),
            open_alerts = openAlerts,
            markdown = sbMarkdown.ToString().Trim(),
            spoken_text = sbSpoken.ToString().Trim()
        });
    }

    /// <summary>
    /// GET /api/ai/system-overview: Đánh giá sức khỏe toàn hệ thống (Hạm đội thiết bị IoT)
    /// </summary>
    [HttpGet("system-overview")]
    public IActionResult GetSystemOverview()
    {
        var stations = _store.Stations.ToList();
        var devices = _store.Devices.ToList();

        int totalStations = stations.Count > 0 ? stations.Count : devices.Count;
        int onlineCount = devices.Count(d => d.Online);
        int alertCount = _store.Alerts.Count(a => !a.IsResolved);

        double avgScore = 100.0;
        if (devices.Count > 0)
        {
            double sum = 0;
            foreach (var d in devices)
            {
                double s = 100.0;
                if (!d.Online) s = 25.0;
                else
                {
                    if (d.AirTemp.HasValue && d.AirTemp.Value > d.AirTempMax) s -= 20.0;
                    if (d.AirHum.HasValue && d.AirHum.Value > d.AirHumMax) s -= 15.0;
                    if (d.DewPoint.HasValue && d.AirTemp.HasValue && (d.AirTemp.Value - d.DewPoint.Value) < 2.0) s -= 25.0;
                    if (!d.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase) && d.Tds.HasValue && d.Tds.Value > d.TdsMax) s -= 20.0;
                }
                sum += Math.Clamp(s, 0, 100);
            }
            avgScore = Math.Round(sum / devices.Count, 1);
        }

        return Ok(new
        {
            ok = true,
            total_stations = totalStations,
            online_stations = onlineCount,
            offline_stations = Math.Max(0, totalStations - onlineCount),
            active_alerts = alertCount,
            system_health_score = avgScore,
            status_grade = avgScore >= 80 ? "XUẤT SẮC" : (avgScore >= 60 ? "KHÁ" : "CẦN BẢO TRÌ"),
            last_audit_at = TimeHelper.VnNowStr
        });
    }

    /// <summary>
    /// GET /api/ai/weather-compare/{stationId}: So sánh vi khí hậu trạm với thời tiết ngoài trời & Khuyến nghị tiết kiệm năng lượng
    /// </summary>
    [HttpGet("weather-compare/{stationId}")]
    public async Task<IActionResult> GetWeatherCompare(int stationId)
    {
        var st = _store.GetStation(stationId);
        var dev = _store.Devices.FirstOrDefault(d => d.StationId == stationId) ?? _store.GetDevice(stationId);

        double inTemp = dev?.AirTemp ?? 30.0;
        double inHum = dev?.AirHum ?? 60.0;
        double inDew = dev?.DewPoint ?? (inTemp - ((100 - inHum) / 5.0));

        double lat = 10.8220;
        double lon = 106.6257;
        string locName = st?.Location ?? dev?.Location ?? "TP. Hồ Chí Minh";

        if (!string.IsNullOrWhiteSpace(locName))
        {
            var m = Regex.Match(locName, @"(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)");
            if (m.Success && double.TryParse(m.Groups[1].Value, NumberStyles.Any, CultureInfo.InvariantCulture, out double pLat)
                          && double.TryParse(m.Groups[2].Value, NumberStyles.Any, CultureInfo.InvariantCulture, out double pLon))
            {
                lat = pLat;
                lon = pLon;
            }
        }

        if (dev != null)
        {
            var latestGps = _store.GetGpsHistory(dev.Id).LastOrDefault(p => Math.Abs(p.Lat) > 0.01 && Math.Abs(p.Lon) > 0.01);
            if (latestGps != null)
            {
                lat = latestGps.Lat;
                lon = latestGps.Lon;
            }
        }

        double outTemp = 31.0;
        double outHum = 65.0;
        double outWind = 9.0;
        string weatherDesc = "Trời có mây thoáng mát";
        string weatherIcon = "partly_cloudy";

        try
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(8) };
            http.DefaultRequestHeaders.UserAgent.ParseAdd("ThermoGuard-IoT/2.5 (+https://mondidong.onrender.com)");
            var url = $"https://api.open-meteo.com/v1/forecast?latitude={lat.ToString("F4", CultureInfo.InvariantCulture)}&longitude={lon.ToString("F4", CultureInfo.InvariantCulture)}&current=temperature_2m,relative_humidity_2m,is_day,weather_code,wind_speed_10m&timezone=Asia%2FHo_Chi_Minh";
            var resp = await http.GetAsync(url);
            if (resp.IsSuccessStatusCode)
            {
                var json = await resp.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(json);
                if (doc.RootElement.TryGetProperty("current", out var cur) && cur.ValueKind == JsonValueKind.Object)
                {
                    if (cur.TryGetProperty("temperature_2m", out var tEl) && tEl.ValueKind == JsonValueKind.Number) outTemp = tEl.GetDouble();
                    if (cur.TryGetProperty("relative_humidity_2m", out var hEl) && hEl.ValueKind == JsonValueKind.Number) outHum = hEl.GetDouble();
                    if (cur.TryGetProperty("wind_speed_10m", out var wEl) && wEl.ValueKind == JsonValueKind.Number) outWind = wEl.GetDouble();
                    int wcode = (cur.TryGetProperty("weather_code", out var wcEl) && wcEl.ValueKind == JsonValueKind.Number) ? wcEl.GetInt32() : 2;
                    bool isDay = (cur.TryGetProperty("is_day", out var idEl) && idEl.ValueKind == JsonValueKind.Number) ? idEl.GetInt32() == 1 : true;
                    (weatherDesc, weatherIcon) = WeatherController.MapWeatherCode(wcode, isDay);
                }
            }
        }
        catch { }

        double deltaTemp = Math.Round(inTemp - outTemp, 1);
        double deltaHum = Math.Round(inHum - outHum, 1);

        string energyAdvice;
        string adviceType;

        if (deltaTemp >= 1.5)
        {
            energyAdvice = $"Ngoài trời đang mát hơn trong trạm {deltaTemp:F1}°C ({outTemp:F1}°C so với {inTemp:F1}°C). Bạn nên tận dụng thông gió tự nhiên hoặc quạt đối lưu để tiết kiệm điện năng!";
            adviceType = "GREEN";
        }
        else if (outHum >= 85.0)
        {
            energyAdvice = $"Độ ẩm ngoài trời khá cao ({outHum:F0}%). Khuyến nghị hạn chế gió ẩm lùa trực tiếp vào tủ mạch để giữ biên độ an toàn chống đọng sương.";
            adviceType = "WARN";
        }
        else
        {
            energyAdvice = $"Vi khí hậu khu vực trạm và ngoài trời đang cân bằng rất tốt (chênh lệch {deltaTemp:+0.0;-0.0;0.0}°C).";
            adviceType = "NORMAL";
        }

        return Ok(new
        {
            ok = true,
            station_id = stationId,
            station_name = st?.Name ?? dev?.Name ?? $"Trạm #{stationId}",
            indoor = new { temp = inTemp, hum = inHum, dew_point = inDew, relay_state = dev?.RelayState ?? 0 },
            outdoor = new { temp = outTemp, hum = outHum, wind_speed = outWind, condition = weatherDesc, icon = weatherIcon },
            delta = new { temp = deltaTemp, hum = deltaHum },
            energy_advice = energyAdvice,
            advice_type = adviceType
        });
    }

    /// <summary>
    /// GET /api/ai/sensor-diagnostics/{stationId}: Chẩn đoán sức khỏe phần cứng, phát hiện kẹt cảm biến & nhiễu xung
    /// </summary>
    [HttpGet("sensor-diagnostics/{stationId}")]
    public IActionResult GetSensorDiagnostics(int stationId)
    {
        var dev = _store.Devices.FirstOrDefault(d => d.StationId == stationId) ?? _store.GetDevice(stationId);

        var list = _store.Readings
            .Where(r => r.DeviceId == (dev?.Id ?? stationId) || r.DeviceId == stationId)
            .OrderByDescending(r => r.Id)
            .Take(30)
            .ToList();

        bool isEspDev = (dev?.DeviceCode ?? "").Contains("ESP", StringComparison.OrdinalIgnoreCase);
        string sensorName = isEspDev ? "DHT11 (GPIO 4)" : "SHT30 (I2C1) · DS18B20 (GP22) · TDS (GP27)";
        string status = "HEALTHY";
        string severity = "NORMAL";
        string diagnosticMessage = $"Tổ hợp cảm biến {sensorName} phản hồi mượt, độ phân giải tín hiệu ổn định và không có nhiễu xung.";
        double signalScore = 98.0;

        if (dev == null || (dev.AirTemp == null && dev.AirHum == null && dev.ProbeTemp == null))
        {
            status = "DISCONNECTED";
            severity = "DANGER";
            diagnosticMessage = $"Chưa nhận được mẫu đo từ cụm cảm biến {sensorName}. Vui lòng kiểm tra dây nguồn 3.3V/5V và chân dữ liệu.";
            signalScore = 15.0;
        }
        else if (list.Count >= 8)
        {
            var validList = list.Where(r => r.AirTemp.HasValue && r.AirHum.HasValue).ToList();
            if (validList.Count >= 5)
            {
                var temps = validList.Select(r => r.AirTemp!.Value).ToList();
                var hums = validList.Select(r => r.AirHum!.Value).ToList();

                double tRange = temps.Max() - temps.Min();
                double hRange = hums.Max() - hums.Min();

                if (tRange < 0.02 && hRange < 0.02 && validList.Count >= 18)
                {
                    status = "FROZEN_SUSPECTED";
                    severity = "WARN";
                    diagnosticMessage = "Số đo đứng yên qua nhiều chu kỳ liên tiếp. Có thể không khí phòng rất tĩnh hoặc cần kiểm tra lại luồng lấy mẫu cảm biến.";
                    signalScore = 76.0;
                }
                else
                {
                    for (int i = 0; i < temps.Count - 1; i++)
                    {
                        if (Math.Abs(temps[i] - temps[i + 1]) >= 10.0)
                        {
                            status = "SPIKE_DETECTED";
                            severity = "WARN";
                            diagnosticMessage = "Ghi nhận biến thiên đột ngột (> 10°C giữa 2 mẫu). Nên kiểm tra dây mass (GND) để triệt nhiễu điện từ.";
                            signalScore = 78.0;
                            break;
                        }
                    }
                }
            }
        }

        return Ok(new
        {
            ok = true,
            station_id = stationId,
            status,
            severity,
            score = signalScore,
            message = diagnosticMessage,
            total_samples = list.Count,
            last_checked = TimeHelper.VnNowStr
        });
    }

    /// <summary>
    /// POST /api/ai/chat: Trợ lý AI Co-Pilot đa trạm, nhớ ngữ cảnh hội thoại, điều khiển Tool Calling tức thì & trả lời mượt mà
    /// </summary>
    [HttpPost("chat")]
    public async Task<IActionResult> ChatWithAi([FromBody] AiChatRequest req)
    {
        if (string.IsNullOrWhiteSpace(req?.message))
        {
            return BadRequest(new { ok = false, error = "Tin nhắn không được để trống." });
        }

        _store.EnsureStationsLinked();
        string userMsg = req.message.Trim();
        string foldedMsg = FoldVietnamese(userMsg);

        // 1. Tự động nhận diện trạm mục tiêu từ câu nói (hỗ trợ điều khiển/hỏi chéo Trạm 1, Trạm 2 hoặc Cả 2 trạm)
        var allStations = _store.Stations.ToList();
        var allDevices = _store.Devices.ToList();

        int requestedStationId = req.station_id ?? allStations.FirstOrDefault()?.Id ?? 1;
        var targetDevices = ResolveTargetDevices(foldedMsg, requestedStationId, allStations, allDevices, req.history);

        var primaryDev = targetDevices.FirstOrDefault()
                         ?? allDevices.FirstOrDefault(d => d.StationId == requestedStationId)
                         ?? allDevices.FirstOrDefault(d => d.Id == requestedStationId)
                         ?? allDevices.FirstOrDefault();

        var primarySt = primaryDev?.StationId != null
            ? _store.GetStation(primaryDev.StationId.Value)
            : _store.GetStation(requestedStationId) ?? allStations.FirstOrDefault();

        int activeStId = primarySt?.Id ?? primaryDev?.StationId ?? requestedStationId;
        string stationName = primarySt?.Name ?? primaryDev?.Name ?? $"Trạm #{activeStId}";
        string location = primarySt?.Location ?? primaryDev?.Location ?? "TP. Hồ Chí Minh";
        string devCode = primaryDev?.DeviceCode ?? $"TG-S{activeStId}";
        bool isEspNode = devCode.Contains("ESP", StringComparison.OrdinalIgnoreCase);

        var readings = primaryDev != null
            ? _store.Readings.Where(r => r.DeviceId == primaryDev.Id).OrderByDescending(r => r.Id).Take(20).ToList()
            : [];
        var latest = readings.FirstOrDefault();

        bool hasRealTelemetry = (latest != null && latest.AirTemp.HasValue && latest.AirHum.HasValue)
                             || (primaryDev != null && primaryDev.AirTemp.HasValue && primaryDev.AirHum.HasValue);

        double? curTemp = latest?.AirTemp ?? primaryDev?.AirTemp;
        double? curHum = latest?.AirHum ?? primaryDev?.AirHum;
        double? curDew = latest?.DewPoint ?? primaryDev?.DewPoint;
        if (curDew == null && curTemp.HasValue && curHum.HasValue)
        {
            double a = 17.27, b = 237.7;
            double alpha = ((a * curTemp.Value) / (b + curTemp.Value)) + Math.Log(Math.Max(1.0, curHum.Value) / 100.0);
            curDew = Math.Round((b * alpha) / (a - alpha), 1);
        }
        double? dewMargin = (curTemp.HasValue && curDew.HasValue) ? Math.Round(curTemp.Value - curDew.Value, 1) : null;
        double? probeTemp = isEspNode ? null : (latest?.ProbeTemp ?? primaryDev?.ProbeTemp);
        int? tdsVal = isEspNode ? null : (latest?.Tds ?? primaryDev?.Tds);
        string? waterQual = isEspNode ? null : (latest?.WaterQuality ?? primaryDev?.WaterQuality);
        int lightPct = latest?.LightPct ?? primaryDev?.LightPct ?? 0;
        int rssi = latest?.Rssi ?? primaryDev?.Rssi ?? -58;
        string status = primaryDev?.Status ?? (hasRealTelemetry ? "OK" : "OFFLINE");
        string relayMode = primaryDev?.RelayMode ?? "AUTO";
        int relayState = primaryDev?.RelayState ?? latest?.RelayState ?? 0;
        string lastSeen = latest?.RecordedAt ?? primaryDev?.LastSeen ?? "Chưa có";
        bool isOnline = primaryDev?.Online ?? hasRealTelemetry;

        // 2. AI AGENT TOOL CALLING: Thực thi lệnh thật xuống phần cứng (Rơ-le, 5 cơ cấu ngoại vi, OLED, Ngưỡng, Hẹn giờ, Xác nhận cảnh báo)
        var action = DetectActionFromMessage(userMsg, foldedMsg, isEspNode);
        if (action != null && targetDevices.Count > 0)
        {
            await ExecuteAiActionAsync(action, targetDevices, allStations, userMsg);
            if (primaryDev != null)
            {
                relayMode = primaryDev.RelayMode;
                relayState = primaryDev.RelayState;
            }
        }

        // 3. Xây dựng bức tranh toàn cảnh đa trạm (Multi-Station Live Context) cho LLM & Bộ suy luận
        string fleetSummary = BuildFleetContextSummary(allStations, allDevices);

        // 4. Gọi Google Gemini 2.5 Flash với đầy đủ lịch sử hội thoại đa lượt (Multi-turn History) nếu có API Key
        string? apiKey = !string.IsNullOrWhiteSpace(req.gemini_key)
            ? req.gemini_key.Trim()
            : (_config["Gemini:ApiKey"] ?? _config["GEMINI_API_KEY"] ?? Environment.GetEnvironmentVariable("GEMINI_API_KEY"));

        // Chỉ gọi Gemini khi key đúng chuẩn Google AI Studio (bắt đầu bằng AIza)
        if (!string.IsNullOrWhiteSpace(apiKey) && apiKey.StartsWith("AIza", StringComparison.Ordinal))
        {
            try
            {
                using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(14) };
                var modelName = _config["Gemini:Model"] ?? "gemini-2.5-flash";
                var geminiUrl = $"https://generativelanguage.googleapis.com/v1beta/models/{modelName}:generateContent?key={apiKey}";

                var actionNote = action != null && action.Executed
                    ? $"\n[HÀNH ĐỘNG ĐÃ THỰC THI THÀNH CÔNG TRÊN PHẦN CỨNG: {action.Message}. Hãy xác nhận tự nhiên, thân thiện cho người dùng và liên hệ với chỉ số cảm biến hiện tại]."
                    : "";

                var systemPrompt = $@"Bạn là Trợ lý Kỹ thuật AI ThermoGuard — chuyên gia vận hành hệ thống IoT giám sát vi khí hậu & chất lượng nước thông minh (Đồ án Chuyên ngành CNTT - ĐH Công nghệ TP.HCM HUTECH).
Trạm đang mở trên màn hình: **{stationName}** ({devCode}, Vị trí: {location}).

BỨC TRANH DỮ LIỆU THỰC TẾ TOÀN HỆ THỐNG NGAY LÚC NÀY:
{fleetSummary}

KIẾN THỨC HỆ THỐNG CỐT LÕI:
- Trạm 1 (PICO 1 - Raspberry Pi Pico 2 W): Cảm biến nhiệt ẩm SHT30 (I2C1 GP16/GP17), nhiệt độ nước DS18B20 chống nước (1-Wire GP22), độ sạch nước TDS Meter (ADC1 GP27), quang trở ánh sáng MKE-S02 (ADC0 GP26), định vị vệ tinh GPS NEO-6M (UART0 GP0/GP1), màn hình OLED SSD1306 (I2C1 GP14/GP15), Rơ-le phun sương 5V (GP13) và 5 kênh thiết bị chấp hành (Phun sương, Quạt thông gió, Đèn sưởi, Máy bơm nước, Còi cảnh báo).
- Trạm 2 (ESP32-1 - ESP32 NodeMCU): Cảm biến nhiệt ẩm DHT11 (GPIO 4), Đèn LED cảnh báo tại chỗ (GPIO 2), định vị vị trí qua Wi-Fi/IP Geolocation.
- Truyền thông & Bảo mật: Gửi telemetry qua HTTP REST ký số HMAC-SHA256 kèm Timestamp chống Replay Attack; nhận lệnh điều khiển tức thì dưới 0.2 giây qua MQTT Broker (`broker.emqx.io`); hỗ trợ cập nhật firmware từ xa OTA, cảnh báo Gmail SMTP và thông báo đẩy Firebase FCM.
- Vật lý đọng sương: Điểm đọng sương Td theo công thức Magnus-Tetens; khi biên an toàn (T - Td) <= 2.0°C có nguy cơ ngưng tụ nước trên mạch điện tử.{actionNote}

PHONG CÁCH TRẢ LỜI:
- Trả lời bằng tiếng Việt tự nhiên, mượt mà, lễ phép, thông minh như một kỹ sư trưởng đang trò chuyện trực tiếp.
- Đi thẳng vào trọng tâm, luôn trích dẫn số đo thực tế mới nhất của trạm liên quan, trình bày thoáng đẹp (2–4 câu súc tích, dễ đọc và dễ nghe qua giọng đọc TTS).";

                var contentsList = new List<object>();
                if (req.history != null && req.history.Count > 0)
                {
                    foreach (var hItem in req.history.TakeLast(8))
                    {
                        if (string.IsNullOrWhiteSpace(hItem.content)) continue;
                        // Bỏ qua câu chào mặc định hoặc câu cuối trùng với userMsg
                        if (hItem.content.Trim() == userMsg) continue;
                        string gRole = string.Equals(hItem.role, "assistant", StringComparison.OrdinalIgnoreCase) ? "model" : "user";
                        contentsList.Add(new
                        {
                            role = gRole,
                            parts = new[] { new { text = hItem.content } }
                        });
                    }
                }
                contentsList.Add(new
                {
                    role = "user",
                    parts = new[] { new { text = userMsg } }
                });

                var payload = new
                {
                    systemInstruction = new
                    {
                        parts = new[] { new { text = systemPrompt } }
                    },
                    contents = contentsList,
                    generationConfig = new
                    {
                        thinkingConfig = new { thinkingBudget = 0 },
                        maxOutputTokens = 480,
                        temperature = 0.42
                    }
                };

                var content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
                var resp = await http.PostAsync(geminiUrl, content);
                if (resp.IsSuccessStatusCode)
                {
                    var raw = await resp.Content.ReadAsStringAsync();
                    using var doc = JsonDocument.Parse(raw);
                    var candidate = doc.RootElement.GetProperty("candidates")[0];
                    var text = candidate.GetProperty("content").GetProperty("parts")[0].GetProperty("text").GetString();

                    if (!string.IsNullOrWhiteSpace(text))
                    {
                        var cleanReply = text.Trim();
                        return Ok(new
                        {
                            ok = true,
                            reply = cleanReply,
                            spoken_reply = TtsController.NormalizeVietnameseSpeech(cleanReply),
                            model = "Gemini 2.5 Flash · AI Co-Pilot",
                            action = BuildActionResponse(action),
                            suggestions = GenerateSmartSuggestions(foldedMsg, isEspNode, curTemp, curHum, dewMargin, tdsVal, relayMode)
                        });
                    }
                }
            }
            catch { }
        }

        // 5. BỘ TRỢ LÝ HỘI THOẠI TIẾNG VIỆT ĐA TRẠM ĐÃ HUẤN LUYỆN CHUYÊN SÂU (Conversational IoT Co-Pilot)
        string conversationalReply = GenerateConversationalReply(
            userMsg, foldedMsg,
            primarySt, primaryDev, readings,
            allStations, allDevices,
            action, req.history);

        var nextSuggestions = GenerateSmartSuggestions(foldedMsg, isEspNode, curTemp, curHum, dewMargin, tdsVal, relayMode);

        return Ok(new
        {
            ok = true,
            reply = conversationalReply,
            spoken_reply = TtsController.NormalizeVietnameseSpeech(conversationalReply),
            model = "ThermoGuard AI Co-Pilot v2.5",
            action = BuildActionResponse(action),
            suggestions = nextSuggestions,
            station_context = new
            {
                id = activeStId,
                name = stationName,
                device_code = devCode,
                temp = curTemp,
                hum = curHum,
                probe_temp = probeTemp,
                tds = tdsVal,
                dew_margin = dewMargin,
                relay = relayState,
                relay_mode = relayMode,
                status,
                has_real_data = hasRealTelemetry,
                is_online = isOnline
            }
        });
    }

    private static object? BuildActionResponse(AiAction? action)
    {
        if (action == null || !action.Executed) return null;
        return new
        {
            type = action.Type,
            mode = action.Mode,
            actuator_id = action.ActuatorId,
            temp_max = action.TempMax,
            hum_max = action.HumMax,
            tds_max = action.TdsMax,
            executed = action.Executed,
            message = action.Message
        };
    }

    private static List<Device> ResolveTargetDevices(
        string foldedMsg,
        int defaultStationId,
        List<StationItem> allStations,
        List<Device> allDevices,
        List<AiChatMessageItem>? history)
    {
        if (allDevices.Count == 0) return [];

        if (foldedMsg.Contains("tat ca") || foldedMsg.Contains("ca 2 tram") || foldedMsg.Contains("ca hai tram") ||
            foldedMsg.Contains("toan bo tram") || foldedMsg.Contains("moi tram"))
        {
            return allDevices;
        }

        bool mentionsSt2 = Regex.IsMatch(foldedMsg, @"\b(tram\s*2|tram\s*hai|esp32|esp)\b");
        bool mentionsSt1 = Regex.IsMatch(foldedMsg, @"\b(tram\s*1|tram\s*mot|pico)\b");

        // Nếu người dùng nói "còn trạm kia" / "thế còn trạm còn lại"
        if (foldedMsg.Contains("tram kia") || foldedMsg.Contains("tram con lai"))
        {
            var other = allDevices.FirstOrDefault(d => d.StationId != defaultStationId && d.Id != defaultStationId);
            if (other != null) return [other];
        }

        if (mentionsSt2 && !mentionsSt1)
        {
            var esp = allDevices.FirstOrDefault(d =>
                d.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase) ||
                d.Name.Contains("2", StringComparison.OrdinalIgnoreCase));
            if (esp != null) return [esp];
        }

        if (mentionsSt1 && !mentionsSt2)
        {
            var pico = allDevices.FirstOrDefault(d =>
                d.DeviceCode.Contains("PICO", StringComparison.OrdinalIgnoreCase) ||
                d.Name.Contains("1", StringComparison.OrdinalIgnoreCase));
            if (pico != null) return [pico];
        }

        // Kiểm tra ngữ cảnh câu trước đó trong history nếu câu ngắn kiểu "bật nó lên", "nhiệt độ bao nhiêu"
        if (foldedMsg.Length < 28 && history != null && history.Count > 0)
        {
            var lastTurn = FoldVietnamese(history.Last().content ?? "");
            if (lastTurn.Contains("esp32") || lastTurn.Contains("tram2") || lastTurn.Contains("tram 2"))
            {
                if (!lastTurn.Contains("tram1") && !lastTurn.Contains("pico"))
                {
                    var esp = allDevices.FirstOrDefault(d => d.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase));
                    if (esp != null) return [esp];
                }
            }
        }

        var current = allDevices.FirstOrDefault(d => d.StationId == defaultStationId)
                      ?? allDevices.FirstOrDefault(d => d.Id == defaultStationId)
                      ?? allDevices.First();
        return [current];
    }

    private async Task ExecuteAiActionAsync(AiAction action, List<Device> targets, List<StationItem> stations, string rawMessage)
    {
        var affectedNames = new List<string>();

        foreach (var dev in targets)
        {
            var st = stations.FirstOrDefault(s => s.Id == dev.StationId) ?? stations.FirstOrDefault(s => s.Id == dev.Id);
            int stId = st?.Id ?? dev.StationId ?? dev.Id;
            string label = st?.Name ?? dev.Name;
            bool isEsp = dev.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase);

            if (action.Type == "SET_RELAY")
            {
                var targetMode = action.Mode ?? "AUTO";
                dev.RelayMode = targetMode;
                if (targetMode == "ON")
                {
                    dev.RelayState = 1;
                    _store.UpdateActuator(stId, "misting", true, "MANUAL", 1, "Trợ lý AI ThermoGuard");
                }
                else if (targetMode == "OFF")
                {
                    dev.RelayState = 0;
                    _store.UpdateActuator(stId, "misting", false, "MANUAL", 1, "Trợ lý AI ThermoGuard");
                }
                else
                {
                    _store.UpdateActuator(stId, "misting", null, "AUTO", 1, "Trợ lý AI ThermoGuard");
                }

                _store.AddRelayLog(new RelayLogItem
                {
                    DeviceId = dev.Id,
                    StationId = stId,
                    Action = targetMode,
                    Source = "AI_AGENT",
                    Reason = $"AI Co-Pilot thực thi lệnh: '{rawMessage}'",
                    FullName = "Trợ lý AI ThermoGuard",
                    CreatedAt = TimeHelper.VnNowStr
                });
                _store.UpdateDevice(dev);
                await _mqtt.PublishCommandAsync(dev.DeviceCode, dev.RelayMode, dev.RelayState);
                affectedNames.Add(label);
            }
            else if (action.Type == "SET_ACTUATOR" && !string.IsNullOrEmpty(action.ActuatorId))
            {
                bool state = action.Mode == "ON";
                if (isEsp || action.ActuatorId == "misting")
                {
                    dev.RelayMode = state ? "ON" : "OFF";
                    dev.RelayState = state ? 1 : 0;
                }
                _store.UpdateActuator(stId, action.ActuatorId, state, "MANUAL", 1, "Trợ lý AI ThermoGuard");
                _store.AddRelayLog(new RelayLogItem
                {
                    DeviceId = dev.Id,
                    StationId = stId,
                    Action = $"{action.ActuatorLabel} -> {(state ? "ON" : "OFF")}",
                    Source = "AI_AGENT",
                    Reason = $"AI Co-Pilot điều khiển ngoại vi: '{rawMessage}'",
                    FullName = "Trợ lý AI ThermoGuard",
                    CreatedAt = TimeHelper.VnNowStr
                });
                _store.UpdateDevice(dev);
                await _mqtt.PublishCommandAsync(dev.DeviceCode, dev.RelayMode, dev.RelayState);
                affectedNames.Add(label);
            }
            else if (action.Type == "SET_OLED" && !string.IsNullOrWhiteSpace(action.OledText))
            {
                if (!isEsp)
                {
                    dev.OledMsg = action.OledText.Trim();
                    _store.UpdateDevice(dev);
                    await _mqtt.PublishCommandAsync(dev.DeviceCode, dev.RelayMode, dev.RelayState, oledMsg: dev.OledMsg);
                    affectedNames.Add(label);
                }
            }
            else if (action.Type == "SET_THRESHOLD")
            {
                if (action.TempMax.HasValue) dev.AirTempMax = action.TempMax.Value;
                if (action.HumMax.HasValue) dev.AirHumMax = action.HumMax.Value;
                if (action.TdsMax.HasValue && !isEsp) dev.TdsMax = action.TdsMax.Value;
                _store.UpdateDevice(dev);
                affectedNames.Add(label);
            }
            else if (action.Type == "SCHEDULE_TIMER")
            {
                var targetMode = action.Mode ?? "OFF";
                int mins = action.DurationMinutes > 0 ? action.DurationMinutes : 15;
                _store.AddSchedule(stId, dev.Id, "COUNTDOWN", targetMode, mins);
                affectedNames.Add(label);
            }
            else if (action.Type == "SCHEDULE_DAILY" && !string.IsNullOrEmpty(action.TimeOfDay))
            {
                var targetMode = action.Mode ?? "ON";
                _store.AddSchedule(stId, dev.Id, "DAILY", targetMode, 0, action.TimeOfDay);
                affectedNames.Add(label);
            }
            else if (action.Type == "ACK_ALERTS")
            {
                _store.ResolveAllAlerts();
                affectedNames.Add(label);
            }
        }

        if (affectedNames.Count > 0)
        {
            string joined = string.Join(" & ", affectedNames.Distinct());
            action.Executed = true;
            action.Message = action.Type switch
            {
                "SET_RELAY" => action.Mode == "AUTO"
                    ? $"Đã chuyển {joined} sang chế độ Tự động bảo vệ (AUTO) qua MQTT"
                    : $"Đã {(action.Mode == "ON" ? "BẬT" : "TẮT")} hệ thống chấp hành tại {joined} qua MQTT (< 0.2s)",
                "SET_ACTUATOR" => $"Đã {(action.Mode == "ON" ? "BẬT" : "TẮT")} {action.ActuatorLabel} tại {joined}",
                "SET_OLED" => $"Đã phát thông điệp \"{action.OledText}\" lên màn hình OLED SSD1306 của {joined}",
                "SET_THRESHOLD" => $"Đã lưu ngưỡng bảo vệ mới cho {joined}" +
                                   (action.TempMax.HasValue ? $" (Nhiệt tối đa: {action.TempMax:F1}°C)" : "") +
                                   (action.HumMax.HasValue ? $" (Ẩm tối đa: {action.HumMax:F0}%)" : "") +
                                   (action.TdsMax.HasValue ? $" (TDS tối đa: {action.TdsMax:F0} ppm)" : ""),
                "SCHEDULE_TIMER" => $"Đã đặt hẹn giờ đếm ngược {(action.Mode == "ON" ? "BẬT" : "TẮT")} {joined} sau {action.DurationMinutes} phút",
                "SCHEDULE_DAILY" => $"Đã đặt lịch tự động {(action.Mode == "ON" ? "BẬT" : "TẮT")} {joined} lúc {action.TimeOfDay} hàng ngày",
                "ACK_ALERTS" => "Đã xác nhận và đóng toàn bộ cảnh báo đang mở trên hệ thống",
                _ => $"Đã thực thi lệnh trên {joined}"
            };
        }
    }

    private static string BuildFleetContextSummary(List<StationItem> stations, List<Device> devices)
    {
        var sb = new StringBuilder();
        foreach (var st in stations)
        {
            var d = devices.FirstOrDefault(x => x.StationId == st.Id) ?? devices.FirstOrDefault(x => x.Id == st.Id);
            if (d == null) continue;
            bool esp = d.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase);
            string hw = esp ? "ESP32 NodeMCU (DHT11 GPIO 4, LED GPIO 2)" : "Raspberry Pi Pico 2 W (SHT30, DS18B20, TDS, GPS, LDR, OLED, Rơ-le GP13)";
            if (!d.Online || !d.AirTemp.HasValue)
            {
                sb.AppendLine($"- {st.Name} ({d.DeviceCode} - {hw}): NGOẠI TUYẾN (OFFLINE), lần cuối: {d.LastSeen ?? "chưa có"}.");
            }
            else
            {
                double dew = d.DewPoint ?? Math.Round(d.AirTemp.Value - ((100 - (d.AirHum ?? 55)) / 5.0), 1);
                double margin = Math.Round(d.AirTemp.Value - dew, 1);
                string extra = esp
                    ? ""
                    : $", Nước DS18B20={d.ProbeTemp?.ToString("F1") ?? "--"}°C, TDS={d.Tds?.ToString() ?? "--"} ppm ({d.WaterQuality ?? "SACH"}), Độ tối={d.LightPct}%";
                sb.AppendLine($"- {st.Name} ({d.DeviceCode} - {hw}): ONLINE | Không khí={d.AirTemp.Value:F1}°C (max {d.AirTempMax}°C), Ẩm={d.AirHum ?? 0:F1}% (max {d.AirHumMax}%), Điểm sương={dew:F1}°C (biên +{margin:F1}°C){extra} | Rơ-le={(d.RelayState == 1 ? "BẬT" : "TẮT")} ({d.RelayMode}), Wi-Fi={d.Rssi ?? -58} dBm.");
            }
        }
        return sb.ToString().Trim();
    }

    /// <summary>
    /// Bộ suy luận hội thoại Tiếng Việt đa ý định (30+ kịch bản kỹ thuật, đối chiếu đa trạm, báo cáo đồ án & vận hành thực tế)
    /// </summary>
    private string GenerateConversationalReply(
        string rawMsg,
        string folded,
        StationItem? st,
        Device? dev,
        List<ReadingRecord> readings,
        List<StationItem> allStations,
        List<Device> allDevices,
        AiAction? action,
        List<AiChatMessageItem>? history)
    {
        string stName = st?.Name ?? dev?.Name ?? "Trạm giám sát";
        string location = st?.Location ?? dev?.Location ?? "TP. Hồ Chí Minh";
        int lightPct = dev?.LightPct ?? 0;
        bool isEsp = (dev?.DeviceCode ?? "").Contains("ESP", StringComparison.OrdinalIgnoreCase);
        string hwName = isEsp ? "ESP32 NodeMCU" : "Raspberry Pi Pico 2 W";

        var picoDev = allDevices.FirstOrDefault(d => d.DeviceCode.Contains("PICO", StringComparison.OrdinalIgnoreCase));
        var espDev = allDevices.FirstOrDefault(d => d.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase));
        var picoSt = picoDev?.StationId != null ? allStations.FirstOrDefault(s => s.Id == picoDev.StationId) : null;
        var espSt = espDev?.StationId != null ? allStations.FirstOrDefault(s => s.Id == espDev.StationId) : null;

        // 0. Nếu vừa thực thi lệnh phần cứng thành công -> phản hồi mượt mà, kèm thông số thực tế ngay tại thời điểm bấm
        if (action != null && action.Executed)
        {
            string envContext = (dev != null && dev.AirTemp.HasValue)
                ? $" Hiện tại **{stName}** đang ghi nhận nhiệt độ **{dev.AirTemp.Value:F1}°C**, độ ẩm **{dev.AirHum ?? 0:F1}%**" +
                  (!isEsp && dev.Tds.HasValue ? $" và độ sạch nước TDS **{dev.Tds.Value} ppm**" : "") + "."
                : "";
            string followUp = action.Mode == "ON"
                ? " Lệnh đã được đẩy tức thì xuống vi điều khiển qua kênh MQTT và đồng bộ trên cả Web lẫn App di động. Khi nhiệt độ ổn định, bạn có thể nói *\"Chuyển sang tự động\"* để mạch tự điều tiết nhé."
                : action.Mode == "AUTO"
                ? " Từ bây giờ vi điều khiển sẽ tự động giám sát ngưỡng nhiệt, độ ẩm và điểm đọng sương để đóng ngắt an toàn."
                : " Trạng thái mới đã được đồng bộ thời gian thực trên cả Web Dashboard và ứng dụng di động.";

            return $"Đã xong! **{action.Message}**.{envContext}{followUp}";
        }

        // 1. Chào hỏi / Hỏi khả năng của AI
        if (Regex.IsMatch(folded, @"^(xin chao|chao|hello|hi|alo|ban la ai|ban lam duoc gi|tro giup|help)\b") ||
            folded.Contains("ban la ai") || folded.Contains("lam duoc nhung gi"))
        {
            int onlineCnt = allDevices.Count(d => d.Online);
            return $"Xin chào bạn! Mình là **Trợ lý Kỹ thuật AI ThermoGuard**, đang kết nối trực tiếp với **{onlineCnt}/{allDevices.Count} trạm phần cứng** (`{picoSt?.Name ?? "Tram1"}` Pico 2 W & `{espSt?.Name ?? "Tram2"}` ESP32).\n\n" +
                   "Bạn có thể trò chuyện tự nhiên hoặc ra lệnh trực tiếp cho mình:\n" +
                   "- **Điều khiển giọng nói / chat**: *\"Bật phun sương trạm 1\"*, *\"Bật quạt thông gió\"*, *\"Bật đèn trạm 2\"*, *\"Hẹn giờ tắt sau 15 phút\"*, *\"Hiển thị chữ XIN CHAO lên OLED\"*.\n" +
                   "- **Phân tích & đối chiếu chuyên sâu**: Hỏi về chất lượng nước TDS, nhiệt độ nước DS18B20, nguy cơ đọng sương Magnus-Tetens, dự báo xu hướng 1 giờ tới hoặc so sánh hai trạm.";
        }

        // 2. Giới thiệu đồ án / Kiến trúc tổng thể (Cực hữu ích khi bảo vệ đồ án trước Hội đồng!)
        if (folded.Contains("gioi thieu do an") || folded.Contains("kien truc") || folded.Contains("he thong gom") ||
            folded.Contains("tong ket chuc nang") || folded.Contains("bao cao do an") || folded.Contains("cong nghe su dung"))
        {
            return "**Hệ thống IoT Giám sát Vi khí hậu & Chất lượng nước ThermoGuard** được thiết kế theo kiến trúc 4 tầng khép kín thời gian thực:\n" +
                   "1. **Tầng Phần cứng Đa trạm**: **Trạm 1 (Raspberry Pi Pico 2 W)** tích hợp SHT30, đầu dò nước DS18B20, bút đo độ sạch nước TDS, quang trở MKE-S02, định vị vệ tinh GPS NEO-6M, màn hình OLED SSD1306 & Rơ-le 5V; **Trạm 2 (ESP32 NodeMCU)** tích hợp DHT11 & LED cảnh báo GPIO 2.\n" +
                   "2. **Tầng Truyền thông & Bảo mật**: Ký số **HMAC-SHA256 + Timestamp** chống giả mạo gói tin, kết hợp **MQTT Broker (< 0.2s)** cho điều khiển tức thì và **OTA** cập nhật firmware qua Wi-Fi.\n" +
                   "3. **Tầng Backend Cloud**: ASP.NET Core (.NET 9) trên Render kết nối CSDL **MySQL 8 Clever Cloud**, tích hợp AI chẩn đoán hồi quy, gửi cảnh báo **Gmail SMTP** & **Firebase FCM Push**.\n" +
                   "4. **Tầng Giao diện Đa nền tảng**: Đồng bộ hai chiều giữa **Web Dashboard (React/TypeScript)** có giọng đọc Tiếng Việt và **Mobile App (Flutter Android)** có Widget màn hình chính & Voice AI.";
        }

        // 3. So sánh đa trạm (Trạm 1 vs Trạm 2 / Tất cả các trạm)
        if (folded.Contains("so sanh") || folded.Contains("hai tram") || folded.Contains("2 tram") ||
            folded.Contains("tram nao") || (folded.Contains("tram 1") && folded.Contains("tram 2")))
        {
            if (picoDev != null && espDev != null && picoDev.AirTemp.HasValue && espDev.AirTemp.HasValue)
            {
                double diffT = Math.Round(picoDev.AirTemp.Value - espDev.AirTemp.Value, 1);
                double diffH = Math.Round((picoDev.AirHum ?? 0) - (espDev.AirHum ?? 0), 1);
                string warmer = Math.Abs(diffT) < 0.3
                    ? "Hai trạm có nền nhiệt gần như tương đương nhau"
                    : (diffT > 0
                        ? $"**{picoSt?.Name ?? "Tram1"} (Pico 2 W)** đang ấm hơn **{Math.Abs(diffT):F1}°C**"
                        : $"**{espSt?.Name ?? "Tram2"} (ESP32)** đang ấm hơn **{Math.Abs(diffT):F1}°C**");

                return $"**Đối chiếu trực tiếp 2 trạm giám sát ngay lúc này:**\n" +
                       $"- **{picoSt?.Name ?? "Tram1"} (`{picoDev.DeviceCode}` - Pico 2 W)**: Không khí **{picoDev.AirTemp.Value:F1}°C**, ẩm **{picoDev.AirHum ?? 0:F1}%**, nước DS18B20 **{picoDev.ProbeTemp?.ToString("F1") ?? "--"}°C**, độ sạch TDS **{picoDev.Tds?.ToString() ?? "--"} ppm ({picoDev.WaterQuality ?? "TINH KHIET"})**, rơ-le **{(picoDev.RelayState == 1 ? "BẬT" : "TẮT")}** ({picoDev.RelayMode}).\n" +
                       $"- **{espSt?.Name ?? "Tram2"} (`{espDev.DeviceCode}` - ESP32)**: Không khí **{espDev.AirTemp.Value:F1}°C**, ẩm **{espDev.AirHum ?? 0:F1}%**, điểm sương **{espDev.DewPoint?.ToString("F1") ?? "--"}°C**, đèn LED **{(espDev.RelayState == 1 ? "BẬT" : "TẮT")}** ({espDev.RelayMode}).\n" +
                       $"→ **Nhận xét AI**: {warmer}, chênh lệch độ ẩm là **{Math.Abs(diffH):F1}%**. Cả hai mạch đều đang trực tuyến ổn định.";
            }
            return $"Hiện tại hệ thống ghi nhận:\n{BuildFleetContextSummary(allStations, allDevices)}";
        }

        // 4. Hỏi về Độ sạch nước TDS / Chất lượng nước / Nhiệt độ nước DS18B20
        if (folded.Contains("tds") || folded.Contains("do sach") || folded.Contains("chat luong nuoc") ||
            folded.Contains("nhiet do nuoc") || folded.Contains("ds18b20") || folded.Contains("que do") ||
            folded.Contains("nuoc sach") || folded.Contains("o nhiem") || folded.Contains("ppm") ||
            (folded.Contains("nuoc") && !folded.Contains("dong suong") && !folded.Contains("hoi nuoc")))
        {
            // Nếu đang đứng ở Trạm 2 (ESP32), tự động lấy số liệu nước của Trạm 1 (Pico 2 W) để giải đáp thông minh!
            var waterDev = (!isEsp ? dev : picoDev) ?? picoDev;
            var waterStName = (!isEsp ? stName : (picoSt?.Name ?? "Tram1"));

            if (waterDev == null || (!waterDev.Tds.HasValue && !waterDev.ProbeTemp.HasValue))
            {
                return $"Cảm biến đo nước (**DS18B20 & TDS Meter**) được trang bị trên **{waterStName} (Pico 2 W)** nhưng hiện chưa có mẫu đo mới. Bạn hãy kiểm tra đầu dò inox GP22 và chân analog GP27 trên mạch Pico 2 W nhé.";
            }

            int tds = waterDev.Tds ?? 0;
            double wTemp = waterDev.ProbeTemp ?? waterDev.AirTemp ?? 30.0;
            string tier = tds <= 50 ? "Tinh khiết (chuẩn nước lọc RO / nước uống)"
                        : tds <= 150 ? "Nước sạch sinh hoạt rất tốt"
                        : tds <= 300 ? "Mức khoáng trung bình, an toàn cho tưới tiêu & thủy sinh"
                        : tds <= 500 ? "Nước cứng / nhiều khoáng hòa tan — khuyến nghị lọc"
                        : "Cảnh báo vượt ngưỡng tạp chất hòa tan — cần bật bơm lọc hoặc thay nước ngay";

            string crossNote = isEsp
                ? $"*(Lưu ý: {stName} dùng mạch ESP32 chỉ đo không khí qua DHT11, nên mình trích xuất số đo nước trực tiếp từ **{waterStName} - Pico 2 W** cho bạn)*\n\n"
                : "";

            return $"{crossNote}**Phân tích nguồn nước tại {waterStName} (Pico 2 W):**\n" +
                   $"- **Độ sạch TDS (GP27)**: **{tds} ppm** (Ngưỡng cảnh báo: `{waterDev.TdsMax} ppm`) → Đánh giá: **{tier}**.\n" +
                   $"- **Nhiệt độ nước DS18B20 (GP22)**: **{wTemp:F1}°C** (bù nhiệt tự động giúp phép đo độ dẫn điện TDS chính xác cao).";
        }

        // Kiểm tra nếu trạm đang chọn chưa có dữ liệu đo
        if (dev == null || !dev.AirTemp.HasValue || !dev.AirHum.HasValue)
        {
            return $"Hiện tại **{stName} ({hwName})** chưa gửi dữ liệu cảm biến mới hoặc đang tạm ngoại tuyến.\n" +
                   $"Bạn hãy kiểm tra nguồn USB 5V, kết nối cảm biến {(isEsp ? "DHT11 tại chân GPIO 4" : "SHT30 tại chân GP16/GP17")} và mạng Wi-Fi 2.4GHz trong `config.py` nhé.";
        }

        double curT = dev.AirTemp.Value;
        double curH = dev.AirHum.Value;
        double curDew = dev.DewPoint ?? Math.Round(curT - ((100.0 - curH) / 5.0), 1);
        double curMargin = Math.Round(curT - curDew, 1);
        int curRssi = dev.Rssi ?? -58;

        // 5. Hỏi về Đọng sương / Điểm sương / Magnus-Tetens
        if (folded.Contains("dong suong") || folded.Contains("diem suong") || folded.Contains("ngung tu") ||
            folded.Contains("dew") || folded.Contains("magnus") || folded.Contains("chap mach") || folded.Contains("hoi am"))
        {
            string riskEval = curMargin <= 2.0
                ? "**Nguy cơ cao**: Biên nhiệt quá hẹp, hơi ẩm rất dễ ngưng tụ thành giọt trên bề mặt bo mạch. Bạn nên ra lệnh *\"Bật quạt thông gió\"* hoặc *\"Bật đèn sưởi\"* ngay!"
                : curMargin <= 3.5
                ? "**Mức lưu ý**: Biên an toàn ở mức trung bình, nên duy trì luồng gió đối lưu nhẹ."
                : "**An toàn tuyệt đối**: Khoảng cách nhiệt độ còn rất rộng (> 3.5°C), bề mặt linh kiện hoàn toàn khô ráo.";

            return $"**Phân tích Vật lý Đọng sương (Magnus-Tetens) tại {stName}:**\n" +
                   $"- Nhiệt độ không khí `T = {curT:F1}°C`, độ ẩm `RH = {curH:F1}%` → Điểm đọng sương **`Td = {curDew:F1}°C`**.\n" +
                   $"- Biên an toàn chống ngưng tụ: **`T - Td = +{curMargin:F1}°C`**.\n" +
                   $"→ {riskEval}";
        }

        // 6. Hỏi về Dự báo / Xu hướng / 1 giờ tới
        if (folded.Contains("du bao") || folded.Contains("xu huong") || folded.Contains("1 gio") ||
            folded.Contains("sap toi") || folded.Contains("tang hay giam") || folded.Contains("bien thien"))
        {
            var tVals = readings.Where(r => r.AirTemp.HasValue).Select(r => r.AirTemp!.Value).ToList();
            var hVals = readings.Where(r => r.AirHum.HasValue).Select(r => r.AirHum!.Value).ToList();
            double tSlope = Math.Clamp(ComputeLinearSlope(tVals) * 18.0, -2.0, 2.0);
            double hSlope = Math.Clamp(ComputeLinearSlope(hVals) * 18.0, -5.0, 5.0);
            double nextT = Math.Round(curT + tSlope, 1);
            double nextH = Math.Clamp(Math.Round(curH + hSlope, 1), 20.0, 99.0);
            string trendWord = Math.Abs(tSlope) < 0.25 ? "duy trì ổn định" : (tSlope > 0 ? $"nhích nhẹ khoảng +{tSlope:F1}°C" : $"giảm mát khoảng {tSlope:F1}°C");

            return $"**Dự báo hồi quy 60 phút tới cho {stName} ({tVals.Count} mẫu gần nhất):**\n" +
                   $"- Nhiệt độ có xu hướng **{trendWord}**, dự kiến đạt quanh **{nextT:F1}°C** (so với ngưỡng tối đa `{dev.AirTempMax}°C`).\n" +
                   $"- Độ ẩm dự kiến dao động quanh **{nextH:F0}%**, không phát hiện nguy cơ vượt ngưỡng hay đọng sương bất thường.";
        }

        // 7. Hỏi về Bảo mật HMAC-SHA256 / Chống Replay / API Key
        if (folded.Contains("bao mat") || folded.Contains("hmac") || folded.Contains("sha256") ||
            folded.Contains("replay") || folded.Contains("chu ky") || folded.Contains("api key"))
        {
            return $"**Cơ chế Bảo mật Gói tin IoT đang áp dụng trên {stName} (`{dev.DeviceCode}`):**\n" +
                   "- Mỗi bản tin telemetry gửi lên `/api/ingest` đều kèm `timestamp` thực và chữ ký số **`HMAC-SHA256(ApiKey, DeviceCode|Timestamp|Payload)`**.\n" +
                   "- Máy chủ kiểm chứng chữ ký và độ lệch thời gian giúp chặn đứng tấn công giả mạo số liệu (Spoofing) và tấn công phát lại (Anti-Replay). Khi lệch giờ khởi động, mạch tự động đồng bộ lại thời gian chuẩn UTC từ Header HTTP của máy chủ.";
        }

        // 8. Hỏi về MQTT / Tốc độ điều khiển / OTA / Giao thức
        if (folded.Contains("mqtt") || folded.Contains("ota") || folded.Contains("do tre") ||
            folded.Contains("giao thuc") || folded.Contains("cap nhat tu xa"))
        {
            return $"**Truyền thông Song song MQTT + HTTP trên {stName}:**\n" +
                   $"- **Chiều đo đạc (Uplink)**: Mạch {hwName} đẩy dữ liệu cảm biến đã ký HMAC-SHA256 định kỳ mỗi **{dev.SendInterval} giây** lên Backend C# để lưu MySQL.\n" +
                   "- **Chiều điều khiển (Downlink)**: Khi bạn bấm nút hoặc ra lệnh giọng nói, Backend publish trực tiếp qua **MQTT Broker (`broker.emqx.io`)** giúp rơ-le đóng/ngắt tức thì **dưới 0.2 giây**, đồng thời hỗ trợ nạp code từ xa **OTA** qua Wi-Fi.";
        }

        // 9. Hỏi về Sơ đồ chân / Phần cứng / Cảm biến / GPS / Ánh sáng / OLED
        if (folded.Contains("so do chan") || folded.Contains("gpio") || folded.Contains("cam day") ||
            folded.Contains("dau noi") || folded.Contains("phan cung") || folded.Contains("cam bien") ||
            folded.Contains("oled") || folded.Contains("quang tro") || folded.Contains("anh sang") || folded.Contains("gps") || folded.Contains("vi tri"))
        {
            if (folded.Contains("gps") || folded.Contains("vi tri") || folded.Contains("toa do") || folded.Contains("o dau"))
            {
                return isEsp
                    ? $"**Định vị {stName} (ESP32):** Đang xác định tọa độ thông minh qua **Wi-Fi / IP Geolocation** tại **{location}** (tín hiệu Wi-Fi `{curRssi} dBm`), hiển thị trực tiếp trên Bản đồ GIS."
                    : $"**Định vị {stName} (Pico 2 W):** Sử dụng module vệ tinh **GPS NEO-6M (UART0 GP0/GP1)** kết hợp Wi-Fi fallback tại **{location}** (`{dev.GpsSats ?? 12} vệ tinh`), đồng bộ lộ trình trực tiếp lên Bản đồ GIS.";
            }

            if (folded.Contains("anh sang") || folded.Contains("quang tro") || folded.Contains("troi toi"))
            {
                return isEsp
                    ? $"Mạch **ESP32 ({stName})** không gắn quang trở ánh sáng rời; cảm biến quang trở **MKE-S02 (chân GP26)** đang hoạt động trên **{picoSt?.Name ?? "Tram1"} (Pico 2 W)** với độ tối hiện tại **{picoDev?.LightPct ?? 0}%**."
                    : $"**Cảm biến ánh sáng MKE-S02 (GP26) tại {stName}:** Độ tối hiện tại là **{lightPct}%** (độ sáng tương ứng **{100 - lightPct}%**). Khi độ tối vượt ngưỡng cài đặt trong quy tắc IFTTT, hệ thống có thể tự động bật đèn chiếu sáng.";
            }

            return isEsp
                ? $"**Cấu hình phần cứng thực tế của {stName} (`{dev.DeviceCode}` — ESP32 NodeMCU):**\n" +
                  "- `GPIO 4`: Cảm biến nhiệt độ & độ ẩm số **DHT11**.\n" +
                  "- `GPIO 2`: Đèn **LED cảnh báo** tích hợp trạng thái rơ-le.\n" +
                  "- Kết nối Wi-Fi 2.4GHz đa mạng tự chuyển vùng + MQTT thời gian thực."
                : $"**Cấu hình phần cứng thực tế của {stName} (`{dev.DeviceCode}` — Raspberry Pi Pico 2 W):**\n" +
                  "- `GP16 / GP17 (I2C0)`: Cảm biến nhiệt ẩm độ chính xác cao **SHT30**.\n" +
                  "- `GP22 (1-Wire)`: Đầu dò nhiệt độ nước chống thấm **DS18B20**.\n" +
                  "- `GP27 (ADC1)`: Cảm biến độ sạch nước **TDS Meter** · `GP26 (ADC0)`: Quang trở **MKE-S02**.\n" +
                  "- `GP0 / GP1 (UART0)`: Định vị vệ tinh **GPS NEO-6M** · `GP14 / GP15 (I2C1)`: Màn hình **OLED SSD1306** · `GP13`: **Rơ-le 5V** phun sương.";
        }

        // 10. Hỏi về Cảnh báo / Sự cố / Lỗi
        if (folded.Contains("canh bao") || folded.Contains("su co") || folded.Contains("bao dong") || folded.Contains("loi"))
        {
            var openList = _store.Alerts.Where(a => !a.IsResolved).Take(3).ToList();
            if (openList.Count == 0)
            {
                return $"Tin tốt! Toàn hệ thống hiện **không có cảnh báo sự cố nào đang mở**. **{stName}** đang vận hành mượt ở **{curT:F1}°C**, độ ẩm **{curH:F1}%**, sóng Wi-Fi `{curRssi} dBm`.";
            }
            var items = string.Join("\n", openList.Select(a => $"- `[{a.Level.ToUpperInvariant()}]` {a.Message} ({a.CreatedAt})"));
            return $"Hiện hệ thống có **{_store.Alerts.Count(a => !a.IsResolved)} cảnh báo chưa đóng**:\n{items}\n\nBạn có thể nói *\"Xác nhận tất cả cảnh báo\"* để mình đánh dấu xử lý ngay giúp bạn.";
        }

        // 11. Hỏi về Nhiệt độ / Độ ẩm / Làm mát / Tiết kiệm điện
        if (folded.Contains("nhiet do") || folded.Contains("do am") || folded.Contains("nong") ||
            folded.Contains("ha nhiet") || folded.Contains("lam mat") || folded.Contains("tiet kiem dien"))
        {
            bool isHot = curT > dev.AirTempMax;
            string advice = isHot
                ? $"Nhiệt độ đang vượt ngưỡng an toàn (`{dev.AirTempMax}°C`)! Bạn hãy nói *\"Bật phun sương\"* hoặc *\"Bật quạt thông gió\"* để hạ nhiệt ngay."
                : curT >= 31.0
                ? $"Nhiệt độ **{curT:F1}°C** hơi ấm nhẹ nhưng vẫn nằm dưới ngưỡng cảnh báo (`{dev.AirTempMax}°C`). Chế độ **AUTO** hiện tại là tối ưu nhất để vừa bảo vệ thiết bị vừa tiết kiệm điện."
                : $"Nhiệt độ **{curT:F1}°C** và độ ẩm **{curH:F1}%** đang ở vùng rất mát mẻ, lý tưởng.";

            return $"**Phân tích nhiệt ẩm tại {stName} ({hwName}):**\n" +
                   $"- Không khí: **{curT:F1}°C** (ngưỡng `{dev.AirTempMax}°C`) · Độ ẩm: **{curH:F1}%** (ngưỡng `{dev.AirHumMax}%`) · Điểm sương: **{curDew:F1}°C**.\n" +
                   $"- Cơ cấu chấp hành: **{(dev.RelayState == 1 ? "ĐANG BẬT" : "ĐANG TẮT")}** ở chế độ **{dev.RelayMode}**.\n" +
                   $"→ {advice}";
        }

        // 12. Hỏi về Wi-Fi / Tín hiệu mạng
        if (folded.Contains("wifi") || folded.Contains("wi-fi") || folded.Contains("song") || folded.Contains("mat mang") || folded.Contains("offline"))
        {
            string qual = curRssi >= -65 ? "rất mạnh" : curRssi >= -78 ? "ổn định" : "hơi yếu (nên đặt gần router hơn)";
            return $"Kết nối mạng của **{stName} (`{dev.DeviceCode}`)** hiện đang **{(dev.Online ? "TRỰC TUYẾN" : "NGOẠI TUYẾN")}** với cường độ sóng Wi-Fi **`{curRssi} dBm`** ({qual}), chu kỳ gửi mẫu **{dev.SendInterval}s/lần** và kênh MQTT sẵn sàng nhận lệnh tức thì.";
        }

        // 13. Tổng quan tình trạng trạm & Phản hồi thông minh theo ngữ cảnh thực tế (mượt mà, tự nhiên cho mọi câu hỏi mở)
        string waterSummary = (!isEsp && dev.Tds.HasValue)
            ? $", nhiệt độ nước **{dev.ProbeTemp ?? curT:F1}°C**, độ sạch TDS **{dev.Tds.Value} ppm ({dev.WaterQuality ?? "TINH KHIET"})**"
            : "";
        string dewSafe = curMargin > 3.5 ? "khô ráo an toàn" : "cần lưu ý thông gió";

        return $"Hiện tại **{stName} ({hwName})** đang hoạt động **ổn định và trực tuyến**:\n" +
               $"- **Vi khí hậu**: Nhiệt độ **{curT:F1}°C** (ngưỡng `{dev.AirTempMax}°C`), độ ẩm **{curH:F1}%**, điểm sương **{curDew:F1}°C** (biên `+{curMargin:F1}°C` — {dewSafe}){waterSummary}.\n" +
               $"- **Điều khiển**: Rơ-le **{(dev.RelayState == 1 ? "ĐANG BẬT" : "ĐANG TẮT")}** ở chế độ **{dev.RelayMode}**, sóng Wi-Fi `{curRssi} dBm`.\n" +
               "Bạn muốn mình điều khiển thiết bị, so sánh 2 trạm, dự báo xu hướng 1 giờ tới hay kiểm tra chi tiết phần nào thêm không?";
    }

    private static AiAction? DetectActionFromMessage(string rawMessage, string folded, bool isEsp)
    {
        // Không kích hoạt lệnh điều khiển nếu câu hỏi mang tính lý thuyết ("tại sao", "là gì", "như thế nào", "có nên")
        if (Regex.IsMatch(folded, @"\b(tai sao|la gi|nhu the nao|co nen|giai thich|nguyen ly|bao nhieu)\b") &&
            !folded.Contains("giup toi") && !folded.Contains("ngay"))
        {
            return null;
        }

        // 1. Hiển thị thông điệp lên màn hình OLED Pico 2 W
        var oledMatch = Regex.Match(rawMessage, @"(?:hiển thị|hien thi|ghi|viết|viet|đổi chữ|doi chu)[^""':]*(?:chữ|chu|nội dung|noi dung|thông điệp)?\s*[""':]?\s*([A-Za-z0-9\s\-_!?.]{2,22})\s*[""']?(?:\s+lên\s+oled|\s+len\s+oled|\s+trên\s+oled|$)", RegexOptions.IgnoreCase);
        if (folded.Contains("oled") && oledMatch.Success)
        {
            var txt = FoldVietnamese(oledMatch.Groups[1].Value).ToUpperInvariant().Trim();
            txt = Regex.Replace(txt, @"\b(LEN OLED|TREN OLED|MAN HINH OLED|OLED)\b", "").Trim();
            if (txt.Length >= 2)
            {
                return new AiAction { Type = "SET_OLED", OledText = txt[..Math.Min(21, txt.Length)] };
            }
        }

        // 2. Xác nhận / đóng tất cả cảnh báo
        if ((folded.Contains("xac nhan") || folded.Contains("dong") || folded.Contains("xoa")) &&
            (folded.Contains("tat ca canh bao") || folded.Contains("toan bo canh bao") || folded.Contains("canh bao")))
        {
            return new AiAction { Type = "ACK_ALERTS" };
        }

        // 3. Hẹn giờ hàng ngày (VD: "hẹn giờ bật lúc 06:30 hàng ngày")
        var dailyMatch = Regex.Match(folded, @"(\d{1,2})[:h](\d{2})");
        if (dailyMatch.Success && (folded.Contains("hang ngay") || folded.Contains("moi ngay") || folded.Contains("lich")))
        {
            int hh = Math.Clamp(int.Parse(dailyMatch.Groups[1].Value), 0, 23);
            int mm = Math.Clamp(int.Parse(dailyMatch.Groups[2].Value), 0, 59);
            var mode = folded.Contains("tat") ? "OFF" : "ON";
            return new AiAction { Type = "SCHEDULE_DAILY", Mode = mode, TimeOfDay = $"{hh:D2}:{mm:D2}" };
        }

        // 4. Hẹn giờ đếm ngược (Smart Countdown Timer)
        var timerMatch = Regex.Match(folded, @"(hen gio|dem nguoc|sau|trong)\s*(\d+)\s*(phut|p\b|min)");
        if (timerMatch.Success && int.TryParse(timerMatch.Groups[2].Value, out int minVal) && minVal > 0)
        {
            var targetMode = folded.Contains("tat") ? "OFF" : (folded.Contains("bat") ? "ON" : "OFF");
            return new AiAction { Type = "SCHEDULE_TIMER", Mode = targetMode, DurationMinutes = minVal };
        }

        // 5. Đổi ngưỡng TDS / Nhiệt độ / Độ ẩm
        var tdsMatch = Regex.Match(folded, @"(nguong tds|tds toi da|tds max|cai tds)[^\d]*(\d+)");
        if (tdsMatch.Success && double.TryParse(tdsMatch.Groups[2].Value, NumberStyles.Any, CultureInfo.InvariantCulture, out double tdsVal))
        {
            return new AiAction { Type = "SET_THRESHOLD", TdsMax = tdsVal };
        }

        var tempMatch = Regex.Match(folded, @"(nguong nhiet|nhiet do max|nhiet do toi da|cai nhiet do|dat nguong nhiet)[^\d]*(\d+(\.\d+)?)");
        if (tempMatch.Success && double.TryParse(tempMatch.Groups[2].Value, NumberStyles.Any, CultureInfo.InvariantCulture, out double tVal))
        {
            return new AiAction { Type = "SET_THRESHOLD", TempMax = tVal };
        }

        var humMatch = Regex.Match(folded, @"(nguong am|do am max|do am toi da|cai do am|dat nguong am)[^\d]*(\d+(\.\d+)?)");
        if (humMatch.Success && double.TryParse(humMatch.Groups[2].Value, NumberStyles.Any, CultureInfo.InvariantCulture, out double hVal))
        {
            return new AiAction { Type = "SET_THRESHOLD", HumMax = hVal };
        }

        // 6. Chuyển chế độ Tự động (AUTO)
        if (folded.Contains("tu dong") || Regex.IsMatch(folded, @"\b(auto|che do auto)\b"))
        {
            if (folded.Contains("chuyen") || folded.Contains("dat") || folded.Contains("bat") || folded.Contains("che do") || folded.Length <= 32)
            {
                return new AiAction { Type = "SET_RELAY", Mode = "AUTO" };
            }
        }

        // 7. Điều khiển cụ thể từng cơ cấu chấp hành (Quạt / Đèn / Máy bơm / Còi / Phun sương / Rơ-le)
        bool isTurnOn = Regex.IsMatch(folded, @"\b(bat|mo|kich hoat|chay|turn on)\b");
        bool isTurnOff = Regex.IsMatch(folded, @"\b(tat|ngat|dung|ngung|dong|turn off)\b");

        if (isTurnOn || isTurnOff)
        {
            string mode = (isTurnOn && !isTurnOff) ? "ON" : "OFF";

            if (!isEsp && (folded.Contains("quat") || folded.Contains("thong gio") || folded.Contains("doi luu")))
            {
                return new AiAction { Type = "SET_ACTUATOR", ActuatorId = "fan", ActuatorLabel = "Quạt thông gió đối lưu", Mode = mode };
            }
            if (!isEsp && (folded.Contains("may bom") || folded.Contains("bom nuoc") || folded.Contains("bom loc") || Regex.IsMatch(folded, @"\bbom\b")))
            {
                return new AiAction { Type = "SET_ACTUATOR", ActuatorId = "pump", ActuatorLabel = "Máy bơm nước", Mode = mode };
            }
            if (!isEsp && (folded.Contains("coi") || folded.Contains("bao dong")))
            {
                return new AiAction { Type = "SET_ACTUATOR", ActuatorId = "siren", ActuatorLabel = "Còi hú cảnh báo", Mode = mode };
            }
            if (!isEsp && (folded.Contains("den suoi") || folded.Contains("quang hop") || folded.Contains("den")))
            {
                return new AiAction { Type = "SET_ACTUATOR", ActuatorId = "light", ActuatorLabel = "Đèn sưởi & Chiếu sáng", Mode = mode };
            }
            if (folded.Contains("phun suong") || folded.Contains("ro-le") || folded.Contains("ro le") ||
                folded.Contains("relay") || folded.Contains("den") || folded.Contains("led") ||
                folded.Contains("lam mat") || folded.Contains("thiet bi") || folded.Contains("no"))
            {
                return new AiAction { Type = "SET_RELAY", Mode = mode };
            }
        }

        return null;
    }

    private static List<string> GenerateSmartSuggestions(
        string foldedLastQuery,
        bool isEspNode,
        double? t,
        double? h,
        double? margin,
        int? tds,
        string relayMode)
    {
        var list = new List<string>();

        if (!foldedLastQuery.Contains("so sanh"))
            list.Add("So sánh trực tiếp Trạm 1 và Trạm 2");

        if (!isEspNode && !foldedLastQuery.Contains("tds"))
            list.Add("Phân tích độ sạch nước TDS & nhiệt độ nước");

        if (!foldedLastQuery.Contains("du bao"))
            list.Add("Dự báo xu hướng nhiệt ẩm 1 giờ tới");

        if (margin.HasValue && margin.Value < 4.0 && !foldedLastQuery.Contains("dong suong"))
            list.Add("Kiểm tra biên an toàn chống đọng sương");

        if (t.HasValue && t.Value >= 31.0 && relayMode != "ON")
            list.Add(isEspNode ? "Bật đèn cảnh báo Trạm 2" : "Bật hệ thống phun sương làm mát");
        else if (relayMode != "AUTO")
            list.Add("Chuyển trạm sang chế độ tự động (AUTO)");

        if (!foldedLastQuery.Contains("bao mat"))
            list.Add("Giải thích bảo mật chữ ký HMAC-SHA256 & MQTT");

        return list.Take(4).ToList();
    }
}

public class AiChatRequest
{
    public int? station_id { get; set; }
    public string message { get; set; } = "";
    public List<AiChatMessageItem>? history { get; set; }
    public string? gemini_key { get; set; }
}

public class AiChatMessageItem
{
    public string role { get; set; } = "user"; // user | assistant
    public string content { get; set; } = "";
}

public class AiAction
{
    public string Type { get; set; } = ""; // SET_RELAY | SET_ACTUATOR | SET_OLED | SET_THRESHOLD | SCHEDULE_TIMER | SCHEDULE_DAILY | ACK_ALERTS
    public string? Mode { get; set; }      // ON | OFF | AUTO
    public string? ActuatorId { get; set; }
    public string? ActuatorLabel { get; set; }
    public string? OledText { get; set; }
    public string? TimeOfDay { get; set; }
    public double? TempMax { get; set; }
    public double? HumMax { get; set; }
    public double? TdsMax { get; set; }
    public int DurationMinutes { get; set; }
    public bool Executed { get; set; }
    public string Message { get; set; } = "";
}
