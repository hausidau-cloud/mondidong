using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace ThermoGuard.Api.Services;

/// <summary>
/// Gửi Push Notification qua Firebase Cloud Messaging (HTTP v1) tới điện thoại, kể cả khi đã tắt hẳn App.
/// Cấu hình bằng biến môi trường (Render):
///   FIREBASE_SERVICE_ACCOUNT_JSON  = nội dung file JSON của Service Account (hoặc)
///   FIREBASE_SERVICE_ACCOUNT_BASE64 = nội dung file JSON đã mã hóa Base64
/// Nếu chưa cấu hình, mọi lệnh gửi sẽ bị bỏ qua (không ảnh hưởng hệ thống).
/// </summary>
public class PushService
{
    private static readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(10) };

    // token FCM -> userId
    private readonly ConcurrentDictionary<string, int> _tokens = new();
    private readonly object _authLock = new();
    private string? _accessToken;
    private DateTime _accessExpiresUtc = DateTime.MinValue;

    private string? _projectId;
    private string? _clientEmail;
    private RSA? _rsa;
    private bool _loaded;

    public bool IsConfigured
    {
        get
        {
            EnsureLoaded();
            return _rsa != null && !string.IsNullOrEmpty(_projectId) && !string.IsNullOrEmpty(_clientEmail);
        }
    }

    public int TokenCount => _tokens.Count;

    public void Register(string token, int userId)
    {
        if (string.IsNullOrWhiteSpace(token)) return;
        _tokens[token.Trim()] = userId;
    }

    public void Unregister(string token)
    {
        if (string.IsNullOrWhiteSpace(token)) return;
        _tokens.TryRemove(token.Trim(), out _);
    }

    private void EnsureLoaded()
    {
        if (_loaded) return;
        lock (_authLock)
        {
            if (_loaded) return;
            _loaded = true;
            try
            {
                var json = Environment.GetEnvironmentVariable("FIREBASE_SERVICE_ACCOUNT_JSON");
                if (string.IsNullOrWhiteSpace(json))
                {
                    var b64 = Environment.GetEnvironmentVariable("FIREBASE_SERVICE_ACCOUNT_BASE64");
                    if (!string.IsNullOrWhiteSpace(b64))
                        json = Encoding.UTF8.GetString(Convert.FromBase64String(b64.Trim()));
                }
                if (string.IsNullOrWhiteSpace(json))
                {
                    Console.WriteLine("[PushService] >> Chưa cấu hình FIREBASE_SERVICE_ACCOUNT_JSON — bỏ qua Push FCM");
                    return;
                }

                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;
                _projectId = root.GetProperty("project_id").GetString();
                _clientEmail = root.GetProperty("client_email").GetString();
                var pem = root.GetProperty("private_key").GetString() ?? "";
                _rsa = RSA.Create();
                _rsa.ImportFromPem(pem);
                Console.WriteLine($"[PushService] >> Đã nạp Firebase project '{_projectId}'");
            }
            catch (Exception ex)
            {
                _rsa = null;
                Console.WriteLine("[PushService] >> Lỗi đọc Service Account: " + ex.Message);
            }
        }
    }

    private static string B64Url(byte[] data) =>
        Convert.ToBase64String(data).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private async Task<string?> GetAccessTokenAsync()
    {
        if (!IsConfigured) return null;
        if (_accessToken != null && _accessExpiresUtc > DateTime.UtcNow.AddMinutes(2)) return _accessToken;

        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var header = B64Url(Encoding.UTF8.GetBytes("{\"alg\":\"RS256\",\"typ\":\"JWT\"}"));
        var claims = JsonSerializer.Serialize(new
        {
            iss = _clientEmail,
            scope = "https://www.googleapis.com/auth/firebase.messaging",
            aud = "https://oauth2.googleapis.com/token",
            iat = now,
            exp = now + 3600
        });
        var payload = B64Url(Encoding.UTF8.GetBytes(claims));
        var signingInput = $"{header}.{payload}";
        var sig = _rsa!.SignData(Encoding.UTF8.GetBytes(signingInput), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        var jwt = $"{signingInput}.{B64Url(sig)}";

        using var req = new HttpRequestMessage(HttpMethod.Post, "https://oauth2.googleapis.com/token")
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "urn:ietf:params:oauth:grant-type:jwt-bearer",
                ["assertion"] = jwt
            })
        };
        using var resp = await _http.SendAsync(req);
        var body = await resp.Content.ReadAsStringAsync();
        if (!resp.IsSuccessStatusCode)
        {
            Console.WriteLine($"[PushService] >> Không lấy được access token: {(int)resp.StatusCode} {body}");
            return null;
        }
        using var doc = JsonDocument.Parse(body);
        _accessToken = doc.RootElement.GetProperty("access_token").GetString();
        var expiresIn = doc.RootElement.TryGetProperty("expires_in", out var e) ? e.GetInt32() : 3600;
        _accessExpiresUtc = DateTime.UtcNow.AddSeconds(expiresIn);
        return _accessToken;
    }

    /// <summary>Gửi thông báo tới toàn bộ điện thoại đã đăng ký. Trả về số thiết bị gửi thành công.</summary>
    public async Task<(int sent, int total, string message)> SendToAllAsync(string title, string body, string level = "DANGER", int? stationId = null)
    {
        if (!IsConfigured) return (0, _tokens.Count, "Chưa cấu hình Firebase Service Account trên máy chủ");
        if (_tokens.IsEmpty) return (0, 0, "Chưa có điện thoại nào đăng ký nhận thông báo");

        var access = await GetAccessTokenAsync();
        if (access == null) return (0, _tokens.Count, "Không lấy được access token Firebase");

        int sent = 0;
        string? lastError = null;
        var url = $"https://fcm.googleapis.com/v1/projects/{_projectId}/messages:send";

        foreach (var token in _tokens.Keys.ToList())
        {
            try
            {
                var msg = new
                {
                    message = new
                    {
                        token,
                        notification = new { title, body },
                        data = new Dictionary<string, string>
                        {
                            ["level"] = level,
                            ["station_id"] = stationId?.ToString() ?? ""
                        },
                        android = new
                        {
                            priority = "HIGH",
                            notification = new
                            {
                                channel_id = "thermoguard_alerts_v1",
                                sound = "default",
                                default_vibrate_timings = true
                            }
                        }
                    }
                };
                using var req = new HttpRequestMessage(HttpMethod.Post, url)
                {
                    Content = new StringContent(JsonSerializer.Serialize(msg), Encoding.UTF8, "application/json")
                };
                req.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", access);
                using var resp = await _http.SendAsync(req);
                if (resp.IsSuccessStatusCode)
                {
                    sent++;
                }
                else
                {
                    var err = await resp.Content.ReadAsStringAsync();
                    lastError = $"{(int)resp.StatusCode}";
                    // Token hết hạn / App đã gỡ cài đặt -> xóa khỏi danh sách
                    if ((int)resp.StatusCode == 404 || err.Contains("UNREGISTERED") || err.Contains("INVALID_ARGUMENT"))
                    {
                        _tokens.TryRemove(token, out _);
                    }
                    Console.WriteLine($"[PushService] >> FCM lỗi {(int)resp.StatusCode}: {err}");
                }
            }
            catch (Exception ex)
            {
                lastError = ex.Message;
                Console.WriteLine("[PushService] >> Lỗi gửi FCM: " + ex.Message);
            }
        }

        return (sent, _tokens.Count, lastError == null ? "OK" : $"Có lỗi: {lastError}");
    }
}
