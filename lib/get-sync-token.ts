import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

/**
 * 로그인된 사용자의 sync_token을 가져온다.
 * profiles 행은 회원가입 트리거(handle_new_user)가 이미 만들어 두므로 select만 하면 된다.
 */
export async function getSyncToken(): Promise<{ token: string; userId: string } | null> {
  const cookieStore = await cookies();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            /* Server Component에서 호출 시 무시 (미들웨어가 갱신) */
          }
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from('profiles')
    .select('sync_token')
    .eq('id', user.id)
    .single();

  if (!data?.sync_token) return null;
  return { token: data.sync_token, userId: user.id };
}