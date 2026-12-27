import 'package:flutter/material.dart';

// Cac model du lieu tra ve tu Backend ASP.NET Core (.NET 9) & MySQL Cloud

double? toDbl(dynamic v) {
  if (v == null) return null;
  if (v is num) return v.toDouble();
  return double.tryParse(v.toString());
}

int toInt(dynamic v, [int def = 0]) {
  if (v == null) return def;
  if (v is num) return v.toInt();
  return int.tryParse(v.toString()) ?? def;
}

bool toBool(dynamic v) => toInt(v) == 1 || v == true;

DateTime? toTime(dynamic v) {
  if (v == null) return null;
  final s = v.toString().trim();
  final dt = DateTime.tryParse(s.replaceFirst(' ', 'T'));
  if (dt == null) return null;
  return dt.isUtc ? dt.toLocal() : dt;
}

class AppUser {
  final int id;
  final String username;
  final String fullName;
  final String? phone;
  final String? email;
  final String role;
  final List<int> stationIds;
  AppUser({
    required this.id,
    required this.username,
    required this.fullName,
    this.phone,
    this.email,
    required this.role,
    this.stationIds = const [],
  });

  factory AppUser.fromJson(Map<String, dynamic> j) => AppUser(
        id: toInt(j['id']),
        username: (j['username'] ?? '').toString(),
        fullName: (j['full_name'] ?? '').toString(),
        phone: j['phone']?.toString(),
        email: j['email']?.toString(),
        role: (j['role'] ?? 'viewer').toString(),
        stationIds: ((j['station_ids'] as List?) ?? const []).map((e) => toInt(e)).toList(),
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'username': username,
        'full_name': fullName,
        'phone': phone,
        'email': email,
        'role': role,
        'station_ids': stationIds,
      };
}


class RelayLog {
  final String action; // ON | OFF
  final String source; // AUTO | MANUAL
  final String reason;
  final String? by;
  final DateTime? at;
  RelayLog({required this.action, required this.source, required this.reason, this.by, this.at});

  factory RelayLog.fromJson(Map<String, dynamic> j) => RelayLog(
        action: (j['action'] ?? '').toString(),
        source: (j['source'] ?? '').toString(),
        reason: (j['reason'] ?? '').toString(),
        by: j['full_name']?.toString(),
        at: toTime(j['created_at']),
      );
}

class SecurityEvent {
  final String kind, detail;
  final String? ip;
  final DateTime? at;
  SecurityEvent({required this.kind, required this.detail, this.ip, this.at});

  factory SecurityEvent.fromJson(Map<String, dynamic> j) => SecurityEvent(
        kind: (j['kind'] ?? '').toString(),
        detail: (j['detail'] ?? '').toString(),
        ip: j['ip']?.toString(),
        at: toTime(j['created_at']),
      );

  /// Mo ta tieng Viet cho tung loai su kien bao mat
  String get label {
    switch (kind) {
      case 'BAD_SIGNATURE':
        return 'Chữ ký sai (gói giả mạo)';
      case 'BAD_KEY':
        return 'Sai API key';
      case 'REPLAY':
        return 'Gói bị phát lại';
      case 'CLOCK_SKEW':
        return 'Đồng hồ thiết bị lệch';
      case 'IP_LOCK':
        return 'Gửi từ IP lạ';
      case 'IMPLAUSIBLE':
        return 'Số đo vô lý (bị chặn)';
      default:
        return kind;
    }
  }
}

class Stats24h {
  final double? pMin, pMax, pAvg, aMin, aMax, hAvg;
  final int n, relayOn;
  Stats24h({this.pMin, this.pMax, this.pAvg, this.aMin, this.aMax, this.hAvg, this.n = 0, this.relayOn = 0});

  factory Stats24h.fromJson(Map<String, dynamic> j) => Stats24h(
        pMin: toDbl(j['p_min']),
        pMax: toDbl(j['p_max']),
        pAvg: toDbl(j['p_avg']),
        aMin: toDbl(j['a_min']),
        aMax: toDbl(j['a_max']),
        hAvg: toDbl(j['h_avg']),
        n: toInt(j['n']),
        relayOn: toInt(j['relay_on']),
      );

  double? get relayPercent => n == 0 ? null : relayOn * 100 / n;
}

class Station {
  final int id;
  final String code, name, profile;
  final String? location, description;
  final String relayLabel, relayMode, status;
  final bool relayOn, online;
  final double? airTemp, airHum, dewPoint, probeTemp, picoTemp;
  final int lightPct, lightRaw;
  final double airTempMax, airHumMax, probeMin, probeMax, tdsMax, dewMargin, hysteresis, offsetAir, offsetProbe;
  final int offlineAfter, openAlerts, sendInterval;
  final int? rssi;
  final DateTime? lastSeen;
  final String? firmware, oledMsg, apiKey;
  // Bao mat (chi admin thay): khoa theo IP + phien ban key. api_key KHONG con nam o day,
  // phai bam "Xem key" va nhap lai mat khau.
  final String? ipLock, allowedIp, lastIp, ingestAuth;
  final String? inviteCode, qrData;
  final int keyVersion;
  final List<SecurityEvent> securityEvents;
  final List<double?> spark;
  final List<RelayLog> relayLogs;
  final Stats24h? stats;
  final List<AppUser> viewers;
  final List<int> viewerIds;
  final int? stationId;
  final String? stationName;
  final int? deviceId;
  final String? deviceCode;
  final String? deviceName;
  final int? aqi;
  final int? gasPpm;
  final double? soilHum;
  final int? waterLevel;
  final int? tds;
  final String? waterQuality;
  final int? gpsSats;
  final double? gpsAlt;
  final double? gpsSpeed;

