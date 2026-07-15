/**
 * 파서(bm.js)는 언제든 깨진다는 전제로 만든 방어층.
 * 북마클릿을 신뢰하지 않고, 서버가 한 번 더 좌표/이름을 정리·검증한다.
 */

/**
 * 좌표 정규화.
 *  - "127.0123"  문자열 → 숫자
 *  - 1270123456  네이버 mapx/mapy 정수 스케일(1e7) → 127.0123456
 *  - 0, NaN, null → null (버림)
 */
export function normCoord(v: unknown): number | null {
  const n = typeof v === 'string' ? Number(v.trim()) : Number(v);
  if (!Number.isFinite(n) || n === 0) return null;
  return Math.abs(n) > 1000 ? n / 1e7 : n;
}

/**
 * 위/경도 뒤바뀜 자동 교정.
 *
 * 네이버는 x=경도, y=위도라서 파서가 흔히 뒤집는다.
 * 위도 자리에 127 같은 값이 오면 물리적으로 불가능(|lat| ≤ 90)하므로
 * 바로 잡아낼 수 있다. 교정 후에도 범위를 벗어나면 버린다.
 */
export function fixLatLng(
  lat: number | null,
  lng: number | null,
): { lat: number; lng: number } | null {
  if (lat === null || lng === null) return null;

  const valid = (a: number, b: number) =>
    Math.abs(a) <= 90 && Math.abs(b) <= 180;

  if (valid(lat, lng)) return { lat, lng };
  if (valid(lng, lat)) return { lat: lng, lng: lat }; // 뒤집힌 케이스 → 교정
  return null;                                        // 둘 다 말이 안 되면 폐기
}

/**
 * 이름 정규화 — 중복 판정(pg_trgm similarity)의 정확도를 좌우한다.
 *
 *   "신라스테이 광화문 [조식포함]"  →  "신라스테이광화문"
 *   "Shilla Stay Gwanghwamun Hotel" →  "shillastaygwanghwamun"
 *
 * 같은 숙소가 플랫폼마다 다른 수식어를 달고 오기 때문에,
 * 프로모션 문구·괄호·업종어를 걷어내야 매칭된다.
 */
const NOISE = [
  // 괄호 안 프로모션 문구: [조식포함], (특가), <신규오픈>
  /[[(<{【（][^\])>}】）]*[\])>}】）]/g,
  // 업종어 / 마케팅 상투어
  /(호텔|모텔|펜션|리조트|게스트하우스|풀빌라|글램핑|한옥|스테이|레지던스)/g,
  /(hotel|motel|resort|pension|guesthouse|residence|stay|inn|suites?)/gi,
  /(특가|할인|프로모션|신규오픈|추천|공식)/g,
];

export function normName(raw: string): string {
  let s = raw.normalize('NFKC').toLowerCase();
  for (const re of NOISE) s = s.replace(re, ' ');
  s = s.replace(/[^\p{L}\p{N}]/gu, ''); // 공백·기호·이모지 전부 제거
  // 노이즈를 다 걷어내서 빈 문자열이 되면 원본으로 폴백 (매칭 실패가 오탐보다 낫다)
  return s || raw.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/** 원본 raw 객체(구조 미상) → 검증된 좌표. bm.js/서버 파서 공용 */
export function extractCoords(o: Record<string, unknown>) {
  const c = (o.coordinate ?? o.coordinates ?? o.location ?? o) as Record<string, unknown>;
  return fixLatLng(
    normCoord(c.y ?? c.lat ?? c.latitude ?? c.mapy),
    normCoord(c.x ?? c.lng ?? c.longitude ?? c.mapx),
  );
}