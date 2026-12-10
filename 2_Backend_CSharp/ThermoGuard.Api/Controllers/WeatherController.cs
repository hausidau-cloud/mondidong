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
    private static readonly HttpClient _http = CreateHttpClient();
    private static readonly ConcurrentDictionary<string, (DateTime expiresUtc, JsonElement data)> _weatherCache = new();
    private static readonly ConcurrentDictionary<string, (DateTime expiresUtc, string areaName)> _geoCache = new();

    private static HttpClient CreateHttpClient()
    {
        var client = new HttpClient { Timeout = TimeSpan.FromSeconds(10) };
        client.DefaultRequestHeaders.UserAgent.ParseAdd("ThermoGuard-IoT/2.5 (+https://mondidong.onrender.com)");
        client.DefaultRequestHeaders.Accept.ParseAdd("application/json");
        return client;
    }

    public WeatherController(DataStore store)
    {
        _store = store;
    }

    [HttpGet("station/{stationId}")]
    public Task<IActionResult> GetForStation(int stationId) => GetWeather(stationId, null, null);

    /// <summary>
    /// GET /api/weather: Lấy thời tiết khí tượng ngoài trời chuẩn xác theo tọa độ GPS thực tế của trạm,
    /// kèm định danh khu vực (Reverse Geocoding), dự báo 12 giờ tới, 4 ngày tới và đối chiếu vi khí hậu.
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetWeather(
        [FromQuery] int? station_id = null,
        [FromQuery] double? lat = null,
        [FromQuery] double? lon = null)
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

        var (targetLat, targetLon, coordSource) = ResolveCoordinates(st, dev, lat, lon);

        string rawLoc = st?.Location ?? dev?.Location ?? "";
        string stationPlace = Regex.Replace(rawLoc, @"\([-+]?[0-9]*\.?[0-9]+\s*,\s*[-+]?[0-9]*\.?[0-9]+\)", "").Trim();
        string? geoArea = await ResolveAreaNameAsync(targetLat, targetLon);
        string displayLocation = !string.IsNullOrWhiteSpace(geoArea)
            ? geoArea
            : (!string.IsNullOrWhiteSpace(stationPlace) ? stationPlace : "TP. Hồ Chí Minh");

        bool isLive = false;
        string providerName = "Open-Meteo High-Res API";
        string obsTime = TimeHelper.VnNow.ToString("HH:mm");

        double outTemp = 31.5;
        double feelsLike = 34.2;
        int outHum = 65;
        double dewPointOut = 23.8;
        int cloudCover = 35;
        double pressureHpa = 1009.5;
        double windKmh = 10.5;
        double uvIndex = 5.0;
        double precipMm = 0.0;
        int wCode = 2;
        bool isDay = TimeHelper.VnNow.Hour is >= 6 and < 18;

        var hourlyList = new List<object>();
        var forecastList = new List<object>();

        // 1. Nguồn chính: Open-Meteo High-Resolution Forecast API
        try
        {
            var cacheKey = $"{targetLat.ToString("F3", CultureInfo.InvariantCulture)}_{targetLon.ToString("F3", CultureInfo.InvariantCulture)}";
            JsonElement root;
            if (_weatherCache.TryGetValue(cacheKey, out var cached) && cached.expiresUtc > DateTime.UtcNow)
            {
                root = cached.data;
                isLive = true;
            }
            else
            {
                var latStr = targetLat.ToString("F4", CultureInfo.InvariantCulture);
                var lonStr = targetLon.ToString("F4", CultureInfo.InvariantCulture);
                var url =
                    $"https://api.open-meteo.com/v1/forecast?latitude={latStr}&longitude={lonStr}" +
                    "&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,showers,weather_code,cloud_cover,surface_pressure,wind_speed_10m,dew_point_2m,uv_index" +
                    "&hourly=temperature_2m,precipitation_probability,weather_code,is_day" +
                    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max" +
                    "&timezone=Asia%2FHo_Chi_Minh&forecast_days=4";

                using var resp = await _http.GetAsync(url);
                resp.EnsureSuccessStatusCode();
                var jsonStr = await resp.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(jsonStr);
                root = doc.RootElement.Clone();
                _weatherCache[cacheKey] = (DateTime.UtcNow.AddMinutes(3), root);
                isLive = true;
            }

            if (root.TryGetProperty("current", out var cur) && cur.ValueKind == JsonValueKind.Object)
            {
                outTemp = ReadDouble(cur, "temperature_2m", outTemp);
                feelsLike = ReadDouble(cur, "apparent_temperature", outTemp + 2.0);
                outHum = (int)Math.Round(ReadDouble(cur, "relative_humidity_2m", outHum));
                dewPointOut = ReadDouble(cur, "dew_point_2m", outTemp - ((100.0 - outHum) / 5.0));
                cloudCover = (int)Math.Round(ReadDouble(cur, "cloud_cover", cloudCover));
                pressureHpa = ReadDouble(cur, "surface_pressure", pressureHpa);
                windKmh = ReadDouble(cur, "wind_speed_10m", windKmh);
                uvIndex = ReadDouble(cur, "uv_index", uvIndex);
                var p1 = ReadDouble(cur, "precipitation", 0.0);
                var p2 = ReadDouble(cur, "rain", 0.0);
                var p3 = ReadDouble(cur, "showers", 0.0);
                precipMm = Math.Max(p1, Math.Max(p2, p3));
                wCode = ReadInt(cur, "weather_code", wCode);
                isDay = ReadInt(cur, "is_day", isDay ? 1 : 0) == 1;

                var rawTime = ReadString(cur, "time", "");
                if (rawTime.Length >= 16 && rawTime.Contains('T'))
                {
                    obsTime = rawTime.Substring(rawTime.IndexOf('T') + 1, 5);
                }
            }

            // Dự báo theo giờ (12 giờ tiếp theo tính từ giờ hiện tại Việt Nam)
            if (root.TryGetProperty("hourly", out var hourly) &&
                hourly.ValueKind == JsonValueKind.Object &&
                hourly.TryGetProperty("time", out var hTimes) &&
                hTimes.ValueKind == JsonValueKind.Array)
            {
                var hTemps = hourly.TryGetProperty("temperature_2m", out var ht) ? ht : default;
                var hRains = hourly.TryGetProperty("precipitation_probability", out var hr) ? hr : default;
                var hCodes = hourly.TryGetProperty("weather_code", out var hc) ? hc : default;
                var hDays = hourly.TryGetProperty("is_day", out var hd) ? hd : default;

                var nowVn = TimeHelper.VnNow;
                var curHourPrefix = nowVn.ToString("yyyy-MM-ddTHH");
                int hLen = hTimes.GetArrayLength();
                int startIdx = 0;
                for (int i = 0; i < hLen; i++)
                {
                    var ts = ReadArrString(hTimes, i, "");
                    if (string.CompareOrdinal(ts, curHourPrefix) >= 0)
                    {
                        startIdx = i;
                        break;
                    }
                }

                for (int i = startIdx; i < hLen && hourlyList.Count < 12; i++)
                {
                    var ts = ReadArrString(hTimes, i, "");
                    var hhmm = ts.Contains('T') && ts.Length >= 16 ? ts.Substring(ts.IndexOf('T') + 1, 5) : ts;
                    int hcVal = ReadArrInt(hCodes, i, wCode);
                    bool hIsDay = ReadArrInt(hDays, i, 1) == 1;
                    var (hCond, hIcon) = MapWeatherCode(hcVal, hIsDay);
                    hourlyList.Add(new
                    {
                        time = hourlyList.Count == 0 ? "Bây giờ" : hhmm,
                        temp = Math.Round(hourlyList.Count == 0 ? outTemp : ReadArrDouble(hTemps, i, outTemp), 1),
                        rain_prob = ReadArrInt(hRains, i, 0),
                        weather_code = hcVal,
                        is_day = hIsDay,
                        condition = hCond,
                        icon = hIcon
                    });
                }
            }

            // Dự báo 4 ngày tới (Null-safe hoàn toàn)
            if (root.TryGetProperty("daily", out var daily) &&
                daily.ValueKind == JsonValueKind.Object &&
                daily.TryGetProperty("time", out var times) &&
                times.ValueKind == JsonValueKind.Array)
            {
                var maxArr = daily.TryGetProperty("temperature_2m_max", out var ma) ? ma : default;
                var minArr = daily.TryGetProperty("temperature_2m_min", out var mi) ? mi : default;
                var rainArr = daily.TryGetProperty("precipitation_probability_max", out var ra) ? ra : default;
                var codeArr = daily.TryGetProperty("weather_code", out var ca) ? ca : default;
                var uvArr = daily.TryGetProperty("uv_index_max", out var ua) ? ua : default;

                int len = times.GetArrayLength();
                for (int i = 0; i < len && i < 4; i++)
                {
                    int dc = ReadArrInt(codeArr, i, 2);
                    var (dCond, dIcon) = MapWeatherCode(dc, true);
                    forecastList.Add(new
                    {
                        date = ReadArrString(times, i, ""),
                        max_temp = Math.Round(ReadArrDouble(maxArr, i, outTemp + 1.5), 1),
                        min_temp = Math.Round(ReadArrDouble(minArr, i, outTemp - 6.0), 1),
                        rain_prob = ReadArrInt(rainArr, i, 15),
                        uv_max = Math.Round(ReadArrDouble(uvArr, i, uvIndex), 1),
                        weather_code = dc,
                        condition = dCond,
                        icon = dIcon
                    });
                }
            }
        }
        catch
        {
            isLive = false;
        }

        // 2. Nguồn dự phòng khí tượng quốc tế: MET Norway (api.met.no) nếu Open-Meteo bị nghẽn mạng
        if (!isLive)
        {
            try
            {
                var latStr = targetLat.ToString("F4", CultureInfo.InvariantCulture);
                var lonStr = targetLon.ToString("F4", CultureInfo.InvariantCulture);
                var metUrl = $"https://api.met.no/weatherapi/locationforecast/2.0/compact?lat={latStr}&lon={lonStr}";
                using var resp = await _http.GetAsync(metUrl);
                if (resp.IsSuccessStatusCode)
                {
                    var jsonStr = await resp.Content.ReadAsStringAsync();
                    using var doc = JsonDocument.Parse(jsonStr);
                    if (doc.RootElement.TryGetProperty("properties", out var props) &&
                        props.TryGetProperty("timeseries", out var tsArr) &&
                        tsArr.ValueKind == JsonValueKind.Array &&
                        tsArr.GetArrayLength() > 0)
                    {
                        var first = tsArr[0];
                        if (first.TryGetProperty("data", out var dataEl) &&
                            dataEl.TryGetProperty("instant", out var inst) &&
                            inst.TryGetProperty("details", out var det))
                        {
                            outTemp = ReadDouble(det, "air_temperature", outTemp);
                            outHum = (int)Math.Round(ReadDouble(det, "relative_humidity", outHum));
                            dewPointOut = outTemp - ((100.0 - outHum) / 5.0);
                            cloudCover = (int)Math.Round(ReadDouble(det, "cloud_area_fraction", cloudCover));
                            pressureHpa = ReadDouble(det, "air_pressure_at_sea_level", pressureHpa);
                            windKmh = ReadDouble(det, "wind_speed", 3.0) * 3.6;
                            feelsLike = ComputeHeatIndex(outTemp, outHum);
                            wCode = cloudCover > 75 ? 3 : (cloudCover > 25 ? 2 : 1);
                            if (dataEl.TryGetProperty("next_1_hours", out var n1) &&
                                n1.TryGetProperty("details", out var n1d))
                            {
                                precipMm = ReadDouble(n1d, "precipitation_amount", 0.0);
                                if (precipMm >= 2.0) wCode = 63;
                                else if (precipMm > 0.1) wCode = 51;
                            }
                            providerName = "MET Norway Weather API";
                            isLive = true;
                        }
                    }
                }
            }
            catch
            {
                isLive = false;
            }
        }

        if (forecastList.Count == 0)
        {
            for (int i = 0; i < 4; i++)
            {
                var d = TimeHelper.VnNow.AddDays(i);
                forecastList.Add(new
                {
                    date = d.ToString("yyyy-MM-dd"),
                    max_temp = Math.Round(outTemp + 1.5, 1),
                    min_temp = Math.Round(outTemp - 6.0, 1),
                    rain_prob = precipMm > 0 ? 65 : 25,
                    uv_max = Math.Round(uvIndex, 1),
                    weather_code = wCode,
                    condition = MapWeatherCode(wCode, true).condition,
                    icon = MapWeatherCode(wCode, true).icon
                });
            }
        }

        var (condText, iconCode) = MapWeatherCode(wCode, isDay);

        double? inTemp = dev?.AirTemp ?? dev?.ProbeTemp;
        double? inHum = dev?.AirHum;
        double? inDew = dev?.DewPoint;
        double? deltaTemp = inTemp.HasValue ? Math.Round(inTemp.Value - outTemp, 1) : null;
        double? deltaHum = inHum.HasValue ? Math.Round(inHum.Value - outHum, 1) : null;

        string advice;
        if (!inTemp.HasValue)
        {
            advice = $"Khí tượng thực tế tại {displayLocation}: {condText.ToLower()} ({outTemp:F1}°C, cảm giác {feelsLike:F1}°C, ẩm {outHum}%). Chờ trạm gửi dữ liệu để đối chiếu.";
        }
        else if (deltaTemp >= 2.5)
        {
            advice = $"Trong trạm nóng hơn ngoài trời +{deltaTemp:F1}°C ({inTemp:F1}°C vs {outTemp:F1}°C) — khuyến nghị bật quạt thông gió hoặc phun sương giải nhiệt.";
        }
        else if (deltaTemp <= -2.5)
        {
            advice = $"Trong trạm mát hơn ngoài trời {Math.Abs(deltaTemp.Value):F1}°C ({inTemp:F1}°C vs {outTemp:F1}°C) — khả năng cách nhiệt & làm mát hoạt động rất tốt.";
        }
        else if (precipMm > 0 || wCode >= 51)
        {
            advice = $"Ngoài trời đang có mưa ({condText.ToLower()}, điểm sương {dewPointOut:F1}°C) — lưu ý kiểm soát độ ẩm tránh ngưng tụ hơi nước.";
        }
        else
        {
            advice = $"Vi khí hậu trong trạm cân bằng tốt với thời tiết ngoài trời tại {displayLocation} (ΔT {deltaTemp:+0.0;-0.0;0.0}°C).";
        }

        return Ok(new
        {
            ok = true,
            is_live = isLive,
            source = providerName,
            coord_source = coordSource,
            observation_time = obsTime,
            updated_at = TimeHelper.VnNowStr,
            station_id = st?.Id ?? station_id,
            station_name = st?.Name ?? dev?.Name ?? "Tổng quan khu vực",
            station_place = stationPlace,
            location_name = displayLocation,
            lat = Math.Round(targetLat, 6),
            lon = Math.Round(targetLon, 6),
            current = new
            {
                temp = Math.Round(outTemp, 1),
                feels_like = Math.Round(feelsLike, 1),
                humidity = outHum,
                dew_point = Math.Round(dewPointOut, 1),
                cloud_cover = cloudCover,
                pressure_hpa = Math.Round(pressureHpa, 1),
                wind_kmh = Math.Round(windKmh, 1),
                uv_index = Math.Round(uvIndex, 1),
                precipitation_mm = Math.Round(precipMm, 2),
                is_day = isDay,
                weather_code = wCode,
                condition = condText,
                icon = iconCode
            },
            comparison = new
            {
                indoor_temp = inTemp,
                indoor_hum = inHum,
                indoor_dew = inDew,
                delta_temp = deltaTemp,
                delta_hum = deltaHum,
                advice
            },
            hourly = hourlyList,
            forecast = forecastList
        });
    }

    private (double lat, double lon, string source) ResolveCoordinates(StationItem? st, Device? dev, double? queryLat, double? queryLon)
    {
        if (queryLat.HasValue && queryLon.HasValue && IsValidVnOrGlobalCoord(queryLat.Value, queryLon.Value))
        {
            return (queryLat.Value, queryLon.Value, "GPS Trực tiếp");
        }

        // 1. Kiểm tra tọa độ vệ tinh gần nhất trong GpsHistory của thiết bị
        if (dev != null)
        {
            var pts = _store.GetGpsHistory(dev.Id);
            var latestSat = pts.LastOrDefault(p => IsValidVnOrGlobalCoord(p.Lat, p.Lon));
            if (latestSat != null)
            {
                return (latestSat.Lat, latestSat.Lon, latestSat.Src == "WIFI" ? "Định vị Wi-Fi/IP" : "GPS Vệ tinh NEO-6M");
            }
        }

        // 2. Đọc tọa độ (lat, lon) lưu trong Location của Trạm hoặc Thiết bị
        foreach (var loc in new[] { st?.Location, dev?.Location })
        {
            if (string.IsNullOrWhiteSpace(loc)) continue;
            var m = Regex.Match(loc, @"([-+]?[0-9]*\.?[0-9]+)\s*,\s*([-+]?[0-9]*\.?[0-9]+)");
            if (m.Success &&
                double.TryParse(m.Groups[1].Value, NumberStyles.Any, CultureInfo.InvariantCulture, out var pLat) &&
                double.TryParse(m.Groups[2].Value, NumberStyles.Any, CultureInfo.InvariantCulture, out var pLon) &&
                IsValidVnOrGlobalCoord(pLat, pLon))
            {
                return (pLat, pLon, "Tọa độ GPS trạm");
            }
        }

        return (10.8220, 106.6257, "Mặc định TP.HCM");
    }

    private static bool IsValidVnOrGlobalCoord(double lat, double lon) =>
        Math.Abs(lat) > 0.01 && Math.Abs(lon) > 0.01 && lat is >= -90 and <= 90 && lon is >= -180 and <= 180;

    private static async Task<string?> ResolveAreaNameAsync(double lat, double lon)
    {
        var key = $"{lat.ToString("F3", CultureInfo.InvariantCulture)}_{lon.ToString("F3", CultureInfo.InvariantCulture)}";
        if (_geoCache.TryGetValue(key, out var cached) && cached.expiresUtc > DateTime.UtcNow)
        {
            return cached.areaName;
        }

        try
        {
            var latStr = lat.ToString("F4", CultureInfo.InvariantCulture);
            var lonStr = lon.ToString("F4", CultureInfo.InvariantCulture);
            var url = $"https://api.bigdatacloud.net/data/reverse-geocode-client?latitude={latStr}&longitude={lonStr}&localityLanguage=vi";
            using var resp = await _http.GetAsync(url);
            if (!resp.IsSuccessStatusCode) return null;

            var jsonStr = await resp.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(jsonStr);
            var root = doc.RootElement;

            var locality = ReadString(root, "locality", "").Trim();
            var city = ReadString(root, "city", "").Trim();
            var prov = ReadString(root, "principalSubdivision", "").Trim();

            var mainCity = !string.IsNullOrWhiteSpace(prov) ? prov : city;
            mainCity = mainCity
                .Replace("Thành phố Hồ Chí Minh", "TP. Hồ Chí Minh", StringComparison.OrdinalIgnoreCase)
                .Replace("Thành phố ", "TP. ", StringComparison.OrdinalIgnoreCase)
                .Replace("Tỉnh ", "", StringComparison.OrdinalIgnoreCase)
                .Trim();

            string area = "";
            if (!string.IsNullOrWhiteSpace(locality) && !string.IsNullOrWhiteSpace(mainCity) &&
                !string.Equals(locality, mainCity, StringComparison.OrdinalIgnoreCase))
            {
                area = $"{locality}, {mainCity}";
            }
            else if (!string.IsNullOrWhiteSpace(mainCity))
            {
                area = mainCity;
            }
            else if (!string.IsNullOrWhiteSpace(locality))
            {
                area = locality;
            }

            if (!string.IsNullOrWhiteSpace(area))
            {
                _geoCache[key] = (DateTime.UtcNow.AddHours(24), area);
                return area;
            }
        }
        catch
        {
            // Bỏ qua nếu reverse-geocode tạm thời không phản hồi
        }
        return null;
    }

    private static double ComputeHeatIndex(double tempC, int rh)
    {
        if (tempC < 26.0) return tempC;
        double tF = tempC * 9.0 / 5.0 + 32.0;
        double hiF = -42.379 + 2.04901523 * tF + 10.14333127 * rh
                     - 0.22475541 * tF * rh - 0.00683783 * tF * tF
                     - 0.05481717 * rh * rh + 0.00122874 * tF * tF * rh
                     + 0.00085282 * tF * rh * rh - 0.00000199 * tF * tF * rh * rh;
        return (hiF - 32.0) * 5.0 / 9.0;
    }

    private static double ReadDouble(JsonElement obj, string prop, double fallback)
    {
        if (obj.ValueKind == JsonValueKind.Object &&
            obj.TryGetProperty(prop, out var el) &&
            el.ValueKind == JsonValueKind.Number &&
            el.TryGetDouble(out var val))
        {
            return val;
        }
        return fallback;
    }

    private static int ReadInt(JsonElement obj, string prop, int fallback)
    {
        if (obj.ValueKind == JsonValueKind.Object &&
            obj.TryGetProperty(prop, out var el) &&
            el.ValueKind == JsonValueKind.Number)
        {
            if (el.TryGetInt32(out var iv)) return iv;
            if (el.TryGetDouble(out var dv)) return (int)Math.Round(dv);
        }
        return fallback;
    }

    private static string ReadString(JsonElement obj, string prop, string fallback)
    {
        if (obj.ValueKind == JsonValueKind.Object &&
            obj.TryGetProperty(prop, out var el) &&
            el.ValueKind == JsonValueKind.String)
        {
            return el.GetString() ?? fallback;
        }
        return fallback;
    }

    private static double ReadArrDouble(JsonElement arr, int idx, double fallback)
    {
        if (arr.ValueKind == JsonValueKind.Array && idx >= 0 && idx < arr.GetArrayLength())
        {
            var el = arr[idx];
            if (el.ValueKind == JsonValueKind.Number && el.TryGetDouble(out var v)) return v;
        }
        return fallback;
    }

    private static int ReadArrInt(JsonElement arr, int idx, int fallback)
    {
        if (arr.ValueKind == JsonValueKind.Array && idx >= 0 && idx < arr.GetArrayLength())
        {
            var el = arr[idx];
            if (el.ValueKind == JsonValueKind.Number)
            {
                if (el.TryGetInt32(out var iv)) return iv;
                if (el.TryGetDouble(out var dv)) return (int)Math.Round(dv);
            }
        }
        return fallback;
    }

    private static string ReadArrString(JsonElement arr, int idx, string fallback)
    {
        if (arr.ValueKind == JsonValueKind.Array && idx >= 0 && idx < arr.GetArrayLength())
        {
            var el = arr[idx];
            if (el.ValueKind == JsonValueKind.String) return el.GetString() ?? fallback;
        }
        return fallback;
    }

    public static (string condition, string icon) MapWeatherCode(int code, bool isDay = true) => code switch
    {
        0 => isDay ? ("Trời quang, nắng đẹp", "sunny") : ("Trời quang đãng", "clear_night"),
        1 => isDay ? ("Nắng nhẹ, ít mây", "sunny") : ("Đêm ít mây", "clear_night"),
        2 => isDay ? ("Có mây rải rác", "partly_cloudy") : ("Đêm có mây rải rác", "partly_cloudy_night"),
        3 => ("Trời nhiều mây", "cloudy"),
        45 or 48 => ("Sương mù nhẹ", "fog"),
        51 => ("Mưa phùn nhẹ", "drizzle"),
        53 or 55 => ("Mưa phùn rải rác", "drizzle"),
        61 => ("Mưa nhỏ", "rain"),
        63 => ("Mưa rào vừa", "rain"),
        65 => ("Mưa to", "heavy_rain"),
        80 => ("Mưa rào nhẹ", "rain"),
        81 => ("Mưa rào rải rác", "rain"),
        82 => ("Mưa rào lớn", "heavy_rain"),
        95 => ("Mưa dông nhiệt đới", "thunder"),
        96 or 99 => ("Mưa dông & sấm sét", "thunder"),
        _ => isDay ? ("Có mây", "partly_cloudy") : ("Đêm có mây", "partly_cloudy_night")
    };
}