  Station({
    required this.id,
    required this.code,
    required this.name,
    required this.profile,
    this.location,
    this.description,
    required this.relayLabel,
    required this.relayMode,
    required this.status,
    required this.relayOn,
    required this.online,
    this.airTemp,
    this.airHum,
    this.dewPoint,
    this.probeTemp,
    this.picoTemp,
    this.lightPct = 0,
    this.lightRaw = 0,
    required this.airTempMax,
    required this.airHumMax,
    required this.probeMin,
    required this.probeMax,
    this.tdsMax = 300,
    required this.dewMargin,
    required this.hysteresis,
    required this.offsetAir,
    required this.offsetProbe,
    required this.offlineAfter,
    required this.openAlerts,
    required this.sendInterval,
    this.rssi,
    this.lastSeen,
    this.firmware,
    this.oledMsg,
    this.apiKey,
    this.ipLock,
    this.allowedIp,
    this.lastIp,
    this.ingestAuth,
    this.inviteCode,
    this.qrData,
    this.keyVersion = 1,
    this.securityEvents = const [],
    this.spark = const [],
    this.relayLogs = const [],
    this.stats,
    this.viewers = const [],
    this.viewerIds = const [],
    this.stationId,
    this.stationName,
    this.deviceId,
    this.deviceCode,
    this.deviceName,
    this.aqi,
    this.gasPpm,
    this.soilHum,
    this.waterLevel,
    this.tds,
    this.waterQuality,
    this.gpsSats,
    this.gpsAlt,
    this.gpsSpeed,
  });

  factory Station.fromJson(Map<String, dynamic> j) => Station(
        id: toInt(j['id']),
        code: (j['device_code'] ?? '').toString(),
        name: (j['name'] ?? '').toString(),
        profile: (j['profile'] ?? 'cabinet').toString(),
        location: j['location']?.toString(),
        description: j['description']?.toString(),
        relayLabel: (j['relay_label'] ?? 'Relay').toString(),
        relayMode: (j['relay_mode'] ?? 'AUTO').toString(),
        status: (j['status'] ?? 'OFFLINE').toString(),
        relayOn: toBool(j['relay_state']),
        online: j['online'] == true || (j['status'] != null && j['status'] != 'OFFLINE' && j['status'] != 'UNASSIGNED'),
        airTemp: toDbl(j['air_temp']),
        airHum: toDbl(j['air_hum']),
        dewPoint: toDbl(j['dew_point']),
        probeTemp: toDbl(j['probe_temp']),
        picoTemp: toDbl(j['pico_temp']),
        lightPct: toInt(j['light_pct']),
        lightRaw: toInt(j['light_raw']),
        airTempMax: toDbl(j['air_temp_max']) ?? 40,
        airHumMax: toDbl(j['air_hum_max']) ?? 75,
        probeMin: toDbl(j['probe_temp_min']) ?? 0,
        probeMax: toDbl(j['probe_temp_max']) ?? 60,
        tdsMax: toDbl(j['tds_max']) ?? 300,
        dewMargin: toDbl(j['dew_margin']) ?? 0,
        hysteresis: toDbl(j['hysteresis']) ?? 1,
        offsetAir: toDbl(j['offset_air']) ?? 0,
        offsetProbe: toDbl(j['offset_probe']) ?? 0,
        offlineAfter: toInt(j['offline_after'], 60),
        openAlerts: toInt(j['open_alerts']),
        sendInterval: toInt(j['send_interval'], 5),
        rssi: j['rssi'] == null ? null : toInt(j['rssi']),
        lastSeen: toTime(j['last_seen']),
        firmware: j['firmware']?.toString(),
        oledMsg: j['oled_msg']?.toString(),
        apiKey: j['api_key']?.toString(),
        ipLock: j['ip_lock']?.toString(),
        allowedIp: j['allowed_ip']?.toString(),
        lastIp: j['last_ip']?.toString(),
        ingestAuth: j['ingest_auth']?.toString(),
        inviteCode: (j['invite_code'] ?? 'TG-S${j['id']}-8842').toString(),
        qrData: (j['qr_data'] ?? 'TG_JOIN:${j['id']}:${j['invite_code'] ?? 'TG-S${j['id']}-8842'}').toString(),
        keyVersion: toInt(j['key_version'], 1),
        securityEvents: ((j['security_events'] as List?) ?? const []).map((e) => SecurityEvent.fromJson(e as Map<String, dynamic>)).toList(),
        spark: ((j['spark'] as List?) ?? const []).map(toDbl).toList(),
        relayLogs: ((j['relay_logs'] as List?) ?? const []).map((e) => RelayLog.fromJson(e as Map<String, dynamic>)).toList(),
        stats: j['stats24h'] is Map<String, dynamic> ? Stats24h.fromJson(j['stats24h'] as Map<String, dynamic>) : null,
        viewers: ((j['viewers'] as List?) ?? const []).map((e) => AppUser.fromJson(e as Map<String, dynamic>)).toList(),
        viewerIds: ((j['viewer_ids'] as List?) ?? const []).map((e) => toInt(e)).toList(),
        stationId: j['station_id'] != null ? toInt(j['station_id']) : null,
        stationName: j['station_name']?.toString(),
        deviceId: j['device_id'] != null ? toInt(j['device_id']) : null,
        deviceCode: j['device_code']?.toString(),
        deviceName: j['device_name']?.toString(),
        aqi: j['aqi'] != null ? toInt(j['aqi']) : null,
        gasPpm: j['gas_ppm'] != null ? toInt(j['gas_ppm']) : null,
        soilHum: toDbl(j['soil_hum']),
        waterLevel: j['water_level'] != null ? toInt(j['water_level']) : null,
        tds: j['tds'] != null ? toInt(j['tds']) : null,
        waterQuality: j['water_quality']?.toString(),
        gpsSats: j['gps_sats'] != null ? toInt(j['gps_sats']) : null,
        gpsAlt: toDbl(j['gps_alt']),
        gpsSpeed: toDbl(j['gps_speed']),
      );

  /// Bien an toan suong: T - Td
  double? get dewGap => (airTemp != null && dewPoint != null) ? airTemp! - dewPoint! : null;

