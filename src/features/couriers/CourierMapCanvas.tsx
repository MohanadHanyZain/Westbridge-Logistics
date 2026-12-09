import {useEffect, useMemo, useRef, useState} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {getPublicEnvConfig} from '@/config/env';
import {
  DEFAULT_EGYPT_MAP_CENTER,
  buildExternalMapPinUrl,
  computeRouteTotalDistanceKm,
  formatCoordinatesLabel,
  isValidCoordinatePair,
} from '@/lib/maps';
import {ExternalLink, MapPinned, Navigation, Route as RouteIcon} from 'lucide-react';

export interface CourierMapMarkerItem {
  readonly id: string;
  readonly lat: number;
  readonly lng: number;
  readonly title: string;
  readonly subtitle: string;
  readonly badgeText?: string;
  readonly accuracyMeters?: number | null;
  readonly recordedAt?: string | null;
  readonly shipmentNumber?: string | null;
  readonly tone: 'live' | 'start' | 'delivery' | 'delivered' | 'failed' | 'pickup' | 'end' | 'ping';
  readonly orderNumber?: number;
}

interface CourierMapCanvasProps {
  readonly markers: readonly CourierMapMarkerItem[];
  readonly drawRouteLine?: boolean;
  readonly selectedMarkerId?: string | null;
  readonly onSelectMarker?: (id: string) => void;
  readonly emptyTitle?: string;
  readonly emptyDescription?: string;
}

const PIN_TONE_STYLES: Record<
  CourierMapMarkerItem['tone'],
  {readonly bg: string; readonly border: string; readonly label: string}
> = {
  live: {bg: '#0f172a', border: '#020617', label: 'موقع حي'},
  start: {bg: '#047857', border: '#064e3b', label: 'بدء اليوم'},
  delivery: {bg: '#15803d', border: '#166534', label: 'تم التسليم'},
  delivered: {bg: '#15803d', border: '#166534', label: 'تم التسليم'},
  failed: {bg: '#b91c1c', border: '#7f1d1d', label: 'تعذر التسليم / الالتقاط'},
  pickup: {bg: '#1d4ed8', border: '#1e3a8a', label: 'تم الالتقاط'},
  end: {bg: '#b91c1c', border: '#7f1d1d', label: 'إنهاء الوردية'},
  ping: {bg: '#64748b', border: '#334155', label: 'تحديث مسار'},
};

const EGYPT_MAX_BOUNDS: L.LatLngBoundsExpression = [
  [21.5, 24.4],
  [31.95, 37.15],
];

function createMarkerElement(item: CourierMapMarkerItem): HTMLButtonElement {
  const palette = PIN_TONE_STYLES[item.tone];
  const element = document.createElement('button');
  element.type = 'button';
  element.setAttribute('aria-label', item.title);
  element.title = item.title;
  element.style.width = '26px';
  element.style.height = '26px';
  element.style.borderRadius = '50% 50% 50% 0';
  element.style.transform = 'rotate(-45deg)';
  element.style.backgroundColor = palette.bg;
  element.style.border = '2px solid #ffffff';
  element.style.boxShadow = '0 3px 8px rgba(15,23,42,.35)';
  element.style.color = '#ffffff';
  element.style.fontSize = '11px';
  element.style.fontWeight = '800';
  element.style.cursor = 'pointer';
  element.style.display = 'inline-flex';
  element.style.alignItems = 'center';
  element.style.justifyContent = 'center';

  const label = document.createElement('span');
  label.style.transform = 'rotate(45deg)';
  label.textContent = item.orderNumber !== undefined ? String(item.orderNumber) : '•';
  element.appendChild(label);
  return element;
}

function createPopupDom(item: CourierMapMarkerItem): HTMLDivElement {
  const root = document.createElement('div');
  root.dir = 'rtl';
  root.style.textAlign = 'right';
  root.style.fontSize = '12px';
  root.style.lineHeight = '1.5';
  root.style.minWidth = '180px';

  const title = document.createElement('p');
  title.style.fontWeight = '700';
  title.style.margin = '0 0 2px';
  title.textContent = item.title;
  root.appendChild(title);

  const subtitle = document.createElement('p');
  subtitle.style.margin = '0 0 4px';
  subtitle.textContent = item.subtitle;
  root.appendChild(subtitle);

  if (item.shipmentNumber) {
    const shipment = document.createElement('p');
    shipment.style.margin = '0 0 2px';
    shipment.textContent = `الشحنة: ${item.shipmentNumber}`;
    root.appendChild(shipment);
  }

  const coordinates = document.createElement('p');
  coordinates.style.fontFamily = 'monospace';
  coordinates.style.margin = '0';
  coordinates.textContent = `${formatCoordinatesLabel(item.lat, item.lng)}${
    item.accuracyMeters !== null && item.accuracyMeters !== undefined
      ? ` · دقة ${Math.round(item.accuracyMeters)} م`
      : ''
  }`;
  root.appendChild(coordinates);

  if (item.recordedAt) {
    const time = document.createElement('p');
    time.style.margin = '2px 0 0';
    time.textContent = new Date(item.recordedAt).toLocaleString('ar-EG');
    root.appendChild(time);
  }
  return root;
}

