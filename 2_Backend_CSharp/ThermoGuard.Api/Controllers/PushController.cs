using Microsoft.AspNetCore.Mvc;
using ThermoGuard.Api.Models;
using ThermoGuard.Api.Services;

namespace ThermoGuard.Api.Controllers;

[ApiController]
[Tags("Push Notification (FCM)")]
[Route("api/push")]
public class PushController : ControllerBase
{
    private readonly DataStore _store;
    private readonly PushService _push;

    public PushController(DataStore store, PushService push)
    {
        _store = store;
        _push = push;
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

    public class PushTokenRequest
    {
        public string? token { get; set; }
    }

    /// <summary>POST /api/push/register: Điện thoại đăng ký FCM token để nhận cảnh báo khi tắt App</summary>
    [HttpPost("register")]
    public IActionResult Register([FromBody] PushTokenRequest req)
    {
        var user = GetCurrentUser();
        if (user == null) return Unauthorized(new { ok = false, error = "Vui lòng đăng nhập" });
        if (string.IsNullOrWhiteSpace(req.token)) return BadRequest(new { ok = false, error = "Thiếu token" });
        _push.Register(req.token, user.Id);
        return Ok(new { ok = true, configured = _push.IsConfigured, devices = _push.TokenCount });
    }

    /// <summary>POST /api/push/unregister: Hủy nhận thông báo (khi đăng xuất)</summary>
    [HttpPost("unregister")]
    public IActionResult Unregister([FromBody] PushTokenRequest req)
    {
        if (!string.IsNullOrWhiteSpace(req.token)) _push.Unregister(req.token);
        return Ok(new { ok = true });
    }

    /// <summary>GET /api/push/status: Kiểm tra máy chủ đã cấu hình Firebase chưa</summary>
    [HttpGet("status")]
    public async Task<IActionResult> Status([FromQuery] bool verify = false)
    {
        bool? oauthOk = verify && _push.IsConfigured ? await _push.VerifyOAuthAsync() : null;
        return Ok(new
        {
            ok = true,
            configured = _push.IsConfigured,
            project_id = _push.ProjectId,
            oauth_verified = oauthOk,
            devices = _push.TokenCount
        });
    }

    public class PushConfigRequest
    {
        public string? service_account_json { get; set; }
    }

    /// <summary>POST /api/push/configure: Admin cập nhật khóa Firebase Service Account trực tiếp vào MySQL Cloud</summary>
    [HttpPost("configure")]
    public IActionResult Configure([FromBody] PushConfigRequest req)
    {
        var user = GetCurrentUser();
        if (user == null || user.Role != "admin")
            return Unauthorized(new { ok = false, error = "Chỉ Quản trị viên mới được phép cấu hình Firebase" });
        if (string.IsNullOrWhiteSpace(req.service_account_json))
            return BadRequest(new { ok = false, error = "Thiếu nội dung service_account_json" });

        var (ok, msg) = _push.SaveServiceAccountJson(req.service_account_json);
        if (!ok) return BadRequest(new { ok = false, error = msg });
        return Ok(new { ok = true, configured = _push.IsConfigured, project_id = _push.ProjectId, message = msg });
    }

    /// <summary>POST /api/push/test?delay=15: Gửi thử một thông báo tới tất cả điện thoại đã đăng ký (delay giây để kịp tắt App)</summary>
    [HttpPost("test")]
    public async Task<IActionResult> Test([FromQuery] int delay = 0)
    {
        var user = GetCurrentUser();
        if (user == null) return Unauthorized(new { ok = false, error = "Vui lòng đăng nhập" });
        if (!_push.IsConfigured)
            return Ok(new { ok = false, configured = false, sent = 0, total = _push.TokenCount, message = "Máy chủ chưa cấu hình FIREBASE_SERVICE_ACCOUNT_JSON" });
        if (_push.TokenCount == 0)
            return Ok(new { ok = false, configured = true, sent = 0, total = 0, message = "Chưa có điện thoại nào đăng ký nhận thông báo" });

        const string title = "🔔 ThermoGuard: Thông báo thử";
        const string body = "Push FCM đang hoạt động — bạn nhận được tin này kể cả khi đã tắt App!";

        if (delay > 0)
        {
            var wait = Math.Min(delay, 60);
            var push = _push;
            _ = Task.Run(async () =>
            {
                await Task.Delay(wait * 1000);
                await push.SendToAllAsync(title, body, "INFO");
            });
            return Ok(new { ok = true, configured = true, sent = 0, total = _push.TokenCount, scheduled_in = wait, message = $"Sẽ gửi sau {wait} giây" });
        }

        var (sent, total, msg) = await _push.SendToAllAsync(title, body, "INFO");
        return Ok(new { ok = sent > 0, configured = true, sent, total, message = msg });
    }
}