  /// Nhan chat luong khong khi AQI chuan EPA
  String get aqiLabel {
    final v = aqi ?? 42;
    if (v <= 50) return 'Tốt';
    if (v <= 100) return 'Trung bình';
    if (v <= 150) return 'Kém';
    if (v <= 200) return 'Xấu';
    if (v <= 300) return 'Rất xấu';
    return 'Nguy hại';
  }

  /// Mau sac chat luong khong khi AQI
  Color get aqiColor {
    final v = aqi ?? 42;
    if (v <= 50) return const Color(0xFF10B981);
    if (v <= 100) return const Color(0xFFEAB308);
    if (v <= 150) return const Color(0xFFF97316);
    if (v <= 200) return const Color(0xFFEF4444);
    if (v <= 300) return const Color(0xFF8B5CF6);
    return const Color(0xFF7F1D1D);
  }

  /// Trang thai cam bien khoi / khi gas MQ-2
  String get gasLabel {
    final v = gasPpm ?? 45;
    if (v < 80) return 'An toàn';
    if (v < 150) return 'Khí nhẹ';
    if (v < 300) return 'Cảnh báo';
    return 'Nguy hiểm cháy nổ';
  }

  Color get gasColor {
    final v = gasPpm ?? 45;
    if (v < 80) return const Color(0xFF10B981);
    if (v < 150) return const Color(0xFFEAB308);
    return const Color(0xFFEF4444);
  }

  /// Trang thai muc nuoc bon chua
  String get waterLabel {
    final v = waterLevel ?? 82;
    if (v >= 70) return 'Đầy đủ';
    if (v >= 35) return 'Mức trung bình';
    if (v >= 15) return 'Sắp cạn';
    return 'Cạn nước (Ngắt bơm)';
  }

  Color get waterColor {
    final v = waterLevel ?? 82;
    if (v >= 35) return const Color(0xFF38BDF8);
    if (v >= 15) return const Color(0xFFF97316);
    return const Color(0xFFEF4444);
  }

  /// Trang thai do am dat / gia the
  String get soilLabel {
    final v = soilHum ?? 65.0;
    if (v >= 60) return 'Tối ưu cho cây';
    if (v >= 40) return 'Độ ẩm vừa';
    return 'Đất khô cần tưới';
  }

  Color get soilColor {
    final v = soilHum ?? 65.0;
    if (v >= 40) return const Color(0xFF10B981);
    return const Color(0xFFF59E0B);
  }

  /// Kiem tra thiet bi co phai la ESP32 (chi dung 1 cam bien DHT11 + LED) hay khong
  bool get isEsp32 =>
      (deviceCode ?? code).toUpperCase().contains('ESP') ||
      (firmware ?? '').toLowerCase().contains('esp') ||
      name.toUpperCase().contains('ESP') ||
      name.replaceAll(' ', '').toUpperCase() == 'TRAM2' ||
      (deviceName ?? '').toUpperCase().contains('ESP') ||
      (description ?? '').toUpperCase().contains('ESP');
}

class Series {
  final List<DateTime> t;
  final List<double?> airTemp, airHum, dewPoint, probeTemp, picoTemp, light, tds;
  final List<bool> relay;
  final int bucket;
  Series({
    required this.t,
    required this.airTemp,
    required this.airHum,
    required this.dewPoint,
    required this.probeTemp,
    this.picoTemp = const [],
    this.light = const [],
    this.tds = const [],
    required this.relay,
    required this.bucket,
  });

  factory Series.fromJson(Map<String, dynamic> j, int bucket) {
    List<double?> l(String k) => ((j[k] as List?) ?? const []).map(toDbl).toList();
    return Series(
      t: ((j['t'] as List?) ?? const []).map((e) => toTime(e) ?? DateTime.now()).toList(),
      airTemp: l('air_temp'),
      airHum: l('air_hum'),
      dewPoint: l('dew_point'),
      probeTemp: l('probe_temp'),
      picoTemp: l('pico_temp'),
      light: l('light').isNotEmpty ? l('light') : l('light_pct'),
      tds: l('tds'),
      relay: ((j['relay'] as List?) ?? const []).map(toBool).toList(),
      bucket: bucket,
    );
  }

  static Series empty() => Series(t: [], airTemp: [], airHum: [], dewPoint: [], probeTemp: [], picoTemp: [], light: [], tds: [], relay: [], bucket: 0);
}

class Reading {
  final int id;
  final DateTime? at;
  final double? airTemp, airHum, dewPoint, probeTemp, picoTemp;
  final int lightPct;
  final int? tds;
  final bool relay;
  final String status;
  final int? rssi;
  Reading({
    required this.id,
    this.at,
    this.airTemp,
    this.airHum,
    this.dewPoint,
    this.probeTemp,
    this.picoTemp,
    this.lightPct = 0,
    this.tds,
    required this.relay,
    required this.status,
    this.rssi,
  });

  factory Reading.fromJson(Map<String, dynamic> j) => Reading(
        id: toInt(j['id']),
        at: toTime(j['recorded_at']),
        airTemp: toDbl(j['air_temp']),
        airHum: toDbl(j['air_hum']),
        dewPoint: toDbl(j['dew_point']),
        probeTemp: toDbl(j['probe_temp']),
        picoTemp: toDbl(j['pico_temp']),
        lightPct: toInt(j['light_pct']),
        tds: j['tds'] == null ? null : toInt(j['tds']),
        relay: toBool(j['relay_state']),
        status: (j['status'] ?? 'OK').toString(),
        rssi: j['rssi'] == null ? null : toInt(j['rssi']),
      );
}

class Paged<T> {
  final List<T> rows;
  final int total, page, pages;
  Paged(this.rows, this.total, this.page, this.pages);
}

