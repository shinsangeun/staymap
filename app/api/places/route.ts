import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { Database } from '@/lib/database.types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 지도용 데이터. place_clusters 뷰에서 cluster 단위로 묶인 숙소를 내려준다.
 * (같은 숙소가 네이버+야놀자에 있어도 마커 1개)
 * RLS가 걸린 뷰라 로그인 세션으로 조회 → 본인 것만 나온다.
 */
export async function GET() {
  const cookieStore = await cookies();
  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: () => {},
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'UNAUTHORIZED' }, { status: 401 });

  const { data, error } = await supabase
    .from('place_clusters')
    .select('cluster_id, name, lat, lng, thumbnail, address, best_price, is_approximate, sources, listings')
    .eq('user_id', user.id);

  if (error) return Response.json({ error: error.message }, { status: 500 });

  return Response.json({ places: data ?? [] });
}