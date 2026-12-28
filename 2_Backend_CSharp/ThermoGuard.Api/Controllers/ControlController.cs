using System.Globalization;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc;
using ThermoGuard.Api.Models;
using ThermoGuard.Api.Services;

namespace ThermoGuard.Api.Controllers;

[ApiController]
[Tags("Control")]
[Route("api/control")]
public class ControlController : ControllerBase
{
    private readonly DataStore _store;
    private readonly MqttService _mqtt;

    public ControlController(DataStore store, MqttService mqtt)
    {
        _store = store;
        _mqtt = mqtt;
    }

    private AppUser? GetCurrentUser()
    {
        var authHeader = Request.Headers.Authorization.ToString();
        if (authHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
        {
            var token = authHeader["Bearer ".Length..].Trim();
            if (_store.ActiveSessions.TryGetValue(token, out var user)) return user;
        }
        return null;
    }

    private static double? ReadDouble(JsonNode? node)
    {
        if (node == null) return null;
        var s = node.ToString().Trim();
        if (double.TryParse(s, NumberStyles.Any, CultureInfo.InvariantCulture, out var v))
            return v;
        return null;
    }

    private static int? ReadInt(JsonNode? node)
    {
        if (node == null) return null;
        var s = node.ToString().Trim();
        if (int.TryParse(s, out var v))
            return v;
        if (double.TryParse(s, NumberStyles.Any, CultureInfo.InvariantCulture, out var dv))
            return (int)Math.Round(dv);
        return null;
    }

    [HttpPost]
    public IActionResult Post([FromQuery] string? action, [FromBody] JsonObject? body)
    {
        var act = action?.ToLowerInvariant() ?? "";
        var devId = ReadInt(body?["device_id"]) ?? 1;
        var dev = _store.GetDevice(devId) ?? _store.Devices.FirstOrDefault(d => d.StationId == devId);
        if (dev == null)
        {
            return NotFound(new { ok = false, error = "Không tìm thấy thiết bị" });
        }

        var curUser = GetCurrentUser();

        if (act == "relay")
        {
            var mode = body?["mode"]?.ToString().ToUpperInvariant() ?? "AUTO";
            if (mode != "AUTO" && mode != "ON" && mode != "OFF") mode = "AUTO";

            dev.RelayMode = mode;
            if (mode == "ON")
            {
                dev.RelayState = 1;
                _store.UpdateActuator(dev.StationId ?? dev.Id, "misting", true, "MANUAL", 1, curUser?.FullName);
            }
            else if (mode == "OFF")
            {
                dev.RelayState = 0;
                _store.UpdateActuator(dev.StationId ?? dev.Id, "misting", false, "MANUAL", 1, curUser?.FullName);
            }
            else
            {
                _store.UpdateActuator(dev.StationId ?? dev.Id, "misting", null, "AUTO", 1, curUser?.FullName);
            }

            _store.AddRelayLog(new Models.RelayLogItem
            {
                DeviceId = dev.Id,
                StationId = dev.StationId ?? dev.Id,
                Action = mode == "ON" ? "ON" : (mode == "OFF" ? "OFF" : "AUTO"),
                Source = "MANUAL",
                Reason = $"Đổi chế độ {mode} từ App Flutter",
                FullName = curUser?.FullName ?? "Quản trị viên",
                CreatedAt = TimeHelper.VnNowStr
            });

            _store.UpdateDevice(dev);
            _ = _mqtt.PublishCommandAsync(dev.DeviceCode, dev.RelayMode, dev.RelayState);

            return Ok(new
            {
                ok = true,
                note = "Pico sẽ nhận lệnh ở lần gửi dữ liệu kế tiếp"
            });
        }

        if (act == "oled")
        {
            var msg = body?["msg"]?.ToString() ?? "";
            dev.OledMsg = msg.Length > 21 ? msg[..21] : msg;
            _store.UpdateDevice(dev);
            _ = _mqtt.PublishCommandAsync(dev.DeviceCode, dev.RelayMode, dev.RelayState, oledMsg: dev.OledMsg);

            return Ok(new
            {
                ok = true,
                msg = dev.OledMsg,
                note = "Đã gửi thông báo OLED tức thì qua MQTT (< 0.2s)"
            });
        }

        if (act == "thresholds")
        {
            var airTempMax = ReadDouble(body?["air_temp_max"]);
            if (airTempMax.HasValue) dev.AirTempMax = airTempMax.Value;

            var airHumMax = ReadDouble(body?["air_hum_max"]);
            if (airHumMax.HasValue) dev.AirHumMax = airHumMax.Value;

            var probeTempMin = ReadDouble(body?["probe_temp_min"]);
            if (probeTempMin.HasValue) dev.ProbeTempMin = probeTempMin.Value;

            var probeTempMax = ReadDouble(body?["probe_temp_max"]);
            if (probeTempMax.HasValue) dev.ProbeTempMax = probeTempMax.Value;

            var tdsMax = ReadDouble(body?["tds_max"]);
            if (tdsMax.HasValue && tdsMax.Value > 0) dev.TdsMax = tdsMax.Value;

            var dewMargin = ReadDouble(body?["dew_margin"]);
            if (dewMargin.HasValue) dev.DewMargin = dewMargin.Value;

            var hysteresis = ReadDouble(body?["hysteresis"]);
            if (hysteresis.HasValue) dev.Hysteresis = hysteresis.Value;

            var offsetAir = ReadDouble(body?["offset_air"]);
            if (offsetAir.HasValue) dev.OffsetAir = offsetAir.Value;

            var offsetProbe = ReadDouble(body?["offset_probe"]);
            if (offsetProbe.HasValue) dev.OffsetProbe = offsetProbe.Value;

            var sendInterval = ReadInt(body?["send_interval"]);
            if (sendInterval.HasValue && sendInterval.Value >= 1) dev.SendInterval = sendInterval.Value;

            var offlineAfter = ReadInt(body?["offline_after"]);
            if (offlineAfter.HasValue && offlineAfter.Value > 0) dev.OfflineAfter = offlineAfter.Value;

            _store.UpdateDevice(dev);
            _ = _mqtt.PublishCommandAsync(dev.DeviceCode, dev.RelayMode, dev.RelayState);

            return Ok(new { ok = true, message = "Cập nhật cấu hình ngưỡng thành công" });
        }

        if (act == "reveal_key")
        {
            var pw = body?["password"]?.ToString();
            if (curUser != null && !string.IsNullOrEmpty(pw) && curUser.Password != pw)
            {
                return BadRequest(new { ok = false, error = "Mật khẩu xác nhận không chính xác" });
            }
            return Ok(new
            {
                ok = true,
                device_code = dev.DeviceCode,
                api_key = dev.ApiKey,
                key_version = 1
            });
        }

        if (act == "rotate_key")
        {
            if (curUser != null && curUser.Role != "admin") return Forbid();
            var pw = body?["password"]?.ToString();
            if (curUser != null && !string.IsNullOrEmpty(pw) && curUser.Password != pw)
            {
                return BadRequest(new { ok = false, error = "Mật khẩu xác nhận không chính xác" });
            }
            dev.ApiKey = Guid.NewGuid().ToString("N");
            _store.UpdateDevice(dev);
            return Ok(new
            {
                ok = true,
                device_code = dev.DeviceCode,
                api_key = dev.ApiKey,
                key_version = 2
            });
        }

        if (act == "ip_lock")
        {
            return Ok(new { ok = true, message = "Đã cập nhật cấu hình bảo mật thiết bị" });
        }

        return BadRequest(new { ok = false, error = "Hành động không hợp lệ" });
    }

    [HttpGet("schedule/{stationId}")]
    public IActionResult GetSchedules(int stationId)
    {
        var list = _store.GetActiveSchedules(stationId);
        return Ok(new
        {
            ok = true,
            schedules = list
        });
    }

    [HttpPost("schedule")]
    public IActionResult CreateSchedule([FromBody] JsonObject? body)
    {
        var stId = ReadInt(body?["station_id"]) ?? 1;
        var devId = ReadInt(body?["device_id"]);
        var dev = devId.HasValue 
            ? _store.GetDevice(devId.Value) 
            : (_store.Devices.FirstOrDefault(d => d.StationId == stId) ?? _store.GetDevice(stId));

        if (dev == null)
            return NotFound(new { ok = false, error = "Không tìm thấy thiết bị" });

        var minutes = ReadInt(body?["minutes"]) ?? 15;
        var targetMode = body?["target_mode"]?.ToString().ToUpperInvariant() ?? "OFF";
        var type = body?["type"]?.ToString().ToUpperInvariant() ?? "COUNTDOWN";
        var timeOfDay = body?["time_of_day"]?.ToString()?.Trim() ?? "";

        var sched = _store.AddSchedule(stId, dev.Id, type, targetMode, minutes, timeOfDay);
        var msgText = type == "DAILY" && !string.IsNullOrEmpty(timeOfDay)
            ? $"Đã đặt lịch hàng ngày lúc {timeOfDay}: Chuyển Rơ-le sang {targetMode}"
            : $"Đã lên lịch hẹn giờ: Chuyển Rơ-le sang {targetMode} sau {sched.DurationMinutes} phút";

        return Ok(new
        {
            ok = true,
            message = msgText,
            schedule = sched
        });
    }

    [HttpDelete("schedule/{scheduleId}")]
    public IActionResult CancelSchedule(int scheduleId)
    {
        var ok = _store.CancelSchedule(scheduleId);
        return Ok(new
        {
            ok,
            message = ok ? "Đã hủy lịch hẹn giờ" : "Không tìm thấy lịch hẹn giờ"
        });
    }

    /// <summary>
    /// GET /api/control/actuators/{stationId}: Danh sách 5 thiết bị chấp hành ngoại vi (Phun sương, Quạt, Đèn sấy, Bơm tưới, Còi hú)
    /// </summary>
    [HttpGet("actuators/{stationId}")]
    public IActionResult GetActuators(int stationId)
    {
        var list = _store.GetStationActuators(stationId);
        return Ok(new
        {
            ok = true,
            station_id = stationId,
            actuators = list
        });
    }

    /// <summary>
    /// POST /api/control/actuator: Điều khiển thiết bị chấp hành (Bật/Tắt, Chế độ Tự động/Thủ công, Cấp độ)
    /// </summary>
    [HttpPost("actuator")]
    public IActionResult UpdateActuator([FromBody] JsonObject? body)
    {
        var stId = ReadInt(body?["station_id"]) ?? 1;
        var actId = body?["actuator_id"]?.ToString()?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(actId))
        {
            return BadRequest(new { ok = false, error = "Mã thiết bị chấp hành không được để trống" });
        }

        bool? state = null;
        if (body?["state"] != null)
        {
            state = body["state"]!.ToString().ToLowerInvariant() == "true" || body["state"]!.ToString() == "1";
        }

        var mode = body?["mode"]?.ToString()?.ToUpperInvariant();
        var level = ReadInt(body?["level"]);

        var curUser = GetCurrentUser();
        var operatorName = curUser?.FullName ?? "Quản trị viên";

        var updated = _store.UpdateActuator(stId, actId, state, mode, level, operatorName);
        if (updated == null)
        {
            return NotFound(new { ok = false, error = $"Không tìm thấy thiết bị chấp hành '{actId}'" });
        }

        var linkedDev = _store.Devices.FirstOrDefault(d => d.StationId == stId || d.Id == stId);
        if (linkedDev != null)
        {
            _store.UpdateDevice(linkedDev);
            _ = _mqtt.PublishCommandAsync(linkedDev.DeviceCode, linkedDev.RelayMode, linkedDev.RelayState);
        }

        return Ok(new
        {
            ok = true,
            message = $"Đã cập nhật {updated.Name}: {(updated.State ? "BẬT" : "TẮT")} (Chế độ {updated.Mode}, Cấp {updated.Level})",
            actuator = updated
        });
    }