class AlertItem {
  final int id, deviceId;
  final int? stationId;
  final String level, type, message, deviceName, deviceCode, profile;
  final bool resolved;
  final DateTime? createdAt, resolvedAt, ackAt;
  final String? ackBy;
  AlertItem({
    required this.id,
    required this.deviceId,
    this.stationId,
    required this.level,
    required this.type,
    required this.message,
    required this.deviceName,
    required this.deviceCode,
    required this.profile,
    required this.resolved,
    this.createdAt,
    this.resolvedAt,
    this.ackAt,
    this.ackBy,
  });

  bool get acknowledged => ackAt != null;

  factory AlertItem.fromJson(Map<String, dynamic> j) => AlertItem(
        id: toInt(j['id']),
        deviceId: toInt(j['device_id']),
        stationId: j['station_id'] != null ? toInt(j['station_id']) : toInt(j['device_id']),
        level: (j['level'] ?? 'WARNING').toString(),
        type: (j['type'] ?? '').toString(),
        message: (j['message'] ?? '').toString(),
        deviceName: (j['device_name'] ?? '').toString(),
        deviceCode: (j['device_code'] ?? '').toString(),
        profile: (j['profile'] ?? 'cabinet').toString(),
        resolved: toBool(j['is_resolved']),
        createdAt: toTime(j['created_at']),
        resolvedAt: toTime(j['resolved_at']),
        ackAt: toTime(j['acknowledged_at']),
        ackBy: j['ack_name']?.toString(),
      );
}

class AlertPage {
  final List<AlertItem> rows;
  final int total, page, pages;
  final int openTotal, openDanger, unack, last24h;
  AlertPage({
    required this.rows,
    required this.total,
    required this.page,
    required this.pages,
    required this.openTotal,
    required this.openDanger,
    required this.unack,
    required this.last24h,
  });

  factory AlertPage.fromJson(Map<String, dynamic> j) {
    final c = (j['counts'] as Map?) ?? const {};
    return AlertPage(
      rows: ((j['rows'] as List?) ?? const []).map((e) => AlertItem.fromJson(e as Map<String, dynamic>)).toList(),
      total: toInt(j['total']),
      page: toInt(j['page'], 1),
      pages: toInt(j['pages'], 1),
      openTotal: toInt(c['open_total']),
      openDanger: toInt(c['open_danger']),
      unack: toInt(c['unack']),
      last24h: toInt(c['last24h']),
    );
  }
}

// -----------------------------------------------------------------------------
// Models cho AI Chẩn đoán & Báo cáo đồ án chuyên ngành
// -----------------------------------------------------------------------------

class AiRecommendation {
  final String type; // success | info | warning | danger
  final String title;
  final String description;
  final String? actionKey;

  AiRecommendation({
    required this.type,
    required this.title,
    required this.description,
    this.actionKey,
  });

  factory AiRecommendation.fromJson(Map<String, dynamic> j) => AiRecommendation(
        type: (j['type'] ?? 'info').toString(),
        title: (j['title'] ?? '').toString(),
        description: (j['description'] ?? '').toString(),
        actionKey: j['action_key']?.toString(),
      );
}

class AiDiagnosis {
  final int stationId;
  final String stationName;
  final String location;
  final bool isOnline;
  final double healthScore;
  final String healthStatus;
  final double currentTemp;
  final double currentHum;
  final double dewPoint;
  final double dewMargin;
  final String condensationRisk;
  final String wifiQuality;
  final int rssi;
  final String tempTrend;
  final int anomaliesCount;
  final List<String> anomalies;
  final String forecast1h;
  final List<AiRecommendation> recommendations;
  final String analyzedAt;

  AiDiagnosis({
    required this.stationId,
    required this.stationName,
    required this.location,
    required this.isOnline,
    required this.healthScore,
    required this.healthStatus,
    required this.currentTemp,
    required this.currentHum,
    required this.dewPoint,
    required this.dewMargin,
    required this.condensationRisk,
    required this.wifiQuality,
    required this.rssi,
    required this.tempTrend,
    required this.anomaliesCount,
    required this.anomalies,
    required this.forecast1h,
    required this.recommendations,
    required this.analyzedAt,
  });

  factory AiDiagnosis.fromJson(Map<String, dynamic> j) {
    return AiDiagnosis(
      stationId: toInt(j['station_id']),
      stationName: (j['station_name'] ?? '').toString(),
      location: (j['location'] ?? '').toString(),
      isOnline: j['is_online'] == true,
      healthScore: toDbl(j['health_score']) ?? 0.0,
      healthStatus: (j['health_status'] ?? 'Bình thường').toString(),
      currentTemp: toDbl(j['current_temp']) ?? 0.0,
      currentHum: toDbl(j['current_hum']) ?? 0.0,
      dewPoint: toDbl(j['dew_point']) ?? 0.0,
      dewMargin: toDbl(j['dew_margin']) ?? 0.0,
      condensationRisk: (j['condensation_risk'] ?? 'Thấp').toString(),
      wifiQuality: (j['wifi_quality'] ?? 'Bình thường').toString(),
      rssi: toInt(j['rssi']),
      tempTrend: (j['temp_trend'] ?? 'Ổn định').toString(),
      anomaliesCount: toInt(j['anomalies_count']),
      anomalies: ((j['anomalies'] as List?) ?? []).map((e) => e.toString()).toList(),
      forecast1h: (j['forecast_1h'] ?? '').toString(),
      recommendations: ((j['recommendations'] as List?) ?? [])
          .map((e) => AiRecommendation.fromJson(e as Map<String, dynamic>))
          .toList(),
      analyzedAt: (j['analyzed_at'] ?? '').toString(),
    );
  }
}

class SystemAiOverview {
  final int totalStations;
  final int onlineStations;
  final int offlineStations;
  final int activeAlerts;
  final double systemHealthScore;
  final String statusGrade;
  final String lastAuditAt;

  SystemAiOverview({
    required this.totalStations,
    required this.onlineStations,
    required this.offlineStations,
    required this.activeAlerts,
    required this.systemHealthScore,
    required this.statusGrade,
    required this.lastAuditAt,
  });