function sampleRoutePoints(markers: readonly CourierMapMarkerItem[]): readonly CourierMapMarkerItem[] {
  if (markers.length <= 100) return markers;
  const step = (markers.length - 1) / 99;
  return Array.from({length: 100}, (_, index) => markers[Math.round(index * step)]);
}

async function fetchOsrmRoute(
  baseUrl: string,
  markers: readonly CourierMapMarkerItem[],
  signal: AbortSignal,
): Promise<[number, number][]> {
  const points = sampleRoutePoints(markers);
  const coordinates = points.map((point) => `${point.lng},${point.lat}`).join(';');
  const url = `${baseUrl}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`;
  const response = await fetch(url, {signal});
  if (!response.ok) throw new Error('تعذر الاتصال بخدمة OSRM.');
  const payload = (await response.json()) as {
    readonly code?: string;
    readonly routes?: readonly {readonly geometry?: {readonly coordinates?: readonly [number, number][]}}[];
  };
  const geometry = payload.routes?.[0]?.geometry?.coordinates;
  if (payload.code !== 'Ok' || !geometry || geometry.length < 2) {
    throw new Error('لم يتمكن OSRM من حساب المسار المتوقع.');
  }
  return geometry.map(([lng, lat]): [number, number] => [lat, lng]);
}

