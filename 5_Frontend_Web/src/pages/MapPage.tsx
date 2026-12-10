import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { ExternalLink, Flame, Layers, MapPin, Navigation, Radio } from 'lucide-react';
import { useSession } from '../context/SessionContext';
import { parseCoordinates } from '../types/models';
import type { Station } from '../types/models';

interface Props {
  onSelectStation: (s: Station) => void;
}

export const MapPage: React.FC<Props> = ({ onSelectStation }) => {
  const { stations } = useSession();
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [showHeatmap, setShowHeatmap] = useState(true);
  const [selected, setSelected] = useState<Station | null>(stations[0] || null);

  useEffect(() => {
    if (!selected && stations.length > 0) {
      setSelected(stations[0]);
    }
  }, [stations, selected]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [10.822, 106.6257],
      zoom: 14,
      zoomControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const bounds: [number, number][] = [];

    stations.forEach((s, idx) => {
      const geo = parseCoordinates(s.location);
      // Nếu các trạm trùng tọa độ y hệt, dịch nhẹ ~0.0005 độ để không chồng khít lên nhau
      const lat = geo.lat + (idx > 0 && !geo.hasCoords ? idx * 0.002 : 0);
      const lon = geo.lon + (idx > 0 && !geo.hasCoords ? idx * 0.002 : 0);
      bounds.push([lat, lon]);

      const temp = s.air_temp ?? 30;
      const color = !s.online
        ? '#64748B'
        : temp >= 38
        ? '#F43F5E'
        : temp >= 33
        ? '#FB923C'
        : '#38BDF8';

      if (showHeatmap) {
        L.circle([lat, lon], {
          radius: 420,
          color: color,
          weight: 1,
          fillColor: color,
          fillOpacity: 0.18,
        }).addTo(group);
        L.circle([lat, lon], {
          radius: 170,
          color: color,
          weight: 0,
          fillColor: color,
          fillOpacity: 0.32,
        }).addTo(group);
      }

      const marker = L.circleMarker([lat, lon], {
        radius: 10,
        color: '#FFFFFF',
        weight: 2.5,
        fillColor: color,
        fillOpacity: 1,
      }).addTo(group);

      marker.bindPopup(
        `<div style="min-width:170px">
          <div style="font-weight:800;font-size:14px;color:#fff">${s.name}</div>
          <div style="font-size:11px;color:#38BDF8;margin-bottom:6px">${s.device_code || 'IoT Node'} · ${s.online ? 'ONLINE' : 'OFFLINE'}</div>
          <div style="font-size:12px;color:#E2E8F0">🌡️ KK: <b>${s.air_temp?.toFixed(1) ?? '--'}°C</b> · 💧 <b>${s.air_hum?.toFixed(0) ?? '--'}%</b></div>
          ${s.probe_temp != null ? `<div style="font-size:12px;color:#FB923C">🔥 Nước: <b>${s.probe_temp.toFixed(1)}°C</b></div>` : ''}
          ${s.tds != null ? `<div style="font-size:12px;color:#2DD4BF">🧪 TDS: <b>${s.tds} ppm</b></div>` : ''}
        </div>`
      );
      marker.on('click', () => setSelected(s));
    });

    if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [55, 55], maxZoom: 15 });
    }
  }, [stations, showHeatmap]);

  const focusStation = (s: Station) => {
    setSelected(s);
    const geo = parseCoordinates(s.location);
    mapRef.current?.flyTo([geo.lat, geo.lon], 16, { duration: 0.8 });
  };

  return (
    <div className="grid xl:grid-cols-12 gap-5">
      {/* Map Canvas */}
      <div className="xl:col-span-8 tg-card overflow-hidden flex flex-col">
        <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <MapPin className="w-5 h-5 text-sky-400" />
              Bản đồ GIS Đa Trạm & Lớp Nhiệt độ Heatmap
            </h3>
            <p className="text-xs text-slate-400">
              Đồng bộ tọa độ GPS NEO-6M / Wi-Fi / IP thực tế từ Raspberry Pi Pico 2 W & ESP32
            </p>
          </div>
          <button
            onClick={() => setShowHeatmap(!showHeatmap)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer ${
              showHeatmap
                ? 'bg-orange-500/15 border-orange-500/40 text-orange-300'
                : 'bg-[#141C26] border-slate-700 text-slate-400'
            }`}
          >
            <Layers className="w-4 h-4" />
            {showHeatmap ? 'Heatmap: BẬT' : 'Heatmap: TẮT'}
          </button>
        </div>

        <div ref={mapContainerRef} className="w-full h-[540px] tg-dark-map" />
      </div>

      {/* Station List Sidebar */}
      <div className="xl:col-span-4 space-y-4">
        <div className="tg-card p-4">
          <h4 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
            <Radio className="w-4 h-4 text-sky-400" />
            Danh sách Tọa độ Trạm ({stations.length})
          </h4>
          <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
            {stations.map((s) => {
              const geo = parseCoordinates(s.location);
              const isSel = selected?.id === s.id;
              return (
                <div
                  key={s.id}
                  onClick={() => focusStation(s)}
                  className={`p-3.5 rounded-xl border cursor-pointer transition ${
                    isSel
                      ? 'bg-sky-500/12 border-sky-400/45'
                      : 'bg-[#141C26] border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-white">{s.name}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        s.online ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700 text-slate-400'
                      }`}
                    >
                      {s.online ? 'ONLINE' : 'OFFLINE'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 mt-1 truncate">{geo.address}</div>
                  <div className="flex items-center justify-between text-[11px] font-mono-num text-sky-300 mt-1.5">
                    <span>{geo.lat.toFixed(4)}, {geo.lon.toFixed(4)}</span>
                    <span className="text-orange-300 flex items-center gap-1">
                      <Flame className="w-3 h-3" /> {s.air_temp?.toFixed(1) ?? '--'}°C
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {selected && (
          <div className="tg-card p-5 space-y-3">
            <div className="text-xs font-semibold uppercase text-slate-400">Trạm đang chọn</div>
            <div className="text-lg font-extrabold text-white">{selected.name}</div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-[#141C26]">
                <span className="text-slate-400 block">Không khí</span>
                <strong className="text-sky-300 font-mono-num text-base">{selected.air_temp?.toFixed(1) ?? '--'}°C</strong>
              </div>
              <div className="p-2.5 rounded-xl bg-[#141C26]">
                <span className="text-slate-400 block">Độ ẩm</span>
                <strong className="text-violet-300 font-mono-num text-base">{selected.air_hum?.toFixed(1) ?? '--'}%</strong>
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => onSelectStation(selected)}
                className="flex-1 py-2.5 rounded-xl bg-sky-500 text-[#04131D] font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-sky-400 cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5" /> Mở chi tiết trạm
              </button>
              <a
                href={`https://www.google.com/maps?q=${parseCoordinates(selected.location).lat},${parseCoordinates(selected.location).lon}`}
                target="_blank"
                rel="noreferrer"
                className="px-3.5 py-2.5 rounded-xl bg-[#141C26] border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1 hover:border-sky-400"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Maps
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