  factory SystemAiOverview.fromJson(Map<String, dynamic> j) => SystemAiOverview(
        totalStations: toInt(j['total_stations']),
        onlineStations: toInt(j['online_stations']),
        offlineStations: toInt(j['offline_stations']),
        activeAlerts: toInt(j['active_alerts']),
        systemHealthScore: toDbl(j['system_health_score']) ?? 0.0,
        statusGrade: (j['status_grade'] ?? 'TỐT').toString(),
        lastAuditAt: (j['last_audit_at'] ?? '').toString(),
      );
}

class StationReport {
  final String reportTitle;
  final String projectName;
  final String generatedAt;
  final int stationId;
  final String stationName;
  final String deviceCode;
  final String location;
  final String firmware;
  final String status;
  final String relayLabel;
  final int sampleCount;
  final double? minTemp, maxTemp, avgTemp;
  final double? minHum, maxHum, avgHum;
  final double uptimePercent;
  final int totalAlerts, unresolvedAlerts, relaySwitchCount;
  final String grade, standardCompliance, stabilityRating, examinerNotes;

  StationReport({
    required this.reportTitle,
    required this.projectName,
    required this.generatedAt,
    required this.stationId,
    required this.stationName,
    required this.deviceCode,
    required this.location,
    required this.firmware,
    required this.status,
    required this.relayLabel,
    required this.sampleCount,
    this.minTemp,
    this.maxTemp,
    this.avgTemp,
    this.minHum,
    this.maxHum,
    this.avgHum,
    required this.uptimePercent,
    required this.totalAlerts,
    required this.unresolvedAlerts,
    required this.relaySwitchCount,
    required this.grade,
    required this.standardCompliance,
    required this.stabilityRating,
    required this.examinerNotes,
  });

  factory StationReport.fromJson(Map<String, dynamic> j) {
    final stInfo = (j['station_info'] as Map?) ?? const {};
    final stats = (j['statistics'] as Map?) ?? const {};
    final temp = (stats['temp'] as Map?) ?? const {};
    final hum = (stats['humidity'] as Map?) ?? const {};
    final assess = (j['capstone_assessment'] as Map?) ?? const {};

    return StationReport(
      reportTitle: (j['report_title'] ?? 'BÁO CÁO KIỂM ĐỊNH IOT').toString(),
      projectName: (j['project_name'] ?? 'ThermoGuard IoT').toString(),
      generatedAt: (j['generated_at'] ?? '').toString(),
      stationId: toInt(stInfo['id']),
      stationName: (stInfo['name'] ?? '').toString(),
      deviceCode: (stInfo['device_code'] ?? '').toString(),
      location: (stInfo['location'] ?? '').toString(),
      firmware: (stInfo['firmware'] ?? '').toString(),
      status: (stInfo['status'] ?? 'ONLINE').toString(),
      relayLabel: (stInfo['relay_label'] ?? 'Rơ-le').toString(),
      sampleCount: toInt(stats['sample_count']),
      minTemp: toDbl(temp['min']),
      maxTemp: toDbl(temp['max']),
      avgTemp: toDbl(temp['avg']),
      minHum: toDbl(hum['min']),
      maxHum: toDbl(hum['max']),
      avgHum: toDbl(hum['avg']),
      uptimePercent: toDbl(stats['uptime_percent']) ?? 99.0,
      totalAlerts: toInt(stats['total_alerts']),
      unresolvedAlerts: toInt(stats['unresolved_alerts']),
      relaySwitchCount: toInt(stats['relay_switch_count']),
      grade: (assess['grade'] ?? 'A').toString(),
      standardCompliance: (assess['standard_compliance'] ?? '').toString(),
      stabilityRating: (assess['stability_rating'] ?? 'Cao').toString(),
      examinerNotes: (assess['examiner_notes'] ?? '').toString(),
    );
  }
}

class AiChatMessage {
  final String role; // user | assistant
  final String content;
  final DateTime time;
  final List<String> suggestions;
  final AiActionItem? action;

  AiChatMessage({
    required this.role,
    required this.content,
    DateTime? time,
    this.suggestions = const [],
    this.action,
  }) : time = time ?? DateTime.now();

  bool get isUser => role == 'user';
}

class AiActionItem {
  final String type;
  final String? mode;
  final double? tempMax;
  final double? humMax;
  final bool executed;
  final String message;

  AiActionItem({
    required this.type,
    this.mode,
    this.tempMax,
    this.humMax,
    this.executed = false,
    this.message = '',
  });

  factory AiActionItem.fromJson(Map<String, dynamic> j) => AiActionItem(
        type: (j['type'] ?? '').toString(),
        mode: j['mode']?.toString(),
        tempMax: j['temp_max'] != null ? (j['temp_max'] as num).toDouble() : null,
        humMax: j['hum_max'] != null ? (j['hum_max'] as num).toDouble() : null,
        executed: j['executed'] == true,
        message: (j['message'] ?? '').toString(),
      );
}

class AiChatResponse {
  final bool ok;
  final String reply;
  final String model;
  final List<String> suggestions;
  final AiActionItem? action;

  AiChatResponse({
    required this.ok,
    required this.reply,
    required this.model,
    this.suggestions = const [],
    this.action,
  });

  factory AiChatResponse.fromJson(Map<String, dynamic> j) => AiChatResponse(
        ok: j['ok'] == true,
        reply: (j['reply'] ?? '').toString(),
        model: (j['model'] ?? '').toString(),
        suggestions: ((j['suggestions'] as List?) ?? []).map((e) => e.toString()).toList(),
        action: j['action'] is Map<String, dynamic> ? AiActionItem.fromJson(j['action']) : null,
      );
}

class WeatherCompareData {
  final int stationId;
  final String stationName;
  final double indoorTemp;
  final double indoorHum;
  final double indoorDew;
  final double outdoorTemp;
  final double outdoorHum;
  final double outdoorWind;
  final String condition;
  final String icon;
  final double deltaTemp;
  final double deltaHum;
  final String energyAdvice;
  final String adviceType;