export function CourierMapCanvas({
  markers,
  drawRouteLine = false,
  selectedMarkerId = null,
  onSelectMarker,
  emptyTitle = 'لا توجد إحداثيات مسجلة في النطاق المحدد',
  emptyDescription = 'تبدأ النقاط بالظهور تلقائيًا بمجرد إرسال المندوب لموقعه أثناء المهام النشطة أو عند تسجيل التسليم.',
}: CourierMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.Polyline | null>(null);
  const osrmLayerRef = useRef<L.Polyline | null>(null);
  const hasFramedMarkersRef = useRef(false);
  const onSelectRef = useRef(onSelectMarker);
  onSelectRef.current = onSelectMarker;
  const [mapLoaded, setMapLoaded] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const osrmBaseUrl = getPublicEnvConfig().osrmBaseUrl;

  const validMarkers = useMemo(
    () => markers.filter((marker) => isValidCoordinatePair(marker.lat, marker.lng)),
    [markers],
  );
  const totalDistanceKm = useMemo(
    () =>
      drawRouteLine
        ? computeRouteTotalDistanceKm(validMarkers.map(({lat, lng}) => ({lat, lng})))
        : 0,
    [drawRouteLine, validMarkers],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const map = L.map(container, {
      zoomControl: false,
      maxBounds: EGYPT_MAX_BOUNDS,
      maxBoundsViscosity: 1,
      minZoom: 5,
    }).setView([DEFAULT_EGYPT_MAP_CENTER.lat, DEFAULT_EGYPT_MAP_CENTER.lng], 6);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
    L.control.zoom({position: 'topleft'}).addTo(map);
    L.control.scale({imperial: false}).addTo(map);
    const markerLayer = L.layerGroup().addTo(map);

    mapRef.current = map;
    markersLayerRef.current = markerLayer;
    setMapLoaded(true);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => map.invalidateSize());
      resizeObserver.observe(container);
    }

    return () => {
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      routeLayerRef.current = null;
      osrmLayerRef.current = null;
      hasFramedMarkersRef.current = false;
      setMapLoaded(false);
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer || !mapLoaded) return;
    layer.clearLayers();

    for (const item of validMarkers) {
      const markerElement = createMarkerElement(item);
      markerElement.addEventListener('click', () => onSelectRef.current?.(item.id));
      const marker = L.marker([item.lat, item.lng], {
        icon: L.divIcon({
          className: 'courier-map-marker',
          html: markerElement,
          iconSize: [26, 26],
          iconAnchor: [13, 26],
        }),
      }).bindPopup(createPopupDom(item));
      marker.addTo(layer);
      if (selectedMarkerId === item.id) marker.openPopup();
    }

    if (validMarkers.length > 0 && !hasFramedMarkersRef.current) {
      const points = validMarkers.map((item) => [item.lat, item.lng] as L.LatLngTuple);
      if (points.length === 1) map.setView(points[0], 14);
      else map.fitBounds(L.latLngBounds(points), {padding: [36, 36], maxZoom: 15});
      hasFramedMarkersRef.current = true;
    } else if (selectedMarkerId) {
      const selected = validMarkers.find((item) => item.id === selectedMarkerId);
      if (selected) map.panTo([selected.lat, selected.lng]);
    }
  }, [mapLoaded, validMarkers, selectedMarkerId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    routeLayerRef.current?.remove();
    osrmLayerRef.current?.remove();
    routeLayerRef.current = null;
    osrmLayerRef.current = null;
    setRouteError(null);
    if (!drawRouteLine || validMarkers.length < 2) return;

    const gpsPoints = validMarkers.map((item) => [item.lat, item.lng] as L.LatLngTuple);
    routeLayerRef.current = L.polyline(gpsPoints, {
      color: '#0f766e',
      weight: 3,
      opacity: 0.75,
      dashArray: '6 7',
    }).addTo(map);

    if (!osrmBaseUrl) return;
    const controller = new AbortController();
    void fetchOsrmRoute(osrmBaseUrl, validMarkers, controller.signal)
      .then((points) => {
        if (controller.signal.aborted || !mapRef.current) return;
        osrmLayerRef.current = L.polyline(points, {
          color: '#1d4ed8',
          weight: 5,
          opacity: 0.9,
        }).addTo(mapRef.current);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setRouteError(error instanceof Error ? error.message : 'تعذر حساب المسار المتوقع.');
      });

    return () => controller.abort();
  }, [mapLoaded, drawRouteLine, validMarkers, osrmBaseUrl]);

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div
          ref={containerRef}
          dir="ltr"
          data-testid="leaflet-map-container"
          data-map-provider="openstreetmap"
          aria-label="خريطة مواقع المندوبين من OpenStreetMap"
          className="h-[460px] w-full bg-slate-100"
        />
        {routeError ? (
          <p role="status" className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
            {routeError} ما زال خط الحركة المسجل ظاهرًا على الخريطة.
          </p>
        ) : null}
        {drawRouteLine && validMarkers.length > 1 && !osrmBaseUrl ? (
          <p className="border-t border-slate-100 px-4 py-2 text-[11px] text-slate-500">
            يعرض الخط النقاط الفعلية التي سجلها المندوب أثناء الوردية.
          </p>
        ) : null}
      </section>

      {validMarkers.length === 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white px-4 py-7 text-center">
          <MapPinned className="mx-auto h-7 w-7 text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-slate-700">{emptyTitle}</p>
          <p className="mt-1 text-xs text-slate-500">{emptyDescription}</p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-[11px] font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#15803d]" /> تم التسليم</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#b91c1c]" /> تعذر التسليم / الالتقاط</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#1d4ed8]" /> تم الالتقاط</span>
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {validMarkers.slice(-100).map((item) => {
            const palette = PIN_TONE_STYLES[item.tone];
            const isSelected = selectedMarkerId === item.id;
            return (
              <div
                key={item.id}
                className={`rounded-lg border p-3.5 text-right transition-colors ${
                  isSelected ? 'border-slate-900 bg-slate-50' : 'border-slate-200 bg-white'
                }`}
              >
                <span className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectMarker?.(item.id)}
                    className="flex min-w-0 items-center gap-2 text-right"
                  >
                    <span
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono-tabular text-[11px] font-bold text-white"
                      style={{backgroundColor: palette.bg}}
                    >
                      {item.orderNumber ?? '•'}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold text-slate-900">{item.title}</span>
                      <span className="block text-[11px] text-slate-500">{palette.label}</span>
                    </span>
                  </button>
                  <a
                    href={buildExternalMapPinUrl(item.lat, item.lng)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => event.stopPropagation()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>خريطة</span>
                  </a>
                </span>
                <span className="mt-2 block text-xs text-slate-700">{item.subtitle}</span>
                <span className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 font-mono-tabular text-[11px] text-slate-500">
                  <span dir="ltr">{formatCoordinatesLabel(item.lat, item.lng)}</span>
                  {item.shipmentNumber ? <span className="font-semibold text-sky-700">{item.shipmentNumber}</span> : null}
                </span>
              </div>
            );
          })}
        </section>
      )}

      {validMarkers.length > 0 && drawRouteLine ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <RouteIcon className="h-4 w-4 text-sky-700" />
            <span>إجمالي النقاط المرصودة: <strong className="font-mono-tabular text-slate-900">{validMarkers.length}</strong></span>
          </div>
          <div className="font-mono-tabular">
            المسافة التقديرية بين النقاط: <strong className="text-slate-900">{totalDistanceKm.toFixed(2)} كم</strong>
          </div>
          {!osrmBaseUrl ? <Navigation className="h-4 w-4 text-slate-400" aria-label="المسار المسجل فقط" /> : null}
        </div>
      ) : null}
    </div>
  );
}
