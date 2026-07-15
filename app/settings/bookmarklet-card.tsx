"use client";

import { useState } from "react";

/**
 * 북마크에 심는 로더는 아주 짧게 유지한다.
 * 실제 파싱 로직은 /bm.js 에서 매번 새로 불러오므로,
 * 파서가 깨져도 bm.js만 재배포하면 되고 사용자는 북마크를 다시 안 만들어도 된다.
 */
function buildBookmarklet(token: string, appUrl: string) {
  return `javascript:(function(){window.__STAYMAP__={token:'${token}',endpoint:'${appUrl}/api/sync'};fetch('${appUrl}/bm.js?v='+Date.now()).then(function(r){return r.text()}).then(function(c){(0,eval)(c)}).catch(function(e){alert('StayMap 로드 실패: '+e.message)})})();`;
}

export function BookmarkletCard({
  token,
  appUrl,
}: {
  token: string;
  appUrl: string;
}) {
  const href = buildBookmarklet(token, appUrl);
  const [copied, setCopied] = useState(false);

  return (
    <div style={{ marginTop: "1.25rem" }}>
      {/* 드래그 대상. onClick은 막아둔다 (설정 페이지에서 눌러도 의미 없으므로) */}
      <a
        href={href}
        onClick={(e) => e.preventDefault()}
        draggable
        style={{
          display: "inline-block",
          padding: "0.7rem 1.4rem",
          background: "#111",
          color: "#fff",
          borderRadius: 10,
          fontWeight: 700,
          textDecoration: "none",
          cursor: "grab",
          userSelect: "none",
        }}
      >
        📍 숙소 담기
      </a>
      <span
        style={{ marginLeft: "0.75rem", color: "#888", fontSize: "0.85rem" }}
      >
        ← 이 버튼을 북마크바로 끌어다 놓으세요
      </span>

      {/* 드래그가 안 되는 환경(모바일 등) 대비 복사 폴백 */}
      <div style={{ marginTop: "1rem" }}>
        <button
          onClick={() => {
            navigator.clipboard.writeText(href);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
          style={{
            fontSize: "0.85rem",
            padding: "0.35rem 0.75rem",
            border: "1px solid #ccc",
            borderRadius: 6,
            background: "#fff",
            cursor: "pointer",
          }}
        >
          {copied ? "복사됨 ✓" : "코드 복사 (드래그가 안 될 때)"}
        </button>
        <span
          style={{ marginLeft: "0.6rem", color: "#999", fontSize: "0.8rem" }}
        >
          북마크를 새로 만들고 URL 칸에 붙여넣으세요
        </span>
      </div>
    </div>
  );
}
