import { getSyncToken } from '@/lib/get-sync-token';
import { redirect } from 'next/navigation';
import { BookmarkletCard } from './bookmarklet-card';

export const dynamic = 'force-dynamic'; // 토큰이 사용자별이라 캐시 금지

export default async function SettingsPage() {
  const auth = await getSyncToken();
  if (!auth) redirect('/login');

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

  return (
    <main style={{ maxWidth: 640, margin: '0 auto', padding: '2rem 1.25rem', lineHeight: 1.7 }}>
      <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>숙소 담기 설정</h1>
      <p style={{ color: '#555' }}>
        아래 버튼을 브라우저 <b>북마크바로 드래그</b>하세요. 최초 한 번만 하면 됩니다.
      </p>

      <BookmarkletCard token={auth.token} appUrl={appUrl} />

      <section style={{ marginTop: '2.5rem' }}>
        <h2 style={{ fontSize: '1.1rem', fontWeight: 700 }}>사용법</h2>
        <ol style={{ paddingLeft: '1.2rem', color: '#333' }}>
          <li>네이버지도 저장목록 · 에어비앤비 위시리스트 · 야놀자 찜 페이지를 연다</li>
          <li>목록을 <b>끝까지 스크롤</b>해서 전부 불러온다 (중요: 안 보이면 안 담김)</li>
          <li>북마크바의 <b>📍 숙소 담기</b>를 클릭한다</li>
          <li>&quot;동기화 완료&quot; 알림이 뜨면 이 사이트 지도에 반영된다</li>
        </ol>
      </section>

      <section
        style={{
          marginTop: '2rem',
          padding: '1rem',
          background: '#fff8e6',
          border: '1px solid #f0e0a0',
          borderRadius: 8,
          fontSize: '0.9rem',
          color: '#665500',
        }}
      >
        <b>⚠️ 이 토큰은 비밀입니다.</b> 이 북마크에는 회원님 계정과 연결된 개인 키가 들어
        있습니다. 다른 사람과 공유하지 마세요. 유출된 것 같으면 아래에서 토큰을 재발급하세요.
      </section>
    </main>
  );
}
