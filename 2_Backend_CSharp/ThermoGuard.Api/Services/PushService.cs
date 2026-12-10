using System.Collections.Concurrent;
using System.Data;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ThermoGuard.Api.Data;
using ThermoGuard.Api.Models;

namespace ThermoGuard.Api.Services;

/// <summary>
/// Gửi Push Notification qua Firebase Cloud Messaging (HTTP v1) tới điện thoại, kể cả khi đã tắt hẳn App.
/// Hỗ trợ đọc khóa Service Account từ biến môi trường HOẶC trực tiếp từ bảng PushConfigs trên MySQL Cloud,
/// đồng thời lưu bền vững danh sách FCM Token của điện thoại trong bảng PushDeviceTokens để không bị mất khi Render ngủ/khởi động lại.
/// </summary>
public class PushService
{
    private static readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(10) };
    private readonly IServiceScopeFactory _scopeFactory;

    // token FCM -> userId
    private readonly ConcurrentDictionary<string, int> _tokens = new();
    private readonly object _authLock = new();
    private string? _accessToken;
    private DateTime _accessExpiresUtc = DateTime.MinValue;
    private DateTime _lastLoadAttemptUtc = DateTime.MinValue;

    private string? _projectId;
    private string? _clientEmail;
    private RSA? _rsa;
    private bool _tablesEnsured;

    public PushService(IServiceScopeFactory scopeFactory)
    {
        _scopeFactory = scopeFactory;
        EnsureLoaded();
    }

    public bool IsConfigured
    {
        get
        {
            EnsureLoaded();
            return _rsa != null && !string.IsNullOrEmpty(_projectId) && !string.IsNullOrEmpty(_clientEmail);
        }
    }

    public string? ProjectId
    {
        get
        {
            EnsureLoaded();
            return _projectId;
        }
    }

    public int TokenCount
    {
        get
        {
            EnsureLoaded();
            return _tokens.Count;
        }
    }

    public void Register(string token, int userId)
    {
        if (string.IsNullOrWhiteSpace(token)) return;
        var clean = token.Trim();
        _tokens[clean] = userId;

        _ = Task.Run(() =>
        {
            try
            {
                EnsureTables();
                using var scope = _scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var now = TimeHelper.VnNowStr;
                db.Database.ExecuteSqlRaw("DELETE FROM PushDeviceTokens WHERE Token = {0};", clean);
                db.Database.ExecuteSqlRaw(
                    "INSERT INTO PushDeviceTokens (Token, UserId, UpdatedAt) VALUES ({0}, {1}, {2});",
                    clean, userId, now);
            }
            catch (Exception ex)
            {
                Console.WriteLine("[PushService] >> Lưu token DB: " + ex.Message);
            }
        });
    }

    public void Unregister(string token)
    {
        if (string.IsNullOrWhiteSpace(token)) return;
        var clean = token.Trim();
        _tokens.TryRemove(clean, out _);

        _ = Task.Run(() =>
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                db.Database.ExecuteSqlRaw("DELETE FROM PushDeviceTokens WHERE Token = {0};", clean);
            }
            catch { }
        });
    }

    public (bool ok, string message) SaveServiceAccountJson(string json)
    {
        lock (_authLock)
        {
            if (!TryLoadCredentialsFromJson(json, out var err))
                return (false, err);

            try
            {
                EnsureTables();
                using var scope = _scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var now = TimeHelper.VnNowStr;
                db.Database.ExecuteSqlRaw("DELETE FROM PushConfigs WHERE ConfigKey = 'firebase_service_account';");
                db.Database.ExecuteSqlRaw(
                    "INSERT INTO PushConfigs (ConfigKey, ConfigValue, UpdatedAt) VALUES ('firebase_service_account', {0}, {1});",
                    json, now);
            }
            catch (Exception ex)
            {
                return (false, "Đã nạp RAM nhưng lỗi lưu DB: " + ex.Message);
            }

            _accessToken = null;
            return (true, $"Đã cấu hình Firebase project '{_projectId}' thành công");
        }
    }

    private void EnsureTables()
    {
        if (_tablesEnsured) return;
        try
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Database.ExecuteSqlRaw(@"
                CREATE TABLE IF NOT EXISTS PushConfigs (
                    ConfigKey VARCHAR(64) PRIMARY KEY,
                    ConfigValue TEXT NOT NULL,
                    UpdatedAt VARCHAR(50)
                );
            ");
            db.Database.ExecuteSqlRaw(@"
                CREATE TABLE IF NOT EXISTS PushDeviceTokens (
                    Token VARCHAR(512) PRIMARY KEY,
                    UserId INT NOT NULL,
                    UpdatedAt VARCHAR(50)
                );
            ");
            _tablesEnsured = true;
        }
        catch (Exception ex)
        {
            Console.WriteLine("[PushService] >> EnsureTables: " + ex.Message);
        }
    }

    private void EnsureLoaded()
    {
        if (_rsa != null && !string.IsNullOrEmpty(_projectId)) return;
        if ((DateTime.UtcNow - _lastLoadAttemptUtc).TotalSeconds < 20) return;

        lock (_authLock)
        {
            if (_rsa != null && !string.IsNullOrEmpty(_projectId)) return;
            if ((DateTime.UtcNow - _lastLoadAttemptUtc).TotalSeconds < 20) return;
            _lastLoadAttemptUtc = DateTime.UtcNow;

            EnsureTables();
            LoadTokensFromDb();

            var fromEnv = false;
            var json = Environment.GetEnvironmentVariable("FIREBASE_SERVICE_ACCOUNT_JSON");
            if (!string.IsNullOrWhiteSpace(json)) fromEnv = true;
            if (string.IsNullOrWhiteSpace(json))
            {
                var b64 = Environment.GetEnvironmentVariable("FIREBASE_SERVICE_ACCOUNT_BASE64");
                if (!string.IsNullOrWhiteSpace(b64))
                {
                    try { json = Encoding.UTF8.GetString(Convert.FromBase64String(b64.Trim())); fromEnv = true; } catch { }
                }
            }

            var dbJson = ReadServiceAccountFromDb();
            if (string.IsNullOrWhiteSpace(json))
            {
                json = dbJson;
            }

            if (string.IsNullOrWhiteSpace(json))
            {
                Console.WriteLine("[PushService] >> Chưa có khóa Firebase Service Account (Env/DB) — bỏ qua Push FCM");
                return;
            }

            if (TryLoadCredentialsFromJson(json, out var err))
            {
                if (fromEnv && string.IsNullOrWhiteSpace(dbJson))
                {
                    try
                    {
                        using var scope = _scopeFactory.CreateScope();
                        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                        db.Database.ExecuteSqlRaw("DELETE FROM PushConfigs WHERE ConfigKey = 'firebase_service_account';");
                        db.Database.ExecuteSqlRaw(
                            "INSERT INTO PushConfigs (ConfigKey, ConfigValue, UpdatedAt) VALUES ('firebase_service_account', {0}, {1});",
                            json, TimeHelper.VnNowStr);
                    }
                    catch { }
                }
                Console.WriteLine($"[PushService] >> Đã nạp Firebase project '{_projectId}' ({_tokens.Count} thiết bị đã lưu)");
            }
            else
            {
                Console.WriteLine("[PushService] >> " + err);
            }
        }
    }

    private void LoadTokensFromDb()
    {
        try
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var conn = db.Database.GetDbConnection();
            if (conn.State != ConnectionState.Open) conn.Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT Token, UserId FROM PushDeviceTokens;";
            using var reader = cmd.ExecuteReader();
            while (reader.Read())
            {
                var tok = reader.IsDBNull(0) ? null : reader.GetString(0);
                var uid = reader.IsDBNull(1) ? 0 : reader.GetInt32(1);
                if (!string.IsNullOrWhiteSpace(tok))
                {
                    _tokens[tok.Trim()] = uid;
                }
            }
        }
        catch { }
    }

    private string? ReadServiceAccountFromDb()
    {
        try
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var conn = db.Database.GetDbConnection();
            if (conn.State != ConnectionState.Open) conn.Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT ConfigValue FROM PushConfigs WHERE ConfigKey = 'firebase_service_account' LIMIT 1;";
            var res = cmd.ExecuteScalar();
            return res?.ToString();
        }
        catch
        {
            return null;
        }
    }

    private bool TryLoadCredentialsFromJson(string json, out string error)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            var pid = root.GetProperty("project_id").GetString();
            var email = root.GetProperty("client_email").GetString();
            var pem = root.GetProperty("private_key").GetString() ?? "";
            if (string.IsNullOrWhiteSpace(pid) || string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(pem))
            {
                error = "File JSON thiếu project_id, client_email hoặc private_key";
                return false;
            }
            var rsa = RSA.Create();
            rsa.ImportFromPem(pem);
            _projectId = pid;
            _clientEmail = email;
            _rsa = rsa;
            error = "";
            return true;
        }
        catch (Exception ex)
        {
            _rsa = null;
            error = "Lỗi đọc Service Account JSON: " + ex.Message;
            return false;
        }
    }

    private static string B64Url(byte[] data) =>
        Convert.ToBase64String(data).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public async Task<bool> VerifyOAuthAsync() => (await GetAccessTokenAsync()) != null;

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
        var allTokens = _tokens.Keys.ToList();

        foreach (var token in allTokens)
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
                    if ((int)resp.StatusCode == 404 || err.Contains("UNREGISTERED") || err.Contains("INVALID_ARGUMENT"))
                    {
                        Unregister(token);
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

        return (sent, allTokens.Count, lastError == null ? "OK" : $"Có lỗi: {lastError}");
    }
}
