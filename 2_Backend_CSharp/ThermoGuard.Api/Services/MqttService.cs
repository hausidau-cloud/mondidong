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
    private IMqttClient? _client;
    private readonly SemaphoreSlim _connLock = new(1, 1);

    public MqttService(IConfiguration config, ILogger<MqttService> logger)
    {
        _config = config;
        _logger = logger;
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

            var options = new MqttClientOptionsBuilder()
                .WithTcpServer(broker, port)
                .WithClientId($"ThermoGuardApi_{Guid.NewGuid().ToString("N")[..8]}")
                .WithCleanSession()
                .WithTimeout(TimeSpan.FromSeconds(5))
                .Build();

            await _client.ConnectAsync(options);
            _logger.LogInformation("[MQTT] Kết nối thành công tới broker {Broker}:{Port}", broker, port);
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
