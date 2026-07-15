/**
 * 카카오 지오코딩 — 지역명/주소를 좌표로 변환.
 * 에어비앤비처럼 정확한 좌표가 없는 경우 동네명으로 대략 위치를 얻는다.
 * 서버 전용. REST API 키(KAKAO_REST_API_KEY)를 쓴다.
 *
 * ⚠️ 에어비앤비는 지역을 영문 로마자로 준다: "Gonggeun-myeon, Hoengseon".
 *    카카오는 한글에 최적화돼 영문은 될 때도(Yeoju) 안 될 때도(Hoengseon) 있어,
 *    시/군 단위 로마자→한글 매핑을 먼저 적용한 뒤 검색한다.
 */

const KAKAO_REST_KEY = process.env.KAKAO_REST_API_KEY;

type GeoResult = { lat: number; lng: number } | null;

/**
 * 로마자 시/군/구 → 한글. 한글로 검색하면 카카오가 확실히 잡는다.
 * 에어비앤비 위시리스트에 자주 나오는 여행지 위주. 필요하면 계속 추가.
 */
const ROMAJA_TO_KO: Record<string, string> = {
  // 강원
  hoengseon: "횡성",
  gangneung: "강릉",
  sokcho: "속초",
  yangyang: "양양",
  pyeongchang: "평창",
  jeongseon: "정선",
  chuncheon: "춘천",
  wonju: "원주",
  donghae: "동해",
  samcheok: "삼척",
  taebaek: "태백",
  hongcheon: "홍천",
  inje: "인제",
  goseong: "고성",
  cheorwon: "철원",
  hwacheon: "화천",
  yeongwol: "영월",
  // 경기
  yeoju: "여주",
  gapyeong: "가평",
  yangpyeong: "양평",
  pocheon: "포천",
  paju: "파주",
  icheon: "이천",
  anseong: "안성",
  gwangju: "광주",
  // 충청
  taean: "태안",
  boryeong: "보령",
  gongju: "공주",
  buyeo: "부여",
  danyang: "단양",
  jecheon: "제천",
  chungju: "충주",
  boeun: "보은",
  cheongju: "청주",
  cheonan: "천안",
  seosan: "서산",
  dangjin: "당진",
  // 경상
  gyeongju: "경주",
  andong: "안동",
  tongyeong: "통영",
  geoje: "거제",
  namhae: "남해",
  hadong: "하동",
  sancheong: "산청",
  hamyang: "함양",
  bonghwa: "봉화",
  yeongju: "영주",
  mungyeong: "문경",
  uljin: "울진",
  yeongdeok: "영덕",
  pohang: "포항",
  gimhae: "김해",
  yangsan: "양산",
  miryang: "밀양",
  hapcheon: "합천",
  // 전라
  jeonju: "전주",
  gunsan: "군산",
  namwon: "남원",
  gochang: "고창",
  buan: "부안",
  damyang: "담양",
  suncheon: "순천",
  yeosu: "여수",
  gwangyang: "광양",
  boseong: "보성",
  wando: "완도",
  jindo: "진도",
  haenam: "해남",
  mokpo: "목포",
  gurye: "구례",
  // 제주
  jeju: "제주",
  seogwipo: "서귀포",
  // 광역시/특별시
  seoul: "서울",
  busan: "부산",
  incheon: "인천",
  daegu: "대구",
  daejeon: "대전",
  ulsan: "울산",
  sejong: "세종",
};

async function kakaoSearch(
  kind: "address" | "keyword",
  query: string,
): Promise<GeoResult> {
  if (!KAKAO_REST_KEY) return null;
  const url = `https://dapi.kakao.com/v2/local/search/${kind}.json?query=${encodeURIComponent(query)}&size=1`;
  const res = await fetch(url, {
    headers: { Authorization: `KakaoAK ${KAKAO_REST_KEY}` },
  });
  if (!res.ok) return null;
  const data = await res.json();
  const doc = data.documents?.[0];
  if (!doc) return null;
  return { lat: Number(doc.y), lng: Number(doc.x) };
}

/** 로마자 조각에서 접미사 떼고 매핑 테이블로 한글 찾기 */
function toKorean(token: string): string | null {
  const key = token
    .toLowerCase()
    .replace(/-(do|si|gun|gu|eup|myeon|ri|dong|ro|gil)\b/gi, "")
    .trim();
  return ROMAJA_TO_KO[key] || null;
}

/**
 * 지역명 → 검색 후보 목록 (우선순위 순).
 * "Gonggeun-myeon, Hoengseon" →
 *   1. 한글 매핑: "횡성"  (가장 확실)
 *   2. 원본 영문 조각: "Hoengseon"
 *   3. 원본 전체
 */
function buildCandidates(raw: string): string[] {
  const q = raw.trim();
  const out: string[] = [];
  const parts = q
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  // 1) 한글 매핑 — 뒤쪽(큰 지역)부터
  for (let i = parts.length - 1; i >= 0; i--) {
    const ko = toKorean(parts[i]);
    if (ko && !out.includes(ko)) out.push(ko);
  }

  // 2) 영문 원본 (접미사 뗀 것 + 그대로)
  const strip = (s: string) =>
    s.replace(/-(do|si|gun|gu|eup|myeon|ri|dong|ro|gil)\b/gi, "").trim();
  for (let i = parts.length - 1; i >= 0; i--) {
    const s1 = strip(parts[i]);
    if (s1 && !out.includes(s1)) out.push(s1);
    if (parts[i] && !out.includes(parts[i])) out.push(parts[i]);
  }
  if (q && !out.includes(q)) out.push(q);

  return out.filter((s) => s.length >= 2);
}

export async function geocode(query: string): Promise<GeoResult> {
  if (!KAKAO_REST_KEY || !query) return null;

  for (const cand of buildCandidates(query)) {
    const byAddr = await kakaoSearch("address", cand).catch(() => null);
    if (byAddr) return byAddr;
    const byKw = await kakaoSearch("keyword", cand).catch(() => null);
    if (byKw) return byKw;
  }
  return null;
}
