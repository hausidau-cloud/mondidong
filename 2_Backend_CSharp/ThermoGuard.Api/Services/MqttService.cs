using System.Text.Json;
using MQTTnet;
using MQTTnet.Client;

namespace ThermoGuard.Api.Services;

/// <summary>
/// Dịch vụ đẩy lệnh điều khiển tức thì (Real-time < 0.2s) qua giao thức MQTT Broker
/// </summary>
public class MqttService
{
    private readonly IConfiguration _config;
    private readonly ILogger<MqttService> _logger;
    private readonly DataStore _store;
    private IMqttClient? _client;
    private readonly SemaphoreSlim _connLock = new(1, 1);

    public MqttService(IConfiguration config, ILogger<MqttService> logger, DataStore store)
    {
        _config = config;
        _logger = logger;
        _store = store;
    }

    public static string SanitizeCode(string deviceCode)
    {
        return (deviceCode ?? "").Trim().Replace(" ", "_").ToUpperInvariant();
    }

    private async Task<IMqttClient?> EnsureConnectedAsync()
    {
        if (_client != null && _client.IsConnected) return _client;

        await _connLock.WaitAsync();
        try
        {
            if (_client != null && _client.IsConnected) return _client;

            var broker = _config["Mqtt:BrokerHost"] ?? "broker.emqx.io";
            var port = _config.GetValue<int>("Mqtt:BrokerPort", 1883);

            var factory = new MqttFactory();
            _client = factory.CreateMqttClient();

            _client.ApplicationMessageReceivedAsync += e =>
            {
                try
                {
                    var topic = e.ApplicationMessage.Topic ?? "";
                    if (topic.EndsWith("/telemetry", StringComparison.OrdinalIgnoreCase))
                    {
                        var payloadStr = e.ApplicationMessage.ConvertPayloadToString();
                        var req = JsonSerializer.Deserialize<Models.IngestRequest>(payloadStr);
                        if (req != null && !string.IsNullOrWhiteSpace(req.DeviceCode))
                        {
                            var (ok, err, _) = _store.ProcessIngest(req, "MQTT");
                            if (ok)
                                _logger.LogInformation("[MQTT-IN] Telemetry OK from {Code}", req.DeviceCode);
                            else
                                _logger.LogWarning("[MQTT-IN] Rejected {Code}: {Err}", req.DeviceCode, err);
                        }
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning("[MQTT-IN] Parse error: {Msg}", ex.Message);
                }
                return Task.CompletedTask;
            };

            var options = new MqttClientOptionsBuilder()
                .WithTcpServer(broker, port)
                .WithClientId($"ThermoGuardApi_{Guid.NewGuid().ToString("N")[..8]}")
                .WithCleanSession()
                .WithTimeout(TimeSpan.FromSeconds(5))
                .Build();

            await _client.ConnectAsync(options);
            await _client.SubscribeAsync("thermoguard/devices/+/telemetry");
            _logger.LogInformation("[MQTT] Kết nối & lắng nghe telemetry thành công tại {Broker}:{Port}", broker, port);
            return _client;
        }
        catch (Exception ex)
        {
            _logger.LogWarning("[MQTT] Không thể kết nối broker: {Msg}", ex.Message);
            return null;
        }
        finally
        {
            _connLock.Release();
        }
    }

    public async Task EnsureListeningAsync()
    {
        await EnsureConnectedAsync();
    }

    public async Task<bool> PublishCommandAsync(string deviceCode, string mode, int relayState, string? oledMsg = null, string? otaUrl = null)
    {
        try
        {
            var client = await EnsureConnectedAsync();
            if (client == null || !client.IsConnected) return false;

            var topic = $"thermoguard/devices/{SanitizeCode(deviceCode)}/cmd";
            var payloadObj = new Dictionary<string, object?>
            {
                ["mode"] = mode,
                ["relay"] = relayState,
                ["ts"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
            };
            if (oledMsg != null) payloadObj["oled_msg"] = oledMsg;
            if (!string.IsNullOrWhiteSpace(otaUrl)) payloadObj["ota_url"] = otaUrl;

            var json = JsonSerializer.Serialize(payloadObj);
            var msg = new MqttApplicationMessageBuilder()
                .WithTopic(topic)
                .WithPayload(json)
                .WithQualityOfServiceLevel(MQTTnet.Protocol.MqttQualityOfServiceLevel.AtMostOnce)
                .Build();

            await client.PublishAsync(msg);
            _logger.LogInformation("[MQTT] Published -> {Topic}: {Json}", topic, json);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogWarning("[MQTT] Lỗi publish lệnh: {Msg}", ex.Message);
            return false;
        }
    }
}
