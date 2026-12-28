namespace ThermoGuard.Api.Services;

public class DeviceWatchdogWorker : BackgroundService
{
    private readonly DataStore _store;
    private readonly MqttService _mqtt;
    private readonly ILogger<DeviceWatchdogWorker> _logger;

    public DeviceWatchdogWorker(DataStore store, MqttService mqtt, ILogger<DeviceWatchdogWorker> logger)
    {
        _store = store;
        _mqtt = mqtt;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var now = DateTime.UtcNow;

                // 0. Dam bao Backend luon ket noi & lang nghe telemetry MQTT tu ESP32 / Pico
                await _mqtt.EnsureListeningAsync();

                // 1. Kiem tra hen gio dem nguoc & thoi gian bieu Ro-le (Smart Scheduler: COUNTDOWN + DAILY)
                List<Models.RelayScheduleItem> dueSchedules;
                lock (_store)
                {
                    dueSchedules = _store.Schedules.Where(s => !s.Executed && s.TriggerAt <= now).ToList();
                }

                foreach (var sched in dueSchedules)
                {
                    if (string.Equals(sched.Type, "DAILY", StringComparison.OrdinalIgnoreCase))
                    {
                        // Lich hang ngay: lap lai vao cung gio ngay mai (+24h)
                        while (sched.TriggerAt <= now)
                        {
                            sched.TriggerAt = sched.TriggerAt.AddDays(1);
                        }
                        sched.Executed = false;
                    }
                    else
                    {
                        sched.Executed = true;
                    }

                    var dev = _store.GetDevice(sched.DeviceId) ?? _store.Devices.FirstOrDefault(d => d.StationId == sched.StationId);
                    if (dev != null)
                    {
                        dev.RelayMode = sched.TargetMode;
                        if (sched.TargetMode == "ON") dev.RelayState = 1;
                        else if (sched.TargetMode == "OFF") dev.RelayState = 0;

                        var reasonTxt = string.Equals(sched.Type, "DAILY", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrEmpty(sched.TimeOfDay)
                            ? $"Thực thi lịch hàng ngày ({sched.TimeOfDay}): Chuyển Rơ-le sang {sched.TargetMode}"
                            : $"Thực thi hẹn giờ: Chuyển Rơ-le sang {sched.TargetMode} ({sched.DurationMinutes} phút)";

                        _store.AddRelayLog(new Models.RelayLogItem
                        {
                            DeviceId = dev.Id,
                            StationId = dev.StationId ?? dev.Id,
                            Action = sched.TargetMode,
                            Source = "SCHEDULER",
                            Reason = reasonTxt,
                            FullName = "Hệ thống Hẹn giờ (Smart Scheduler)",
                            CreatedAt = Models.TimeHelper.VnNowStr
                        });
                        _store.UpdateDevice(dev);
                        _ = _mqtt.PublishCommandAsync(dev.DeviceCode, dev.RelayMode, dev.RelayState);
                        _logger.LogInformation("Smart Scheduler: Đã thực thi Rơ-le {Mode} cho trạm #{StationId}", sched.TargetMode, sched.StationId);
                    }
                }

                // 2. Kiem tra trang thai thiet bi mat ket noi (Offline Watchdog)
                foreach (var dev in _store.Devices)
                {
                    if (dev.LastSeenTime != null)
                    {
                        var elapsed = (now - dev.LastSeenTime.Value).TotalSeconds;
                        if (elapsed > dev.OfflineAfter && dev.Status != "OFFLINE")
                        {
                            dev.Status = "OFFLINE";
                            dev.Reason = $"Mất kết nối > {dev.OfflineAfter}s";
                            _store.AddOfflineAlert(dev);
                            _logger.LogWarning("Trạm {DeviceCode} mất kết nối!", dev.DeviceCode);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi kiểm tra trạng thái thiết bị");
            }

            await Task.Delay(5000, stoppingToken);
        }
    }
}
