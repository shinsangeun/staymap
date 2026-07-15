import { getSyncToken } from '@/lib/get-sync-token';
import { redirect } from 'next/navigation';
import { KakaoMap } from './kakao-map';

export const dynamic = 'force-dynamic';

export default async function MapPage() {
  const auth = await getSyncToken();
  if (!auth) redirect('/login');

  const appkey = process.env.NEXT_PUBLIC_KAKAO_MAP_KEY;
  if (!appkey) {
    return (
      <main style={{ padding: '2rem', fontFamily: 'sans-serif' }}>
        <p>카카오맵 키가 설정되지 않았습니다. <code>.env.local</code>에{' '}
        <code>NEXT_PUBLIC_KAKAO_MAP_KEY</code>를 추가하고 서버를 재시작하세요.</p>
      </main>
    );
  }

  return (
    <main style={{ position: 'fixed', inset: 0 }}>
      <KakaoMap appkey={appkey} />
    </main>
  );
}
