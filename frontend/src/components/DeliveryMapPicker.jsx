import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Search, MapPin, AlertCircle } from 'lucide-react';
import { RESTAURANT_CONFIG } from '../config/restaurantConfig';

/**
 * Lazy-loaded Delivery Leaflet Map Picker ([M-3]).
 * - Centered on Phnom Penh DEFAULT_MAP_CENTER
 * - Supports draggable pin, map tap, Geolocation ("Use my current location"),
 *   and submit-only Nominatim search (never type-ahead).
 * - Uses fixed height (~220px) and scrollWheelZoom=false so mobile drawer scroll isn't trapped.
 */
export default function DeliveryMapPicker({
  lat,
  lng,
  onLocationChange,
  onSuggestedAddress,
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);

  const [searchText, setSearchText] = useState('');
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [mapStatus, setMapStatus] = useState('');
  const [suggestedText, setSuggestedText] = useState('');

  const activeLat =
    lat !== null && lat !== undefined && !Number.isNaN(Number(lat))
      ? Number(lat)
      : RESTAURANT_CONFIG.DEFAULT_MAP_CENTER[0];
  const activeLng =
    lng !== null && lng !== undefined && !Number.isNaN(Number(lng))
      ? Number(lng)
      : RESTAURANT_CONFIG.DEFAULT_MAP_CENTER[1];

  const reverseGeocode = async (nextLat, nextLng) => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
          nextLat
        )}&lon=${encodeURIComponent(nextLng)}`,
        {
          headers: { Accept: 'application/json' },
        }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data?.display_name) {
        setSuggestedText(data.display_name);
        onSuggestedAddress?.(data.display_name);
      }
    } catch {
      // Geocoder failures are non-blocking; customer keeps manual address control
    }
  };

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return undefined;

    const map = L.map(mapContainerRef.current, {
      center: [activeLat, activeLng],
      zoom: 14,
      scrollWheelZoom: false,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: 'sre-khmer-map-pin',
      html: `<div style="width:28px;height:28px;border-radius:9999px;background:#164B3B;border:3px solid #C9A45C;box-shadow:0 4px 10px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#F8F5EE;"></div></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });

    const marker = L.marker([activeLat, activeLng], {
      draggable: true,
      icon: pinIcon,
    }).addTo(map);

    const commitCoords = (newLat, newLng) => {
      const fixedLat = Number(newLat.toFixed(6));
      const fixedLng = Number(newLng.toFixed(6));
      onLocationChange?.(fixedLat, fixedLng);
      reverseGeocode(fixedLat, fixedLng);
    };

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      commitCoords(pos.lat, pos.lng);
    });

    map.on('click', (e) => {
      marker.setLatLng(e.latlng);
      commitCoords(e.latlng.lat, e.latlng.lng);
    });

    mapInstanceRef.current = map;
    markerRef.current = marker;

    // Ensure Leaflet recalculates size inside slide-up drawer animations
    const timerA = setTimeout(() => map.invalidateSize(), 150);
    const timerB = setTimeout(() => map.invalidateSize(), 420);

    let observer = null;
    if (typeof ResizeObserver !== 'undefined' && mapContainerRef.current) {
      observer = new ResizeObserver(() => {
        map.invalidateSize();
      });
      observer.observe(mapContainerRef.current);
    }

    return () => {
      clearTimeout(timerA);
      clearTimeout(timerB);
      observer?.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapInstanceRef.current || !markerRef.current) return;
    if (lat === null || lng === null || lat === undefined || lng === undefined) return;
    const pos = markerRef.current.getLatLng();
    if (Math.abs(pos.lat - Number(lat)) > 0.00001 || Math.abs(pos.lng - Number(lng)) > 0.00001) {
      markerRef.current.setLatLng([Number(lat), Number(lng)]);
      mapInstanceRef.current.setView([Number(lat), Number(lng)], Math.max(mapInstanceRef.current.getZoom(), 15));
    }
  }, [lat, lng]);

  const handleUseCurrentLocation = () => {
    setMapStatus('');
    if (!navigator.geolocation) {
      setMapStatus('Location is not supported on this device. Drag the pin or type your address below.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        if (markerRef.current && mapInstanceRef.current) {
          markerRef.current.setLatLng([nextLat, nextLng]);
          mapInstanceRef.current.setView([nextLat, nextLng], 16);
        }
        onLocationChange?.(nextLat, nextLng);
        reverseGeocode(nextLat, nextLng);
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        if (err.code === 1) {
          setMapStatus('Location permission denied. Drag the pin on the map or enter your address manually.');
        } else {
          setMapStatus('Could not detect GPS location in time. Please drag the pin on the map.');
        }
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
    );
  };

  const handleSearchAddress = async (e) => {
    e?.preventDefault?.();
    if (!searchText.trim() || searching) return;
    setSearching(true);
    setMapStatus('');
    try {
      const q = `${searchText.trim()}, Cambodia`;
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`,
        { headers: { Accept: 'application/json' } }
      );
      if (!res.ok) throw new Error('Search unavailable');
      const results = await res.json();
      if (!Array.isArray(results) || results.length === 0) {
        setMapStatus('Address not found on map. Try a nearby street/landmark or drag the pin.');
      } else {
        const hit = results[0];
        const nextLat = Number(Number(hit.lat).toFixed(6));
        const nextLng = Number(Number(hit.lon).toFixed(6));
        if (markerRef.current && mapInstanceRef.current) {
          markerRef.current.setLatLng([nextLat, nextLng]);
          mapInstanceRef.current.setView([nextLat, nextLng], 16);
        }
        onLocationChange?.(nextLat, nextLng);
        if (hit.display_name) {
          setSuggestedText(hit.display_name);
          onSuggestedAddress?.(hit.display_name);
        }
      }
    } catch {
      setMapStatus('Map search is temporarily unavailable. You can still drag the pin or type your address.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-2.5 rounded-2xl border border-[#C9A45C]/35 bg-[#F8F5EE] dark:bg-[#111714] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#164B3B] dark:text-[#DFC180]">
          <MapPin className="h-3.5 w-3.5 text-[#C9A45C]" />
          <span>Pin Delivery Location *</span>
        </span>
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={locating}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#164B3B] px-3 py-1.5 text-[11px] font-extrabold text-[#F8F5EE] hover:bg-[#0F352A] disabled:opacity-60"
        >
          <Crosshair className="h-3.5 w-3.5 text-[#C9A45C]" />
          <span>{locating ? 'Locating...' : 'Use my location'}</span>
        </button>
      </div>

      {/* Submit-only address search (no type-ahead per Nominatim policy) */}
      <div className="flex gap-1.5">
        <input
          type="text"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSearchAddress(e);
            }
          }}
          placeholder="Search street or landmark (Enter)..."
          className="min-w-0 flex-1 rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] px-3 py-1.5 text-xs font-semibold focus:border-[#C9A45C] focus:outline-none"
        />
        <button
          type="button"
          onClick={handleSearchAddress}
          disabled={searching || !searchText.trim()}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-[#C9A45C] px-3 py-1.5 text-xs font-extrabold text-[#164B3B] hover:bg-[#DFC180] disabled:opacity-50"
        >
          <Search className="h-3.5 w-3.5" />
          <span>{searching ? '...' : 'Find'}</span>
        </button>
      </div>

      <div
        ref={mapContainerRef}
        className="h-[220px] w-full overflow-hidden rounded-xl border border-slate-200 dark:border-[#27352E] z-0"
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-mono font-bold text-slate-600 dark:text-slate-300">
          {lat !== null && lng !== null && lat !== undefined && lng !== undefined
            ? `Pinned: ${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`
            : 'Tap map or drag pin to confirm delivery spot'}
        </span>
        <span lang="km" className="text-[10px] font-semibold text-[#A6833E] dark:text-[#DFC180]">
          អូសម្ជុលដើម្បីកំណត់ទីតាំង
        </span>
      </div>

      {mapStatus && (
        <div className="flex items-start gap-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-2 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{mapStatus}</span>
        </div>
      )}

      {suggestedText && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate" title={suggestedText}>
          Pin address: {suggestedText}
        </p>
      )}
    </div>
  );
}
