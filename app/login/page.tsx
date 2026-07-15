'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase-browser';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function sendMagicLink() {
    setLoading(true);
    setError(null);

    const supabase = createClient();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? window.location.origin;

    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${appUrl}/auth/callback?next=/settings` },
    });

    setLoading(false);
    if (error) setError(error.message);
    else setSent(true);
  }

  return (
    <main style={{ maxWidth: 400, margin: '4rem auto', padding: '0 1.25rem', lineHeight: 1.7 }}>
      <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>StayMap 로그인</h1>

      {sent ? (
        <p style={{ marginTop: '1.5rem', color: '#333' }}>
          <b>{email}</b> 으로 로그인 링크를 보냈습니다.<br />
          메일함을 확인하고 링크를 클릭하세요.
        </p>
      ) : (
        <div style={{ marginTop: '1.5rem' }}>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="your@email.com"
            style={{
              width: '100%',
              padding: '0.7rem',
              border: '1px solid #ccc',
              borderRadius: 8,
              fontSize: '1rem',
              boxSizing: 'border-box',
            }}
          />
          <button
            onClick={sendMagicLink}
            disabled={loading || !email}
            style={{
              marginTop: '0.75rem',
              width: '100%',
              padding: '0.7rem',
              background: loading || !email ? '#999' : '#111',
              color: '#fff',
              border: 'none',
              borderRadius: 8,
              fontSize: '1rem',
              fontWeight: 700,
              cursor: loading || !email ? 'default' : 'pointer',
            }}
          >
            {loading ? '보내는 중…' : '로그인 링크 받기'}
          </button>
          {error && <p style={{ color: '#c00', marginTop: '0.75rem' }}>{error}</p>}
        </div>
      )}
    </main>
  );
}