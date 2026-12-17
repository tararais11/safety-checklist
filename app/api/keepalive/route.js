// Supabase 휴면 방지
// 무료 요금제는 일주일쯤 아무도 쓰지 않으면 프로젝트가 자동으로 멈춰요.
// Vercel 예약 실행(vercel.json의 crons)이 하루에 한 번 이 주소를 불러
// 데이터베이스에 아주 작은 조회를 한 번 해요. 데이터는 읽기만 하고 바꾸지 않아요.
export const dynamic = 'force-dynamic';

export async function GET(request) {
  // Vercel에 CRON_SECRET 환경변수를 넣어 두면, 예약 실행에서 온 요청만 받음
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  try {
    const res = await fetch(`${url}/rest/v1/profiles?select=id&limit=1`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: 'no-store',
    });
    return Response.json(
      { ok: res.ok, status: res.status, at: new Date().toISOString() },
      { status: res.ok ? 200 : 502 }
    );
  } catch (e) {
    return Response.json({ ok: false, error: String(e?.message || e) }, { status: 502 });
  }
}
