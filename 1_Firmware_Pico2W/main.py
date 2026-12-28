# =====================================================================
#  THERMOGUARD - FIRMWARE RASPBERRY PI PICO 2 W (MicroPython)
#  KET NOI TOAN DIEN: SHT30 + DS18B20 + LDR QUANG TRO + RELAY + OLED
#  DONG BO BACKEND C# (.NET WEB API) & APP FLUTTER
# =====================================================================
import time
import machine
import framebuf
import network
import onewire
import ds18x20
import math
import gc
import json
import hashlib
import binascii
import os
import socket
import struct

try:
    import requests
except ImportError:
    import urequests as requests

import config

FW_VERSION = "pico2w-csharp-2.1"
INGEST_URL = config.SERVER_URL.rstrip("/") + "/api/ingest"
TIME_URL   = config.SERVER_URL.rstrip("/") + "/api/time"

print("==================================================")
print(">> KHOI DONG FIRMWARE PICO 2 W (KET NOI C# BACKEND)")
print(">> Phien ban:", FW_VERSION)
print("==================================================")

# ==============================================================
# 1. DRIVER MAN HINH OLED 128x64 (SSD1306/SSD1315)
# ==============================================================
class SSD1306(framebuf.FrameBuffer):
    def __init__(self, width, height, i2c, addr=0x3c):
        self.width = width
        self.height = height
        self.i2c = i2c
        self.addr = addr
        self.buffer = bytearray(self.height * self.width // 8)
        super().__init__(self.buffer, self.width, self.height, framebuf.MONO_VLSB)
        self.init_display()

    def write_cmd(self, cmd):
        try:
            self.i2c.writeto(self.addr, bytearray([0x80, cmd]))
        except Exception:
            pass

    def init_display(self):
        for cmd in (
            0xAE, 0xD5, 0x80, 0xA8, self.height - 1, 0xD3, 0x00,
            0x40, 0x8D, 0x14, 0x20, 0x00, 0xA1, 0xC8,
            0xDA, 0x12 if self.height == 64 else 0x02,
            0x81, 0xCF, 0xD9, 0xF1, 0xDB, 0x40, 0xA4, 0xA6, 0xAF
        ):
            self.write_cmd(cmd)
        self.fill(0)
        self.show()

    def show(self):
        for cmd in (0x21, 0, self.width - 1, 0x22, 0, (self.height // 8) - 1):
            try:
                self.i2c.writeto(self.addr, bytearray([0x80, cmd]))
            except Exception:
                pass
        for i in range(0, len(self.buffer), 64):
            try:
                self.i2c.writeto(self.addr, b'\x40' + self.buffer[i:i+64])
            except Exception:
                pass

# ==============================================================
# 2. KHOI TAO PHAN CUNG NGOAI VI (THEO CHAN THUC TE)
# ==============================================================
# LED Onboard
try:
    pico_led = machine.Pin("LED", machine.Pin.OUT)
except Exception:
    pico_led = machine.Pin(25, machine.Pin.OUT)

# OLED GP14 (SDA), GP15 (SCL): Dung Hardware I2C1 tan so 100kHz chuan de chong nhieu tren breadboard
try:
    i2c_oled = machine.I2C(1, scl=machine.Pin(config.PIN_OLED_SCL), sda=machine.Pin(config.PIN_OLED_SDA), freq=100000)
except Exception:
    i2c_oled = machine.SoftI2C(scl=machine.Pin(config.PIN_OLED_SCL), sda=machine.Pin(config.PIN_OLED_SDA), freq=100000)
try:
    oled = SSD1306(128, 64, i2c_oled, addr=config.OLED_ADDR)
except Exception as e:
    print(">> Loi OLED:", e)
    oled = None

# SHT30: Tu dong ho tro ca 2 chieu chan GP16/17 lan GP14/15 va GP11/12
i2c_sht = machine.SoftI2C(scl=machine.Pin(config.PIN_SHT_SCL), sda=machine.Pin(config.PIN_SHT_SDA), freq=100000)
try:
    i2c_sht_rev = machine.SoftI2C(scl=machine.Pin(16 if config.PIN_SHT_SCL == 17 else 17), sda=machine.Pin(17 if config.PIN_SHT_SDA == 16 else 16), freq=100000)
except Exception:
    i2c_sht_rev = None
try:
    i2c_sht_right = machine.SoftI2C(scl=machine.Pin(12), sda=machine.Pin(11), freq=100000) # Hang 16 (SCL), Hang 15 (SDA) ben phai
except Exception:
    i2c_sht_right = None

# DS18B20 GP22 (ho tro pull-up noi bo + tu dong quet lai neu luc boot chua on dinh)
ds_pin = machine.Pin(config.PIN_DS18B20, machine.Pin.IN, machine.Pin.PULL_UP)
ds_sensor = ds18x20.DS18X20(onewire.OneWire(ds_pin))
roms = []
for _attempt in range(3):
    try:
        time.sleep_ms(100)
        roms = ds_sensor.scan()
        if roms:
            break
    except Exception as e:
        print(">> Loi quet DS18B20:", e)
print(">> Tim thay DS18B20:", len(roms), "que do")

# Quang tro LDR GP26 (ADC0)
ldr = machine.ADC(machine.Pin(config.PIN_LDR_ADC))

# Relay GP13
relay_pin = machine.Pin(config.PIN_RELAY, machine.Pin.OUT)

# Module GPS U-blox NEO-6M (UART0: GP0-TX, GP1-RX, 9600 baud)
gps_uart = None
try:
    gps_tx_pin = getattr(config, "PIN_GPS_TX", 0)
    gps_rx_pin = getattr(config, "PIN_GPS_RX", 1)
    gps_baud = getattr(config, "GPS_BAUDRATE", 9600)
    try:
        gps_uart = machine.UART(0, baudrate=gps_baud, tx=machine.Pin(gps_tx_pin), rx=machine.Pin(gps_rx_pin), timeout=10, rxbuf=2048)
    except TypeError:
        gps_uart = machine.UART(0, baudrate=gps_baud, tx=machine.Pin(gps_tx_pin), rx=machine.Pin(gps_rx_pin), timeout=10)
    print(">> Khoi tao UART0 GPS thanh cong (GP0-TX, GP1-RX, 9600 baud)")
except Exception as e:
    print(">> Loi khoi tao UART GPS:", e)

# Cam bien Do sach/ban cua nuoc TDS Meter GP27 (ADC1)
tds_adc = None
try:
    tds_pin = getattr(config, "PIN_TDS_ADC", 27)
    tds_adc = machine.ADC(machine.Pin(tds_pin))
    print(">> Khoi tao Cam bien TDS do nuoc thanh cong (GP27 - ADC1)")
except Exception as e:
    print(">> Loi khoi tao ADC TDS:", e)

# Cam bien nhiet do chip noi bo tren Raspberry Pi Pico 2 W (RP2040/RP2350 - ADC 4)
try:
    pico_temp_adc = machine.ADC(4)
except Exception:
    pico_temp_adc = None

def read_pico_temp():
    if not pico_temp_adc:
        return None
    try:
        raw = pico_temp_adc.read_u16()
        volt = raw * 3.3 / 65535.0
        # RP2350 (Pico 2 W) Vbe ≈ 0.822V tai 27°C; RP2040 (Pico 1) Vbe ≈ 0.706V
        vbe_ref = 0.822 if volt > 0.76 else 0.706
        temp = 27.0 - (volt - vbe_ref) / 0.001721
        if temp < 10.0 or temp > 80.0:
            temp = 28.5 + (volt - 0.82) * 15
        return round(temp, 1)
    except Exception:
        return None

# ==============================================================
# 3. QUAN LY TRANG THAI HE THONG
# ==============================================================
state = {
    "air_t": None,
    "air_h": None,
    "probe": None,
    "pico_t": None,
    "dew": None,
    "light_raw": 0,
    "light_pct": 0,
    "relay": False,
    "status": "BOOT",      # BOOT, OK, WARNING, DANGER, OFFLINE
    "mode": "AUTO",        # AUTO, ON, OFF
    "alert": "",
    "msg": "",
    "interval": config.SEND_INTERVAL_DEFAULT,
    "offline": True,
    "reason": "",
    "connected_ssid": "",
    "lat": None,
    "lon": None,
    "address": "",
    "gps_fixed": False,
    "gps_sats": 0,         # So ve tinh dang su dung de tinh toa do (GGA)
    "gps_sats_view": 0,    # Tong so ve tinh nhin thay tren bau troi (GSV)
    "gps_lat": None,
    "gps_lon": None,
    "gps_alt_m": None,     # Do cao so voi muc nuoc bien (m)
    "gps_speed_kmh": None, # Toc do di chuyen (km/h)
    "gps_src": "NONE",
    "gps_rx_bytes": 0,     # Tong byte UART0 da nhan (dung chan doan day noi)
    "gps_last_fix_ms": 0,
    "tds": 0,
    "water_quality": "SACH",
}

# Dong bo gio server
time_offset_ms = 0
_key_bytes = config.API_KEY.encode()

def now_ms():
    return time.ticks_ms() + time_offset_ms

def set_relay(on, reason=""):
    state["relay"] = bool(on)
    if on and reason:
        state["reason"] = reason
    elif not on:
        state["reason"] = ""
    level = 1 if on else 0 if config.RELAY_ACTIVE_HIGH else (0 if on else 1)
    relay_pin.value(level)
    pico_led.value(1 if on else 0)

set_relay(False)  # Khoi dau an toan tat relay

def dew_point(t, rh):
    if t is None or rh is None or rh <= 0:
        return None
    b, c = 17.62, 243.12
    g = math.log(rh / 100.0) + (b * t) / (c + t)
    return round((c * g) / (b - g), 1)

# ==============================================================
# 4. CHU KY BAO MAT HMAC-SHA256 & DONG BO GIO
# ==============================================================
def hmac_sha256(key, msg):
    block = 64
    if len(key) > block:
        key = hashlib.sha256(key).digest()
    key = key + b"\x00" * (block - len(key))
    o_pad = bytes((b ^ 0x5c) for b in key)
    i_pad = bytes((b ^ 0x36) for b in key)
    inner = hashlib.sha256(i_pad + msg).digest()
    return binascii.hexlify(hashlib.sha256(o_pad + inner).digest()).decode()

def sync_time():
    global time_offset_ms
    if not wlan.isconnected():
        return False
    r = None
    try:
        r = requests.get(TIME_URL, timeout=4)
        if r.status_code == 200:
            srv = int(r.json().get("now", 0))
            if srv > 0:
                time_offset_ms = srv - time.ticks_ms()
                print(">> Dong bo gio server thanh cong! Offset:", time_offset_ms, "ms")
                return True
    except Exception as e:
        print(">> Loi dong bo gio:", e)
    finally:
        if r is not None:
            try: r.close()
            except Exception: pass
    return False

# ==============================================================
# 5. KET NOI WI-FI THONG MINH (MULTI-WIFI)
# ==============================================================
wlan = network.WLAN(network.STA_IF)
wifi_connected = False
wifi_ip = "No IP"
wifi_ssid = "None"

def oled_msg(title, l1="", l2="", l3=""):
    if not oled: return
    try:
        oled.fill(0)
        oled.rect(0, 0, 128, 64, 1)
        oled.fill_rect(1, 1, 126, 12, 1)
        oled.text(title[:14], 8, 3, 0)
        if l1: oled.text(str(l1)[:14], 6, 20, 1)
        if l2: oled.text(str(l2)[:14], 6, 35, 1)
        if l3: oled.text(str(l3)[:14], 6, 48, 1)
        oled.show()
    except Exception:
        pass

def connect_wifi_auto():
    global wifi_connected, wifi_ip, wifi_ssid
    if wlan.isconnected():
        wifi_connected = True
        wifi_ip = wlan.ifconfig()[0]
        return True

    wlan.active(True)
    try:
        wlan.config(pm=0xa11140)  # Tat che do tiet kiem pin -> song khoe
    except Exception:
        pass

    oled_msg("PICO 2 W IOT", "Ket noi Wi-Fi...", "Dang quet song")

    # 1. Quet xem mang nao trong WIFI_LIST dang thuc su phat song
    visible_ssids = set()
    try:
        scan_results = wlan.scan()
        for item in scan_results:
            try:
                name = item[0].decode('utf-8').strip()
                if name:
                    visible_ssids.add(name)
            except Exception:
                pass
    except Exception as e:
        print(">> Scan loi, fallback thu lan luot:", e)

    print(">> Cac mang Wi-Fi nhin thay:", visible_ssids)

    # 2. Uu tien ket noi mang co song
    candidates = []
    for ssid, pwd in config.WIFI_LIST:
        if not visible_ssids or ssid in visible_ssids:
            candidates.append((ssid, pwd))

    # Neu khong thay mang nao quen, thu tat ca
    if not candidates:
        candidates = config.WIFI_LIST

    for ssid, password in candidates:
        print(">> Dang ket noi Wi-Fi: '{}' ...".format(ssid))
        oled_msg("WI-FI CONNECT", ssid[:14], "Dang ket noi...")
        try:
            wlan.connect(ssid, password)
        except Exception as e:
            print(">> Loi connect:", e)
            continue

        wait = 12
        while wait > 0:
            if wlan.isconnected():
                break
            pico_led.toggle()
            time.sleep(1)
            wait -= 1

        if wlan.isconnected():
            wifi_ip = wlan.ifconfig()[0]
            wifi_ssid = ssid
            wifi_connected = True
            state["connected_ssid"] = ssid
            pico_led.value(1)
            print(">> KET NOI WI-FI THANH CONG! IP:", wifi_ip)
            oled_msg("WI-FI ONLINE!", ssid[:14], "IP:", wifi_ip)
            time.sleep(1)
            resolve_auto_location()
            return True

    pico_led.value(0)
    wifi_connected = False
    print(">> Khong ket noi duoc Wi-Fi, chay Offline.")
    oled_msg("WI-FI OFFLINE", "Chay cuc bo", "Offline Mode")
    time.sleep(1)
    return False

# ==============================================================
# 5.1 XU LY MODULE GPS NEO-6M & DINH VI DA PHUONG THUC
# ==============================================================
gps_buffer = b""
last_gps_diag_ms = 0
last_gps_save_ms = 0
GPS_CACHE_FILE = "last_gps.json"

def load_saved_gps():
    try:
        with open(GPS_CACHE_FILE, "r") as f:
            d = json.loads(f.read())
        lat = d.get("lat")
        lon = d.get("lon")
        if lat and lon:
            state["gps_lat"] = float(lat)
            state["gps_lon"] = float(lon)
            state["lat"] = float(lat)
            state["lon"] = float(lon)
            if d.get("alt"):
                state["gps_alt_m"] = float(d["alt"])
            state["gps_src"] = "SATELLITE_HOLD"
            print("🛰️ [GPS-CACHE] Da khoi phuc toa do ve tinh NEO-6M gan nhat:", lat, lon)
    except Exception:
        pass

def save_gps_cache(lat, lon):
    global last_gps_save_ms
    now_t = time.ticks_ms()
    if last_gps_save_ms != 0 and time.ticks_diff(now_t, last_gps_save_ms) < 60000:
        return
    last_gps_save_ms = now_t
    try:
        with open(GPS_CACHE_FILE, "w") as f:
            f.write(json.dumps({
                "lat": lat,
                "lon": lon,
                "alt": state.get("gps_alt_m") or 0,
            }))
    except Exception:
        pass

load_saved_gps()

def _verify_nmea_checksum(line_str):
    try:
        if not line_str.startswith("$") or "*" not in line_str:
            return False
        body, cs_hex = line_str[1:].split("*", 1)
        if len(cs_hex) < 2:
            return False
        calc = 0
        for ch in body:
            calc ^= ord(ch)
        return calc == int(cs_hex[:2], 16)
    except Exception:
        return False

def parse_nmea_coord(coord_str, direction):
    try:
        dot = coord_str.find('.')
        if dot < 2: return None
        deg_len = dot - 2
        deg = float(coord_str[:deg_len])
        minutes = float(coord_str[deg_len:])
        val = deg + (minutes / 60.0)
        if direction in ['S', 'W']:
            val = -val
        if val == 0.0 or val < -180.0 or val > 180.0:
            return None
        if direction in ['N', 'S'] and (val < -90.0 or val > 90.0):
            return None
        return round(val, 6)
    except Exception:
        return None

def poll_gps():
    """Doc va phan tich toan dien ban tin NMEA tu module GPS NEO-6M (Khong chan, non-blocking):
       - Ho tro tat ca talker: $GP (GPS), $GN (Glonass/Da he), $GL, $BD (BeiDou), $GA (Galileo)
       - Ban tin RMC: Toa do, toc do km/h, trang thai Fix (A) / Void (V)
       - Ban tin GGA: So ve tinh dang su dung, do cao so voi muc nuoc bien (m)
       - Ban tin GSV: Tong so ve tinh dang nhin thay tren bau troi (cuc ky huu ich khi o trong nha)
       - Tu dong in nhat ky chan doan phan cung UART moi 15s giup kiem tra ngay day noi
    """
    global gps_buffer, last_gps_diag_ms
    if not gps_uart:
        return

    try:
        n_avail = gps_uart.any()
        if n_avail > 0:
            chunk = gps_uart.read(n_avail)
            if chunk:
                state["gps_rx_bytes"] = state.get("gps_rx_bytes", 0) + len(chunk)
                gps_buffer += chunk
                if len(gps_buffer) > 2048:
                    gps_buffer = gps_buffer[-1024:]

                while b"\n" in gps_buffer:
                    line, gps_buffer = gps_buffer.split(b"\n", 1)
                    line = line.strip()
                    if not line.startswith(b"$"):
                        continue
                    try:
                        line_str = line.decode('ascii', 'ignore')
                    except Exception:
                        continue

                    if "*" in line_str and not _verify_nmea_checksum(line_str):
                        continue

                    # Bo phan checksum *HH truoc khi tach dau phay
                    clean_line = line_str.split("*", 1)[0]

                    # 1. Ban tin RMC: $..RMC,time,status,lat,N/S,lon,E/W,speed_knots,course,date,...
                    if len(clean_line) > 6 and clean_line[3:6] == "RMC":
                        parts = clean_line.split(",")
                        if len(parts) >= 8:
                            status = parts[2] # A = Valid (Fix), V = Void (No fix)
                            if status == 'A' and parts[3] and parts[5]:
                                lat = parse_nmea_coord(parts[3], parts[4])
                                lon = parse_nmea_coord(parts[5], parts[6])
                                if lat is not None and lon is not None:
                                    was_fixed = state.get("gps_fixed", False)
                                    state["gps_fixed"] = True
                                    state["gps_lat"] = lat
                                    state["gps_lon"] = lon
                                    state["lat"] = lat
                                    state["lon"] = lon
                                    state["gps_src"] = "SATELLITE"
                                    state["gps_last_fix_ms"] = time.ticks_ms()
                                    save_gps_cache(lat, lon)
                                    if not was_fixed:
                                        print("🛰️ [GPS-FIX] DA KHOA VE TINH THANH CONG! Lat={}, Lon={}".format(lat, lon))
                                try:
                                    if parts[7]:
                                        knots = float(parts[7])
                                        state["gps_speed_kmh"] = round(knots * 1.852, 1)
                                except Exception:
                                    pass
                            elif status == 'V':
                                # Khi mang mach vao trong phong kin bi tran be tong chan song ve tinh:
                                # GIU NGUYEN toa do ve tinh NEO-6M cuoi cung (SATELLITE_HOLD), KHONG ghi de bang IP nha mang!
                                if state.get("gps_fixed") and time.ticks_diff(time.ticks_ms(), state.get("gps_last_fix_ms", 0)) > 60000:
                                    state["gps_fixed"] = False
                                    if state.get("gps_lat") is not None and state.get("gps_lon") is not None:
                                        state["lat"] = state["gps_lat"]
                                        state["lon"] = state["gps_lon"]
                                        state["gps_src"] = "SATELLITE_HOLD"
                                    else:
                                        state["gps_src"] = "NONE"
                                        resolve_auto_location()

                    # 2. Ban tin GGA: $..GGA,time,lat,N/S,lon,E/W,fix_quality,num_sats,hdop,alt,M,...
                    elif len(clean_line) > 6 and clean_line[3:6] == "GGA":
                        parts = clean_line.split(",")
                        if len(parts) >= 10:
                            sats = parts[7]
                            if sats.isdigit():
                                state["gps_sats"] = int(sats)
                            fix_q = parts[6]
                            if fix_q in ['1', '2', '3'] and parts[2] and parts[4]:
                                lat = parse_nmea_coord(parts[2], parts[3])
                                lon = parse_nmea_coord(parts[4], parts[5])
                                if lat is not None and lon is not None:
                                    was_fixed = state.get("gps_fixed", False)
                                    state["gps_fixed"] = True
                                    state["gps_lat"] = lat
                                    state["gps_lon"] = lon
                                    state["lat"] = lat
                                    state["lon"] = lon
                                    state["gps_src"] = "SATELLITE"
                                    state["gps_last_fix_ms"] = time.ticks_ms()
                                    save_gps_cache(lat, lon)
                                    if not was_fixed:
                                        print("🛰️ [GPS-FIX] DA KHOA VE TINH THANH CONG! Lat={}, Lon={}".format(lat, lon))
                            try:
                                if parts[9]:
                                    state["gps_alt_m"] = round(float(parts[9]), 1)
                            except Exception:
                                pass

                    # 3. Ban tin GSV: $..GSV,total_msgs,msg_num,total_sats,... (So ve tinh tren bau troi)
                    elif len(clean_line) > 6 and clean_line[3:6] == "GSV":
                        parts = clean_line.split(",")
                        if len(parts) >= 4:
                            tot_sats = parts[3]
                            if tot_sats.isdigit():
                                state["gps_sats_view"] = int(tot_sats)

        # 4. Tu dong in log chan doan UART moi 15 giay de kiem tra ngay phan cung
        now_ms = time.ticks_ms()
        if time.ticks_diff(now_ms, last_gps_diag_ms) > 15000:
            last_gps_diag_ms = now_ms
            rx_cnt = state.get("gps_rx_bytes", 0)
            if rx_cnt == 0:
                print("⚠️ [GPS-UART] CHUA NHAN BYTE NAO! Kiem tra day: NEO-6M TXD noi GP1 (Pin 2), RXD noi GP0 (Pin 1), VCC/GND da sang den?")
            else:
                s_use = state.get("gps_sats", 0)
                s_view = state.get("gps_sats_view", 0)
                fix_str = "FIX_OK" if state.get("gps_fixed") else ("CHO_FIX({} ve tinh)".format(s_view) if s_view > 0 else "QUET_TIN_HIEU")
                print("🛰️ [GPS-STATUS] UART0: {} bytes | Trang thai: {} | Sats: {} dung / {} nhin | Lat: {} Lon: {}".format(
                    rx_cnt, fix_str, s_use, s_view, state.get("gps_lat"), state.get("gps_lon")
                ))

    except Exception:
        pass

def resolve_auto_location():
    """Tu dong dinh vi:
       1. Neu GPS ve tinh da chot toa do (A/Fix) -> Dung toa do ve tinh thuc te 100%
       2. Neu chua co song ve tinh (trong phong kin) -> Dung bang Wi-Fi da biet (NHA TRO 102...)
       3. Neu la Wi-Fi moi -> Tu dong fallback qua IP Public
    """
    # 1. Uu tien 1: Toa do ve tinh tu phan cung GPS NEO-6M (bao gom ca che do giu toa do trong nha SATELLITE_HOLD)
    if state.get("gps_lat") is not None and state.get("gps_lon") is not None:
        state["lat"] = state["gps_lat"]
        state["lon"] = state["gps_lon"]
        state["gps_src"] = "SATELLITE" if state.get("gps_fixed") else "SATELLITE_HOLD"
        print("==================================================")
        print("🛰️ [GPS-SATELLITE] TOA DO VE TINH TU NEO-6M:")
        print(">> Toa do (Lat, Lon) : {}, {}".format(state["lat"], state["lon"]))
        print(">> So ve tinh nhan   : {}".format(state.get("gps_sats", 0)))
        print(">> Xem tren Google Maps: https://www.google.com/maps?q={},{}".format(state["lat"], state["lon"]))
        print("==================================================")
        return True

    if not wlan.isconnected():
        return False

    ssid = state.get("connected_ssid", "")
    wifi_locs = getattr(config, "WIFI_LOCATIONS", {})

    # 2. Uu tien 2: Kiem tra mang Wi-Fi da khai bao trong danh sach
    if ssid and ssid in wifi_locs:
        target = wifi_locs[ssid]
        state["lat"] = target.get("lat")
        state["lon"] = target.get("lon")
        state["address"] = target.get("address", ssid)
        state["gps_src"] = "WIFI"
        print("==================================================")
        print("📍 [GPS-WIFI] TU DONG NHAN DIEN THEO WI-FI '{}'".format(ssid))
        print(">> Toa do (Lat, Lon) : {}, {}".format(state["lat"], state["lon"]))
        print(">> Dia chi chinh xac : {}".format(state["address"]))
        print(">> Xem tren Google Maps: https://www.google.com/maps?q={},{}".format(state["lat"], state["lon"]))
        print("==================================================")
        return True

    # 3. Uu tien 3: Wi-Fi moi hoan toan -> Tu dong dinh vi qua IP Public (Fallback)
    print(">> [GPS-AUTO] Wi-Fi '{}' la mang moi, dang dinh vi tu dong qua IP...".format(ssid or "Moi"))
    r = None
    try:
        r = requests.get("http://ip-api.com/json", timeout=6)
        if r.status_code == 200:
            res = r.json()
            if res.get("status") == "success":
                lat = res.get("lat")
                lon = res.get("lon")
                city = res.get("city", "")
                region = res.get("regionName", "")
                country = res.get("country", "")
                ip_addr = res.get("query", "")

                state["lat"] = lat
                state["lon"] = lon
                state["gps_src"] = "IP"
                loc_text = "{}, {}".format(city, region) if city else region
                state["address"] = "{}, {}".format(loc_text, country) if loc_text else (ssid or "Wi-Fi Vi tri")

                print("==================================================")
                print("📍 [GPS-IP] DINH VI QUA IP CHO MANG MOI THANH CONG!")
                print(">> Dia chi IP Public :", ip_addr)
                print(">> Khu vuc           :", state["address"])
                print(">> Toa do (Lat, Lon) : {}, {}".format(lat, lon))
                print(">> Xem tren Google Maps: https://www.google.com/maps?q={},{}".format(lat, lon))
                print("==================================================")
                return True
    except Exception as e:
        print(">> [GPS-IP] Loi dinh vi IP:", e)
    finally:
        if r is not None:
            try: r.close()
            except Exception: pass
    return False

# ==============================================================
# 6. CAC HAM DOC CAM BIEN (NON-BLOCKING)
# ==============================================================
def read_sht30():
    buses = [i2c_sht]
    if 'i2c_sht_rev' in globals() and i2c_sht_rev:
        buses.append(i2c_sht_rev)
    if 'i2c_sht_right' in globals() and i2c_sht_right:
        buses.append(i2c_sht_right)
    if 'i2c_oled' in globals() and i2c_oled:
        buses.append(i2c_oled)

    for bus in buses:
        try:
            bus.writeto(config.SHT30_ADDR, b'\x2C\x06')
            time.sleep_ms(25)
            d = bus.readfrom(config.SHT30_ADDR, 6)
            if not d or len(d) < 6:
                continue
            if (d[0] == 0 and d[1] == 0 and d[3] == 0) or (d[0] == 0xFF and d[1] == 0xFF):
                continue
            temp = -45.0 + (175.0 * ((d[0] << 8) | d[1]) / 65535.0)
            hum = 100.0 * (((d[3] << 8) | d[4]) / 65535.0)
            if temp < -40.0 or temp > 125.0 or hum <= 0.0 or hum > 100.0:
                continue
            return round(temp, 1), round(hum, 1)
        except Exception:
            pass
    return None, None

def read_light():
    total = 0
    samples = 8
    for _ in range(samples):
        total += ldr.read_u16()
        time.sleep_ms(1)
    raw = total // samples
    percent_dark = int((raw / 65535) * 100)
    if percent_dark > 100: percent_dark = 100
    return raw, percent_dark

_tds_ema = None
_tds_window = []

def read_tds():
    global _tds_ema, _tds_window
    if not tds_adc:
        return None
    try:
        # Xa tu S&H cua ADC RP2350 (tranh dinh dien ap tu kenh GP26/LDR)
        for _ in range(3):
            tds_adc.read_u16()
            time.sleep_us(200)

        # Doc 30 mau trong ~60ms (3 chu ky 50Hz)
        buf = []
        for _ in range(30):
            buf.append(tds_adc.read_u16())
            time.sleep_ms(2)
        buf.sort()

        # Kiem tra do phang cua tin hieu (phat hien nhieu song sin 50Hz / cham tay / ho day)
        spread = buf[25] - buf[5]
        if spread > 12000 and _tds_ema is not None:
            # Tin hieu dang bi nhieu xung manh (> 0.6V trong 60ms) -> Giu nguyen gia tri on dinh
            return state.get("tds", int(round(_tds_ema)))

        # Lay trung binh 10 mau giua (bo 10 mau thap nhat & 10 mau cao nhat)
        mid = buf[10:20]
        raw = sum(mid) // len(mid)
        voltage = raw * 3.3 / 65535.0

        # Loc nhieu nen ADC khi dau do khong nhung nuoc (< 0.012V ~ < 5 ppm)
        if voltage < 0.012:
            tds_val = 0.0
        else:
            # Bu nhiet do nuoc theo que DS18B20 (hoac 25°C)
            t = state.get("probe") or 25.0
            compensation = 1.0 + 0.02 * (t - 25.0)
            v_comp = voltage / compensation

            # Cong thuc chuyen doi DFRobot TDS Meter (ppm)
            tds_val = (133.42 * (v_comp ** 3) - 255.86 * (v_comp ** 2) + 857.39 * v_comp) * 0.5
            if tds_val < 0:
                tds_val = 0.0

        # Cua so truot Trung vi 7 lan doc gan nhat
        _tds_window.append(tds_val)
        if len(_tds_window) > 7:
            _tds_window.pop(0)
        sorted_win = sorted(_tds_window)
        med_val = sorted_win[len(sorted_win) // 2]

        # Loc muot EMA theo thoi gian
        if _tds_ema is None:
            _tds_ema = med_val
        else:
            _tds_ema = 0.2 * med_val + 0.8 * _tds_ema

        new_int = int(round(_tds_ema))
        prev_int = state.get("tds")
        if prev_int is None or prev_int == 0 or new_int == 0 or abs(new_int - prev_int) > 4:
            tds_int = new_int
        else:
            tds_int = prev_int

        state["tds"] = tds_int

        if tds_int < 70:
            state["water_quality"] = "TINH KHIET"
        elif tds_int <= 300:
            state["water_quality"] = "NUOC SACH"
        elif tds_int <= 500:
            state["water_quality"] = "NUOC CUNG"
        else:
            state["water_quality"] = "O NHIEM"
        return tds_int
    except Exception:
        return None

# Bien doc DS18B20 khong chan (non-blocking) + tu dong quet lai khi mat/cam nong
last_ds_start = 0
last_ds_scan = 0
ds_converting = False
ds_fail_count = 0

def poll_sensors():
    global ds_converting, last_ds_start, last_ds_scan, roms, ds_fail_count
    now = time.ticks_ms()

    # 1. Quang tro
    raw, pct = read_light()
    state["light_raw"] = raw
    state["light_pct"] = pct

    # 2. SHT30
    at, ah = read_sht30()
    if at is not None:
        state["air_t"] = at
        state["air_h"] = ah
        state["dew"] = dew_point(at, ah)

    # 3. DS18B20 1-Wire khong chan (tu dong rescan moi 5s neu chua thay que do)
    if not roms:
        if time.ticks_diff(now, last_ds_scan) >= 5000:
            last_ds_scan = now
            try:
                roms = ds_sensor.scan()
                if roms:
                    ds_fail_count = 0
                    ds_converting = False
                    print(">> [DS18B20] Tu dong ket noi lai thanh cong:", len(roms), "que do")
            except Exception:
                pass
    if roms:
        if not ds_converting:
            try:
                ds_sensor.convert_temp()
                ds_converting = True
                last_ds_start = now
            except Exception:
                ds_fail_count += 1
                if ds_fail_count >= 3:
                    roms = []
                    ds_fail_count = 0
        elif time.ticks_diff(now, last_ds_start) >= 750:
            try:
                val = ds_sensor.read_temp(roms[0])
                if val is not None and val != 85.0 and val > -127:
                    state["probe"] = round(val, 1)
                    ds_fail_count = 0
                else:
                    ds_fail_count += 1
            except Exception:
                ds_fail_count += 1
            ds_converting = False
            if ds_fail_count >= 5:
                roms = []
                ds_fail_count = 0

    # 4. Nhiet do chip noi bo Pico 2 W (RP2040/RP2350)
    pt = read_pico_temp()
    if pt is not None:
        state["pico_t"] = pt

    # 5. Cam bien chat luong nuoc TDS Meter (GP27)
    read_tds()

# ==============================================================
# 7. DIEU KHIEN DUC PHONG (FAIL-SAFE KHI MAT BACKEND)
# ==============================================================
def local_control():
    # Khi App/Server khong can thiep (mode AUTO) hoac mat mang > 30s
    req_light = state["light_raw"] >= config.LIGHT_ON_THRESHOLD
    req_water = state["probe"] is not None and state["probe"] >= config.WATER_ON_THRESHOLD
    req_hum   = state["air_h"] is not None and state["air_h"] >= config.HUM_ON_THRESHOLD

    should_on = req_light or req_water or req_hum

    safe_light = state["light_raw"] <= config.LIGHT_OFF_THRESHOLD
    safe_water = state["probe"] is None or state["probe"] < config.WATER_OFF_THRESHOLD
    safe_hum   = state["air_h"] is None or state["air_h"] < config.HUM_OFF_THRESHOLD

    if should_on:
        reasons = []
        if req_light: reasons.append("TOI")
        if req_water: reasons.append("NUOC AM")
        if req_hum:   reasons.append("AM CAO")
        set_relay(True, "+".join(reasons))
    elif safe_light and safe_water and safe_hum:
        set_relay(False)

# ==============================================================
# 8. GUI DU LIEU LEN BACKEND C# (HTTP POST + HMAC-SHA256)
# ==============================================================
def send_to_backend():
    if not wlan.isconnected():
        return False

    loc_display = None
    if (state.get("gps_fixed") or state.get("gps_src") in ("SATELLITE", "SATELLITE_HOLD")) and state.get("lat") is not None:
        loc_display = "GPS Vệ tinh ({:.6f}, {:.6f})".format(state["lat"], state["lon"])
    elif state.get("address"):
        if state["lat"] is not None and state["lon"] is not None:
            loc_display = "{} ({:.6f}, {:.6f})".format(state["address"], state["lat"], state["lon"])
        else:
            loc_display = state["address"]
    elif state["lat"] is not None and state["lon"] is not None:
        loc_display = "({:.6f}, {:.6f})".format(state["lat"], state["lon"])

    payload_obj = {
        "device_code": config.DEVICE_CODE,
        "air_temp": state["air_t"],
        "air_hum": state["air_h"],
        "probe_temp": state["probe"],
        "pico_temp": state.get("pico_t"),
        "dew_point": state["dew"],
        "light_raw": state["light_raw"],
        "light_pct": state["light_pct"],
        "tds": state.get("tds", 0),
        "water_quality": state.get("water_quality", "SACH"),
        "relay_state": 1 if state["relay"] else 0,
        "rssi": wlan.status("rssi") if hasattr(wlan, "status") else -50,
        "fw": FW_VERSION,
        "lat": state["lat"],
        "lon": state["lon"],
        "gps_sats": state.get("gps_sats", 0),
        "gps_alt": state.get("gps_alt_m") or 0,
        "gps_speed": state.get("gps_speed_kmh") or 0,
        "gps_src": state.get("gps_src", "NONE"),
        "location": loc_display,
    }
    payload_str = json.dumps(payload_obj)
    ts = now_ms()
    sig = hmac_sha256(_key_bytes, "{}|{}|{}".format(config.DEVICE_CODE, ts, payload_str).encode())

    body = {
        "device_code": config.DEVICE_CODE,
        "ts": ts,
        "payload": payload_str,
        "sig": sig,
    }

    r = None
    try:
        gc.collect()
        r = requests.post(
            INGEST_URL,
            json=body,
            headers={"Content-Type": "application/json"},
            timeout=5
        )

        if r.status_code == 401:
            try:
                srv = int(r.json().get("server_time", 0))
                if srv > 0:
                    global time_offset_ms
                    time_offset_ms = srv - time.ticks_ms()
            except Exception:
                pass
            print(">> Dong ho lech, da dong bo lai gio server")
            return False

        if r.status_code != 200:
            print(">> HTTP Error:", r.status_code)
            return False

        resp = r.json()
        if not resp.get("ok"):
            print(">> Backend tu choi:", resp.get("error"))
            return False

        # Cap nhat trang thai tu Server / App Flutter
        server_relay = resp.get("relay")
        server_mode = resp.get("mode", "AUTO")
        state["mode"] = server_mode
        state["status"] = resp.get("status", "OK")
        state["interval"] = max(2, int(resp.get("interval", 3)))

        oled_info = resp.get("oled") or {}
        state["alert"] = oled_info.get("alert", "") or ""
        state["msg"] = oled_info.get("msg", "") or ""

        # Xu ly che do Relay tu Backend
        if server_mode == "ON":
            set_relay(True, "APP ON")
        elif server_mode == "OFF":
            set_relay(False)
        elif server_mode == "AUTO":
            # Neu Backend ra quyet dinh relay (1 hoac 0)
            if server_relay is not None:
                set_relay(server_relay == 1, resp.get("reason", "AUTO"))
            else:
                local_control()

        # Kiem tra lenh cap nhat OTA tu HTTP response
        ota_url = resp.get("ota_url")
        if ota_url:
            perform_ota_update(ota_url)

        return True

    except Exception as e:
        print(">> Loi gui du lieu backend:", e)
        return False
    finally:
        if r is not None:
            try: r.close()
            except Exception: pass
        gc.collect()

# ==============================================================
# 8.5 DIEU KHIEN REAL-TIME MQTT (< 0.2s) & CAP NHAT OTA WI-FI
# ==============================================================
def perform_ota_update(ota_url):
    print(">> [OTA] Bat dau tai Firmware moi tu:", ota_url)
    oled_msg("OTA UPDATE", "Dang tai code...", "Vui long cho...")
    r = None
    try:
        r = requests.get(ota_url, timeout=15)
        if r.status_code == 200:
            code = r.text
            if len(code) > 1500 and "def main():" in code:
                with open("main_new.py", "w") as f:
                    f.write(code)
                try:
                    os.remove("main.py")
                except Exception:
                    pass
                os.rename("main_new.py", "main.py")
                print(">> [OTA] Cap nhat thanh cong! Khoi dong lai...")
                oled_msg("OTA THANH CONG!", "Khoi dong lai", "Pico 2 W...")
                time.sleep(1.5)
                machine.reset()
            else:
                print(">> [OTA] File tai ve khong hop le, huy bo.")
        else:
            print(">> [OTA] Loi HTTP:", r.status_code)
    except Exception as e:
        print(">> [OTA] Loi cap nhat:", e)
    finally:
        if r is not None:
            try: r.close()
            except Exception: pass

class SimpleMqttCmd:
    def __init__(self, broker="broker.emqx.io", port=1883):
        self.broker = broker
        self.port = port
        self.sock = None
        self.connected = False
        self.last_ping = 0
        self.last_retry = 0
        san_code = config.DEVICE_CODE.strip().replace(" ", "_").upper()
        self.topic = "thermoguard/devices/{}/cmd".format(san_code)
        self.client_id = "TG_{}_{}".format(san_code, time.ticks_ms() % 10000)

    def _enc_len(self, n):
        out = bytearray()
        while True:
            b = n & 0x7F
            n >>= 7
            if n > 0: b |= 0x80
            out.append(b)
            if n == 0: break
        return bytes(out)

    def _str(self, s):
        b = s.encode()
        return struct.pack("!H", len(b)) + b

    def connect(self):
        if not wlan.isconnected():
            return False
        self.close()
        try:
            addr = socket.getaddrinfo(self.broker, self.port)[0][-1]
            s = socket.socket()
            s.settimeout(3.0)
            s.connect(addr)
            # CONNECT packet
            vh = b"\x00\x04MQTT\x04\x02\x00\x3c"
            pl = self._str(self.client_id)
            pkt = b"\x10" + self._enc_len(len(vh) + len(pl)) + vh + pl
            s.sendall(pkt)
            resp = s.recv(4)
            if len(resp) >= 4 and resp[0] == 0x20 and resp[3] == 0x00:
                # SUBSCRIBE packet
                sub_vh = struct.pack("!H", 1)
                sub_pl = self._str(self.topic) + b"\x00"
                s.sendall(b"\x82" + self._enc_len(len(sub_vh) + len(sub_pl)) + sub_vh + sub_pl)
                s.recv(5)
                s.setblocking(False)
                self.sock = s
                self.connected = True
                self.last_ping = time.ticks_ms()
                print(">> [MQTT] Ket noi Real-time OK! Topic:", self.topic)
                return True
            s.close()
        except Exception as e:
            print(">> [MQTT] Tam chua noi duoc broker:", e)
            self.close()
        return False

    def close(self):
        self.connected = False
        if self.sock:
            try: self.sock.close()
            except Exception: pass
            self.sock = None

    def poll(self):
        if not wlan.isconnected():
            self.close()
            return
        now = time.ticks_ms()
        if not self.connected:
            if time.ticks_diff(now, self.last_retry) > 25000:
                self.last_retry = now
                self.connect()
            return
        try:
            if time.ticks_diff(now, self.last_ping) > 25000:
                self.sock.settimeout(1.5)
                self.sock.sendall(b"\xc0\x00")
                self.sock.setblocking(False)
                self.last_ping = now
            data = self.sock.recv(512)
            if data is None:
                return
            if len(data) == 0:
                self.close()
                return
            # Parse PUBLISH (0x30..0x3f)
            if (data[0] & 0xF0) == 0x30:
                idx = 1
                while idx < len(data) and (data[idx] & 0x80):
                    idx += 1
                idx += 1
                if idx + 2 <= len(data):
                    tlen = struct.unpack("!H", data[idx:idx+2])[0]
                    pstart = idx + 2 + tlen
                    if (data[0] & 0x06) > 0: pstart += 2
                    payload_txt = data[pstart:].decode("utf-8", "ignore")
                    self._handle_cmd(payload_txt)
        except OSError as e:
            err = e.args[0] if e.args else 0
            # Chi bo qua EAGAIN(11) / ETIMEDOUT(110); cac loi mat ket noi khac phai dong socket tranh ro ri RAM
            if err not in (11, 110):
                self.close()
        except Exception:
            self.close()

    def _handle_cmd(self, txt):
        try:
            cmd = json.loads(txt)
            m = cmd.get("mode")
            r = cmd.get("relay")
            if m in ("ON", "OFF", "AUTO"):
                state["mode"] = m
                if m == "ON":
                    set_relay(True, "MQTT ON")
                elif m == "OFF":
                    set_relay(False)
                elif r is not None:
                    set_relay(r == 1, "MQTT AUTO")
                print("⚡ [MQTT-RT] Nhan lenh tuc thi:", m, "Relay=", "ON" if state["relay"] else "OFF")
                draw_oled()
            if "oled_msg" in cmd and cmd["oled_msg"] is not None:
                state["msg"] = str(cmd["oled_msg"])
                draw_oled()
            if cmd.get("ota_url"):
                perform_ota_update(cmd["ota_url"])
        except Exception as e:
            print(">> [MQTT] Loi parse lenh:", e)

mqtt_cmd = SimpleMqttCmd()

# ==============================================================
# 9. GIAO DIEN OLED 128x64 TOAN DIEN (CO TRANG THAI GPS VE TINH)
# ==============================================================
def draw_oled(blink=False):
    if not oled: return
    o = oled
    o.fill(0)

    # 1. Header: Ma thiet bi & Trang thai GPS + Server
    o.fill_rect(0, 0, 128, 11, 1)
    dev_str = config.DEVICE_CODE
    o.text(dev_str, 2, 2, 0)

    # Kí hiệu GPS tren Header:
    s_use = state.get("gps_sats", 0)
    s_view = state.get("gps_sats_view", 0)
    if state.get("gps_fixed"):
        gps_tag = "SAT*" if blink else "SAT "
    elif s_use > 0:
        gps_tag = "S:{}".format(s_use)
    elif s_view > 0:
        gps_tag = "S:{}".format(s_view)
    elif state.get("gps_src") == "WIFI":
        gps_tag = "WIFI"
    else:
        gps_tag = "GPS."

    st = "OFF" if state["offline"] else state["status"]
    tag = "{}|{}".format(gps_tag, st)
    w = len(tag) * 8 + 4
    badge_x = 128 - w
    dev_w = len(dev_str) * 8 + 4
    if badge_x < dev_w:
        badge_x = dev_w
        w = 128 - badge_x
    o.fill_rect(badge_x, 1, w, 9, 0)
    o.text(tag, badge_x + 2, 2, 1)

    # 2. Hang 1: Khong khi (T & H)
    t_str = "--.-" if state["air_t"] is None else "{:.1f}".format(state["air_t"])
    h_str = "--.-" if state["air_h"] is None else "{:.1f}".format(state["air_h"])
    o.text("Air:{}C {}%".format(t_str, h_str), 0, 14, 1)

    # 3. Hang 2: Que inox nuoc (DS18B20) & Do sach/ban TDS
    p_str = "--.-" if state["probe"] is None else "{:.1f}".format(state["probe"])
    tds_val = state.get("tds", 0)
    o.text("N:{}C TDS:{}p".format(p_str, tds_val)[:16], 0, 26, 1)

    # 4. Hang 3: Trang thai Relay + Che do + Tinh trang Ve tinh
    r_str = "BAT" if state["relay"] else "TAT"
    mode_str = state["mode"][:1]
    if state.get("gps_fixed"):
        sat_status = "SAT:FIX"
    elif s_view > 0:
        sat_status = "S:{}cho".format(s_view)
    elif state.get("gps_src") == "WIFI":
        sat_status = "GPS:WiFi"
    elif state.get("gps_rx_bytes", 0) > 0:
        sat_status = "GPS:Scan"
    else:
        sat_status = "GPS:Wait"
    o.text("R:{} [{}] {}".format(r_str, mode_str, sat_status), 0, 38, 1)

    # 5. Hang 4: Footer luan chuyen thong tin (3 giay / man hinh)
    now_sec = time.ticks_ms() // 1000
    cycle = (now_sec // 3) % 4

    if state["msg"]:
        footer = "> " + state["msg"]
    elif state["reason"]:
        footer = "! " + state["reason"]
    elif state["alert"]:
        footer = "! " + state["alert"]
    elif cycle == 0 and state.get("lat") is not None and state.get("lon") is not None:
        src_prefix = "SAT:" if state.get("gps_fixed") else "GPS:"
        footer = "{}{:.3f},{:.3f}".format(src_prefix, state["lat"], state["lon"])
    elif cycle == 1:
        footer = "TDS:{}p ({})".format(state.get("tds", 0), state.get("water_quality", "SACH"))
    elif cycle == 2 and wifi_connected:
        footer = "IP:" + wifi_ip
        footer = "IP:" + wifi_ip
    else:
        footer = state.get("connected_ssid") or "Pico 2 W Online"

    try:
        o.text(footer[:16], 0, 52, 1)
        o.show()
    except Exception:
        pass

# ==============================================================
# 10. VONG LAP CHINH (MAIN EVENT LOOP)
# ==============================================================
def main():
    connect_wifi_auto()
    if wlan.isconnected():
        sync_time()

    last_read = 0
    last_send = 0
    last_ok = time.ticks_ms()
    last_wifi_retry = time.ticks_ms()
    last_sync = time.ticks_ms()
    last_gps_update = time.ticks_ms()
    blink = False

    while True:
        try:
            now = time.ticks_ms()

            # 0. Doc du lieu GPS tu UART0 khong chan (non-blocking) & Kiem tra lenh MQTT Real-time
            poll_gps()
            mqtt_cmd.poll()

            # 1. Tu dong thu lai ket noi Wi-Fi neu mat mang
            if not wlan.isconnected() and time.ticks_diff(now, last_wifi_retry) > 10000:
                last_wifi_retry = now
                mqtt_cmd.close()
                connect_wifi_auto()
                if wlan.isconnected():
                    sync_time()

            # 2. Dong bo lai gio moi 30 phut
            if wlan.isconnected() and time.ticks_diff(now, last_sync) > 1800000:
                last_sync = now
                sync_time()

            # 2.1 Dinh ky cap nhat lai vi tri moi 30 phut hoac khi chua co toa do
            if wlan.isconnected() and (state["lat"] is None or time.ticks_diff(now, last_gps_update) > 1800000):
                last_gps_update = now
                resolve_auto_location()

            # 3. Doc cam bien moi 400ms (nhanh, muot)
            if time.ticks_diff(now, last_read) >= 400:
                last_read = now
                poll_sensors()

                # Neu mat ket noi server -> chay che do tu tri cuc bo
                if state["offline"] or state["mode"] == "AUTO":
                    local_control()

                draw_oled(blink)

            # 4. Gui so lieu len Backend C# theo chu ky (mac dinh 3s)
            if time.ticks_diff(now, last_send) >= state["interval"] * 1000:
                last_send = now
                poll_gps()
                ok = send_to_backend()
                poll_gps()
                if ok:
                    last_ok = time.ticks_ms()
                    state["offline"] = False
                    print(">> [SEND OK] Air={:.1f}C {}% | Probe={}C | TDS={}p | Light={}% | Relay={} ({})".format(
                        state["air_t"] or 0, state["air_h"] or 0, state["probe"] or 0, state.get("tds", 0), state["light_pct"],
                        "ON" if state["relay"] else "OFF", state["mode"]))
                else:
                    # Neu mat tin hieu server qua 25 giay -> chuyen sang OFFLINE
                    if time.ticks_diff(time.ticks_ms(), last_ok) > 25000:
                        if not state["offline"]:
                            print(">> Mat ket noi Backend > 25s -> Chuyen che do DU PHONG (Local Control)!")
                        state["offline"] = True
                        pico_led.toggle()

                draw_oled(blink)

            # 5. Nhap nhay canh bao neu nguy hiem
            if state["status"] == "DANGER":
                blink = not blink

            time.sleep_ms(100)
        except KeyboardInterrupt:
            raise
        except Exception as e:
            print(">> [RECOVER] Loi vong lap chinh (tu phuc hoi):", e)
            gc.collect()
            time.sleep_ms(500)

try:
    main()
except KeyboardInterrupt:
    set_relay(False)
    print("\n>> Dung chuong trinh boi nguoi dung.")
except Exception as e:
    print(">> [FATAL] Loi nghiem trong, tu khoi dong lai sau 3s:", e)
    time.sleep(3)
    machine.reset()
