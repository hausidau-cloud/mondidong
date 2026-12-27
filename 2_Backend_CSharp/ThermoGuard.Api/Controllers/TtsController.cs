using System.Collections.Concurrent;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;

namespace ThermoGuard.Api.Controllers;

public class TtsSpeakRequest
{
    public string text { get; set; } = "";
}

[ApiController]
[Tags("Vietnamese Voice & Neural TTS")]
[Route("api/tts")]
public class TtsController : ControllerBase
{
    private static readonly HttpClient _http = CreateHttpClient();
    private static readonly ConcurrentDictionary<string, byte[]> _audioCache = new();
    private const int MaxCacheEntries = 180;

    private static HttpClient CreateHttpClient()
    {
        var client = new HttpClient { Timeout = TimeSpan.FromSeconds(12) };
        client.DefaultRequestHeaders.UserAgent.ParseAdd(
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36");
        return client;
    }

    /// <summary>
    /// GET /api/tts/speak?text=... : Tạo luồng âm thanh giọng đọc Tiếng Việt tự nhiên (MP3) cho Web & App
    /// </summary>
    [HttpGet("speak")]
    public async Task<IActionResult> SpeakGet([FromQuery] string text)
    {
        return await SynthesizeVietnameseAsync(text);
    }

    /// <summary>
    /// POST /api/tts/speak : Tạo luồng âm thanh giọng đọc Tiếng Việt tự nhiên (MP3) cho đoạn văn dài
    /// </summary>
    [HttpPost("speak")]
    public async Task<IActionResult> SpeakPost([FromBody] TtsSpeakRequest req)
    {
        return await SynthesizeVietnameseAsync(req?.text ?? "");
    }

    /// <summary>
    /// POST /api/tts/normalize : Chuẩn hóa văn bản kỹ thuật IoT sang câu đọc Tiếng Việt tự nhiên
    /// </summary>
    [HttpPost("normalize")]
    public IActionResult NormalizeOnly([FromBody] TtsSpeakRequest req)
    {
        var spoken = NormalizeVietnameseSpeech(req?.text ?? "");
        return Ok(new { ok = true, spoken_text = spoken });
    }

    private async Task<IActionResult> SynthesizeVietnameseAsync(string rawText)
    {
        var clean = NormalizeVietnameseSpeech(rawText);
        if (string.IsNullOrWhiteSpace(clean))
        {
            return BadRequest(new { ok = false, error = "Nội dung cần đọc trống." });
        }

        // Giới hạn tối đa ~1100 ký tự để phản hồi âm thanh nhanh và mượt
        if (clean.Length > 1100)
        {
            clean = clean[..1100];
            int lastStop = clean.LastIndexOfAny(['.', ',', ';', ' ']);
            if (lastStop > 600) clean = clean[..lastStop];
        }

        if (_audioCache.TryGetValue(clean, out var cachedBytes) && cachedBytes.Length > 0)
        {
            Response.Headers.CacheControl = "public, max-age=3600";
            return File(cachedBytes, "audio/mpeg");
        }

        var chunks = SplitIntoSpeechChunks(clean, 175);
        if (chunks.Count == 0)
        {
            return BadRequest(new { ok = false, error = "Không tách được câu đọc hợp lệ." });
        }

        try
        {
            // Tải song song có thứ tự từng mệnh đề ngắn để ghép thành 1 luồng MP3 liền mạch
            var tasks = chunks.Select(FetchChunkMp3Async).ToArray();
            var buffers = await Task.WhenAll(tasks);

            int totalLen = buffers.Sum(b => b?.Length ?? 0);
            if (totalLen == 0)
            {
                return StatusCode(502, new { ok = false, error = "Không thể kết nối dịch vụ giọng đọc Tiếng Việt." });
            }

            var merged = new byte[totalLen];
            int offset = 0;
            foreach (var buf in buffers)
            {
                if (buf == null || buf.Length == 0) continue;
                Buffer.BlockCopy(buf, 0, merged, offset, buf.Length);
                offset += buf.Length;
            }

            if (_audioCache.Count >= MaxCacheEntries)
            {
                _audioCache.Clear();
            }
            _audioCache[clean] = merged;

            Response.Headers.CacheControl = "public, max-age=3600";
            return File(merged, "audio/mpeg");
        }
        catch (Exception ex)
        {
            return StatusCode(502, new { ok = false, error = "Lỗi tổng hợp giọng nói Tiếng Việt: " + ex.Message });
        }
    }

    private static async Task<byte[]?> FetchChunkMp3Async(string chunk)
    {
        if (string.IsNullOrWhiteSpace(chunk)) return null;
        if (_audioCache.TryGetValue("chunk:" + chunk, out var cBuf)) return cBuf;

        var encoded = Uri.EscapeDataString(chunk);
        var url = $"https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=vi&q={encoded}";
        using var resp = await _http.GetAsync(url);
        if (!resp.IsSuccessStatusCode) return null;

        var bytes = await resp.Content.ReadAsByteArrayAsync();
        if (bytes.Length > 0 && _audioCache.Count < MaxCacheEntries)
        {
            _audioCache["chunk:" + chunk] = bytes;
        }
        return bytes;
    }

    /// <summary>
    /// Chuẩn hóa toàn bộ ký hiệu kỹ thuật, số thập phân, Markdown và thuật ngữ IoT sang Tiếng Việt tự nhiên
    /// </summary>
    public static string NormalizeVietnameseSpeech(string input)
    {
        if (string.IsNullOrWhiteSpace(input)) return "";
        string s = input;

        // 1. Bỏ code block, markdown link, ký tự trang trí & emoji phổ biến
        s = Regex.Replace(s, @"```[\s\S]*?```", " ");
        s = Regex.Replace(s, @"`([^`]+)`", "$1");
        s = Regex.Replace(s, @"\[([^\]]+)\]\([^\)]+\)", "$1");
        s = Regex.Replace(s, @"[\*#_~>|•·⚡🌡️💧📊📶🤖⚠️✅❌🔔🔊📡🛡️💡🔥🌬️🌧️☀️🌙👋✨]", " ");

        // 2. Chuẩn hóa tên trạm & bo mạch thực tế
        s = Regex.Replace(s, @"\bTram\s*1\b", "Trạm 1", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bTram\s*2\b", "Trạm 2", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bPICO[\s\-]*1\b", "Pi cô 1", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bPico\s*2\s*W\b", "Pi cô 2 đúp lơ vê", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bESP32[\s\-]*1\b", "E Ét Pê 32 một", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bESP32\b", "E Ét Pê 32", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bNodeMCU\b", "Nốt Em Xi U", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bThermoGuard\b", "Thơ mô Gát", RegexOptions.IgnoreCase);

        // 3. Chuẩn hóa đơn vị đo lường & số âm / số thập phân trước khi tách câu
        // Âm dBm (VD: -68 dBm -> âm 68 đê bê em)
        s = Regex.Replace(s, @"-\s*(\d+)\s*dBm\b", "âm $1 đê bê em", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bdBm\b", "đê bê em", RegexOptions.IgnoreCase);

        // Số thập phân kèm đơn vị hoặc độc lập (VD: 30.9°C -> 30 phẩy 9 độ C)
        s = Regex.Replace(s, @"(\d+)[\.,](\d+)\s*°\s*C\b", "$1 phẩy $2 độ C", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"(\d+)\s*°\s*C\b", "$1 độ C", RegexOptions.IgnoreCase);
        s = s.Replace("°C", " độ C").Replace("°", " độ ");

        s = Regex.Replace(s, @"(\d+)[\.,](\d+)\s*%", "$1 phẩy $2 phần trăm");
        s = Regex.Replace(s, @"(\d+)\s*%", "$1 phần trăm");

        // Số thập phân còn lại (tránh nhầm ngày giờ hoặc phiên bản nhiều chấm)
        s = Regex.Replace(s, @"\b(\d+)\.(\d)\b", "$1 phẩy $2");

        // 4. Thuật ngữ cảm biến & giao thức IoT đọc mượt theo âm Việt
        s = Regex.Replace(s, @"\bTDS\b", "Tê Đê Ét", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bppm\b", "pê pê em", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bSHT30\b", "Ét Hát Tê 30", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bDS18B20\b", "Đê Ét 18 Bê 20", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bDHT11\b", "Đê Hát Tê 11", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bNEO-6M\b", "Nê ô 6 Em", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bSSD1306\b", "Ét Ét Đê 1306", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bMKE-S02\b", "quang trở ánh sáng", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bHMAC-SHA256\b", "Hát Mắc Ét Hát A 256", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bSHA256\b", "Ét Hát A 256", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bHMAC\b", "Hát Mắc", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bMQTT\b", "Em Quy Tê Tê", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bIFTTT\b", "tự động hóa thông minh", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bOLED\b", "màn hình Ô Lét", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bLED\b", "đèn Lét", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bGPIO\s*(\d+)\b", "chân G P I O $1", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bGP(\d+)\b", "chân G P $1", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bGPS\b", "Gi Pê Ét", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bGIS\b", "bản đồ số", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bOTA\b", "Ô Tê A", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bRSSI\b", "cường độ sóng", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bWi-Fi\b", "oai phai", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bWiFi\b", "oai phai", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bIoT\b", "Ai Ô Ti", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bAI\b", "Ây Ai", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bkWh\b", "ki lô oát giờ", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bhPa\b", "héc tô bát can", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bkm/h\b", "ki lô mét trên giờ", RegexOptions.IgnoreCase);

        // 5. Trạng thái hệ thống không dấu -> có dấu chuẩn
        s = Regex.Replace(s, @"\bTINH KHIET\b", "tinh khiết", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bTRUNG BINH\b", "trung bình", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bCAN LOC\b", "cần lọc", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bO NHIEM\b", "ô nhiễm", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bONLINE\b", "trực tuyến", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bOFFLINE\b", "ngoại tuyến", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bAUTO\b", "tự động", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bMANUAL\b", "thủ công", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bDANGER\b", "nguy hiểm", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"\bWARNING\b", "cảnh báo", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"--", "chưa có số đo");

        // 6. Chuyển xuống dòng và dấu gạch ngang liệt kê thành dấu chấm phẩy tạo nhịp nghỉ tự nhiên
        s = s.Replace("\r\n", ". ").Replace("\n", ". ");
        s = Regex.Replace(s, @"\s*[—–]\s*", ", ");
        s = Regex.Replace(s, @"\(\s*\)", "");
        s = Regex.Replace(s, @"\.{2,}", ".");
        s = Regex.Replace(s, @"\s{2,}", " ").Trim();

        return s;
    }

    private static List<string> SplitIntoSpeechChunks(string text, int maxLen)
    {
        var result = new List<string>();
        if (string.IsNullOrWhiteSpace(text)) return result;

        // Tách theo câu hoặc mệnh đề tự nhiên
        var rawParts = Regex.Split(text, @"(?<=[\.\!\?\;\:])\s+");
        var current = new StringBuilder();

        foreach (var part in rawParts)
        {
            var trimmed = part.Trim();
            if (string.IsNullOrEmpty(trimmed)) continue;

            if (current.Length + trimmed.Length + 1 <= maxLen)
            {
                if (current.Length > 0) current.Append(' ');
                current.Append(trimmed);
            }
            else
            {
                if (current.Length > 0)
                {
                    result.Add(current.ToString());
                    current.Clear();
                }

                if (trimmed.Length <= maxLen)
                {
                    current.Append(trimmed);
                }
                else
                {
                    // Nếu mệnh đề dài quá maxLen, tách tiếp theo dấu phẩy hoặc khoảng trắng
                    var subClauses = Regex.Split(trimmed, @"(?<=,)\s+");
                    foreach (var sub in subClauses)
                    {
                        if (string.IsNullOrWhiteSpace(sub)) continue;
                        if (current.Length + sub.Length + 1 <= maxLen)
                        {
                            if (current.Length > 0) current.Append(' ');
                            current.Append(sub.Trim());
                        }
                        else
                        {
                            if (current.Length > 0)
                            {
                                result.Add(current.ToString());
                                current.Clear();
                            }

                            var words = sub.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
                            foreach (var w in words)
                            {
                                if (current.Length + w.Length + 1 > maxLen && current.Length > 0)
                                {
                                    result.Add(current.ToString());
                                    current.Clear();
                                }
                                if (current.Length > 0) current.Append(' ');
                                current.Append(w);
                            }
                        }
                    }
                }
            }
        }

        if (current.Length > 0)
        {
            result.Add(current.ToString());
        }

        return result;
    }
}
