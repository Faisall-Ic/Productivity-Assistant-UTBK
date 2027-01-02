/**
 * Owner-only Silent Google Drive Access Token Refresher (`POST /api/drive-token`).
 * Locked strictly to verified Firebase Auth ID token for faisalworkwithai@gmail.com.
 * Uses server-side Google OAuth Refresh Token so Google Drive 5 TB stays permanently
 * connected across refreshes, sessions, laptop & iPhone without ever re-logging in.
 */
import { metric } from '@vercel/functions';
import { verifyOwnerToken } from './_lib/serverHelpers.js';

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  let outcome = 'error';

  try {
    const authCheck = await verifyOwnerToken(request.headers.get('authorization'));
    if (!authCheck.ok) {
      outcome = 'unauthorized';
      return Response.json({ error: authCheck.error }, { status: 401 });
    }

    const clientId = (process.env.GOOGLE_OAUTH_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim();
    const refreshToken = (process.env.GOOGLE_DRIVE_REFRESH_TOKEN || '').trim();

    if (!clientId || !clientSecret || !refreshToken) {
      outcome = 'unconfigured';
      return Response.json({ configured: false });
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });

    if (!tokenRes.ok) {
      const detail = await tokenRes.text().catch(() => '');
      console.error('Google OAuth refresh failed:', tokenRes.status, detail.slice(0, 200));
      outcome = 'oauth_error';
      return Response.json(
        { configured: true, error: `Gagal memperbarui token Google Drive (${tokenRes.status}).` },
        { status: 502 }
      );
    }

    const data = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) {
      outcome = 'missing_token';
      return Response.json(
        { configured: true, error: 'Google tidak mengembalikan access_token Drive.' },
        { status: 502 }
      );
    }

    outcome = 'success';
    return Response.json({
      configured: true,
      accessToken: data.access_token,
      expiresIn: Math.max(300, Number(data.expires_in || 3500) - 180),
    });
  } catch (err) {
    console.error('Error in /api/drive-token:', err);
    outcome = 'error';
    return Response.json(
      { error: err instanceof Error ? err.message : 'Gagal mengambil token Google Drive.' },
      { status: 500 }
    );
  } finally {
    metric('drive_token.requests', 1, { outcome });
    metric('drive_token.duration_ms', Math.round(performance.now() - startedAt));
  }
}
