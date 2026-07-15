"use client";

import { useEffect, useRef, useState } from "react";

type Listing = { source: string; url?: string; price?: number; name: string };
type Place = {
  cluster_id: string;
  name: string;
  lat: number;
  lng: number;
  thumbnail?: string;
  address?: string;
  best_price?: number;
  is_approximate?: boolean;
  sources: string[];
  listings: Listing[];
};

// 플랫폼별 색상 — 마커만 봐도 출처를 안다
const SOURCE_COLOR: Record<string, string> = {
  naver: "#03C75A", // 네이버 그린
  airbnb: "#FF385C", // 에어비앤비 레드
  yanolja: "#FF3478", // 야놀자 핑크
  manual: "#6B7280", // 직접 추가 그레이
};
const SOURCE_LABEL: Record<string, string> = {
  naver: "네이버",
  airbnb: "에어비앤비",
  yanolja: "야놀자",
  manual: "직접추가",
};

declare global {
  interface Window {
    kakao: any;
  }
}

function loadKakaoSdk(appkey: string): Promise<any> {
  return new Promise((resolve, reject) => {
    if (window.kakao?.maps) return resolve(window.kakao);
    const script = document.createElement("script");
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${appkey}&autoload=false&libraries=clusterer`;
    script.onload = () => window.kakao.maps.load(() => resolve(window.kakao));
    script.onerror = () =>
      reject(
        new Error(
          "카카오맵 SDK를 불러오지 못했습니다. 도메인 등록과 키를 확인하세요.",
        ),
      );
    document.head.appendChild(script);
  });
}

export function KakaoMap({ appkey }: { appkey: string }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<Place | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const kakao = await loadKakaoSdk(appkey);
        if (cancelled || !mapRef.current) return;

        // 데이터 로드
        const res = await fetch("/api/places");
        if (!res.ok) throw new Error("숙소 데이터를 불러오지 못했습니다.");
        const { places } = (await res.json()) as { places: Place[] };
        if (cancelled) return;
        setCount(places.length);

        // 썸네일 프리페치 — 클릭 시 즉시 뜨도록 백그라운드로 미리 받아 캐시에 저장
        places.forEach((p) => {
          if (p.thumbnail) {
            const pre = new Image();
            pre.src = p.thumbnail;
          }
        });

        // 지도 생성 — 데이터 있으면 전체가 보이게, 없으면 서울 중심
        const map = new kakao.maps.Map(mapRef.current, {
          center: new kakao.maps.LatLng(37.5665, 126.978),
          level: 12,
        });

        if (!places.length) return;

        // 클러스터러 — 가까운 마커를 묶는다
        const clusterer = new kakao.maps.MarkerClusterer({
          map,
          averageCenter: true,
          minLevel: 7,
          disableClickZoom: false,
        });

        const bounds = new kakao.maps.LatLngBounds();
        const markers = places.map((p) => {
          const pos = new kakao.maps.LatLng(p.lat, p.lng);
          bounds.extend(pos);

          const primary = p.sources[0] ?? "manual";
          const marker = new kakao.maps.Marker({
            position: pos,
            image: makeMarkerImage(
              kakao,
              SOURCE_COLOR[primary] ?? "#6B7280",
              p.is_approximate,
            ),
            title: p.name,
          });
          kakao.maps.event.addListener(marker, "click", () => setSelected(p));
          return marker;
        });

        clusterer.addMarkers(markers);
        map.setBounds(bounds);
      } catch (e: any) {
        if (!cancelled)
          setError(e?.message ?? "지도를 불러오는 중 오류가 났습니다.");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [appkey]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <div ref={mapRef} style={{ width: "100%", height: "100%" }} />

      {/* 상단 좌측 카운트 뱃지 */}
      {count !== null && (
        <div style={glassBadge}>
          저장한 숙소 <b>{count}</b>곳
        </div>
      )}

      {error && (
        <div
          style={{ ...glassBadge, top: "auto", bottom: 16, color: "#b00020" }}
        >
          {error}
        </div>
      )}

      {/* 선택된 숙소 상세 카드 */}
      {selected && (
        <PlaceCard place={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}

/** SVG 핀을 data-URL 마커 이미지로. approximate면 점선 테두리 + 반투명으로 "대략 위치" 표시 */
function makeMarkerImage(kakao: any, color: string, approximate?: boolean) {
  const svg = approximate
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30">
         <circle cx="15" cy="15" r="11" fill="${color}" fill-opacity="0.45"
                 stroke="${color}" stroke-width="2" stroke-dasharray="3 3"/>
         <circle cx="15" cy="15" r="3.5" fill="${color}"/>
       </svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="36" viewBox="0 0 28 36">
         <path d="M14 0C6.3 0 0 6.3 0 14c0 9.5 14 22 14 22s14-12.5 14-22C28 6.3 21.7 0 14 0z" fill="${color}"/>
         <circle cx="14" cy="14" r="5" fill="#fff"/>
       </svg>`;
  const url = "data:image/svg+xml;base64," + btoa(svg);
  const size = approximate
    ? new kakao.maps.Size(30, 30)
    : new kakao.maps.Size(28, 36);
  const offset = approximate
    ? new kakao.maps.Point(15, 15)
    : new kakao.maps.Point(14, 36);
  return new kakao.maps.MarkerImage(url, size, { offset });
}

function PlaceCard({ place, onClose }: { place: Place; onClose: () => void }) {
  return (
    <div style={cardWrap}>
      <button onClick={onClose} style={closeBtn} aria-label="닫기">
        ×
      </button>

      {place.thumbnail && (
        // 회색 플레이스홀더를 먼저 깔아 이미지 로딩 중 덜컥거림을 없앤다
        <div
          style={{
            width: "100%",
            height: 140,
            background: "#e5e5e5",
            borderRadius: "12px 12px 0 0",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={place.thumbnail}
            alt={place.name}
            style={{
              width: "100%",
              height: 140,
              objectFit: "cover",
              borderRadius: "12px 12px 0 0",
              display: "block",
            }}
          />
        </div>
      )}

      <div style={{ padding: "12px 14px 14px" }}>
        <div
          style={{ display: "flex", gap: 6, marginBottom: 6, flexWrap: "wrap" }}
        >
          {place.sources.map((s) => (
            <span
              key={s}
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: 999,
                color: "#fff",
                background: SOURCE_COLOR[s] ?? "#6B7280",
              }}
            >
              {SOURCE_LABEL[s] ?? s}
            </span>
          ))}
        </div>

        <h3
          style={{
            margin: "0 0 4px",
            fontSize: 16,
            fontWeight: 700,
            color: "#111",
          }}
        >
          {place.name}
        </h3>
        {place.address && (
          <p
            style={{
              margin: "0 0 6px",
              fontSize: 13,
              color: "#333",
              lineHeight: 1.5,
            }}
          >
            {place.address}
          </p>
        )}
        {place.is_approximate && (
          <p style={{ margin: "0 0 10px", fontSize: 12, color: "#c26a00" }}>
            ⚠ 대략적인 위치입니다 (에어비앤비는 정확한 주소를 예약 전 비공개)
          </p>
        )}

        {/* 플랫폼별 링크 — 같은 숙소를 여러 곳에서 봤을 때 각각 열기 */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {place.listings
            .filter((l) => l.url)
            .map((l, i) => (
              <a
                key={i}
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "8px 12px",
                  borderRadius: 8,
                  textDecoration: "none",
                  background: "#f4f4f5",
                  color: "#111",
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                <span>{SOURCE_LABEL[l.source] ?? l.source}에서 보기</span>
                {l.price ? (
                  <span>{l.price.toLocaleString()}원</span>
                ) : (
                  <span>→</span>
                )}
              </a>
            ))}
        </div>
      </div>
    </div>
  );
}

// --- 스타일 ---
const glassBadge: React.CSSProperties = {
  position: "absolute",
  top: 16,
  left: 16,
  zIndex: 10,
  padding: "8px 14px",
  borderRadius: 999,
  fontSize: 13,
  background: "rgba(255,255,255,0.82)",
  backdropFilter: "blur(8px)",
  boxShadow: "0 2px 12px rgba(0,0,0,0.12)",
  color: "#222",
};
const cardWrap: React.CSSProperties = {
  position: "absolute",
  bottom: 16,
  left: 16,
  right: 16,
  zIndex: 20,
  maxWidth: 360,
  margin: "0 auto",
  background: "#fff",
  borderRadius: 14,
  boxShadow: "0 8px 32px rgba(0,0,0,0.24)",
  overflow: "hidden",
};
const closeBtn: React.CSSProperties = {
  position: "absolute",
  top: 8,
  right: 8,
  zIndex: 1,
  width: 28,
  height: 28,
  borderRadius: 999,
  border: "none",
  background: "rgba(0,0,0,0.5)",
  color: "#fff",
  fontSize: 18,
  cursor: "pointer",
  lineHeight: 1,
};
