import { createClient } from '@supabase/supabase-js';
import { SyncPayload, type SyncResult } from '@/lib/types';
import { normName } from '@/lib/normalize';
import { geocode } from '@/lib/geocode';
import type { Database } from '@/lib/database.types';

export const runtime = 'nodejs';

const ALLOWED_ORIGINS = new Set([
  'https://www.airbnb.co.kr',
  'https://www.airbnb.com',
  'https://map.naver.com',
  'https://pages.map.naver.com',
  'https://m.place.naver.com',
  'https://www.yanolja.com',
  'https://nol.yanolja.com',
]);

function cors(req: Request): HeadersInit {
  const origin = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.has(origin) ? origin : 'null',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: cors(req) });
}

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

export async function POST(req: Request) {
  const headers = cors(req);
  const json = (body: unknown, status = 200) =>
    Response.json(body, { status, headers });

  // 1) 입력 검증
  const parsed = SyncPayload.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return json({ error: 'INVALID_PAYLOAD', detail: parsed.error.flatten() }, 400);
  }
  const { token, source, collection, places } = parsed.data;

  // 2) 토큰 → 사용자
  const { data: profile } = await db
    .from('profiles')
    .select('id')
    .eq('sync_token', token)
    .maybeSingle();

  if (!profile) return json({ error: 'BAD_TOKEN' }, 401);
  const userId = profile.id;

  // 3) 컬렉션 upsert
  let collectionId: string | null = null;
  if (collection?.externalId) {
    const { data: col } = await db
      .from('collections')
      .upsert(
        {
          user_id: userId,
          source,
          external_id: collection.externalId,
          name: collection.name ?? null,
          last_synced_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,source,external_id' },
      )
      .select('id')
      .single();
    collectionId = col?.id ?? null;
  }

  // 4) 숙소 upsert (좌표 없으면 지오코딩)
  const now = new Date().toISOString();
  const result: SyncResult = { added: 0, updated: 0, skipped: 0, geocoded: 0, geocodeFailed: 0 };

  for (const p of places) {
    let lat = p.lat;
    let lng = p.lng;
    let isApproximate = false;
    let geoQuery: string | undefined;

    // 좌표가 없으면 지오코딩으로 채운다 (에어비앤비 등)
    if (lat == null || lng == null) {
      geoQuery = p.geoQuery || p.address || p.name;
      const geo = geoQuery ? await geocode(geoQuery) : null;
      if (!geo) {
        result.geocodeFailed = (result.geocodeFailed ?? 0) + 1;
        result.skipped++;
        continue; // 좌표를 못 구하면 지도에 못 찍으므로 건너뜀
      }
      lat = geo.lat;
      lng = geo.lng;
      isApproximate = true;
      result.geocoded = (result.geocoded ?? 0) + 1;
    }

    const nameNorm = normName(p.name);

    const { data: clusterId, error: rpcErr } = await db.rpc('resolve_cluster', {
      p_user: userId,
      p_name_norm: nameNorm,
      p_lat: lat,
      p_lng: lng,
    });

    if (rpcErr || !clusterId) {
      result.skipped++;
      continue;
    }

    const { data: existing } = await db
      .from('places')
      .select('id')
      .eq('user_id', userId)
      .eq('source', source)
      .eq('source_id', p.sourceId)
      .maybeSingle();

    const { error } = await db.from('places').upsert(
      {
        user_id: userId,
        collection_id: collectionId,
        source,
        source_id: p.sourceId,
        name: p.name,
        name_norm: nameNorm,
        url: p.url ?? null,
        thumbnail: p.thumbnail ?? null,
        address: p.address ?? null,
        lat,
        lng,
        is_approximate: isApproximate,
        geo_query: geoQuery ?? null,
        price_hint: p.priceHint ?? null,
        memo: p.memo ?? null,
        cluster_id: clusterId,
        last_synced_at: now,
      },
      { onConflict: 'user_id,source,source_id' },
    );

    if (error) result.skipped++;
    else if (existing) result.updated++;
    else result.added++;
  }

  return json(result);
}