  WeatherCompareData({
    required this.stationId,
    required this.stationName,
    required this.indoorTemp,
    required this.indoorHum,
    required this.indoorDew,
    required this.outdoorTemp,
    required this.outdoorHum,
    required this.outdoorWind,
    required this.condition,
    required this.icon,
    required this.deltaTemp,
    required this.deltaHum,
    required this.energyAdvice,
    required this.adviceType,
  });

  factory WeatherCompareData.fromJson(Map<String, dynamic> j) {
    final ind = (j['indoor'] as Map<String, dynamic>?) ?? {};
    final out = (j['outdoor'] as Map<String, dynamic>?) ?? {};
    final d = (j['delta'] as Map<String, dynamic>?) ?? {};
    double toD(dynamic v, double fallback) => v is num ? v.toDouble() : fallback;

    return WeatherCompareData(
      stationId: (j['station_id'] as num?)?.toInt() ?? 1,
      stationName: (j['station_name'] ?? '').toString(),
      indoorTemp: toD(ind['temp'], 30.0),
      indoorHum: toD(ind['hum'], 60.0),
      indoorDew: toD(ind['dew_point'], 22.0),
      outdoorTemp: toD(out['temp'], 28.0),
      outdoorHum: toD(out['hum'], 75.0),
      outdoorWind: toD(out['wind_speed'], 8.0),
      condition: (out['condition'] ?? 'Có mây').toString(),
      icon: (out['icon'] ?? 'partly_cloudy').toString(),
      deltaTemp: toD(d['temp'], 2.0),
      deltaHum: toD(d['hum'], -15.0),
      energyAdvice: (j['energy_advice'] ?? '').toString(),
      adviceType: (j['advice_type'] ?? 'NORMAL').toString(),
    );
  }
}

class SensorDiagnosticsData {
  final int stationId;
  final String status;
  final String severity;
  final double score;
  final String message;
  final int totalSamples;
  final String lastChecked;

  SensorDiagnosticsData({
    required this.stationId,
    required this.status,
    required this.severity,
    required this.score,
    required this.message,
    required this.totalSamples,
    required this.lastChecked,
  });

  factory SensorDiagnosticsData.fromJson(Map<String, dynamic> j) {
    return SensorDiagnosticsData(
      stationId: (j['station_id'] as num?)?.toInt() ?? 1,
      status: (j['status'] ?? 'HEALTHY').toString(),
      severity: (j['severity'] ?? 'NORMAL').toString(),
      score: (j['score'] as num?)?.toDouble() ?? 95.0,
      message: (j['message'] ?? '').toString(),
      totalSamples: (j['total_samples'] as num?)?.toInt() ?? 0,
      lastChecked: (j['last_checked'] ?? '').toString(),
    );
  }
}

class RelaySchedule {
  final int id;
  final int stationId;
  final int deviceId;
  final String type;
  final String targetMode;
  final int durationMinutes;
  final String timeOfDay;
  final int secondsRemaining;
  final bool executed;
  final String createdAt;

  RelaySchedule({
    required this.id,
    required this.stationId,
    required this.deviceId,
    required this.type,
    required this.targetMode,
    required this.durationMinutes,
    this.timeOfDay = '',
    required this.secondsRemaining,
    required this.executed,
    required this.createdAt,
  });

  factory RelaySchedule.fromJson(Map<String, dynamic> j) {
    return RelaySchedule(
      id: (j['id'] as num?)?.toInt() ?? 0,
      stationId: (j['station_id'] as num?)?.toInt() ?? 0,
      deviceId: (j['device_id'] as num?)?.toInt() ?? 0,
      type: (j['type'] ?? 'COUNTDOWN').toString(),
      targetMode: (j['target_mode'] ?? 'OFF').toString(),
      durationMinutes: (j['duration_minutes'] as num?)?.toInt() ?? 15,
      timeOfDay: (j['time_of_day'] ?? '').toString(),
      secondsRemaining: (j['seconds_remaining'] as num?)?.toInt() ?? 0,
      executed: j['executed'] == true,
      createdAt: (j['created_at'] ?? '').toString(),
    );
  }
}

class TeamMessageItem {
  final int id;
  final int userId;
  final String senderName;
  final String senderRole;
  final int? stationId;
  final String? stationName;
  final String category; // CHAT | INCIDENT | MAINTENANCE | RESOLVED
  final String content;
  final String? attachedTelemetry;
  final String? imageUrl;
  final String createdAt;

  TeamMessageItem({
    required this.id,
    required this.userId,
    required this.senderName,
    required this.senderRole,
    this.stationId,
    this.stationName,
    required this.category,
    required this.content,
    this.attachedTelemetry,
    this.imageUrl,
    required this.createdAt,
  });

  factory TeamMessageItem.fromJson(Map<String, dynamic> j) {
    return TeamMessageItem(
      id: (j['id'] as num?)?.toInt() ?? 0,
      userId: (j['user_id'] as num?)?.toInt() ?? 0,
      senderName: (j['sender_name'] ?? 'Ẩn danh').toString(),
      senderRole: (j['sender_role'] ?? 'viewer').toString(),
      stationId: (j['station_id'] as num?)?.toInt(),
      stationName: j['station_name']?.toString(),
      category: (j['category'] ?? 'CHAT').toString(),
      content: (j['content'] ?? '').toString(),
      attachedTelemetry: j['attached_telemetry']?.toString(),
      imageUrl: j['image_url']?.toString(),
      createdAt: (j['created_at'] ?? '').toString(),
    );
  }
}

class StationActuator {
  final String id;
  final String name;
  final String type; // MISTING | FAN | LIGHT | PUMP | SIREN
  final bool state;
  final String mode; // AUTO | MANUAL
  final int level; // 1, 2, 3
  final String icon;
  final String description;
  final String updatedAt;

  StationActuator({
    required this.id,
    required this.name,
    required this.type,
    required this.state,
    required this.mode,
    required this.level,
    required this.icon,
    required this.description,
    required this.updatedAt,
  });