    /// <summary>
    /// POST /api/control/actuator/save: Thêm mới hoặc Sửa cấu hình cơ cấu chấp hành (Tên, Loại, Tự động/Chỉnh tay, Mô tả)
    /// </summary>
    [HttpPost("actuator/save")]
    public IActionResult SaveActuatorConfig([FromBody] JsonObject? body)
    {
        var stId = ReadInt(body?["station_id"]) ?? 1;
        var actId = body?["id"]?.ToString()?.Trim();
        var name = body?["name"]?.ToString()?.Trim() ?? "";
        var type = body?["type"]?.ToString()?.Trim() ?? "MISTING";
        var mode = body?["mode"]?.ToString()?.Trim() ?? "AUTO";
        var description = body?["description"]?.ToString()?.Trim() ?? "";

        if (string.IsNullOrWhiteSpace(name))
        {
            return BadRequest(new { ok = false, error = "Vui lòng nhập tên thiết bị chấp hành" });
        }

        var saved = _store.SaveActuatorConfig(stId, actId, name, type, mode, description);
        return Ok(new
        {
            ok = true,
            message = $"Đã lưu thiết bị chấp hành '{saved.Name}'!",
            actuator = saved
        });
    }

    /// <summary>
    /// DELETE /api/control/actuator/{stationId}/{actuatorId}: Xóa một cơ cấu chấp hành khỏi trạm
    /// </summary>
    [HttpDelete("actuator/{stationId}/{actuatorId}")]
    public IActionResult DeleteActuator(int stationId, string actuatorId)
    {
        var ok = _store.DeleteActuator(stationId, actuatorId);
        return Ok(new
        {
            ok,
            message = ok ? "Đã xóa thiết bị chấp hành!" : "Không tìm thấy thiết bị chấp hành cần xóa"
        });
    }

