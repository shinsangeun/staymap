/**
 * StayMap 북마클릿 본체
 * ---------------------------------------------------------------------------
 * 북마크에 심는 건 이 파일을 불러오는 짧은 로더뿐이고, 실제 로직은 여기 있다.
 * → 파서가 깨져도 이 파일만 재배포하면 사용자는 북마크를 다시 안 만들어도 된다.
 *
 * 로더가 넘겨주는 것:
 *   window.__STAYMAP__ = { token: '...', endpoint: 'https://.../api/sync' }
 *
 * 동작: 현재 사이트 판별 → 페이지 안 JSON 스캔 → 좌표+이름 추출 → /api/sync 전송
 */
(function () {
  'use strict';

  var cfg = window.__STAYMAP__ || {};
  if (!cfg.token || !cfg.endpoint) {
    alert('StayMap 설정이 없습니다. 설정 페이지에서 북마크를 다시 만들어 주세요.');
    return;
  }

  var host = location.hostname;

  // 사이트별 어댑터: source 이름 + 파서 함수
  var ADAPTERS = {
    'www.airbnb.co.kr':    { source: 'airbnb',  parse: parseAirbnb,  collection: airbnbCollection },
    'www.airbnb.com':      { source: 'airbnb',  parse: parseAirbnb,  collection: airbnbCollection },
    'map.naver.com':       { source: 'naver',   parse: parseNaver,   collection: naverCollection },
    'pages.map.naver.com': { source: 'naver',   parse: parseNaver,   collection: naverCollection },
    'm.place.naver.com':   { source: 'naver',   parse: parseNaver,   collection: naverCollection },
    'www.yanolja.com':     { source: 'yanolja', parse: parseYanolja, collection: yanoljaCollection },
    'nol.yanolja.com':     { source: 'yanolja', parse: parseYanolja, collection: yanoljaCollection }
  };

  var adapter = ADAPTERS[host];
  if (!adapter) {
    alert(
      'StayMap: 지원하지 않는 페이지입니다.\n\n' +
      '네이버지도 저장목록 / 에어비앤비 위시리스트 / 야놀자 찜 페이지에서 눌러주세요.\n' +
      '(현재: ' + host + ')'
    );
    return;
  }

  // 파서는 동기(페이지 JSON 스캔) 또는 비동기(API 호출) 둘 다 가능.
  // Promise.resolve로 감싸 어느 쪽이든 통일해서 처리한다.
  Promise.resolve()
    .then(function () { return adapter.parse(); })
    .then(function (places) {
      if (!places || !places.length) {
        alert(
          'StayMap: 저장된 숙소를 찾지 못했습니다.\n\n' +
          '• 목록을 끝까지 스크롤해서 전부 불러온 뒤 다시 눌러주세요.\n' +
          '• 로그인된 상태인지 확인해주세요.'
        );
        return;
      }
      send(adapter.source, adapter.collection(), places);
    })
    .catch(function (e) {
      alert('StayMap: 페이지를 읽는 중 오류가 났습니다.\n' + (e && e.message ? e.message : e));
    });

  // ===========================================================================
  // 공용 유틸
  // ===========================================================================

  /** 좌표 정규화: 문자열/정수스케일(1e7) 처리, 0·NaN은 버림 */
  function num(v) {
    var n = typeof v === 'string' ? Number(v.trim()) : Number(v);
    if (!isFinite(n) || n === 0) return null;
    return Math.abs(n) > 1000 ? n / 1e7 : n;
  }

  /** 위/경도 뒤바뀜 자동 교정. 서버도 한 번 더 검증하지만 여기서 먼저 잡는다 */
  function fixLatLng(lat, lng) {
    if (lat === null || lng === null) return null;
    var ok = function (a, b) { return Math.abs(a) <= 90 && Math.abs(b) <= 180; };
    if (ok(lat, lng)) return { lat: lat, lng: lng };
    if (ok(lng, lat)) return { lat: lng, lng: lat };
    return null;
  }

  /**
   * JSON 트리를 재귀로 훑어 좌표+이름 가진 객체를 수집.
   * 필드 경로를 몰라도 동작 → 사이트가 구조 조금 바꿔도 살아남는다.
   * pick(node) 로 사이트별 id/name/thumbnail 뽑는 방식만 주입.
   */
  function deepScan(root, pick, out, seen) {
    out = out || [];
    seen = seen || {};
    if (!root || typeof root !== 'object') return out;

    if (Array.isArray(root)) {
      for (var i = 0; i < root.length; i++) deepScan(root[i], pick, out, seen);
      return out;
    }

    var c = root.coordinate || root.coordinates || root.location || root;
    var latRaw = c.y != null ? c.y : (c.lat != null ? c.lat :
                 (c.latitude != null ? c.latitude : (c.mapy != null ? c.mapy : c.py)));
    var lngRaw = c.x != null ? c.x : (c.lng != null ? c.lng :
                 (c.longitude != null ? c.longitude : (c.mapx != null ? c.mapx : c.px)));
    var coords = fixLatLng(num(latRaw), num(lngRaw));

    if (coords) {
      var picked = pick(root, coords);
      if (picked && picked.sourceId && picked.name && !seen[picked.sourceId]) {
        seen[picked.sourceId] = 1;
        out.push(picked);
      }
    }

    for (var k in root) {
      if (Object.prototype.hasOwnProperty.call(root, k)) {
        var v = root[k];
        if (v && typeof v === 'object') deepScan(v, pick, out, seen);
      }
    }
    return out;
  }

  /** 페이지 안의 모든 JSON을 모아 하나씩 스캔에 흘려보낸다 */
  function scanAllJson(pick) {
    var out = [], seen = {};

    // 1) <script type="application/json"> — 에어비앤비 Apollo, 야놀자 Next 등
    var scripts = document.querySelectorAll('script[type="application/json"]');
    for (var i = 0; i < scripts.length; i++) {
      var raw = scripts[i].textContent;
      if (!raw || raw.length < 50) continue;
      try { deepScan(JSON.parse(raw), pick, out, seen); } catch (e) {}
    }

    // 2) __NEXT_DATA__
    var nx = document.getElementById('__NEXT_DATA__');
    if (nx && nx.textContent) {
      try { deepScan(JSON.parse(nx.textContent), pick, out, seen); } catch (e) {}
    }

    // 3) 전역 상태 객체 (있으면)
    ['__APOLLO_STATE__', '__PRELOADED_STATE__', '__INITIAL_STATE__'].forEach(function (key) {
      try { if (window[key]) deepScan(window[key], pick, out, seen); } catch (e) {}
    });

    return out;
  }

  /** 서버 전송 */
  function send(source, collection, places) {
    fetch(cfg.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: cfg.token,
        source: source,
        collection: collection,
        places: places
      })
    })
      .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, b: b }; }); })
      .then(function (res) {
        if (!res.ok) {
          alert('StayMap 전송 실패: ' + (res.b && res.b.error ? res.b.error : '알 수 없는 오류'));
          return;
        }
        var b = res.b;
        alert('✅ StayMap 동기화 완료\n\n추가 ' + b.added + ' · 갱신 ' + b.updated +
              (b.skipped ? ' · 건너뜀 ' + b.skipped : ''));
      })
      .catch(function (e) {
        alert('StayMap 전송 중 네트워크 오류: ' + (e && e.message ? e.message : e));
      });
  }

  // ===========================================================================
  // 사이트별 파서 — pick 함수만 다르고 나머지는 deepScan 공용
  //   실제 필드명은 첫 실행 결과 보고 이 부분만 조이면 된다.
  // ===========================================================================

  /**
   * 에어비앤비 위시리스트는 좌표를 노출하지 않는다(예약 전 위치 비공개 정책).
   * 그래서 화면에 렌더된 숙소 카드(DOM)에서 룸ID·이름·이미지·동네명을 뽑고,
   * 좌표는 서버가 동네명을 지오코딩해서 채운다(is_approximate=true).
   *
   * ⚠️ 개별 위시리스트 페이지에서, 카드가 다 보이도록 끝까지 스크롤 후 실행.
   */
  function parseAirbnb() {
    var links = document.querySelectorAll('a[href*="/rooms/"]');

    if (!links.length) {
      // 목록 페이지이거나 아직 카드가 안 뜬 경우
      if (/wishlists\/?$/.test(location.pathname)) {
        throw new Error('위시리스트 목록입니다. 위시리스트 하나를 클릭해 들어간 뒤 다시 눌러주세요.');
      }
      throw new Error('숙소 카드를 찾지 못했습니다. 목록을 끝까지 스크롤한 뒤 다시 눌러주세요.');
    }

    var seen = {};
    var out = [];

    for (var i = 0; i < links.length; i++) {
      var a = links[i];

      // 룸 ID — /rooms/{id} 에서. 뒤에 /reviews 등이 붙을 수 있어 숫자만.
      var idMatch = a.getAttribute('href').match(/\/rooms\/(\d+)/);
      if (!idMatch) continue;
      var roomId = idMatch[1];
      if (seen[roomId]) continue;
      seen[roomId] = 1;

      // 카드 컨테이너 — 링크에서 거슬러 올라가 이름/이미지/지역을 찾는다
      var card = a.closest('[itemprop], [data-testid], li, div') || a;
      var img = card.querySelector('img');

      // 이름: 카드 텍스트 줄 중 지역/시설 설명이 아닌 "제목"을 고른다.
      // 에어비앤비 카드는 보통 [슈퍼호스트 / 지역·유형 / 제목 / 침대 / 평점] 순.
      var name = pickAirbnbName(card, roomId);
      if (!name) continue;

      // 지역명: "Jeomdong-myeon, Yeoju-gun의 펜션" 같은 줄에서 지역만
      var region = pickAirbnbRegion(card);

      out.push({
        source: 'airbnb',
        sourceId: roomId,
        name: name,
        url: 'https://www.airbnb.co.kr/rooms/' + roomId,
        thumbnail: img ? cleanImg(img.src) : undefined,
        // 좌표는 서버가 지오코딩. 지역 힌트를 넘긴다.
        geoQuery: region || undefined,
        needsGeocode: true
      });
    }

    if (!out.length) throw new Error('숙소 정보를 추출하지 못했습니다.');
    return out;
  }

  /** 카드에서 숙소 제목 추출 */
  function pickAirbnbName(card, roomId) {
    // 1) 이미지 alt에 제목이 있으면 우선
    var img = card.querySelector('img');
    if (img && img.alt && img.alt.length > 3) return img.alt.trim();

    // 2) 카드 텍스트 줄에서 고른다
    var lines = (card.innerText || '').split('\n')
      .map(function (s) { return s.trim(); })
      .filter(function (s) { return s.length > 0; });

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      // 제외: 뱃지·평점·침대·가격·지역유형 줄
      if (/^슈퍼호스트$|^게스트 선호$/.test(line)) continue;
      if (/평점|점\(|★|\d+\.\d+$/.test(line)) continue;
      if (/침대|침실|욕실|명$/.test(line)) continue;
      if (/원\s*\/|박$|₩|월 \d/.test(line)) continue;
      if (/(의 펜션|의 아파트|의 주택|의 집|의 호텔|의 게스트|의 별장|의 콘도)$/.test(line)) continue;
      // 남은 것 중 가장 그럴듯한 첫 줄이 제목
      if (line.length >= 4) return line;
    }
    return null;
  }

  /** 카드에서 지역명 추출 — "OO-myeon, XX-gun의 펜션" → "OO-myeon, XX-gun" */
  function pickAirbnbRegion(card) {
    var lines = (card.innerText || '').split('\n')
      .map(function (s) { return s.trim(); });
    for (var i = 0; i < lines.length; i++) {
      var m = lines[i].match(/^(.+?)의 (펜션|아파트|주택|집|호텔|게스트하우스|별장|콘도|숙소|룸|레지던스)/);
      if (m) return m[1].trim();
    }
    return null;
  }

  /** 에어비앤비 이미지 URL 정리 — 썸네일 사이즈 파라미터 통일 */
  function cleanImg(src) {
    if (!src) return undefined;
    return src.replace(/\?.*$/, '') + '?im_w=720';
  }

  /**
   * 네이버 저장목록은 HTML에 데이터가 없고(CSR) 내부 API로 채워진다.
   * 공유 UUID로 bookmarks API를 호출한다. same-origin이라 쿠키 자동 첨부.
   *
   * ⚠️ placeInfo=true(좌표·썸네일 포함)일 때 limit 상한이 낮다(20 확인됨).
   *    → start를 옮겨가며 folder.bookmarkCount에 도달할 때까지 페이지네이션.
   */
  function parseNaver() {
    var uuid = (location.pathname.match(/(?:detail-list|shares|folder)\/([0-9a-f]{32})/) || [])[1];
    if (!uuid) {
      throw new Error('공유 저장목록 페이지에서 눌러주세요.');
    }

    var LIMIT = 20; // placeInfo=true 안전 상한
    var GAP_MS = 200; // 네이버 rate-limit 회피용 호출 간격
    var base = 'https://pages.map.naver.com/save-pages/api/maps-bookmark/v3/shares/' +
      uuid + '/bookmarks';

    var all = [];
    var total = Infinity;

    function page(start) {
      var url = base + '?placeInfo=true&start=' + start + '&limit=' + LIMIT +
        '&sort=lastUseTime&mcids=ALL&createIdNo=true';

      return fetch(url, { credentials: 'include', headers: { 'Accept': 'application/json' } })
        .then(function (r) {
          if (!r.ok) throw new Error('네이버 API 오류(start=' + start + '): ' + r.status);
          return r.json();
        })
        .then(function (data) {
          if (data && data.folder && typeof data.folder.bookmarkCount === 'number') {
            total = data.folder.bookmarkCount;
          }
          var list = (data && data.bookmarkList) || [];
          all = all.concat(list);

          // 진행 상황을 콘솔에 (371개면 시간이 좀 걸리므로)
          if (window.console) console.log('[StayMap] 네이버 ' + all.length + '/' + total);

          // 다음 페이지가 있으면 GAP 두고 계속
          if (list.length === LIMIT && all.length < total) {
            return new Promise(function (res) { setTimeout(res, GAP_MS); })
              .then(function () { return page(start + LIMIT); });
          }
        });
    }

    return page(0).then(function () {
      return mapNaverBookmarks(all);
    });
  }

  /** bookmarkList → StayMap place[] 변환 (구조 확정됨) */
  function mapNaverBookmarks(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (!b || b.type === 'address') continue; // 장소 아닌 주소 북마크 제외

      var pi = b.placeInfo || {};
      var sp = pi.streetPanorama || {};
      // placeInfo.streetPanorama의 lat/lng(문자열)이 더 정밀. 없으면 py/px.
      var coords = fixLatLng(
        num(sp.lat != null ? sp.lat : b.py),
        num(sp.lng != null ? sp.lng : b.px)
      );
      if (!coords) continue;

      var id = b.sid || b.bookmarkId;
      var name = b.name || b.displayName;
      if (!id || !name) continue;

      var thumbs = pi.thumbnailUrls || [];
      out.push({
        sourceId: String(id),
        name: String(name),
        url: b.sid ? 'https://map.naver.com/p/entry/place/' + b.sid : undefined,
        thumbnail: thumbs.length ? thumbs[0] : undefined,
        address: b.address || undefined,
        lat: coords.lat,
        lng: coords.lng,
        memo: b.memo || undefined
      });
    }
    return out;
  }

  function parseYanolja() {
    return scanAllJson(function (o, coords) {
      var id = o.id || o.placeId || o.hotelId || o.contentId;
      var name = o.name || o.title || o.placeName;
      if (!id || !name) return null;
      return {
        sourceId: String(id),
        name: String(name),
        url: o.id ? 'https://www.yanolja.com/places/' + o.id : undefined,
        thumbnail: pickImg(o),
        address: o.address || o.roadAddress,
        lat: coords.lat,
        lng: coords.lng,
        priceHint: pickPrice(o)
      };
    });
  }

  // 썸네일/가격은 사이트마다 형태가 제각각이라 관용적으로 훑는다
  function pickImg(o) {
    return o.thumbnail || o.thumbnailUrl || o.imageUrl ||
           (o.picture && (o.picture.url || o.picture)) ||
           (o.images && o.images[0] && (o.images[0].url || o.images[0])) ||
           (o.contextualPictures && o.contextualPictures[0] &&
             (o.contextualPictures[0].picture || o.contextualPictures[0].url)) ||
           undefined;
  }

  function pickPrice(o) {
    var p = o.price || o.priceHint || (o.pricing && o.pricing.rate) ||
            (o.rate && o.rate.amount) || o.amount;
    var n = Number(p);
    return isFinite(n) && n > 0 ? Math.round(n) : undefined;
  }

  // 컬렉션(폴더/위시리스트) 식별 — URL에서 뽑는다
  function airbnbCollection() {
    var m = location.pathname.match(/wishlists\/(?:v\/)?(\d+)/);
    return m ? { externalId: m[1], name: docTitle() } : undefined;
  }
  function naverCollection() {
    var m = location.pathname.match(/detail-list\/([0-9a-f]{32})/);
    return m ? { externalId: m[1], name: docTitle() } : undefined;
  }
  function yanoljaCollection() {
    return undefined; // 야놀자는 찜 목록에 안정적 식별자가 없어 생략
  }

  function docTitle() {
    var t = (document.title || '').replace(/\s*[|·-].*$/, '').trim();
    return t || undefined;
  }
})();