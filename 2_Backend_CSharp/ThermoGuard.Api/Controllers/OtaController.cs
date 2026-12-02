using System.Collections.Concurrent;
using Microsoft.AspNetCore.Mvc;
using ThermoGuard.Api.Services;

namespace ThermoGuard.Api.Controllers;

public class OtaTriggerRequest
{
    public int? station_id { get; set; }
    public string? device_code { get; set; }
    public string? custom_url { get; set; }
}

[ApiController]
[Tags("OTA")]
[Route("api/ota")]
public class OtaController : ControllerBase
{
    private readonly DataStore _store;
    private readonly MqttService _mqtt;
    private static readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(15) };

    public static readonly ConcurrentDictionary<string, string> PendingOtaUrls = new(StringComparer.OrdinalIgnoreCase);

    public OtaController(DataStore store, MqttService mqtt)
    {
        _store = store;
        _mqtt = mqtt;
    }

    /// <summary>
    /// POST /api/ota/trigger: Kích hoạt cập nhật Firmware từ xa qua Wi-Fi (OTA) cho Pico 2 W hoặc ESP32
    /// </summary>
    [HttpPost("trigger")]
    public async Task<IActionResult> TriggerOta([FromBody] OtaTriggerRequest req)
    {
        Models.Device? dev = null;
        if (!string.IsNullOrWhiteSpace(req.device_code))
        {
            dev = _store.Devices.FirstOrDefault(d => string.Equals(d.DeviceCode, req.device_code.Trim(), StringComparison.OrdinalIgnoreCase));
        }
        else if (req.station_id.HasValue)
        {
            dev = _store.Devices.FirstOrDefault(d => d.StationId == req.station_id.Value || d.Id == req.station_id.Value);
        }

        if (dev == null)
        {
            return NotFound(new { ok = false, error = "Không tìm thấy thiết bị để cập nhật OTA" });
        }

        var isEsp = dev.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase);
        var board = isEsp ? "esp32" : "pico";

        // Dùng proxy qua chính Render API (HTTP/HTTPS ổn định cho MicroPython)
        var baseUrl = $"{Request.Scheme}://{Request.Host}";
        var otaUrl = string.IsNullOrWhiteSpace(req.custom_url)
            ? $"{baseUrl}/api/ota/firmware/{board}/main.py"
            : req.custom_url.Trim();

        PendingOtaUrls[dev.DeviceCode] = otaUrl;
        var mqttSent = await _mqtt.PublishCommandAsync(dev.DeviceCode, dev.RelayMode, dev.RelayState, otaUrl: otaUrl);

        _store.AddRelayLog(new Models.RelayLogItem
        {
            DeviceId = dev.Id,
            StationId = dev.StationId ?? dev.Id,
            Action = "OTA_UPDATE",
            Source = "OTA",
            Reason = $"Gửi lệnh cập nhật Firmware OTA qua Wi-Fi ({board.ToUpper()})",
            FullName = "Hệ thống OTA",
            CreatedAt = Models.TimeHelper.VnNowStr
        });

        return Ok(new
        {
            ok = true,
            device_code = dev.DeviceCode,
            board,
            ota_url = otaUrl,
            mqtt_pushed = mqttSent,
            message = $"Đã gửi lệnh cập nhật Firmware OTA tới {dev.DeviceCode}. Thiết bị sẽ tự tải code mới và khởi động lại!"
        });
    }

    /// <summary>
    /// GET /api/ota/firmware/{board}/main.py: Phục vụ mã nguồn main.py mới nhất từ GitHub main branch
    /// </summary>
    [HttpGet("firmware/{board}/main.py")]
    public async Task<IActionResult> GetFirmwareMain(string board)
    {
        var isEsp = string.Equals(board, "esp32", StringComparison.OrdinalIgnoreCase);
        var rawUrl = isEsp
            ? "https://raw.githubusercontent.com/hausidau-cloud/mondidong/main/4_Firmware_ESP32/main.py"
            : "https://raw.githubusercontent.com/hausidau-cloud/mondidong/main/1_Firmware_Pico2W/main.py";

        try
        {
            var code = await _http.GetStringAsync(rawUrl);
            return Content(code, "text/plain; charset=utf-8");
        }
        catch (Exception ex)
        {
            return StatusCode(502, $"# OTA fetch error: {ex.Message}");
        }
    }
}