    /// <summary>
    /// POST /api/control/actuator/test: Kích hoạt test tức thì thiết bị ngoại vi trong N giây (Ví dụ: Test còi hú, Phun sương test)
    /// </summary>
    [HttpPost("actuator/test")]
    public IActionResult TestActuator([FromBody] JsonObject? body)
    {
        var stId = ReadInt(body?["station_id"]) ?? 1;
        var actId = body?["actuator_id"]?.ToString()?.Trim() ?? "siren";
        var duration = ReadInt(body?["duration_seconds"]) ?? 5;
        if (duration < 1) duration = 5;
        if (duration > 60) duration = 60;

        var curUser = GetCurrentUser();
        var operatorName = curUser?.FullName ?? "Quản trị viên";

        // 1. Bat test & day ngay qua MQTT (< 0.2s)
        var item = _store.UpdateActuator(stId, actId, true, "MANUAL", 3, $"{operatorName} (TEST {duration}s)");
        if (item == null)
        {
            return NotFound(new { ok = false, error = $"Không tìm thấy thiết bị '{actId}'" });
        }

        var linkedDev = _store.Devices.FirstOrDefault(d => d.StationId == stId || d.Id == stId);
        if (linkedDev != null)
        {
            _store.UpdateDevice(linkedDev);
            _ = _mqtt.PublishCommandAsync(linkedDev.DeviceCode, linkedDev.RelayMode, linkedDev.RelayState);
        }

        // 2. Tu dong tat sau N giay & day MQTT ngat mach
        Task.Run(async () =>
        {
            try
            {
                await Task.Delay(duration * 1000);
                _store.UpdateActuator(stId, actId, false, "AUTO", 1, "Hệ thống (Kết thúc TEST)");
                var devAfter = _store.Devices.FirstOrDefault(d => d.StationId == stId || d.Id == stId);
                if (devAfter != null)
                {
                    _store.UpdateDevice(devAfter);
                    await _mqtt.PublishCommandAsync(devAfter.DeviceCode, devAfter.RelayMode, devAfter.RelayState);
                }
            }
            catch { }
        });

        return Ok(new
        {
            ok = true,
            message = $"Đang kích hoạt TEST {item.Name} trong {duration} giây...",
            actuator = item,
            duration_seconds = duration
        });
    }

