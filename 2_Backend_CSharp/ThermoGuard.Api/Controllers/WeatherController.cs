using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using ThermoGuard.Api.Models;
using ThermoGuard.Api.Services;

namespace ThermoGuard.Api.Controllers;

[ApiController]
[Tags("Weather API")]
[Route("api/weather")]
public class WeatherController : ControllerBase
{
    private readonly DataStore _store;
    private static readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(8) };
    private static readonly ConcurrentDictionary<string, (DateTime expiresUtc, JsonElement data)> _cache = new();

    public WeatherController(DataStore store)
    {
        _store = store;
    }

    [HttpGet("station/{stationId}")]
    public Task<IActionResult> GetForStation(int stationId) => GetWeather(stationId, null, null);

    /// <summary>
    /// GET /api/weather: Lấy thời tiết khí tượng ngoài trời thực tế theo tọa độ GPS của trạm (Open-Meteo API) và đối chiếu vi khí hậu trong trạm
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetWeather([FromQuery] int? station_id = null, [FromQuery] double? lat = null, [FromQuery] double? lon = null)
    {
        StationItem? st = null;
        Device? dev = null;

        if (station_id.HasValue)
        {
            st = _store.GetStation(station_id.Value);
            dev = _store.Devices.FirstOrDefault(d => d.StationId == station_id.Value)
                  ?? _store.Devices.FirstOrDefault(d => d.Id == station_id.Value);
        }
        else
        {
            st = _store.Stations.FirstOrDefault();
            if (st != null)
                dev = _store.Devices.FirstOrDefault(d => d.StationId == st.Id);
        }

        double targetLat = lat ?? 10.8231;
        double targetLon = lon ?? 106.6297;
        string locName = st?.Location ?? dev?.Location ?? "TP. Hồ Chí Minh";

        if (!lat.HasValue || !lon.HasValue)
        {
            var m = Regex.Match(locName, @"([-+]?[0-9]*\.?[0-9]+)\s*,\s*([-+]?[0-9]*\.?[0-9]+)");
            if (m.Success &&
                double.TryParse(m.Groups[1].Value, NumberStyles.Any, CultureInfo.InvariantCulture, out var pLat) &&
                double.TryParse(m.Groups[2].Value, NumberStyles.Any, CultureInfo.InvariantCulture, out var pLon))
            {
                targetLat = pLat;
                targetLon = pLon;
            }
        }

        var cleanLocName = Regex.Replace(locName, @"\([-+]?[0-9]*\.?[0-9]+\s*,\s*[-+]?[0-9]*\.?[0-9]+\)", "").Trim();
        if (string.IsNullOrWhiteSpace(cleanLocName)) cleanLocName = "Khu vực đặt trạm IoT";

        double outTemp = 31.5;
        double feelsLike = 34.2;
        int outHum = 68;
        double windKmh = 11.5;
        double uvIndex = 6.0;
        double precipMm = 0.0;
        int wCode = 2;
        var forecastList = new List<object>();

        try
        {
            var cacheKey = $"{targetLat.ToString("F2", CultureInfo.InvariantCulture)}_{targetLon.ToString("F2", CultureInfo.InvariantCulture)}";
            JsonElement root;
            if (_cache.TryGetValue(cacheKey, out var cached) && cached.expiresUtc > DateTime.UtcNow)
            {
                root = cached.data;
            }
            else
            {
                var latStr = targetLat.ToString("F4", CultureInfo.InvariantCulture);
                var lonStr = targetLon.ToString("F4", CultureInfo.InvariantCulture);
                var url = $"https://api.open-meteo.com/v1/forecast?latitude={latStr}&longitude={lonStr}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,uv_index&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FHo_Chi_Minh&forecast_days=4";
                var jsonStr = await _http.GetStringAsync(url);
                using var doc = JsonDocument.Parse(jsonStr);
                root = doc.RootElement.Clone();
                _cache[cacheKey] = (DateTime.UtcNow.AddMinutes(5), root);
            }

            if (root.TryGetProperty("current", out var cur))
            {
                if (cur.TryGetProperty("temperature_2m", out var tEl) && tEl.ValueKind == JsonValueKind.Number) outTemp = tEl.GetDouble();
                if (cur.TryGetProperty("apparent_temperature", out var flEl) && flEl.ValueKind == JsonValueKind.Number) feelsLike = flEl.GetDouble();
                if (cur.TryGetProperty("relative_humidity_2m", out var hEl) && hEl.ValueKind == JsonValueKind.Number) outHum = (int)Math.Round(hEl.GetDouble());
                if (cur.TryGetProperty("wind_speed_10m", out var wEl) && wEl.ValueKind == JsonValueKind.Number) windKmh = wEl.GetDouble();
                if (cur.TryGetProperty("uv_index", out var uvEl) && uvEl.ValueKind == JsonValueKind.Number) uvIndex = uvEl.GetDouble();
                if (cur.TryGetProperty("precipitation", out var pEl) && pEl.ValueKind == JsonValueKind.Number) precipMm = pEl.GetDouble();
                if (cur.TryGetProperty("weather_code", out var wcEl) && wcEl.ValueKind == JsonValueKind.Number) wCode = wcEl.GetInt32();
            }

            if (root.TryGetProperty("daily", out var daily) &&
                daily.TryGetProperty("time", out var times) && times.ValueKind == JsonValueKind.Array)
            {
                var maxArr = daily.TryGetProperty("temperature_2m_max", out var ma) ? ma : default;
                var minArr = daily.TryGetProperty("temperature_2m_min", out var mi) ? mi : default;
                var rainArr = daily.TryGetProperty("precipitation_probability_max", out var ra) ? ra : default;
                var codeArr = daily.TryGetProperty("weather_code", out var ca) ? ca : default;

                int len = times.GetArrayLength();
                for (int i = 0; i < len; i++)
                {
                    int dc = (codeArr.ValueKind == JsonValueKind.Array && i < codeArr.GetArrayLength()) ? codeArr[i].GetInt32() : 2;
                    var (dCond, dIcon) = MapWeatherCode(dc);
                    forecastList.Add(new
                    {
                        date = times[i].GetString() ?? "",
                        max_temp = (maxArr.ValueKind == JsonValueKind.Array && i < maxArr.GetArrayLength()) ? Math.Round(maxArr[i].GetDouble(), 1) : 33.0,
                        min_temp = (minArr.ValueKind == JsonValueKind.Array && i < minArr.GetArrayLength()) ? Math.Round(minArr[i].GetDouble(), 1) : 25.0,
                        rain_prob = (rainArr.ValueKind == JsonValueKind.Array && i < rainArr.GetArrayLength() && rainArr[i].ValueKind == JsonValueKind.Number) ? rainArr[i].GetInt32() : 20,
                        weather_code = dc,
                        condition = dCond,
                        icon = dIcon
                    });
                }
            }
        }
        catch
        {
            // Fallback an toàn nếu kết nối mạng ngoài bị gián đoạn tạm thời
            for (int i = 0; i < 4; i++)
            {
                var d = DateTime.UtcNow.AddHours(7).AddDays(i);
                forecastList.Add(new
                {
                    date = d.ToString("yyyy-MM-dd"),
                    max_temp = 33.0,
                    min_temp = 25.5,
                    rain_prob = 30,
                    weather_code = 2,
                    condition = "Có mây rải rác",
                    icon = "cloudy"
                });
            }
        }

        var (condText, iconCode) = MapWeatherCode(wCode);

        double? inTemp = dev?.AirTemp ?? dev?.ProbeTemp;
        double? inHum = dev?.AirHum;
        double? deltaTemp = inTemp.HasValue ? Math.Round(inTemp.Value - outTemp, 1) : null;
        double? deltaHum = inHum.HasValue ? Math.Round(inHum.Value - outHum, 1) : null;

        string advice;
        if (!inTemp.HasValue)
        {
            advice = $"Thời tiết khu vực đang {condText.ToLower()} ({outTemp:F1}°C, ẩm {outHum}%). Chờ trạm gửi dữ liệu để đối chiếu vi khí hậu.";
        }
        else if (deltaTemp >= 2.5)
        {
            advice = $"Trong trạm nóng hơn ngoài trời +{deltaTemp:F1}°C — khuyến nghị bật quạt thông gió hoặc phun sương giải nhiệt.";
        }
        else if (deltaTemp <= -2.5)
        {
            advice = $"Trong trạm mát hơn ngoài trời {Math.Abs(deltaTemp.Value):F1}°C — khả năng cách nhiệt & làm mát đang hoạt động hiệu quả.";
        }
        else if (precipMm > 0 || wCode >= 51)
        {
            advice = $"Ngoài trời đang có mưa ({condText.ToLower()}), độ ẩm môi trường cao ({outHum}%) — lưu ý kiểm soát nguy cơ đọng sương.";
        }
        else
        {
            advice = $"Vi khí hậu trong trạm cân bằng tốt với môi trường ngoài trời (chênh lệch nhiệt {deltaTemp:+0.0;-0.0;0.0}°C).";
        }

        return Ok(new
        {
            ok = true,
            source = "Open-Meteo Weather API",
            updated_at = TimeHelper.VnNowStr,
            station_id = st?.Id ?? station_id,
            station_name = st?.Name ?? dev?.Name ?? "Tổng quan khu vực",
            location_name = cleanLocName,
            lat = Math.Round(targetLat, 6),
            lon = Math.Round(targetLon, 6),
            current = new
            {
                temp = Math.Round(outTemp, 1),
                feels_like = Math.Round(feelsLike, 1),
                humidity = outHum,
                wind_kmh = Math.Round(windKmh, 1),
                uv_index = Math.Round(uvIndex, 1),
                precipitation_mm = Math.Round(precipMm, 1),
                weather_code = wCode,
                condition = condText,
                icon = iconCode
            },
            comparison = new
            {
                indoor_temp = inTemp,
                indoor_hum = inHum,
                delta_temp = deltaTemp,
                delta_hum = deltaHum,
                advice
            },
            forecast = forecastList
        });
    }

    private static (string condition, string icon) MapWeatherCode(int code) => code switch
    {
        0 => ("Trời quang đãng", "sunny"),
        1 => ("Trời nắng nhẹ", "sunny"),
        2 => ("Có mây rải rác", "partly_cloudy"),
        3 => ("Trời nhiều mây", "cloudy"),
        45 or 48 => ("Sương mù nhẹ", "fog"),
        51 or 53 or 55 => ("Mưa phùn nhẹ", "drizzle"),
        61 or 63 => ("Mưa rào vừa", "rain"),
        65 or 82 => ("Mưa to", "heavy_rain"),
        80 or 81 => ("Mưa rào rải rác", "rain"),
        95 or 96 or 99 => ("Mưa dông & sấm sét", "thunder"),
        _ => ("Có mây", "partly_cloudy")
    };
}
