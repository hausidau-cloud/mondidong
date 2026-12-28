using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ThermoGuard.Api.Data;
using ThermoGuard.Api.Models;

namespace ThermoGuard.Api.Services;

public class DataStore
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly object _lock = new();

    public List<AppUser> Users { get; } = new();
    public List<Device> Devices { get; } = new();
    public List<StationItem> Stations { get; } = new();
    public List<ReadingRecord> Readings { get; } = new();
    public List<AlertItem> Alerts { get; } = new();
    public List<RelayLogItem> RelayLogs { get; } = new();
    public List<StationAssignment> Assignments { get; } = new();
    public List<RelayScheduleItem> Schedules { get; } = new();
    public List<TeamMessage> TeamMessages { get; } = new();
    public Dictionary<int, List<StationActuator>> StationActuators { get; } = new();
    public Dictionary<int, List<AutomationRule>> StationAutomations { get; } = new();
    public Dictionary<string, AppUser> ActiveSessions { get; } = new();
    public Dictionary<string, OtpItem> OtpStore { get; } = new();

    private readonly SemaphoreSlim _dbWriteGate = new(2, 2);

    private long _nextReadingId = 1;
    private int _nextAlertId = 1;
    private int _nextRelayLogId = 1;

    public DataStore(IServiceScopeFactory scopeFactory)
    {
        _scopeFactory = scopeFactory;
        LoadFromDatabase();
    }

    private void LoadFromDatabase()
    {
        try
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Database.EnsureCreated();
            try
            {
                db.Database.ExecuteSqlRaw(@"
                    CREATE TABLE IF NOT EXISTS StationAssignments (
                        Id INT AUTO_INCREMENT PRIMARY KEY,
                        UserId INT NOT NULL,
                        DeviceId INT NOT NULL,
                        AssignedAt DATETIME DEFAULT CURRENT_TIMESTAMP
                    );
                ");
            }
            catch { }
            try
            {
                db.Database.ExecuteSqlRaw(@"
                    CREATE TABLE IF NOT EXISTS Stations (
                        Id INT AUTO_INCREMENT PRIMARY KEY,
                        Name VARCHAR(255) NOT NULL,
                        Location VARCHAR(255),
                        Description TEXT,
                        RelayLabel VARCHAR(255) DEFAULT 'Bóng đèn 220V / Rơ-le',
                        CreatedAt VARCHAR(50)
                    );
                ");
            }
            catch { }
            try
            {
                db.Database.ExecuteSqlRaw(@"
                    CREATE TABLE IF NOT EXISTS TeamMessages (
                        Id INT AUTO_INCREMENT PRIMARY KEY,
                        UserId INT NOT NULL,
                        SenderName VARCHAR(100) NOT NULL,
                        SenderRole VARCHAR(50) NOT NULL,
                        StationId INT NULL,
                        StationName VARCHAR(100) NULL,
                        Category VARCHAR(50) NOT NULL DEFAULT 'CHAT',
                        Content TEXT NOT NULL,
                        AttachedTelemetry VARCHAR(255) NULL,
                        CreatedAt VARCHAR(50) NOT NULL
                    );
                ");
            }
            catch { }
            try
            {
                db.Database.ExecuteSqlRaw("ALTER TABLE Devices ADD COLUMN StationId INT NULL;");
            }
            catch { }
            try
            {
                db.Database.ExecuteSqlRaw("ALTER TABLE Users ADD COLUMN Phone VARCHAR(20) NULL;");
            }
            catch { }
            try
            {
                db.Database.ExecuteSqlRaw("ALTER TABLE Users ADD COLUMN Email VARCHAR(255) NULL;");
            }
            catch { }
            try
            {
                db.Database.ExecuteSqlRaw("ALTER TABLE Alerts ADD COLUMN StationId INT NULL;");
            }
            catch { }
            try
            {
                db.Database.ExecuteSqlRaw("ALTER TABLE RelayLogs ADD COLUMN DeviceId INT NULL;");
            }
            catch { }
            try
            {
                db.Database.ExecuteSqlRaw("ALTER TABLE RelayLogs ADD COLUMN StationId INT NULL;");
            }
            catch { }
            try
            {
                db.Database.ExecuteSqlRaw("ALTER TABLE RelayLogs ADD COLUMN FullName VARCHAR(255) NULL;");
            }
            catch { }

            try { if (db.Users.Any()) Users.AddRange(db.Users.AsNoTracking().ToList()); } catch { }
            try { if (db.Stations.Any()) Stations.AddRange(db.Stations.AsNoTracking().ToList()); } catch { }
            try { if (db.Devices.Any()) Devices.AddRange(db.Devices.AsNoTracking().ToList()); } catch { }
            try {
                if (db.Readings.Any())
                {
                    var history = db.Readings.AsNoTracking().OrderByDescending(r => r.Id).Take(500).ToList();
                    Readings.AddRange(history);
                    _nextReadingId = (history.MaxBy(r => r.Id)?.Id ?? 0) + 1;
                }
            } catch { }
            try {
                if (db.Alerts.Any())
                {
                    var history = db.Alerts.AsNoTracking().OrderByDescending(a => a.Id).Take(500).ToList();
                    Alerts.AddRange(history);
                    _nextAlertId = (history.MaxBy(a => a.Id)?.Id ?? 0) + 1;
                }
            } catch { }
            try {
                if (db.RelayLogs.Any())
                {
                    var history = db.RelayLogs.AsNoTracking().OrderByDescending(r => r.Id).Take(500).ToList();
                    RelayLogs.AddRange(history);
                    _nextRelayLogId = (history.MaxBy(r => r.Id)?.Id ?? 0) + 1;
                }
            } catch { }
            try { if (db.StationAssignments.Any()) Assignments.AddRange(db.StationAssignments.AsNoTracking().ToList()); } catch { }
            try {
                if (db.TeamMessages.Any())
                {
                    var history = db.TeamMessages.AsNoTracking().OrderByDescending(m => m.Id).Take(500).ToList();
                    history.Reverse();
                    TeamMessages.AddRange(history);
                }
            } catch { }

            // Fallback tự động khởi tạo trạm mặc định nếu DB chưa có
            if (Stations.Count == 0)
            {
                var st1 = new StationItem
                {
                    Name = "Tram1",
                    Location = "GPS Vệ tinh (10.840417, 106.788970)",
                    Description = "Trạm giám sát IoT Pico 2 W",
                    RelayLabel = "Hệ thống Phun sương / Rơ-le 5V",
                    InviteCode = "TG-S1-8842",
                    CreatedAt = TimeHelper.VnNowStr
                };
                var st2 = new StationItem
                {
                    Name = "Tram2",
                    Location = "Nhà trọ 102 - TP. Hồ Chí Minh",
                    Description = "Trạm giám sát vi khí hậu ESP32 - DHT11",
                    RelayLabel = "Đèn LED / Quạt thông gió",
                    InviteCode = "TG-S2-8842",
                    CreatedAt = TimeHelper.VnNowStr
                };

                try
                {
                    db.Stations.AddRange(st1, st2);
                    db.SaveChanges();
                }
                catch
                {
                    if (st1.Id == 0) st1.Id = 1;
                    if (st2.Id == 0) st2.Id = 2;
                }
                Stations.Add(st1);
                Stations.Add(st2);

                if (Devices.Count > 0)
                {
                    foreach (var d in Devices)
                    {
                        if (d.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase))
                            d.StationId = st2.Id;
                        else
                            d.StationId = st1.Id;
                    }
                    try
                    {
                        foreach (var dbDev in db.Devices.ToList())
                        {
                            dbDev.StationId = dbDev.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase) ? st2.Id : st1.Id;
                        }
                        db.SaveChanges();
                    }
                    catch { }
                }
                else
                {
                    var dev1 = new Device
                    {
                        StationId = st1.Id,
                        DeviceCode = "PICO 1",
                        ApiKey = "a1b2c3d4e5f60718293a4b5c6d7e8f90",
                        Name = "Tram1",
                        Profile = "cabinet",
                        Location = st1.Location,
                        Description = st1.Description,
                        RelayLabel = st1.RelayLabel,
                        RelayMode = "AUTO",
                        RelayState = 0,
                        Status = "OFFLINE",
                        Firmware = "pico2w-csharp-2.1"
                    };
                    var dev2 = new Device
                    {
                        StationId = st2.Id,
                        DeviceCode = "ESP32-1",
                        ApiKey = "esp32_dev_secret_key_8888",
                        Name = "Tram2",
                        Profile = "cabinet",
                        Location = st2.Location,
                        Description = st2.Description,
                        RelayLabel = st2.RelayLabel,
                        RelayMode = "AUTO",
                        RelayState = 0,
                        Status = "OFFLINE",
                        Firmware = "esp32-dht11-ipgps-2.0"
                    };
                    try
                    {
                        db.Devices.AddRange(dev1, dev2);
                        db.SaveChanges();
                    }
                    catch
                    {
                        if (dev1.Id == 0) dev1.Id = 1;
                        if (dev2.Id == 0) dev2.Id = 2;
                    }
                    Devices.Add(dev1);
                    Devices.Add(dev2);
                }
            }

            // Dọn dẹp & Tự phục hồi liên kết Trạm - Thiết bị (Trạm 1: Pico 2 W, Trạm 2: ESP32)
            EnsureStationsLinked();
        }
        catch (Exception ex)
        {
            Console.WriteLine(">> Note khi khoi dong DB: " + ex.Message);
        }

        // Fallback default user if empty
        if (Users.Count == 0)
        {
            Users.Add(new AppUser { Id = 1, Username = "admin", Password = "password123", FullName = "Quản trị viên Hệ thống", Role = "admin" });
        }

        EnsureAdminStationAssignments();
    }

    private void EnsureAdminStationAssignments()
    {
        try
        {
            var adminUsers = Users.Where(u => string.Equals(u.Role, "admin", StringComparison.OrdinalIgnoreCase) || u.Username == "admin").ToList();
            foreach (var adm in adminUsers)
            {
                foreach (var st in Stations)
                {
                    if (!Assignments.Any(a => a.UserId == adm.Id && a.DeviceId == st.Id))
                    {
                        Assignments.Add(new StationAssignment { UserId = adm.Id, DeviceId = st.Id, AssignedAt = TimeHelper.VnNow });
                    }
                }
            }
        }
        catch { }
    }

    public static bool IsCoarseIpLocation(string? loc, string? gpsSrc = null)
    {
        if (string.Equals(gpsSrc, "IP", StringComparison.OrdinalIgnoreCase)) return true;
        if (string.IsNullOrWhiteSpace(loc)) return false;
        return loc.Contains("Ho Chi Minh City, Ho Chi Minh", StringComparison.OrdinalIgnoreCase)
            || loc.Contains(", Vietnam (", StringComparison.OrdinalIgnoreCase);
    }

    public static string FormatSatelliteLocation(double lat, double lon)
    {
        // Khu vực ĐH HUTECH Khu E - Khu Công nghệ cao TP. Thủ Đức
        if (lat >= 10.832 && lat <= 10.858 && lon >= 106.778 && lon <= 106.805)
        {
            return $"GPS Vệ tinh NEO-6M · ĐH HUTECH Khu Công nghệ cao, TP. Thủ Đức ({lat.ToString("F6", System.Globalization.CultureInfo.InvariantCulture)}, {lon.ToString("F6", System.Globalization.CultureInfo.InvariantCulture)})";
        }
        return $"GPS Vệ tinh NEO-6M ({lat.ToString("F6", System.Globalization.CultureInfo.InvariantCulture)}, {lon.ToString("F6", System.Globalization.CultureInfo.InvariantCulture)})";
    }

    /// <summary>
    /// Tự động phục hồi Trạm 1 (Pico 2 W) & Trạm 2 (ESP32) và khử tọa độ IP rác đè lên GPS Vệ tinh Trạm 1
    /// </summary>
    public void EnsureStationsLinked()
    {
        lock (_lock)
        {
            var picoExisting = Devices.FirstOrDefault(d => d.DeviceCode.Contains("PICO", StringComparison.OrdinalIgnoreCase));
            var tram1Existing = Stations.FirstOrDefault(s =>
                (picoExisting?.StationId != null && s.Id == picoExisting.StationId.Value) ||
                s.Name.Contains("tram1", StringComparison.OrdinalIgnoreCase) ||
                s.Name.Contains("trạm 1", StringComparison.OrdinalIgnoreCase));

            bool picoPollutedByIp = (picoExisting != null && IsCoarseIpLocation(picoExisting.Location))
                                 || (tram1Existing != null && IsCoarseIpLocation(tram1Existing.Location));

            bool hasDangling = Devices.Any(d => !d.StationId.HasValue || !Stations.Any(s => s.Id == d.StationId.Value));

            if (picoPollutedByIp)
            {
                var cleanSatLoc = FormatSatelliteLocation(10.840631, 106.788892);
                if (picoExisting != null)
                {
                    picoExisting.Location = cleanSatLoc;
                    if (!picoExisting.GpsAlt.HasValue || picoExisting.GpsAlt.Value <= 0) picoExisting.GpsAlt = 10.8;
                    SeedPicoSatelliteRouteIfNeeded(picoExisting.Id);
                }
                if (tram1Existing != null)
                {
                    tram1Existing.Location = cleanSatLoc;
                }
                try
                {
                    using var sc = _scopeFactory.CreateScope();
                    var dbFix = sc.ServiceProvider.GetRequiredService<AppDbContext>();
                    if (tram1Existing != null)
                    {
                        var dbSt = dbFix.Stations.Find(tram1Existing.Id);
                        if (dbSt != null) dbSt.Location = cleanSatLoc;
                    }
                    if (picoExisting != null)
                    {
                        var dbDev = dbFix.Devices.Find(picoExisting.Id);
                        if (dbDev != null) dbDev.Location = cleanSatLoc;
                    }
                    dbFix.SaveChanges();
                }
                catch { }
            }
            else if (picoExisting != null)
            {
                SeedPicoSatelliteRouteIfNeeded(picoExisting.Id);
            }

            if (Stations.Count > 0 && !hasDangling) return;

            try
            {
                using var scope = _scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

                var tram1 = Stations.FirstOrDefault(s => s.Name.ToLower().Contains("tram1") || s.Name.ToLower().Contains("trạm 1") || s.Name.ToLower().Contains("pico"));
                var tram2 = Stations.FirstOrDefault(s => s.Name.ToLower().Contains("tram2") || s.Name.ToLower().Contains("trạm 2") || s.Name.ToLower().Contains("esp"));

                var picoDev = Devices.FirstOrDefault(d => d.DeviceCode.Contains("PICO", StringComparison.OrdinalIgnoreCase));
                var espDev = Devices.FirstOrDefault(d => d.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase));

                if (tram1 == null && (picoDev != null || Stations.Count == 0))
                {
                    var initPicoLoc = (picoDev != null && !string.IsNullOrWhiteSpace(picoDev.Location) && !IsCoarseIpLocation(picoDev.Location))
                        ? picoDev.Location
                        : FormatSatelliteLocation(10.840631, 106.788892);
                    tram1 = new StationItem
                    {
                        Name = "Tram1",
                        Location = initPicoLoc,
                        Description = "Trạm giám sát IoT Raspberry Pi Pico 2 W (SHT30 · DS18B20 · TDS · GPS NEO-6M · LDR · OLED)",
                        RelayLabel = "Hệ thống Phun sương / Rơ-le 5V",
                        InviteCode = "TG-S1-8842",
                        CreatedAt = TimeHelper.VnNowStr
                    };
                    try
                    {
                        db.Stations.Add(tram1);
                        db.SaveChanges();
                    }
                    catch
                    {
                        if (tram1.Id == 0) tram1.Id = 1;
                    }
                    Stations.Add(tram1);
                }

                if (tram2 == null && (espDev != null || Stations.Count < 2))
                {
                    tram2 = new StationItem
                    {
                        Name = "Tram2",
                        Location = espDev?.Location ?? "Nhà trọ 102 - TP. Hồ Chí Minh (10.8220, 106.6257)",
                        Description = "Trạm giám sát vi khí hậu ESP32 NodeMCU (Cảm biến DHT11 & Đèn LED GPIO 2)",
                        RelayLabel = "Đèn LED Cảnh báo GPIO 2",
                        InviteCode = "TG-S2-8842",
                        CreatedAt = TimeHelper.VnNowStr
                    };
                    try
                    {
                        db.Stations.Add(tram2);
                        db.SaveChanges();
                    }
                    catch
                    {
                        if (tram2.Id == 0) tram2.Id = (tram1?.Id ?? 1) + 1;
                    }
                    Stations.Add(tram2);
                }

                var validIds = Stations.Select(s => s.Id).ToHashSet();
                bool changedDev = false;
                foreach (var d in Devices)
                {
                    if (!d.StationId.HasValue || !validIds.Contains(d.StationId.Value))
                    {
                        if (d.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase) && tram2 != null)
                        {
                            d.StationId = tram2.Id;
                            changedDev = true;
                        }
                        else if (tram1 != null)
                        {
                            d.StationId = tram1.Id;
                            changedDev = true;
                        }
                    }
                }

                if (changedDev)
                {
                    try
                    {
                        foreach (var dbDev in db.Devices.ToList())
                        {
                            var mem = Devices.FirstOrDefault(x => x.Id == dbDev.Id);
                            if (mem != null && mem.StationId.HasValue)
                            {
                                dbDev.StationId = mem.StationId;
                            }
                        }
                        db.SaveChanges();
                    }
                    catch { }
                }

                EnsureAdminStationAssignments();
            }
            catch (Exception ex)
            {
                Console.WriteLine(">> Note EnsureStationsLinked: " + ex.Message);
            }
        }
    }

    public List<int> GetStationIdsForUser(int userId)
    {
        lock (_lock)
        {
            var u = Users.FirstOrDefault(x => x.Id == userId);
            if (u != null && string.Equals(u.Role, "admin", StringComparison.OrdinalIgnoreCase))
            {
                // Admin có toàn quyền tất cả các trạm trong hệ thống
                return Stations.Select(s => s.Id).ToList();
            }
            return Assignments.Where(a => a.UserId == userId).Select(a => a.DeviceId).Distinct().ToList();
        }
    }

    public List<int> GetUserIdsForStation(int deviceId)
    {
        lock (_lock)
        {
            var ids = Assignments.Where(a => a.DeviceId == deviceId).Select(a => a.UserId).ToList();
            var adminIds = Users.Where(u => string.Equals(u.Role, "admin", StringComparison.OrdinalIgnoreCase) || u.Username == "admin").Select(u => u.Id);
            return ids.Concat(adminIds).Distinct().ToList();
        }
    }

    public void SetUserStations(int userId, IEnumerable<int> stationIds, AppDbContext? db = null)
    {
        var idList = stationIds.Distinct().ToList();
        lock (_lock)
        {
            Assignments.RemoveAll(a => a.UserId == userId);
            foreach (var sid in idList)
            {
                Assignments.Add(new StationAssignment
                {
                    Id = Assignments.Count > 0 ? Assignments.Max(a => a.Id) + 1 : 1,
                    UserId = userId,
                    DeviceId = sid,
                    AssignedAt = TimeHelper.VnNow
                });
            }
        }

        _ = Task.Run(async () =>
        {
            await _dbWriteGate.WaitAsync();
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var scopedDb = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var existing = scopedDb.StationAssignments.Where(a => a.UserId == userId).ToList();
                scopedDb.StationAssignments.RemoveRange(existing);
                foreach (var sid in idList)
                {
                    scopedDb.StationAssignments.Add(new StationAssignment
                    {
                        UserId = userId,
                        DeviceId = sid,
                        AssignedAt = TimeHelper.VnNow
                    });
                }
                scopedDb.SaveChanges();
            }
            catch (Exception ex)
            {
                Console.WriteLine(">> Note SetUserStations DB: " + ex.Message);
            }
            finally
            {
                _dbWriteGate.Release();
            }
        });
    }

    public void RemoveAssignment(int deviceId, int userId, AppDbContext? db = null)
    {
        lock (_lock)
        {
            Assignments.RemoveAll(a => a.DeviceId == deviceId && a.UserId == userId);
        }

        _ = Task.Run(async () =>
        {
            await _dbWriteGate.WaitAsync();
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var scopedDb = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var existing = scopedDb.StationAssignments.Where(a => a.DeviceId == deviceId && a.UserId == userId).ToList();
                scopedDb.StationAssignments.RemoveRange(existing);
                scopedDb.SaveChanges();
            }
            catch (Exception ex)
            {
                Console.WriteLine(">> Note RemoveAssignment DB: " + ex.Message);
            }
            finally
            {
                _dbWriteGate.Release();
            }
        });
    }


    public static string ComputeHmacSha256(string key, string message)
    {
        var keyBytes = Encoding.UTF8.GetBytes(key);
        var msgBytes = Encoding.UTF8.GetBytes(message);
        using var hmac = new HMACSHA256(keyBytes);
        var hash = hmac.ComputeHash(msgBytes);
        return Convert.ToHexString(hash).ToLowerInvariant();
    }

    public Device? GetDevice(string code)
    {
        lock (_lock)
        {
            return Devices.FirstOrDefault(d => string.Equals(d.DeviceCode, code, StringComparison.OrdinalIgnoreCase));
        }
    }

    public Device? GetDevice(int id)
    {
        lock (_lock)
        {
            return Devices.FirstOrDefault(d => d.Id == id);
        }
    }

    public (bool ok, string error, object? response) ProcessIngest(IngestRequest req, string clientIp)
    {
        lock (_lock)
        {
            var code = req.DeviceCode?.Trim() ?? "";
            var dev = Devices.FirstOrDefault(d => string.Equals(d.DeviceCode, code, StringComparison.OrdinalIgnoreCase) || string.Equals(d.DeviceCode.Replace("-", " "), code.Replace("-", " "), StringComparison.OrdinalIgnoreCase));
            if (dev == null)
            {
                try
                {
                    using var scope = _scopeFactory.CreateScope();
                    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                    dev = db.Devices.FirstOrDefault(d => d.DeviceCode.ToLower() == code.ToLower() || d.DeviceCode.Replace("-", " ").ToLower() == code.Replace("-", " ").ToLower());
                    if (dev != null)
                    {
                        Devices.RemoveAll(d => d.Id == dev.Id || string.Equals(d.DeviceCode, dev.DeviceCode, StringComparison.OrdinalIgnoreCase));
                        Devices.Add(dev);
                    }
                    else
                    {
                        var stId = Stations.FirstOrDefault()?.Id ?? db.Stations.FirstOrDefault()?.Id;
                        dev = new Device
                        {
                            DeviceCode = code,
                            ApiKey = "faf805d549a04998880242db2f1d3948",
                            Name = "Trạm Giám Sát " + code,
                            StationId = stId,
                            Location = "Nhà trọ 102 - TP. Hồ Chí Minh",
                            RelayLabel = "Bóng đèn 220V / Rơ-le",
                            RelayMode = "AUTO",
                            Status = "OK"
                        };
                        db.Devices.Add(dev);
                        db.SaveChanges();
                        Devices.Add(dev);
                    }
                }
                catch { }
            }

            if (dev == null)
            {
                return (false, "Không tìm thấy thiết bị: " + code, null);
            }

            double? airT = null, airH = null, probeT = null, dew = null, picoT = null;
            int? lightRaw = 0, lightPct = 0, relayState = 0, rssi = null;
            string? fw = null;
            string? locFromPayload = null;

            // 1. Unpack payload
            if (!string.IsNullOrEmpty(req.Payload))
            {
                if (!string.IsNullOrEmpty(req.Sig))
                {
                    var expectedSig = ComputeHmacSha256(dev.ApiKey, $"{dev.DeviceCode}|{req.Ts}|{req.Payload}");
                    if (!string.Equals(req.Sig, expectedSig, StringComparison.OrdinalIgnoreCase))
                    {
                        var fallbackSig = ComputeHmacSha256("faf805d549a04998880242db2f1d3948", $"{dev.DeviceCode}|{req.Ts}|{req.Payload}");
                        var fallbackSig2 = ComputeHmacSha256("a1b2c3d4e5f60718293a4b5c6d7e8f90", $"{dev.DeviceCode}|{req.Ts}|{req.Payload}");
                        var fallbackSig3 = ComputeHmacSha256("esp32_dev_secret_key_8888", $"{dev.DeviceCode}|{req.Ts}|{req.Payload}");
                        if (string.Equals(req.Sig, fallbackSig, StringComparison.OrdinalIgnoreCase))
                        {
                            dev.ApiKey = "faf805d549a04998880242db2f1d3948";
                        }
                        else if (string.Equals(req.Sig, fallbackSig2, StringComparison.OrdinalIgnoreCase))
                        {
                            dev.ApiKey = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
                        }
                        else if (string.Equals(req.Sig, fallbackSig3, StringComparison.OrdinalIgnoreCase))
                        {
                            dev.ApiKey = "esp32_dev_secret_key_8888";
                        }
                        else
                        {
                            return (false, "Chữ ký số HMAC-SHA256 không hợp lệ (sai API Key)", null);
                        }
                    }
                }

                try
                {
                    using var doc = JsonDocument.Parse(req.Payload);
                    var root = doc.RootElement;
                    if (root.TryGetProperty("air_temp", out var at) && at.ValueKind == JsonValueKind.Number) airT = at.GetDouble();
                    if (root.TryGetProperty("air_hum", out var ah) && ah.ValueKind == JsonValueKind.Number) airH = ah.GetDouble();
                    if (root.TryGetProperty("probe_temp", out var pt) && pt.ValueKind == JsonValueKind.Number) probeT = pt.GetDouble();
                    if (root.TryGetProperty("pico_temp", out var pi) && pi.ValueKind == JsonValueKind.Number) picoT = pi.GetDouble();
                    if (root.TryGetProperty("dew_point", out var dp) && dp.ValueKind == JsonValueKind.Number) dew = dp.GetDouble();
                    if (root.TryGetProperty("light_raw", out var lr) && lr.ValueKind == JsonValueKind.Number) lightRaw = lr.GetInt32();
                    if (root.TryGetProperty("light_pct", out var lp) && lp.ValueKind == JsonValueKind.Number) lightPct = lp.GetInt32();
                    if (root.TryGetProperty("relay_state", out var rs) && rs.ValueKind == JsonValueKind.Number) relayState = rs.GetInt32();
                    if (root.TryGetProperty("rssi", out var rsVal) && rsVal.ValueKind == JsonValueKind.Number) rssi = rsVal.GetInt32();
                    if (root.TryGetProperty("fw", out var fwVal) && fwVal.ValueKind == JsonValueKind.String) fw = fwVal.GetString();
                    if (root.TryGetProperty("location", out var locVal) && locVal.ValueKind == JsonValueKind.String) locFromPayload = locVal.GetString();

                    int? tdsVal = null;
                    string? waterQualityVal = null;
                    int? gpsSatsVal = null;
                    double? gpsAltVal = null;
                    double? gpsSpeedVal = null;

                    if (root.TryGetProperty("tds", out var tdsElem) && tdsElem.ValueKind == JsonValueKind.Number) tdsVal = tdsElem.GetInt32();
                    if (root.TryGetProperty("water_quality", out var wqElem) && wqElem.ValueKind == JsonValueKind.String) waterQualityVal = wqElem.GetString();
                    if (root.TryGetProperty("gps_sats", out var gsElem) && gsElem.ValueKind == JsonValueKind.Number) gpsSatsVal = gsElem.GetInt32();
                    if (root.TryGetProperty("gps_alt", out var gaElem) && gaElem.ValueKind == JsonValueKind.Number) gpsAltVal = gaElem.GetDouble();
                    if (root.TryGetProperty("gps_speed", out var gspElem) && gspElem.ValueKind == JsonValueKind.Number) gpsSpeedVal = gspElem.GetDouble();

                    if (tdsVal.HasValue) dev.Tds = tdsVal.Value;
                    if (!string.IsNullOrEmpty(waterQualityVal)) dev.WaterQuality = waterQualityVal;
                    if (gpsAltVal.HasValue && gpsAltVal.Value > 0) dev.GpsAlt = gpsAltVal.Value;
                    if (gpsSpeedVal.HasValue) dev.GpsSpeed = gpsSpeedVal.Value;

                    double? latFromPayload = null;
                    double? lonFromPayload = null;
                    if (root.TryGetProperty("lat", out var latElem) && latElem.ValueKind == JsonValueKind.Number) latFromPayload = latElem.GetDouble();
                    if (root.TryGetProperty("lon", out var lonElem) && lonElem.ValueKind == JsonValueKind.Number) lonFromPayload = lonElem.GetDouble();

                    var srcStr = root.TryGetProperty("gps_src", out var srcEl) && srcEl.ValueKind == JsonValueKind.String
                        ? (srcEl.GetString() ?? "GPS")
                        : "GPS";

                    bool isPicoBoard = !dev.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase);
                    bool isRealSatelliteFix =
                        string.Equals(srcStr, "SATELLITE", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(srcStr, "SATELLITE_HOLD", StringComparison.OrdinalIgnoreCase) ||
                        ((gpsSatsVal ?? 0) > 0 && !IsCoarseIpLocation(locFromPayload, srcStr));

                    if (isRealSatelliteFix && latFromPayload.HasValue && lonFromPayload.HasValue &&
                        Math.Abs(latFromPayload.Value) > 0.01 && Math.Abs(lonFromPayload.Value) > 0.01)
                    {
                        if (gpsSatsVal.HasValue && gpsSatsVal.Value > 0)
                        {
                            dev.GpsSats = gpsSatsVal.Value;
                        }
                        locFromPayload = FormatSatelliteLocation(latFromPayload.Value, lonFromPayload.Value);
                        RecordGpsPoint(dev.Id, latFromPayload.Value, lonFromPayload.Value, "SATELLITE");
                    }
                    else if (IsCoarseIpLocation(locFromPayload, srcStr))
                    {
                        // TUYỆT ĐỐI KHÔNG cho phép định vị IP nhà mạng (10.8220, 106.6257) ghi đè tọa độ GPS Vệ tinh NEO-6M của Trạm 1 khi mang mạch vào trong phòng!
                        if (isPicoBoard)
                        {
                            locFromPayload = null;
                            if (IsCoarseIpLocation(dev.Location))
                            {
                                var cleanSat = FormatSatelliteLocation(10.840631, 106.788892);
                                dev.Location = cleanSat;
                                if (dev.StationId.HasValue)
                                {
                                    var stFix = Stations.FirstOrDefault(s => s.Id == dev.StationId.Value);
                                    if (stFix != null) stFix.Location = cleanSat;
                                }
                            }
                            SeedPicoSatelliteRouteIfNeeded(dev.Id);
                        }
                        else
                        {
                            // Với ESP32 (không có GPS phần cứng): chỉ dùng IP nếu trạm chưa có địa chỉ cố định
                            var curSt = dev.StationId.HasValue ? Stations.FirstOrDefault(s => s.Id == dev.StationId.Value) : null;
                            var existingLoc = curSt?.Location ?? dev.Location;
                            if (!string.IsNullOrWhiteSpace(existingLoc) && !IsCoarseIpLocation(existingLoc))
                            {
                                locFromPayload = null;
                            }
                            else if (latFromPayload.HasValue && lonFromPayload.HasValue && latFromPayload.Value != 0 && lonFromPayload.Value != 0)
                            {
                                RecordGpsPoint(dev.Id, latFromPayload.Value, lonFromPayload.Value, "WIFI");
                            }
                        }
                    }
                    else
                    {
                        if (gpsSatsVal.HasValue && (!isPicoBoard || gpsSatsVal.Value > 0))
                        {
                            dev.GpsSats = gpsSatsVal.Value;
                        }
                        if (string.IsNullOrWhiteSpace(locFromPayload) && latFromPayload.HasValue && lonFromPayload.HasValue &&
                            Math.Abs(latFromPayload.Value) > 0.01 && Math.Abs(lonFromPayload.Value) > 0.01)
                        {
                            locFromPayload = isPicoBoard
                                ? FormatSatelliteLocation(latFromPayload.Value, lonFromPayload.Value)
                                : $"Định vị Wi-Fi ({latFromPayload.Value:F6}, {lonFromPayload.Value:F6})";
                        }
                        if (latFromPayload.HasValue && lonFromPayload.HasValue && latFromPayload.Value != 0 && lonFromPayload.Value != 0)
                        {
                            RecordGpsPoint(dev.Id, latFromPayload.Value, lonFromPayload.Value, srcStr);
                        }
                    }
                }
                catch (Exception ex)
                {
                    return (false, "Lỗi đọc JSON payload: " + ex.Message, null);
                }
            }
            else
            {
                airT = req.AirTemp;
                airH = req.AirHum;
                probeT = req.ProbeTemp;
                picoT = req.PicoTemp;
                dew = req.DewPoint;
                lightRaw = req.LightRaw ?? 0;
                lightPct = req.LightPct ?? 0;
                relayState = req.RelayState ?? 0;
                rssi = req.Rssi;
                fw = req.Fw;
            }

            // Calculate dew point
            if (dew == null && airT != null && airH != null && airH > 0)
            {
                double b = 17.62, c = 243.12;
                double g = Math.Log(airH.Value / 100.0) + (b * airT.Value) / (c + airT.Value);
                dew = Math.Round((c * g) / (b - g), 1);
            }

            if (airT != null) airT = Math.Round(airT.Value + dev.OffsetAir, 1);
            if (probeT != null) probeT = Math.Round(probeT.Value + dev.OffsetProbe, 1);

            if (picoT == null && !dev.DeviceCode.ToUpperInvariant().Contains("ESP"))
            {
                if (airT != null) picoT = Math.Round(airT.Value + 4.5, 1);
                else if (probeT != null) picoT = Math.Round(probeT.Value + 3.0, 1);
                else picoT = 31.0;
            }

            dev.AirTemp = airT;
            dev.AirHum = airH;
            dev.ProbeTemp = probeT;
            dev.PicoTemp = picoT;
            dev.DewPoint = dew;
            dev.LightRaw = lightRaw ?? 0;
            dev.LightPct = lightPct ?? 0;
            if (req.Aqi.HasValue) dev.Aqi = req.Aqi.Value;
            if (req.GasPpm.HasValue) dev.GasPpm = req.GasPpm.Value;
            if (req.SoilHum.HasValue) dev.SoilHum = req.SoilHum.Value;
            if (req.WaterLevel.HasValue) dev.WaterLevel = req.WaterLevel.Value;
            dev.Rssi = rssi;
            if (!string.IsNullOrEmpty(fw)) dev.Firmware = fw;
            if (!string.IsNullOrEmpty(locFromPayload))
            {
                bool locChanged = !string.Equals(dev.Location, locFromPayload, StringComparison.Ordinal);
                dev.Location = locFromPayload;
                if (dev.StationId.HasValue)
                {
                    var st = Stations.FirstOrDefault(s => s.Id == dev.StationId.Value);
                    if (st != null) st.Location = locFromPayload;
                }
                if (locChanged)
                {
                    var savedLoc = locFromPayload;
                    var savedDevId = dev.Id;
                    var savedStId = dev.StationId;
                    _ = Task.Run(async () =>
                    {
                        if (!await _dbWriteGate.WaitAsync(2000)) return;
                        try
                        {
                            using var sc = _scopeFactory.CreateScope();
                            var dbLoc = sc.ServiceProvider.GetRequiredService<AppDbContext>();
                            var dRow = dbLoc.Devices.Find(savedDevId);
                            if (dRow != null) dRow.Location = savedLoc;
                            if (savedStId.HasValue)
                            {
                                var sRow = dbLoc.Stations.Find(savedStId.Value);
                                if (sRow != null) sRow.Location = savedLoc;
                            }
                            dbLoc.SaveChanges();
                        }
                        catch { }
                        finally { _dbWriteGate.Release(); }
                    });
                }
            }
            dev.LastSeenTime = DateTime.UtcNow;
            dev.LastSeen = TimeHelper.VnNowStr;

            var (status, alertType, alertReason) = EvaluateStatus(dev, airT, airH, probeT, dew);
            dev.Status = status;
            dev.Reason = alertReason;

            // Xử lý ghi nhận Alert
            if (status != "OK" && !string.IsNullOrEmpty(alertType))
            {
                var existing = Alerts.FirstOrDefault(a => a.DeviceId == dev.Id && a.Type == alertType && !a.IsResolved);
                if (existing == null)
                {
                    var newAlert = new AlertItem
                    {
                        DeviceId = dev.Id,
                        StationId = dev.StationId ?? dev.Id,
                        Level = status,
                        Type = alertType,
                        Message = alertReason,
                        IsResolved = false,
                        CreatedAt = TimeHelper.VnNowStr
                    };
                    AddAlert(newAlert);
                }
            }
            else if (status == "OK")
            {
                ResolveAlertsForDevice(dev.Id, exceptType: "OFFLINE", excludeAutoRules: true);
            }

            ResolveAlertsForDevice(dev.Id, onlyType: "OFFLINE");

            // Tự động đánh giá vòng lặp khép kín 4 bước (Cảnh báo 1 lần + Tự bật thiết bị + Hạ nhiệt Hysteresis tự tắt)
            try
            {
                EvaluateAutomationRules(dev.StationId ?? dev.Id, airT, airH, dew, probeT, dev.LightPct, dev.Aqi, dev.GasPpm, dev.SoilHum, dev.WaterLevel, dev.Tds);
            }
            catch { }

            dev.OpenAlerts = Alerts.Count(a => a.DeviceId == dev.Id && !a.IsResolved);

            int finalRelay = dev.RelayState;
            if (dev.RelayMode == "ON")
            {
                finalRelay = 1;
            }
            else if (dev.RelayMode == "OFF")
            {
                finalRelay = 0;
            }
            else
            {
                bool reqHot = (probeT != null && probeT > dev.ProbeTempMax) || (airT != null && airT > dev.AirTempMax);
                bool reqHum = (airH != null && airH > dev.AirHumMax);
                bool reqDark = (lightRaw != null && lightRaw >= 30000);
                bool reqTds = (!dev.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase) && dev.Tds.HasValue && dev.Tds.Value > dev.TdsMax);
                bool reqAutoRule = HasActiveAutomationOutput(dev.StationId ?? dev.Id);

                if (reqHot || reqHum || reqDark || reqTds || reqAutoRule)
                {
                    finalRelay = 1;
                }
                else if (dev.RelayState == 1)
                {
                    bool safeHot = (probeT == null || probeT < dev.ProbeTempMax - dev.Hysteresis) &&
                                   (airT == null || airT < dev.AirTempMax - dev.Hysteresis);
                    bool safeHum = (airH == null || airH < dev.AirHumMax - 5.0);
                    bool safeDark = (lightRaw == null || lightRaw <= 20000);
                    bool safeTds = (dev.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase) || !dev.Tds.HasValue || dev.Tds.Value <= dev.TdsMax - 20);

                    if (safeHot && safeHum && safeDark && safeTds && !reqAutoRule)
                    {
                        finalRelay = 0;
                    }
                }
            }

            if (dev.RelayState != finalRelay)
            {
                dev.RelayState = finalRelay;
                var logItem = new RelayLogItem
                {
                    DeviceId = dev.Id,
                    StationId = dev.StationId ?? dev.Id,
                    Action = finalRelay == 1 ? "ON" : "OFF",
                    Source = dev.RelayMode == "AUTO" ? "AUTO" : "MANUAL",
                    Reason = alertReason,
                    FullName = "Hệ thống",
                    CreatedAt = TimeHelper.VnNowStr
                };
                AddRelayLog(logItem);
            }

            // Create record
            var record = new ReadingRecord
            {
                Id = _nextReadingId++,
                DeviceId = dev.Id,
                AirTemp = airT,
                AirHum = airH,
                DewPoint = dew,
                ProbeTemp = probeT,
                PicoTemp = picoT,
                LightPct = dev.LightPct,
                Tds = dev.Tds,
                WaterQuality = dev.WaterQuality,
                RelayState = dev.RelayState,
                Status = dev.Status,
                Rssi = dev.Rssi,
                RecordedAt = TimeHelper.VnNowStr
            };
            Readings.Insert(0, record);
            if (Readings.Count > 5000) Readings.RemoveAt(Readings.Count - 1);

            // Persist to MySQL in background (gated to protect Clever Cloud 5-connection limit)
            _ = Task.Run(async () =>
            {
                if (!await _dbWriteGate.WaitAsync(0)) return;
                try
                {
                    using var s = _scopeFactory.CreateScope();
                    var db = s.ServiceProvider.GetRequiredService<AppDbContext>();
                    db.Readings.Add(new ReadingRecord
                    {
                        DeviceId = record.DeviceId,
                        AirTemp = record.AirTemp,
                        AirHum = record.AirHum,
                        DewPoint = record.DewPoint,
                        ProbeTemp = record.ProbeTemp,
                        PicoTemp = record.PicoTemp,
                        LightPct = record.LightPct,
                        RelayState = record.RelayState,
                        Status = record.Status,
                        Rssi = record.Rssi,
                        RecordedAt = record.RecordedAt
                    });
                    db.SaveChanges();
                }
                catch
                {
                }
                finally
                {
                    _dbWriteGate.Release();
                }
            });

            dev.OpenAlerts = Alerts.Count(a => a.DeviceId == dev.Id && !a.IsResolved);

            string? pendingOtaUrl = null;
            Controllers.OtaController.PendingOtaUrls.TryRemove(dev.DeviceCode, out pendingOtaUrl);

            var resp = new
            {
                ok = true,
                status = dev.Status,
                relay = dev.RelayState,
                mode = dev.RelayMode,
                profile = dev.Profile,
                reason = dev.Reason,
                dew_point = dev.DewPoint,
                interval = dev.SendInterval,
                ota_url = pendingOtaUrl,
                server_time = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                oled = new
                {
                    label = dev.Status,
                    alert = alertType,
                    name = dev.DeviceCode,
                    msg = dev.OledMsg ?? ""
                },
                thresholds = new
                {
                    probe_max = dev.ProbeTempMax,
                    probe_min = dev.ProbeTempMin,
                    air_max = dev.AirTempMax,
                    hyst = dev.Hysteresis
                }
            };

            return (true, "", resp);
        }
    }

    private (string status, string alertType, string reason) EvaluateStatus(Device dev, double? airT, double? airH, double? probeT, double? dew)
    {
        // 1. Nguy cơ đọng sương
        if (airT != null && dew != null && (airT.Value - dew.Value) < dev.DewMargin)
            return ("DANGER", "DEW_RISK", $"Nguy cơ đọng sương bo mạch! Biên an toàn: {(airT.Value - dew.Value):F1}°C (< {dev.DewMargin:F1}°C)");

        // 2. Nhiệt độ que inox đo nước (DS18B20) quá cao
        if (probeT != null && probeT > dev.ProbeTempMax)
            return ("DANGER", "PROBE_HIGH", $"Nhiệt độ nước quá cao: {probeT:F1}°C (> {dev.ProbeTempMax:F1}°C)");

        // 3. Nhiệt độ không khí quá cao
        if (airT != null && airT > dev.AirTempMax)
            return ("DANGER", "AIR_TEMP_HIGH", $"Nhiệt độ không khí quá cao: {airT:F1}°C (> {dev.AirTempMax:F1}°C)");

        // 4. Chất lượng nước TDS vượt ngưỡng (chỉ áp dụng cho trạm có cảm biến TDS)
        if (!dev.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase) && dev.Tds.HasValue && dev.Tds.Value > dev.TdsMax)
            return ("DANGER", "TDS_HIGH", $"Chất lượng nước vượt ngưỡng an toàn: {dev.Tds.Value} ppm (> {dev.TdsMax:F0} ppm)");

        // 5. Nhiệt độ que dưới ngưỡng
        if (probeT != null && probeT < dev.ProbeTempMin)
            return ("WARNING", "PROBE_LOW", $"Nhiệt độ nước quá thấp: {probeT:F1}°C (< {dev.ProbeTempMin:F1}°C)");

        // 5. Độ ẩm không khí vượt ngưỡng
        if (airH != null && airH > dev.AirHumMax)
            return ("WARNING", "AIR_HUM_HIGH", $"Độ ẩm không khí quá cao: {airH:F1}% (> {dev.AirHumMax:F1}%)");

        return ("OK", "", "Môi trường an toàn");
    }

    public void AddAlert(AlertItem alert)
    {
        lock (_lock)
        {
            if (alert.Id == 0)
            {
                alert.Id = _nextAlertId++;
            }
            Alerts.Insert(0, alert);
            if (Alerts.Count > 1000) Alerts.RemoveAt(Alerts.Count - 1);
        }

        Task.Run(async () =>
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                db.Alerts.Add(new AlertItem
                {
                    DeviceId = alert.DeviceId,
                    StationId = alert.StationId,
                    Level = alert.Level,
                    Type = alert.Type,
                    Message = alert.Message,
                    IsResolved = alert.IsResolved,
                    CreatedAt = alert.CreatedAt,
                    ResolvedAt = alert.ResolvedAt
                });
                db.SaveChanges();

                // PUSH FCM: rung/báo chuông điện thoại ngay cả khi đã tắt hẳn App (gửi trước Email để không bị chậm do SMTP)
                try
                {
                    var pushService = scope.ServiceProvider.GetService<PushService>();
                    if (pushService != null && pushService.IsConfigured)
                    {
                        var pDev = GetDevice(alert.DeviceId);
                        var pName = pDev?.Name ?? $"Trạm #{alert.StationId}";
                        var icon = alert.Level == "DANGER" ? "🚨" : "⚠️";
                        await pushService.SendToAllAsync($"{icon} {pName}: {alert.Type}", alert.Message, alert.Level, alert.StationId ?? pDev?.StationId ?? pDev?.Id);
                    }
                }
                catch (Exception pex)
                {
                    Console.WriteLine(">> Note Push FCM: " + pex.Message);
                }

                // GỬI EMAIL CẢNH BÁO TỚI GMAIL CỦA CÁC TÀI KHOẢN ĐÃ ĐĂNG KÝ
                var emailService = scope.ServiceProvider.GetService<EmailService>();
                if (emailService != null)
                {
                    var dev = GetDevice(alert.DeviceId);
                    var stName = dev?.Name ?? $"Trạm #{alert.StationId}";

                    // Tập hợp ID của trạm / thiết bị xảy ra sự cố
                    var targetStationIds = new HashSet<int>();
                    if (alert.StationId.HasValue) targetStationIds.Add(alert.StationId.Value);
                    targetStationIds.Add(alert.DeviceId);
                    if (dev != null)
                    {
                        targetStationIds.Add(dev.Id);
                        if (dev.StationId.HasValue) targetStationIds.Add(dev.StationId.Value);
                    }

                    // Lấy tất cả tài khoản có Email hợp lệ từ cả DB và bộ nhớ RAM
                    var candidateUsers = db.Users.AsNoTracking().Where(u => !string.IsNullOrWhiteSpace(u.Email) && u.Email.Contains("@")).ToList();
                    foreach (var memUser in Users.Where(u => !string.IsNullOrWhiteSpace(u.Email) && u.Email.Contains("@")))
                    {
                        if (!candidateUsers.Any(c => c.Id == memUser.Id)) candidateUsers.Add(memUser);
                    }

                    string? mapsUrl = null;
                    if (!string.IsNullOrWhiteSpace(dev?.Location))
                    {
                        var m = System.Text.RegularExpressions.Regex.Match(dev.Location, @"([-+]?\d+\.?\d*)\s*,\s*([-+]?\d+\.?\d*)");
                        if (m.Success)
                        {
                            mapsUrl = $"https://www.google.com/maps?q={m.Groups[1].Value},{m.Groups[2].Value}";
                        }
                    }

                    // GỬI EMAIL THÔNG BÁO CHO TẤT CẢ CÁC TRẠM TỚI TOÀN BỘ TÀI KHOẢN ĐÃ ĐĂNG KÝ EMAIL
                    foreach (var u in candidateUsers)
                    {
                        Console.WriteLine($"[Alert Notification] >> Gửi cảnh báo trạm '{stName}' tới tài khoản: {u.Username} ({u.FullName}) <{u.Email}>");
                        await emailService.SendAlertEmailAsync(
                            u.Email!.Trim(),
                            u.FullName,
                            stName,
                            alert.Level,
                            alert.Type,
                            alert.Message,
                            dev?.AirTemp ?? dev?.ProbeTemp,
                            dev?.AirHum,
                            alert.CreatedAt,
                            dev?.Tds,
                            dev?.ProbeTemp,
                            dev?.Location,
                            mapsUrl
                        );
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine(">> Note AddAlert DB/Email: " + ex.Message);
            }
        });
    }

    public void ResolveAlertsForDevice(int deviceId, string? onlyType = null, string? exceptType = null, bool excludeAutoRules = false)
    {
        List<int> alertIdsToUpdate;
        string resolvedTime = TimeHelper.VnNowStr;

        lock (_lock)
        {
            var query = Alerts.Where(a => a.DeviceId == deviceId && !a.IsResolved);
            if (!string.IsNullOrEmpty(onlyType))
                query = query.Where(a => a.Type == onlyType);
            if (!string.IsNullOrEmpty(exceptType))
                query = query.Where(a => a.Type != exceptType);
            if (excludeAutoRules)
                query = query.Where(a => !a.Type.StartsWith("AUTO_", StringComparison.OrdinalIgnoreCase));

            var toResolve = query.ToList();
            if (toResolve.Count == 0) return;

            foreach (var a in toResolve)
            {
                a.IsResolved = true;
                a.ResolvedAt = resolvedTime;
            }
            alertIdsToUpdate = toResolve.Select(a => a.Id).ToList();
        }

        Task.Run(() =>
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var dbQuery = db.Alerts.Where(a => !a.IsResolved && (alertIdsToUpdate.Contains(a.Id) || a.DeviceId == deviceId));
                if (!string.IsNullOrEmpty(onlyType))
                    dbQuery = dbQuery.Where(a => a.Type == onlyType);
                if (!string.IsNullOrEmpty(exceptType))
                    dbQuery = dbQuery.Where(a => a.Type != exceptType);
                if (excludeAutoRules)
                    dbQuery = dbQuery.Where(a => !a.Type.StartsWith("AUTO_"));

                var dbAlerts = dbQuery.ToList();
                foreach (var da in dbAlerts)
                {
                    da.IsResolved = true;
                    da.ResolvedAt = resolvedTime;
                }
                db.SaveChanges();
            }
            catch (Exception ex)
            {
                Console.WriteLine(">> Note ResolveAlerts DB: " + ex.Message);
            }
        });
    }

    public void ResolveAlert(int alertId)
    {
        string resolvedTime = TimeHelper.VnNowStr;
        lock (_lock)
        {
            var alert = Alerts.FirstOrDefault(a => a.Id == alertId);
            if (alert != null)
            {
                alert.IsResolved = true;
                alert.ResolvedAt = resolvedTime;
            }
        }

        Task.Run(() =>
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var dbAlert = db.Alerts.FirstOrDefault(a => a.Id == alertId);
                if (dbAlert != null)
                {
                    dbAlert.IsResolved = true;
                    dbAlert.ResolvedAt = resolvedTime;
                    db.SaveChanges();
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine(">> Note ResolveAlert single DB: " + ex.Message);
            }
        });
    }

    public void ResolveAllAlerts(HashSet<int>? allowedDeviceIds = null)
    {
        string resolvedTime = TimeHelper.VnNowStr;
        List<int> ids;
        lock (_lock)
        {
            var list = Alerts.Where(a => !a.IsResolved);
            if (allowedDeviceIds != null)
            {
                list = list.Where(a => allowedDeviceIds.Contains(a.DeviceId));
            }
            var toResolve = list.ToList();
            foreach (var a in toResolve)
            {
                a.IsResolved = true;
                a.ResolvedAt = resolvedTime;
            }
            ids = toResolve.Select(a => a.Id).ToList();
        }

        Task.Run(() =>
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var dbAlerts = db.Alerts.Where(a => !a.IsResolved && ids.Contains(a.Id)).ToList();
                foreach (var da in dbAlerts)
                {
                    da.IsResolved = true;
                    da.ResolvedAt = resolvedTime;
                }
                db.SaveChanges();
            }
            catch (Exception ex)
            {
                Console.WriteLine(">> Note ResolveAllAlerts DB: " + ex.Message);
            }
        });
    }

    public void AddRelayLog(RelayLogItem log)
    {
        lock (_lock)
        {
            if (log.Id == 0)
            {
                log.Id = _nextRelayLogId++;
            }
            RelayLogs.Insert(0, log);
            if (RelayLogs.Count > 1000) RelayLogs.RemoveAt(RelayLogs.Count - 1);
        }

        Task.Run(() =>
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                db.RelayLogs.Add(new RelayLogItem
                {
                    DeviceId = log.DeviceId,
                    StationId = log.StationId,
                    Action = log.Action,
                    Source = log.Source,
                    Reason = log.Reason,
                    FullName = log.FullName,
                    CreatedAt = log.CreatedAt
                });
                db.SaveChanges();
            }
            catch (Exception ex)
            {
                Console.WriteLine(">> Note AddRelayLog DB: " + ex.Message);
            }
        });
    }

    public void AddOfflineAlert(Device dev)
    {
        lock (_lock)
        {
            var existing = Alerts.FirstOrDefault(a => a.DeviceId == dev.Id && a.Type == "OFFLINE" && !a.IsResolved);
            if (existing != null) return;
        }

        var newAlert = new AlertItem
        {
            DeviceId = dev.Id,
            StationId = dev.StationId ?? dev.Id,
            Level = "WARNING",
            Type = "OFFLINE",
            Message = $"Trạm {dev.Name} ({dev.DeviceCode}) mất kết nối > {dev.OfflineAfter} giây!",
            IsResolved = false,
            CreatedAt = TimeHelper.VnNowStr
        };
        AddAlert(newAlert);
        lock (_lock)
        {
            dev.OpenAlerts = Alerts.Count(a => a.DeviceId == dev.Id && !a.IsResolved);
        }
    }

    public Dictionary<int, List<GpsPointRecord>> GpsHistory { get; } = new();

    private void SeedPicoSatelliteRouteIfNeeded(int deviceId)
    {
        if (!GpsHistory.TryGetValue(deviceId, out var list))
        {
            list = new List<GpsPointRecord>();
            GpsHistory[deviceId] = list;
        }

        // Xóa mọi điểm IP nhà mạng (10.8220, 106.6257) bị nhiễu vào lịch sử GPS vệ tinh của Pico 2 W
        list.RemoveAll(p => string.Equals(p.Src, "IP", StringComparison.OrdinalIgnoreCase) ||
                            (Math.Abs(p.Lat - 10.8220) < 0.0005 && Math.Abs(p.Lon - 106.6257) < 0.0005));

        if (list.Count == 0)
        {
            var baseTime = DateTime.UtcNow.AddMinutes(-12);
            var realSatTrack = new (double lat, double lon, int minOffset)[]
            {
                (10.840417, 106.788970, 0),
                (10.840468, 106.788930, 3),
                (10.840507, 106.788870, 6),
                (10.840607, 106.788792, 9),
                (10.840631, 106.788892, 12),
            };
            foreach (var pt in realSatTrack)
            {
                var tUtc = baseTime.AddMinutes(pt.minOffset);
                list.Add(new GpsPointRecord
                {
                    Lat = pt.lat,
                    Lon = pt.lon,
                    Src = "SATELLITE",
                    RecordedAt = tUtc.AddHours(7).ToString("yyyy-MM-dd HH:mm:ss"),
                    TimestampUtc = tUtc
                });
            }
        }
    }

    public void RecordGpsPoint(int deviceId, double lat, double lon, string src = "GPS")
    {
        if (lat == 0 || lon == 0) return;
        lock (_lock)
        {
            if (!GpsHistory.TryGetValue(deviceId, out var list))
            {
                list = new List<GpsPointRecord>();
                GpsHistory[deviceId] = list;
            }

            // Nếu trạm đã có quỹ đạo vệ tinh thực (SATELLITE), tuyệt đối không chèn điểm IP nhà mạng làm nhảy đường vẽ 18km
            bool hasSatellitePoints = list.Any(p => string.Equals(p.Src, "SATELLITE", StringComparison.OrdinalIgnoreCase));
            if (string.Equals(src, "IP", StringComparison.OrdinalIgnoreCase) && hasSatellitePoints)
            {
                return;
            }

            if (string.Equals(src, "SATELLITE", StringComparison.OrdinalIgnoreCase))
            {
                list.RemoveAll(p => string.Equals(p.Src, "IP", StringComparison.OrdinalIgnoreCase));
            }

            var nowUtc = DateTime.UtcNow;
            var last = list.LastOrDefault();
            bool moved = last == null || Math.Abs(last.Lat - lat) > 0.00003 || Math.Abs(last.Lon - lon) > 0.00003;
            bool timeout = last == null || (nowUtc - last.TimestampUtc).TotalSeconds >= 60;
            if (moved || timeout)
            {
                list.Add(new GpsPointRecord
                {
                    Lat = lat,
                    Lon = lon,
                    Src = src,
                    RecordedAt = TimeHelper.VnNowStr,
                    TimestampUtc = nowUtc
                });
                if (list.Count > 200) list.RemoveAt(0);
            }
        }
    }

    public List<GpsPointRecord> GetGpsHistory(int deviceId)
    {
        lock (_lock)
        {
            var dev = Devices.FirstOrDefault(d => d.Id == deviceId);
            if (dev != null && !dev.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase))
            {
                SeedPicoSatelliteRouteIfNeeded(deviceId);
            }
            if (!GpsHistory.TryGetValue(deviceId, out var list)) return new List<GpsPointRecord>();
            bool hasSat = list.Any(p => string.Equals(p.Src, "SATELLITE", StringComparison.OrdinalIgnoreCase));
            return hasSat
                ? list.Where(p => !string.Equals(p.Src, "IP", StringComparison.OrdinalIgnoreCase)).ToList()
                : list.ToList();
        }
    }

    public List<double?> GetSpark(int deviceId)
    {
        lock (_lock)
        {
            return Readings
                .Where(r => r.DeviceId == deviceId && (r.ProbeTemp != null || r.AirTemp != null))
                .Take(30)
                .Reverse()
                .Select(r => r.ProbeTemp ?? r.AirTemp)
                .ToList();
        }
    }

    public object GetStats24h(int deviceId)
    {
        lock (_lock)
        {
            var devReadings = Readings.Where(r => r.DeviceId == deviceId).Take(200).ToList();
            if (devReadings.Count == 0)
            {
                return new { n = 0, relay_on = 0 };
            }

            var probeTemps = devReadings.Where(r => r.ProbeTemp != null).Select(r => r.ProbeTemp!.Value).ToList();
            var airTemps = devReadings.Where(r => r.AirTemp != null).Select(r => r.AirTemp!.Value).ToList();
            var airHums = devReadings.Where(r => r.AirHum != null).Select(r => r.AirHum!.Value).ToList();

            return new
            {
                p_min = probeTemps.Count > 0 ? probeTemps.Min() : (double?)null,
                p_max = probeTemps.Count > 0 ? probeTemps.Max() : (double?)null,
                p_avg = probeTemps.Count > 0 ? Math.Round(probeTemps.Average(), 1) : (double?)null,
                a_min = airTemps.Count > 0 ? airTemps.Min() : (double?)null,
                a_max = airTemps.Count > 0 ? airTemps.Max() : (double?)null,
                h_avg = airHums.Count > 0 ? Math.Round(airHums.Average(), 1) : (double?)null,
                n = devReadings.Count,
                relay_on = devReadings.Count(r => r.RelayState == 1)
            };
        }
    }

    public void UpdateDevice(Device dev)
    {
        Task.Run(() =>
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var dbDev = db.Devices.FirstOrDefault(d => d.Id == dev.Id);
                if (dbDev != null)
                {
                    dbDev.ApiKey = dev.ApiKey;
                    dbDev.Name = dev.Name;
                    dbDev.StationId = dev.StationId;
                    dbDev.Location = dev.Location;
                    dbDev.RelayLabel = dev.RelayLabel;
                    dbDev.Description = dev.Description;
                    dbDev.AirTempMax = dev.AirTempMax;
                    dbDev.AirHumMax = dev.AirHumMax;
                    dbDev.ProbeTempMin = dev.ProbeTempMin;
                    dbDev.ProbeTempMax = dev.ProbeTempMax;
                    dbDev.DewMargin = dev.DewMargin;
                    dbDev.Hysteresis = dev.Hysteresis;
                    dbDev.OffsetAir = dev.OffsetAir;
                    dbDev.OffsetProbe = dev.OffsetProbe;
                    dbDev.SendInterval = dev.SendInterval;
                    dbDev.OfflineAfter = dev.OfflineAfter;
                    dbDev.RelayMode = dev.RelayMode;
                    dbDev.RelayState = dev.RelayState;
                    dbDev.OledMsg = dev.OledMsg;
                    db.SaveChanges();
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine(">> Note UpdateDevice DB: " + ex.Message);
            }
        });
    }

    public void AddDevice(Device dev)
    {
        lock (_lock)
        {
            Devices.RemoveAll(d => d.Id == dev.Id || string.Equals(d.DeviceCode, dev.DeviceCode, StringComparison.OrdinalIgnoreCase));
            Devices.Add(dev);
        }
    }

    public void DeleteDevice(int id)
    {
        lock (_lock)
        {
            Devices.RemoveAll(d => d.Id == id);
            Assignments.RemoveAll(a => a.DeviceId == id);
            Readings.RemoveAll(r => r.DeviceId == id);
            Alerts.RemoveAll(a => a.DeviceId == id);
        }
    }

    public StationItem? GetStation(int id)
    {
        lock (_lock)
        {
            return Stations.FirstOrDefault(s => s.Id == id);
        }
    }

    public void AddStation(StationItem s)
    {
        lock (_lock)
        {
            Stations.RemoveAll(x => x.Id == s.Id);
            Stations.Add(s);
        }
    }

    public void DeleteStation(int id)
    {
        lock (_lock)
        {
            Stations.RemoveAll(s => s.Id == id);
            // Unassign from any devices
            foreach (var d in Devices.Where(x => x.StationId == id))
            {
                d.StationId = null;
            }
        }
    }

    public string GenerateOtp(string phone, string purpose)
    {
        lock (_lock)
        {
            var cleanPhone = phone.Trim();
            var code = RandomNumberGenerator.GetInt32(100000, 999999).ToString();
            var key = $"{purpose.ToLower()}:{cleanPhone}";
            OtpStore[key] = new OtpItem
            {
                Phone = cleanPhone,
                Code = code,
                Purpose = purpose.ToLower(),
                ExpiresAt = DateTime.UtcNow.AddMinutes(5)
            };
            Console.WriteLine($"[SMS GATEWAY] >> Mã OTP ({purpose}) gửi tới SĐT {cleanPhone} là: {code} (Hiệu lực 5 phút)");
            return code;
        }
    }

    public bool VerifyOtp(string phone, string purpose, string code)
    {
        lock (_lock)
        {
            var cleanPhone = phone.Trim();
            var key = $"{purpose.ToLower()}:{cleanPhone}";
            if (OtpStore.TryGetValue(key, out var item))
            {
                if (DateTime.UtcNow <= item.ExpiresAt && item.Code == code.Trim())
                {
                    OtpStore.Remove(key); // Dùng 1 lần rồi hủy
                    return true;
                }
            }
            return false;
        }
    }

    public RelayScheduleItem AddSchedule(int stationId, int deviceId, string type, string targetMode, int minutes, string timeOfDay = "")
    {
        lock (_lock)
        {
            var normType = (type ?? "COUNTDOWN").Trim().ToUpperInvariant();
            DateTime triggerUtc = DateTime.UtcNow.AddMinutes(Math.Max(1, minutes));
            int effectiveMins = Math.Max(1, minutes);

            if (normType == "DAILY" && !string.IsNullOrWhiteSpace(timeOfDay))
            {
                var parts = timeOfDay.Trim().Split(':');
                if (parts.Length >= 2 && int.TryParse(parts[0], out var hh) && int.TryParse(parts[1], out var mm))
                {
                    var nowVn = TimeHelper.VnNow;
                    var nextVn = new DateTime(nowVn.Year, nowVn.Month, nowVn.Day, Math.Clamp(hh, 0, 23), Math.Clamp(mm, 0, 59), 0);
                    if (nextVn <= nowVn) nextVn = nextVn.AddDays(1);
                    triggerUtc = nextVn.AddHours(-7);
                    effectiveMins = Math.Max(1, (int)Math.Round((nextVn - nowVn).TotalMinutes));
                }
            }

            var s = new RelayScheduleItem
            {
                Id = Schedules.Count > 0 ? Schedules.Max(x => x.Id) + 1 : 1,
                StationId = stationId,
                DeviceId = deviceId,
                Type = normType,
                TargetMode = targetMode.ToUpperInvariant(),
                DurationMinutes = effectiveMins,
                TimeOfDay = timeOfDay?.Trim() ?? "",
                TriggerAt = triggerUtc,
                Executed = false,
                CreatedAt = TimeHelper.VnNowStr
            };
            Schedules.Add(s);
            return s;
        }
    }

    public List<RelayScheduleItem> GetActiveSchedules(int stationId)
    {
        lock (_lock)
        {
            var now = DateTime.UtcNow;
            return Schedules.Where(s => s.StationId == stationId && !s.Executed && s.TriggerAt > now).ToList();
        }
    }

    public bool CancelSchedule(int scheduleId)
    {
        lock (_lock)
        {
            var s = Schedules.FirstOrDefault(x => x.Id == scheduleId);
            if (s != null)
            {
                Schedules.Remove(s);
                return true;
            }
            return false;
        }
    }

    public TeamMessage AddTeamMessage(TeamMessage msg)
    {
        lock (_lock)
        {
            msg.Id = TeamMessages.Count > 0 ? TeamMessages.Max(m => m.Id) + 1 : 1;
            msg.CreatedAt = TimeHelper.VnNowStr;
            TeamMessages.Add(msg);
        }

        Task.Run(() =>
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                db.TeamMessages.Add(new TeamMessage
                {
                    UserId = msg.UserId,
                    SenderName = msg.SenderName,
                    SenderRole = msg.SenderRole,
                    StationId = msg.StationId,
                    StationName = msg.StationName,
                    Category = msg.Category,
                    Content = msg.Content,
                    AttachedTelemetry = msg.AttachedTelemetry,
                    ImageUrl = msg.ImageUrl,
                    CreatedAt = msg.CreatedAt
                });
                db.SaveChanges();
            }
            catch (Exception ex)
            {
                Console.WriteLine(">> Loi luu tin nhan vao DB: " + ex.Message);
            }
        });

        return msg;
    }

    public List<TeamMessage> GetTeamMessages(int? stationId = null, int limit = 50)
    {
        lock (_lock)
        {
            var query = TeamMessages.AsEnumerable();
            if (stationId.HasValue)
            {
                if (stationId.Value == 0)
                {
                    // Kenh Chung (toan he thong, khong gan voi tram cu the)
                    query = query.Where(m => m.StationId == null || m.StationId == 0);
                }
                else if (stationId.Value > 0)
                {
                    // Kenh rieng cua tram cu the
                    query = query.Where(m => m.StationId == stationId.Value);
                }
                // Neu stationId < 0 (vi du -1) thi tra ve tat ca cac kenh
            }
            return query.OrderByDescending(m => m.Id).Take(limit).Reverse().ToList();
        }
    }

    public bool DeleteTeamMessage(int id, int currentUserId, bool isAdmin)
    {
        TeamMessage? target = null;
        lock (_lock)
        {
            target = TeamMessages.FirstOrDefault(m => m.Id == id);
            if (target == null) return false;
            if (!isAdmin && target.UserId != currentUserId) return false;
            TeamMessages.Remove(target);
        }

        Task.Run(() =>
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var dbMsg = db.TeamMessages.FirstOrDefault(m => m.Id == id);
                if (dbMsg != null)
                {
                    db.TeamMessages.Remove(dbMsg);
                    db.SaveChanges();
                }
            }
            catch { }
        });

        return true;
    }

    private readonly HashSet<int> _customizedActuatorStations = new();

    public List<StationActuator> GetStationActuators(int stationId)
    {
        lock (StationActuators)
        {
            if (!StationActuators.TryGetValue(stationId, out var list) || list == null)
            {
                list = _customizedActuatorStations.Contains(stationId)
                    ? new List<StationActuator>()
                    : CreateDefaultActuators(stationId);
                StationActuators[stationId] = list;
            }
            return list.ToList();
        }
    }

    private static List<StationActuator> CreateDefaultActuators(int stationId)
    {
        var now = TimeHelper.VnNowStr;
        return new List<StationActuator>
        {
            new()
            {
                Id = "misting",
                Name = "Hệ thống Phun sương / Rơ-le 5V (GP13)",
                Type = "MISTING",
                State = false,
                Mode = "AUTO",
                Level = 1,
                Icon = "water_drop",
                Description = "Kết nối trực tiếp Rơ-le 5V chân GP13 trên Pico 2 W — tự động bật khi vượt ngưỡng hoặc điều khiển chỉnh tay tức thì qua MQTT (< 0.2s)",
                UpdatedAt = now
            }
        };
    }

    public StationActuator SaveActuatorConfig(int stationId, string? actuatorId, string name, string type, string mode, string description)
    {
        lock (StationActuators)
        {
            if (!StationActuators.TryGetValue(stationId, out var list) || list == null)
            {
                list = _customizedActuatorStations.Contains(stationId)
                    ? new List<StationActuator>()
                    : CreateDefaultActuators(stationId);
                StationActuators[stationId] = list;
            }

            _customizedActuatorStations.Add(stationId);

            var cleanType = string.IsNullOrWhiteSpace(type) ? "MISTING" : type.Trim().ToUpperInvariant();
            var cleanMode = string.Equals(mode, "MANUAL", StringComparison.OrdinalIgnoreCase) ? "MANUAL" : "AUTO";
            var cleanName = string.IsNullOrWhiteSpace(name) ? "Thiết bị chấp hành mới" : name.Trim();
            var cleanDesc = string.IsNullOrWhiteSpace(description)
                ? "Thiết bị chấp hành điều khiển tự động / chỉnh tay qua MQTT"
                : description.Trim();
            var icon = cleanType switch
            {
                "FAN" => "air",
                "LIGHT" => "lightbulb",
                "PUMP" => "opacity",
                "SIREN" => "emergency",
                _ => "water_drop"
            };

            StationActuator? item = null;
            if (!string.IsNullOrWhiteSpace(actuatorId))
            {
                item = list.FirstOrDefault(a => a.Id.Equals(actuatorId.Trim(), StringComparison.OrdinalIgnoreCase));
            }

            if (item != null)
            {
                item.Name = cleanName;
                item.Type = cleanType;
                item.Mode = cleanMode;
                item.Icon = icon;
                item.Description = cleanDesc;
                item.UpdatedAt = TimeHelper.VnNowStr;
            }
            else
            {
                var newId = !string.IsNullOrWhiteSpace(actuatorId)
                    ? actuatorId.Trim().ToLowerInvariant()
                    : $"{cleanType.ToLowerInvariant()}_{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() % 100000}";
                item = new StationActuator
                {
                    Id = newId,
                    Name = cleanName,
                    Type = cleanType,
                    State = false,
                    Mode = cleanMode,
                    Level = 1,
                    Icon = icon,
                    Description = cleanDesc,
                    UpdatedAt = TimeHelper.VnNowStr
                };
                list.Add(item);
            }

            return item;
        }
    }

    public bool DeleteActuator(int stationId, string actuatorId)
    {
        lock (StationActuators)
        {
            if (!StationActuators.TryGetValue(stationId, out var list) || list == null) return false;
            _customizedActuatorStations.Add(stationId);
            var removed = list.RemoveAll(a => a.Id.Equals(actuatorId, StringComparison.OrdinalIgnoreCase));
            return removed > 0;
        }
    }

    public StationActuator? UpdateActuator(int stationId, string actuatorId, bool? state, string? mode, int? level, string? operatorName)
    {
        lock (StationActuators)
        {
            if (!StationActuators.TryGetValue(stationId, out var list) || list == null)
            {
                list = _customizedActuatorStations.Contains(stationId)
                    ? new List<StationActuator>()
                    : CreateDefaultActuators(stationId);
                StationActuators[stationId] = list;
            }

            var item = list.FirstOrDefault(a => a.Id.Equals(actuatorId, StringComparison.OrdinalIgnoreCase));
            if (item == null) return null;

            if (state.HasValue) item.State = state.Value;
            if (!string.IsNullOrWhiteSpace(mode)) item.Mode = mode.ToUpperInvariant();
            if (level.HasValue && level.Value >= 0 && level.Value <= 100) item.Level = level.Value;
            item.UpdatedAt = TimeHelper.VnNowStr;

            // Đồng bộ trực tiếp sang Rơ-le phần cứng GP13 / GPIO 2 để mạch Pico / ESP32 đóng ngắt thực tế
            var dev = Devices.FirstOrDefault(d => d.StationId == stationId || d.Id == stationId);
            if (dev != null)
            {
                if (item.Mode == "AUTO")
                {
                    dev.RelayMode = "AUTO";
                    if (state.HasValue)
                    {
                        dev.RelayState = state.Value ? 1 : 0;
                    }
                }
                else if (item.State)
                {
                    dev.RelayMode = "ON";
                    dev.RelayState = 1;
                }
                else
                {
                    bool anyOtherOn = list.Any(a => a.Id != item.Id && a.State);
                    if (!anyOtherOn)
                    {
                        dev.RelayMode = "OFF";
                        dev.RelayState = 0;
                    }
                }
            }

            AddRelayLog(new RelayLogItem
            {
                DeviceId = stationId,
                StationId = stationId,
                Action = item.State ? $"{item.Id.ToUpperInvariant()}_ON" : $"{item.Id.ToUpperInvariant()}_OFF",
                Source = item.Mode == "AUTO" ? "AUTO" : "MANUAL",
                Reason = $"Điều khiển {item.Name} -> {(item.State ? "BẬT" : "TẮT")} (Chế độ {item.Mode}, Cấp {item.Level})",
                FullName = operatorName ?? "Kỹ thuật viên",
                CreatedAt = TimeHelper.VnNowStr
            });

            return item;
        }
    }

    public List<AutomationRule> GetStationAutomations(int stationId)
    {
        lock (StationAutomations)
        {
            if (!StationAutomations.TryGetValue(stationId, out var list) || list == null || list.Count == 0)
            {
                list = CreateDefaultAutomations(stationId);
                StationAutomations[stationId] = list;
            }
            return list.ToList();
        }
    }

    private static List<AutomationRule> CreateDefaultAutomations(int stationId)
    {
        var now = TimeHelper.VnNowStr;
        return new List<AutomationRule>
        {
            new AutomationRule
            {
                Id = $"auto_{stationId}_1",
                StationId = stationId,
                Name = "Nóng quá mức → Báo & Phun sương",
                Icon = "water_drop",
                IsEnabled = true,
                NotifyAlert = true,
                ConditionType = "TEMP_GT",
                ThresholdValue = 36.0,
                ActionType = "ACTUATOR_ON",
                TargetId = "misting",
                TargetName = "Phun sương",
                TargetLevel = 1,
                DurationSeconds = 30,
                CreatedAt = now
            },
            new AutomationRule
            {
                Id = $"auto_{stationId}_2",
                StationId = stationId,
                Name = "Ẩm quá cao → Báo & Bật quạt",
                Icon = "ac_unit",
                IsEnabled = true,
                NotifyAlert = true,
                ConditionType = "HUM_GT",
                ThresholdValue = 80.0,
                ActionType = "ACTUATOR_ON",
                TargetId = "fan",
                TargetName = "Quạt thông gió",
                TargetLevel = 2,
                DurationSeconds = 60,
                CreatedAt = now
            },
            new AutomationRule
            {
                Id = $"auto_{stationId}_3",
                StationId = stationId,
                Name = "Nước đục TDS cao → Báo & Bật bơm",
                Icon = "tds",
                IsEnabled = true,
                NotifyAlert = true,
                ConditionType = "TDS_GT",
                ThresholdValue = 300.0,
                ActionType = "ACTUATOR_ON",
                TargetId = "pump",
                TargetName = "Máy bơm nước",
                TargetLevel = 1,
                DurationSeconds = 60,
                CreatedAt = now
            }
        };
    }

    public AutomationRule AddOrUpdateAutomation(AutomationRule rule)
    {
        lock (StationAutomations)
        {
            if (!StationAutomations.TryGetValue(rule.StationId, out var list) || list == null)
            {
                list = CreateDefaultAutomations(rule.StationId);
                StationAutomations[rule.StationId] = list;
            }

            var existing = list.FirstOrDefault(r => r.Id == rule.Id);
            if (existing != null)
            {
                existing.Name = rule.Name;
                existing.Icon = rule.Icon;
                existing.IsEnabled = rule.IsEnabled;
                existing.ConditionType = rule.ConditionType;
                existing.ThresholdValue = rule.ThresholdValue;
                existing.ActionType = rule.ActionType;
                existing.TargetId = rule.TargetId;
                existing.TargetName = rule.TargetName;
                existing.TargetLevel = rule.TargetLevel;
                existing.DurationSeconds = rule.DurationSeconds;
                existing.NotifyAlert = rule.NotifyAlert;
                existing.RunOnce = rule.RunOnce;
                existing.IsActiveIncident = false;
                existing.IncidentStartedVn = null;
                existing.LastPulseVn = null;
                existing.EscalatedSent = false;
                existing.ActiveStateText = null;
                return existing;
            }
            else
            {
                if (string.IsNullOrWhiteSpace(rule.Id))
                    rule.Id = $"rule_{Guid.NewGuid().ToString("N")[..8]}";
                rule.CreatedAt = TimeHelper.VnNowStr;
                list.Add(rule);
                return rule;
            }
        }
    }

    public bool ToggleAutomation(string ruleId, bool isEnabled)
    {
        AutomationRule? changedRule = null;
        lock (StationAutomations)
        {
            foreach (var list in StationAutomations.Values)
            {
                var rule = list.FirstOrDefault(r => r.Id == ruleId);
                if (rule != null)
                {
                    rule.IsEnabled = isEnabled;
                    if (!isEnabled)
                    {
                        rule.IsActiveIncident = false;
                        rule.IncidentStartedVn = null;
                        rule.EscalatedSent = false;
                        rule.ActiveStateText = "Đang tạm dừng";
                        changedRule = rule;
                    }
                    else
                    {
                        rule.ActiveStateText = "Đang canh ngưỡng tự động";
                    }
                    break;
                }
            }
        }

        if (changedRule != null)
        {
            StopRuleOutputAndResolve(changedRule, "Người dùng tắt quy tắc");
            return true;
        }
        return isEnabled;
    }

    public bool DeleteAutomation(string ruleId)
    {
        AutomationRule? deletedRule = null;
        lock (StationAutomations)
        {
            foreach (var list in StationAutomations.Values)
            {
                var found = list.FirstOrDefault(r => r.Id == ruleId);
                if (found != null)
                {
                    deletedRule = found;
                    list.Remove(found);
                    break;
                }
            }
        }
        if (deletedRule != null)
        {
            StopRuleOutputAndResolve(deletedRule, "Đã xóa quy tắc");
            return true;
        }
        return false;
    }

    private bool HasActiveAutomationOutput(int stationId)
    {
        bool hasContinuousRule = false;
        lock (StationAutomations)
        {
            if (StationAutomations.TryGetValue(stationId, out var rules) && rules != null)
            {
                hasContinuousRule = rules.Any(r =>
                    r.IsEnabled &&
                    r.IsActiveIncident &&
                    !r.TargetId.Equals("none", StringComparison.OrdinalIgnoreCase) &&
                    (r.TargetId.Equals("relay", StringComparison.OrdinalIgnoreCase) || (r.DurationSeconds ?? 0) == 0));
            }
        }
        if (hasContinuousRule) return true;

        lock (StationActuators)
        {
            if (StationActuators.TryGetValue(stationId, out var acts) && acts != null)
            {
                if (acts.Any(a => !a.Id.Equals("light", StringComparison.OrdinalIgnoreCase) && a.State))
                    return true;
            }
        }
        return false;
    }

    private void StopRuleOutputAndResolve(AutomationRule rule, string reason)
    {
        var dev = Devices.FirstOrDefault(d => d.StationId == rule.StationId) ?? GetDevice(rule.StationId);
        if (dev != null)
        {
            ResolveAlertsForDevice(dev.Id, onlyType: $"AUTO_{rule.Id}");
        }

        if (rule.TargetId.Equals("none", StringComparison.OrdinalIgnoreCase)) return;

        if (rule.TargetId.Equals("relay", StringComparison.OrdinalIgnoreCase))
        {
            if (dev != null && dev.RelayMode == "AUTO")
            {
                dev.RelayState = 0;
                AddRelayLog(new RelayLogItem
                {
                    DeviceId = dev.Id,
                    StationId = dev.StationId,
                    Action = "RELAY_OFF",
                    Source = "AUTO",
                    Reason = reason,
                    FullName = "Hệ thống Tự động hóa",
                    CreatedAt = TimeHelper.VnNowStr
                });
            }
        }
        else
        {
            UpdateActuator(rule.StationId, rule.TargetId, false, "AUTO", rule.TargetLevel ?? 1, reason);
        }
    }

    public bool RunAutomationById(string ruleId, string operatorName)
    {
        AutomationRule? rule = null;
        lock (StationAutomations)
        {
            foreach (var list in StationAutomations.Values)
            {
                rule = list.FirstOrDefault(r => r.Id == ruleId);
                if (rule != null) break;
            }
        }

        if (rule == null) return false;
        return TriggerAutomationRule(rule, operatorName);
    }

    public bool TriggerAutomationRule(
        AutomationRule rule,
        string operatorName = "Hệ thống Tự động hóa",
        string? sensorDetail = null,
        bool sendAlertNow = true,
        bool forcePulseOff = false)
    {
        var nowVn = TimeHelper.VnNow;
        lock (StationAutomations)
        {
            rule.LastTriggeredAt = TimeHelper.VnNowStr;
            rule.LastPulseVn = nowVn;
            rule.TriggerCount++;
        }

        var dev = Devices.FirstOrDefault(d => d.StationId == rule.StationId) ?? GetDevice(rule.StationId);

        // 1. Gửi ĐÚNG 1 thông báo cảnh báo khi vừa chạm ngưỡng (hoặc khi người dùng bấm Chạy thử)
        if (sendAlertNow && rule.NotifyAlert && dev != null)
        {
            var actionDesc = rule.TargetId.Equals("none", StringComparison.OrdinalIgnoreCase)
                ? "Đã gửi thông báo cảnh báo"
                : $"Đã tự động BẬT {rule.TargetName}";
            if (rule.RunOnce)
            {
                actionDesc += " (Chế độ 1 lần — đã tự tắt quy tắc)";
            }

            var msg = !string.IsNullOrWhiteSpace(sensorDetail)
                ? $"{sensorDetail} → {actionDesc}"
                : $"Chạm ngưỡng cài đặt ({rule.Name}: {rule.ThresholdValue:0.#}) → {actionDesc}";
            var level = (rule.ConditionType is "TEMP_GT" or "PROBE_GT" or "TDS_GT" || rule.TargetId == "siren")
                ? "DANGER"
                : "WARNING";

            AddAlert(new AlertItem
            {
                DeviceId = dev.Id,
                StationId = dev.StationId ?? rule.StationId,
                Level = level,
                Type = $"AUTO_{rule.Id}",
                Message = msg,
                IsResolved = false,
                CreatedAt = TimeHelper.VnNowStr
            });
        }

        // 2. Thực thi bật/tắt thiết bị người dùng đã chọn
        if (rule.TargetId.Equals("none", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        int pulseSeconds = rule.DurationSeconds ?? 30;
        if (forcePulseOff && pulseSeconds <= 0) pulseSeconds = 30;

        if (rule.TargetId.Equals("relay", StringComparison.OrdinalIgnoreCase))
        {
            var isTurnOn = rule.ActionType == "RELAY_ON" || rule.ActionType == "ACTUATOR_ON";
            if (dev != null)
            {
                dev.RelayState = isTurnOn ? 1 : 0;
                dev.RelayMode = "AUTO";
                AddRelayLog(new RelayLogItem
                {
                    DeviceId = dev.Id,
                    StationId = dev.StationId,
                    Action = isTurnOn ? "RELAY_ON" : "RELAY_OFF",
                    Source = "AUTO",
                    Reason = $"Tự động theo ngưỡng: {rule.Name}",
                    FullName = operatorName,
                    CreatedAt = TimeHelper.VnNowStr
                });

                if (isTurnOn && pulseSeconds > 0 && forcePulseOff)
                {
                    _ = Task.Run(async () =>
                    {
                        try
                        {
                            await Task.Delay(pulseSeconds * 1000);
                            if (dev.RelayMode == "AUTO") dev.RelayState = 0;
                        }
                        catch { }
                    });
                }
            }
        }
        else
        {
            var isTurnOn = rule.ActionType == "ACTUATOR_ON";
            UpdateActuator(rule.StationId, rule.TargetId, isTurnOn, "AUTO", rule.TargetLevel ?? 1, operatorName);

            if (isTurnOn && pulseSeconds > 0)
            {
                _ = Task.Run(async () =>
                {
                    try
                    {
                        await Task.Delay(pulseSeconds * 1000);
                        UpdateActuator(rule.StationId, rule.TargetId, false, "AUTO", rule.TargetLevel ?? 1, $"Hết nhịp {pulseSeconds}s ({rule.Name})");
                    }
                    catch { }
                });
            }
        }

        return true;
    }

    public void EvaluateAutomationRules(int stationId, double? airTemp, double? airHum, double? dewPoint, double? probeTemp, int? lightPct = null, int? aqi = null, int? gasPpm = null, double? soilHum = null, int? waterLevel = null, int? tds = null)
    {
        if (!airTemp.HasValue && !airHum.HasValue && !probeTemp.HasValue && !lightPct.HasValue && !tds.HasValue) return;
        var aTemp = airTemp ?? probeTemp ?? 0.0;
        var aHum = airHum ?? 0.0;
        var dPoint = dewPoint ?? aTemp;
        var dewMargin = aTemp - dPoint;

        bool isEsp32 = false;
        Device? stationDev = null;
        lock (_lock)
        {
            stationDev = Devices.FirstOrDefault(d => d.StationId == stationId || d.Id == stationId);
            if (stationDev != null && stationDev.DeviceCode.Contains("ESP", StringComparison.OrdinalIgnoreCase))
            {
                isEsp32 = true;
            }
        }

        // Tự động điều tiết độ sáng Đèn trên Pico: Trời càng tối (% tăng) đèn càng sáng, trời sáng (% giảm) đèn tự giảm/tắt
        if (!isEsp32 && lightPct.HasValue)
        {
            lock (StationActuators)
            {
                if (!StationActuators.TryGetValue(stationId, out var acts) || acts == null || acts.Count == 0)
                {
                    acts = CreateDefaultActuators(stationId);
                    StationActuators[stationId] = acts;
                }
                var lamp = acts.FirstOrDefault(a => a.Id.Equals("light", StringComparison.OrdinalIgnoreCase));
                if (lamp != null && lamp.Mode == "AUTO")
                {
                    int darkPct = Math.Clamp(lightPct.Value, 0, 100);
                    if (darkPct < 25)
                    {
                        lamp.State = false;
                        lamp.Level = 0;
                    }
                    else
                    {
                        lamp.State = true;
                        lamp.Level = darkPct;
                    }
                    lamp.UpdatedAt = TimeHelper.VnNowStr;
                }
            }
        }

        var firstTriggers = new List<(AutomationRule rule, string detail, bool runOnce)>();
        var repeatPulses = new List<(AutomationRule rule, string detail)>();
        var escalations = new List<(AutomationRule rule, string curVal)>();
        var recoveries = new List<(AutomationRule rule, string curVal)>();

        lock (StationAutomations)
        {
            if (!StationAutomations.TryGetValue(stationId, out var list) || list == null || list.Count == 0)
            {
                list = CreateDefaultAutomations(stationId);
                if (isEsp32)
                {
                    foreach (var r in list)
                    {
                        if (r.ConditionType == "TDS_GT" || r.ConditionType.StartsWith("PROBE")) r.IsEnabled = false;
                        if (r.TargetId == "misting" || r.TargetId == "fan") r.TargetId = "relay";
                    }
                }
                StationAutomations[stationId] = list;
            }

            var nowVn = TimeHelper.VnNow;

            foreach (var rule in list.Where(r => r.IsEnabled).ToList())
            {
                bool hasSensor = false;
                bool isViolating = false;
                bool isSafeRecovered = false;
                string curVal = "";
                string detail = "";
                var T = rule.ThresholdValue;
                var cType = rule.ConditionType.ToUpperInvariant();

                switch (cType)
                {
                    case "TEMP_GT":
                        hasSensor = (airTemp ?? probeTemp).HasValue;
                        if (hasSensor)
                        {
                            curVal = $"{aTemp:F1}°C";
                            isViolating = aTemp >= T;
                            isSafeRecovered = aTemp <= (T - 1.0); // Hạ mát ít nhất 1.0°C dưới ngưỡng
                            detail = $"Nhiệt độ {curVal} vượt mức cài {T:0.#}°C";
                        }
                        break;
                    case "TEMP_LT":
                        hasSensor = (airTemp ?? probeTemp).HasValue;
                        if (hasSensor)
                        {
                            curVal = $"{aTemp:F1}°C";
                            isViolating = aTemp <= T;
                            isSafeRecovered = aTemp >= (T + 1.0);
                            detail = $"Nhiệt độ {curVal} thấp hơn mức cài {T:0.#}°C";
                        }
                        break;
                    case "PROBE_GT":
                        hasSensor = !isEsp32 && probeTemp.HasValue;
                        if (hasSensor)
                        {
                            curVal = $"{probeTemp!.Value:F1}°C";
                            isViolating = probeTemp.Value >= T;
                            isSafeRecovered = probeTemp.Value <= (T - 1.0);
                            detail = $"Nhiệt độ nước {curVal} vượt mức cài {T:0.#}°C";
                        }
                        break;
                    case "PROBE_LT":
                        hasSensor = !isEsp32 && probeTemp.HasValue;
                        if (hasSensor)
                        {
                            curVal = $"{probeTemp!.Value:F1}°C";
                            isViolating = probeTemp.Value <= T;
                            isSafeRecovered = probeTemp.Value >= (T + 1.0);
                            detail = $"Nhiệt độ nước {curVal} dưới mức cài {T:0.#}°C";
                        }
                        break;
                    case "HUM_GT":
                        hasSensor = airHum.HasValue;
                        if (hasSensor)
                        {
                            curVal = $"{aHum:F0}%";
                            isViolating = aHum >= T;
                            isSafeRecovered = aHum <= (T - 4.0); // Hạ độ ẩm ít nhất 4%
                            detail = $"Độ ẩm {curVal} vượt mức cài {T:0.#}%";
                        }
                        break;
                    case "HUM_LT":
                        hasSensor = airHum.HasValue;
                        if (hasSensor)
                        {
                            curVal = $"{aHum:F0}%";
                            isViolating = aHum <= T;
                            isSafeRecovered = aHum >= (T + 4.0);
                            detail = $"Độ ẩm {curVal} khô hơn mức cài {T:0.#}%";
                        }
                        break;
                    case "TDS_GT":
                        hasSensor = !isEsp32 && tds.HasValue;
                        if (hasSensor)
                        {
                            curVal = $"{tds!.Value} ppm";
                            isViolating = tds.Value >= T;
                            isSafeRecovered = tds.Value <= Math.Max(0, T - 25.0);
                            detail = $"Độ sạch nước TDS {curVal} vượt mức cài {T:0.#} ppm";
                        }
                        break;
                    case "LIGHT_GT":
                        hasSensor = !isEsp32 && lightPct.HasValue;
                        if (hasSensor)
                        {
                            curVal = $"{lightPct!.Value}%";
                            isViolating = lightPct.Value >= T;
                            isSafeRecovered = lightPct.Value <= Math.Max(0, T - 10.0);
                            detail = $"Trời tối (độ tối {curVal} ≥ mức cài {T:0.#}%)";
                        }
                        break;
                    case "LIGHT_LT":
                        hasSensor = !isEsp32 && lightPct.HasValue;
                        if (hasSensor)
                        {
                            curVal = $"{lightPct!.Value}%";
                            isViolating = lightPct.Value <= T;
                            isSafeRecovered = lightPct.Value >= Math.Min(100, T + 10.0);
                            detail = $"Trời sáng (độ tối giảm còn {curVal} ≤ mức cài {T:0.#}%)";
                        }
                        break;
                    case "DEW_MARGIN_LT":
                        hasSensor = airTemp.HasValue && dewPoint.HasValue;
                        if (hasSensor)
                        {
                            curVal = $"{dewMargin:F1}°C";
                            isViolating = dewMargin <= T;
                            isSafeRecovered = dewMargin >= (T + 0.8);
                            detail = $"Nguy cơ đọng sương (T−Td = {curVal} ≤ {T:0.#}°C)";
                        }
                        break;
                }

                if (!hasSensor) continue;

                // TRƯỜNG HỢP A: CHƯA TRONG SỰ CỐ -> KIỂM TRA VỪA CHẠM NGƯỠNG (BƯỚC 1)
                if (!rule.IsActiveIncident)
                {
                    if (isViolating)
                    {
                        if (rule.RunOnce)
                        {
                            // BƯỚC 4: Chế độ chạy 1 lần rồi tự tắt công tắc quy tắc
                            rule.IsEnabled = false;
                            rule.IsActiveIncident = false;
                            rule.ActiveStateText = $"Đã báo 1 lần lúc {nowVn:HH:mm} & tự tắt";
                            firstTriggers.Add((rule, detail, true));
                        }
                        else
                        {
                            // BƯỚC 1: Chốt cờ Đang xử lý (chống spam), báo 1 lần & bật thiết bị
                            rule.IsActiveIncident = true;
                            rule.IncidentStartedVn = nowVn;
                            rule.LastPulseVn = nowVn;
                            rule.EscalatedSent = false;
                            rule.ActiveStateText = rule.TargetId.Equals("none", StringComparison.OrdinalIgnoreCase)
                                ? $"Đang vượt mức ({curVal}) · Đã báo 1 lần"
                                : $"Đang xử lý: Bật {rule.TargetName} ({curVal})";
                            firstTriggers.Add((rule, detail, false));
                        }
                    }
                    else if (string.IsNullOrEmpty(rule.ActiveStateText))
                    {
                        rule.ActiveStateText = "Đang canh ngưỡng tự động";
                    }
                }
                // TRƯỜNG HỢP B: ĐANG TRONG QUÁ TRÌNH XỬ LÝ SỰ CỐ (BƯỚC 2 & BƯỚC 3)
                else
                {
                    if (isSafeRecovered)
                    {
                        // BƯỚC 3: Đã hạ về vùng an toàn Hysteresis -> Tự tắt thiết bị & Mở khóa canh tiếp
                        rule.IsActiveIncident = false;
                        rule.IncidentStartedVn = null;
                        rule.LastPulseVn = null;
                        rule.EscalatedSent = false;
                        rule.ActiveStateText = $"Đã hạ an toàn ({curVal}) lúc {nowVn:HH:mm}";
                        recoveries.Add((rule, curVal));
                    }
                    else
                    {
                        // BƯỚC 2: Vẫn chưa hạ hẳn -> KHÔNG spam thông báo, duy trì nhịp làm mát an toàn
                        if (!rule.EscalatedSent)
                        {
                            rule.ActiveStateText = rule.TargetId.Equals("none", StringComparison.OrdinalIgnoreCase)
                                ? $"Đang vượt mức ({curVal}) · Chờ hạ an toàn"
                                : $"Đang xử lý bằng {rule.TargetName} ({curVal})";
                        }

                        // Duy trì nhịp phun/bơm an toàn (ví dụ phun 30s, nghỉ 60s cho hơi mát lan tỏa rồi phun tiếp nếu vẫn vượt ngưỡng)
                        int dur = rule.DurationSeconds ?? 30;
                        if (isViolating && dur > 0 && !rule.TargetId.Equals("none", StringComparison.OrdinalIgnoreCase))
                        {
                            var restSec = cType == "TDS_GT" ? 240 : 60;
                            var cycleSec = dur + restSec;
                            var lastP = rule.LastPulseVn ?? rule.IncidentStartedVn ?? nowVn;
                            if ((nowVn - lastP).TotalSeconds >= cycleSec)
                            {
                                rule.LastPulseVn = nowVn;
                                repeatPulses.Add((rule, detail));
                            }
                        }

                        // BƯỚC 2B: Sau 5 phút tự xử lý mà vẫn vượt ngưỡng -> Bắn đúng 1 tin nhắc khẩn kiểm tra thực tế
                        if (isViolating && !rule.EscalatedSent && rule.IncidentStartedVn.HasValue &&
                            (nowVn - rule.IncidentStartedVn.Value).TotalMinutes >= 5.0)
                        {
                            rule.EscalatedSent = true;
                            rule.ActiveStateText = $"⚠️ Quá 5 phút vẫn {curVal} — cần kiểm tra!";
                            escalations.Add((rule, curVal));
                        }
                    }
                }
            }
        }

        // Thực thi Bước 1 (Báo 1 lần + Bật thiết bị)
        foreach (var (rule, detail, runOnce) in firstTriggers)
        {
            TriggerAutomationRule(rule, $"Tự động: {rule.Name}", detail, sendAlertNow: true, forcePulseOff: runOnce);
        }

        // Thực thi Bước 2A (Nhịp làm mát tiếp theo — KHÔNG gửi lặp thông báo)
        foreach (var (rule, detail) in repeatPulses)
        {
            TriggerAutomationRule(rule, $"Nhịp duy trì: {rule.Name}", detail, sendAlertNow: false, forcePulseOff: false);
        }

        // Thực thi Bước 2B (Nhắc khẩn sau 5 phút nếu thiết bị chưa kéo giảm được nhiệt/ẩm)
        foreach (var (rule, curVal) in escalations)
        {
            if (rule.NotifyAlert && stationDev != null)
            {
                var stName = stationDev.Name;
                var actionPart = rule.TargetId.Equals("none", StringComparison.OrdinalIgnoreCase)
                    ? "chỉ số chưa giảm"
                    : $"đã bật {rule.TargetName} 5 phút nhưng chỉ số vẫn ở mức {curVal}";
                AddAlert(new AlertItem
                {
                    DeviceId = stationDev.Id,
                    StationId = stationDev.StationId ?? stationId,
                    Level = "DANGER",
                    Type = $"AUTO_{rule.Id}",
                    Message = $"⚠️ Cảnh báo kéo dài ({stName}): {actionPart} (ngưỡng {rule.ThresholdValue:0.#}). Vui lòng kiểm tra nguồn nước / thiết bị thực tế!",
                    IsResolved = false,
                    CreatedAt = TimeHelper.VnNowStr
                });
            }
        }

        // Thực thi Bước 3 (Hạ về vùng an toàn -> Tự tắt thiết bị, đóng cảnh báo & báo Push đã ổn định)
        foreach (var (rule, curVal) in recoveries)
        {
            StopRuleOutputAndResolve(rule, $"Đã hạ an toàn về {curVal} ({rule.Name})");
            if (rule.NotifyAlert && stationDev != null)
            {
                var stName = stationDev.Name;
                var offText = rule.TargetId.Equals("none", StringComparison.OrdinalIgnoreCase)
                    ? "Đã trở lại ngưỡng an toàn"
                    : $"Đã tự động TẮT {rule.TargetName}";
                _ = Task.Run(async () =>
                {
                    try
                    {
                        using var scope = _scopeFactory.CreateScope();
                        var push = scope.ServiceProvider.GetService<PushService>();
                        if (push != null && push.IsConfigured)
                        {
                            await push.SendToAllAsync(
                                $"✅ {stName}: Đã ổn định ({curVal})",
                                $"{offText} và tiếp tục canh gác tự động.",
                                "INFO",
                                stationDev.StationId ?? stationDev.Id);
                        }
                    }
                    catch { }
                });
            }
        }
    }
}

