// 올린 파일을 '원래 파일 이름'으로 열어 주는 주소
// 저장소에는 파일이 무작위 코드(예: 38e841cc-9867-...)로 저장돼 있어서
// 그냥 열면 브라우저 탭·저장 이름이 코드로 보여요.
// 이 주소는 로그인한 사용자 권한으로 파일을 받아, 원래 이름을 붙여 그대로 전달해요.
//   /api/file/<저장소>/<원래 파일 이름>?p=<저장 경로>[&dl=1]
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

const BUCKETS = new Set(['evidence', 'vendor-evidence', 'templates', 'announcement-files']);

export async function GET(request, { params }) {
  const bucket = params.bucket;
  const path = new URL(request.url).searchParams.get('p');
  const download = new URL(request.url).searchParams.get('dl') === '1';
  if (!BUCKETS.has(bucket) || !path) return new Response('잘못된 요청이에요.', { status: 400 });

  const cookieStore = cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { cookies: { getAll() { return cookieStore.getAll(); }, setAll() {} } }
  );
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response('로그인이 필요해요.', { status: 401 });

  // 사용자 본인 권한으로 서명 주소를 받음 (저장소 접근 규칙이 그대로 적용됨)
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 60);
  if (error || !data?.signedUrl) return new Response('파일을 찾을 수 없거나 볼 권한이 없어요.', { status: 404 });

  const upstream = await fetch(data.signedUrl);
  if (!upstream.ok || !upstream.body) return new Response('파일을 불러오지 못했어요.', { status: 502 });

  let name = 'file';
  try { name = decodeURIComponent(params.name).normalize('NFC'); } catch { name = String(params.name || 'file'); }
  name = name.replace(/[\r\n"\\/]/g, '_') || 'file';
  const ascii = name.replace(/[^\x20-\x7E]/g, '_');

  const headers = new Headers();
  headers.set('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream');
  const len = upstream.headers.get('content-length');
  if (len) headers.set('Content-Length', len);
  headers.set('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`);
  headers.set('Cache-Control', 'private, no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(upstream.body, { status: 200, headers });
}