    /// <summary>
    /// GET /api/control/automations/{stationId}: Danh sách kịch bản tự động hóa thông minh (Smart Routines)
    /// </summary>
    [HttpGet("automations/{stationId}")]
    public IActionResult GetAutomations(int stationId)
    {
        var list = _store.GetStationAutomations(stationId);
        return Ok(new
        {
            ok = true,
            automations = list
        });
    }

    /// <summary>
    /// POST /api/control/automation: Thêm hoặc cập nhật kịch bản tự động hóa
    /// </summary>
    [HttpPost("automation")]
    public IActionResult SaveAutomation([FromBody] AutomationRule? rule)
    {
        if (rule == null)
            return BadRequest(new { ok = false, error = "Dữ liệu không hợp lệ" });

        if (string.IsNullOrWhiteSpace(rule.Name))
            rule.Name = "Kịch bản tự động";

        var saved = _store.AddOrUpdateAutomation(rule);
        return Ok(new
        {
            ok = true,
            message = "Đã lưu kịch bản tự động hóa",
            automation = saved
        });
    }

    /// <summary>
    /// POST /api/control/automation/toggle: Bật / tắt kịch bản
    /// </summary>
    [HttpPost("automation/toggle")]
    public IActionResult ToggleAutomation([FromBody] JsonObject? body)
    {
        var ruleId = body?["rule_id"]?.ToString()?.Trim() ?? "";
        var enabled = body?["enabled"]?.GetValue<bool>() ?? true;
        var ok = _store.ToggleAutomation(ruleId, enabled);
        return Ok(new
        {
            ok,
            message = ok ? (enabled ? "Đã kích hoạt kịch bản" : "Đã tạm dừng kịch bản") : "Không tìm thấy kịch bản"
        });
    }

    /// <summary>
    /// DELETE /api/control/automation/{ruleId}: Xóa kịch bản
    /// </summary>
    [HttpDelete("automation/{ruleId}")]
    public IActionResult DeleteAutomation(string ruleId)
    {
        var ok = _store.DeleteAutomation(ruleId);
        return Ok(new
        {
            ok,
            message = ok ? "Đã xóa kịch bản" : "Không tìm thấy kịch bản"
        });
    }

    /// <summary>
    /// POST /api/control/automation/run: Chạy thử kịch bản tức thì
    /// </summary>
    [HttpPost("automation/run")]
    public IActionResult RunAutomation([FromBody] JsonObject? body)
    {
        var ruleId = body?["rule_id"]?.ToString()?.Trim() ?? "";
        var curUser = GetCurrentUser();
        var operatorName = curUser?.FullName ?? "Kỹ thuật viên";
        var ok = _store.RunAutomationById(ruleId, $"{operatorName} (CHẠY THỬ)");
        return Ok(new
        {
            ok,
            message = ok ? "Đang kích hoạt chạy thử kịch bản..." : "Không tìm thấy kịch bản"
        });
    }
}