  factory StationActuator.fromJson(Map<String, dynamic> j) {
    return StationActuator(
      id: (j['id'] ?? '').toString(),
      name: (j['name'] ?? '').toString(),
      type: (j['type'] ?? 'OTHER').toString(),
      state: j['state'] == true || j['state'] == 1 || j['state'] == '1',
      mode: (j['mode'] ?? 'AUTO').toString().toUpperCase(),
      level: (j['level'] as num?)?.toInt() ?? 1,
      icon: (j['icon'] ?? '').toString(),
      description: (j['description'] ?? '').toString(),
      updatedAt: (j['updated_at'] ?? '').toString(),
    );
  }
}

class AutomationRule {
  final String id;
  final int stationId;
  String name;
  String icon;
  bool isEnabled;
  String conditionType; // TEMP_GT, TEMP_LT, HUM_GT, HUM_LT, DEW_MARGIN_LT
  double thresholdValue;
  String actionType; // ACTUATOR_ON, ACTUATOR_OFF, RELAY_ON, RELAY_OFF
  String targetId; // misting | fan | light | pump | siren | relay
  String targetName;
  int targetLevel;
  int durationSeconds;
  bool notifyAlert;
  bool runOnce;
  bool isActiveIncident;
  String? activeStateText;
  String? lastTriggeredAt;
  int triggerCount;
  String createdAt;

  AutomationRule({
    required this.id,
    required this.stationId,
    required this.name,
    this.icon = 'bolt',
    this.isEnabled = true,
    this.conditionType = 'TEMP_GT',
    this.thresholdValue = 35.0,
    this.actionType = 'ACTUATOR_ON',
    this.targetId = 'misting',
    this.targetName = 'Phun sương',
    this.targetLevel = 1,
    this.durationSeconds = 30,
    this.notifyAlert = true,
    this.runOnce = false,
    this.isActiveIncident = false,
    this.activeStateText,
    this.lastTriggeredAt,
    this.triggerCount = 0,
    required this.createdAt,
  });

  factory AutomationRule.fromJson(Map<String, dynamic> j) {
    return AutomationRule(
      id: (j['id'] ?? '').toString(),
      stationId: (j['station_id'] as num?)?.toInt() ?? 1,
      name: (j['name'] ?? 'Cài đặt tự động').toString(),
      icon: (j['icon'] ?? 'bolt').toString(),
      isEnabled: j['is_enabled'] == true,
      conditionType: (j['condition_type'] ?? 'TEMP_GT').toString(),
      thresholdValue: (j['threshold_value'] as num?)?.toDouble() ?? 35.0,
      actionType: (j['action_type'] ?? 'ACTUATOR_ON').toString(),
      targetId: (j['target_id'] ?? 'misting').toString(),
      targetName: (j['target_name'] ?? 'Phun sương').toString(),
      targetLevel: (j['target_level'] as num?)?.toInt() ?? 1,
      durationSeconds: (j['duration_seconds'] as num?)?.toInt() ?? 30,
      notifyAlert: j['notify_alert'] != false,
      runOnce: j['run_once'] == true,
      isActiveIncident: j['is_active_incident'] == true,
      activeStateText: j['active_state_text']?.toString(),
      lastTriggeredAt: j['last_triggered_at']?.toString(),
      triggerCount: (j['trigger_count'] as num?)?.toInt() ?? 0,
      createdAt: (j['created_at'] ?? '').toString(),
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'station_id': stationId,
        'name': name,
        'icon': icon,
        'is_enabled': isEnabled,
        'condition_type': conditionType,
        'threshold_value': thresholdValue,
        'action_type': actionType,
        'target_id': targetId,
        'target_name': targetName,
        'target_level': targetLevel,
        'duration_seconds': durationSeconds,
        'notify_alert': notifyAlert,
        'run_once': runOnce,
      };

  String get conditionText {
    final val = (thresholdValue % 1 == 0) ? thresholdValue.toInt().toString() : thresholdValue.toStringAsFixed(1);
    switch (conditionType) {
      case 'TEMP_GT':
        return 'Nhiệt độ ≥ $val°C';
      case 'TEMP_LT':
        return 'Nhiệt độ ≤ $val°C';
      case 'PROBE_GT':
        return 'Nhiệt độ nước ≥ $val°C';
      case 'PROBE_LT':
        return 'Nhiệt độ nước ≤ $val°C';
      case 'HUM_GT':
        return 'Độ ẩm ≥ $val%';
      case 'HUM_LT':
        return 'Độ ẩm ≤ $val%';
      case 'LIGHT_GT':
        return 'Trời tối (Độ tối ≥ $val%)';
      case 'LIGHT_LT':
        return 'Trời sáng (Độ tối ≤ $val%)';
      case 'DEW_MARGIN_LT':
        return 'Biên sương ≤ $val°C';
      case 'TDS_GT':
        return 'Nước TDS ≥ $val ppm';
      default:
        return '$conditionType $val';
    }
  }

  String get actionText {
    final alertPart = notifyAlert ? '🔔 Báo thông báo' : '';
    if (targetId == 'none') {
      return notifyAlert ? '🔔 Chỉ gửi thông báo cảnh báo' : 'Không thực thi';
    }
    String devPart;
    if (targetId == 'relay') {
      devPart = (actionType == 'RELAY_ON' || actionType == 'ACTUATOR_ON') ? 'Bật Rơ-le' : 'Tắt Rơ-le';
    } else {
      final durStr = durationSeconds > 0
          ? (durationSeconds >= 60 && durationSeconds % 60 == 0
              ? ' (${durationSeconds ~/ 60} phút)'
              : ' (${durationSeconds}s)')
          : ' (tới khi hạ mức)';
      final act = actionType == 'ACTUATOR_ON' ? 'Bật' : 'Tắt';
      devPart = '$act $targetName$durStr';
    }
    final base = alertPart.isNotEmpty ? '$alertPart + $devPart' : devPart;
    return runOnce ? '$base · Chạy 1 lần' : base;
  }
}

class WeatherHourlyPoint {
  final String time;
  final double temp;
  final int rainProb;
  final String condition;
  final String icon;
  final bool isDay;

  WeatherHourlyPoint({
    required this.time,
    required this.temp,
    required this.rainProb,
    required this.condition,
    required this.icon,
    this.isDay = true,
  });

  factory WeatherHourlyPoint.fromJson(Map<String, dynamic> j) => WeatherHourlyPoint(
        time: (j['time'] ?? '').toString(),
        temp: toDbl(j['temp']) ?? 30.0,
        rainProb: toInt(j['rain_prob'], 0),
        condition: (j['condition'] ?? 'Có mây').toString(),
        icon: (j['icon'] ?? 'partly_cloudy').toString(),
        isDay: j['is_day'] != false && j['is_day'] != 0,
      );
}

class WeatherForecastDay {
  final String date;
  final double minTemp;
  final double maxTemp;
  final int rainProb;
  final double uvMax;
  final String condition;
  final String icon;

  WeatherForecastDay({
    required this.date,
    required this.minTemp,
    required this.maxTemp,
    required this.rainProb,
    this.uvMax = 5.0,
    required this.condition,
    required this.icon,
  });

  factory WeatherForecastDay.fromJson(Map<String, dynamic> j) => WeatherForecastDay(
        date: (j['date'] ?? '').toString(),
        minTemp: toDbl(j['min_temp']) ?? 25.0,
        maxTemp: toDbl(j['max_temp']) ?? 33.0,
        rainProb: toInt(j['rain_prob'], 20),
        uvMax: toDbl(j['uv_max']) ?? 5.0,
        condition: (j['condition'] ?? 'Có mây').toString(),
        icon: (j['icon'] ?? 'partly_cloudy').toString(),
      );
}

class WeatherInfo {
  final bool isLive;
  final String source;
  final String coordSource;
  final String observationTime;
  final String stationPlace;
  final String locationName;
  final double lat;
  final double lon;
  final double temp;
  final double feelsLike;
  final int humidity;
  final double dewPoint;
  final int cloudCover;
  final double pressureHpa;
  final double windKmh;
  final double uvIndex;
  final double precipitationMm;
  final bool isDay;
  final String condition;
  final String icon;
  final double? indoorTemp;
  final double? indoorHum;
  final double? indoorDew;
  final double? deltaTemp;
  final double? deltaHum;
  final String advice;
  final List<WeatherHourlyPoint> hourly;
  final List<WeatherForecastDay> forecast;

  WeatherInfo({
    this.isLive = true,
    this.source = 'Open-Meteo High-Res API',
    this.coordSource = 'Tọa độ GPS trạm',
    this.observationTime = '',
    this.stationPlace = '',
    required this.locationName,
    required this.lat,
    required this.lon,
    required this.temp,
    required this.feelsLike,
    required this.humidity,
    this.dewPoint = 23.5,
    this.cloudCover = 30,
    this.pressureHpa = 1009.5,
    required this.windKmh,
    required this.uvIndex,
    required this.precipitationMm,
    this.isDay = true,
    required this.condition,
    required this.icon,
    this.indoorTemp,
    this.indoorHum,
    this.indoorDew,
    this.deltaTemp,
    this.deltaHum,
    required this.advice,
    this.hourly = const [],
    this.forecast = const [],
  });

  factory WeatherInfo.fromJson(Map<String, dynamic> j) {
    final cur = (j['current'] as Map<String, dynamic>?) ?? const {};
    final cmp = (j['comparison'] as Map<String, dynamic>?) ?? const {};
    final hrRaw = (j['hourly'] as List?) ?? const [];
    final fcRaw = (j['forecast'] as List?) ?? const [];
    final t = toDbl(cur['temp']) ?? 31.0;
    final h = toInt(cur['humidity'], 65);
    return WeatherInfo(
      isLive: j['is_live'] == true,
      source: (j['source'] ?? 'Open-Meteo API').toString(),
      coordSource: (j['coord_source'] ?? 'GPS Trạm').toString(),
      observationTime: (j['observation_time'] ?? '').toString(),
      stationPlace: (j['station_place'] ?? '').toString(),
      locationName: (j['location_name'] ?? 'Khu vực đặt trạm').toString(),
      lat: toDbl(j['lat']) ?? 10.8220,
      lon: toDbl(j['lon']) ?? 106.6257,
      temp: t,
      feelsLike: toDbl(cur['feels_like']) ?? (t + 2.0),
      humidity: h,
      dewPoint: toDbl(cur['dew_point']) ?? (t - ((100 - h) / 5.0)),
      cloudCover: toInt(cur['cloud_cover'], 30),
      pressureHpa: toDbl(cur['pressure_hpa']) ?? 1009.5,
      windKmh: toDbl(cur['wind_kmh']) ?? 10.0,
      uvIndex: toDbl(cur['uv_index']) ?? 5.0,
      precipitationMm: toDbl(cur['precipitation_mm']) ?? 0.0,
      isDay: cur['is_day'] != false && cur['is_day'] != 0,
      condition: (cur['condition'] ?? 'Có mây rải rác').toString(),
      icon: (cur['icon'] ?? 'partly_cloudy').toString(),
      indoorTemp: toDbl(cmp['indoor_temp']),
      indoorHum: toDbl(cmp['indoor_hum']),
      indoorDew: toDbl(cmp['indoor_dew']),
      deltaTemp: toDbl(cmp['delta_temp']),
      deltaHum: toDbl(cmp['delta_hum']),
      advice: (cmp['advice'] ?? 'Thời tiết ngoài trời ổn định.').toString(),
      hourly: hrRaw.whereType<Map<String, dynamic>>().map(WeatherHourlyPoint.fromJson).toList(),
      forecast: fcRaw.whereType<Map<String, dynamic>>().map(WeatherForecastDay.fromJson).toList(),
    );
  }
}




