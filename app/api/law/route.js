// 국가법령정보센터 Open API로 '지금 시행 중인' 조문 원문을 가져오는 주소
//   /api/law?law=<법령 이름>&no=<제5조 | 제5조의2 | 별표4>
// 인증키(OC)는 서버에서만 쓰고 화면(브라우저)에는 보내지 않아요.
// 같은 조문은 하루 동안 저장해 두고 다시 쓰기 때문에 API를 자주 부르지 않아요.
import { LAW_IDS } from '../../../lib/lawData';

const OC = process.env.LAW_OC || 'tararais11';
const BASE = 'https://www.law.go.kr/DRF/';
const ONE_DAY = 60 * 60 * 24;

async function callApi(path, params) {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries({ OC, type: 'JSON', ...params })) url.searchParams.set(k, v);
  const res = await fetch(url, { next: { revalidate: ONE_DAY } });
  if (!res.ok) throw new Error(`법령 API 응답 오류 (${res.status})`);
  const text = await res.text();
  try { return JSON.parse(text); } catch { throw new Error('법령 API 응답을 읽지 못했어요.'); }
}

const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const flat = (v) => list(v).flat(Infinity).map(s => String(s).trim()).filter(Boolean).join('\n');
const ymd = (s) => (s && s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : s || '');

// '제5조' → '000500', '제5조의2' → '000502'
function toJO(no) {
  const m = /^제(\d+)조(?:의(\d+))?$/.exec(no.replace(/\s/g, ''));
  if (!m) return null;
  return m[1].padStart(4, '0') + (m[2] || '0').padStart(2, '0');
}

// 조문 JSON(항·호·목)을 화면에 보여 줄 글로 바꿈
function articleText(unit) {
  // '제3조(적용범위) 본문…'에서 앞의 제목 부분을 떼고 본문만
  const intro = flat(unit.조문내용).replace(/^제\d+조(의\d+)?\s*(\([^)]*\))?\s*/, '');
  const paras = list(unit.항);
  if (!paras.length) return intro;
  const hasItems = paras.some(p => p.호);
  const blocks = paras.map((p, i) => {
    const lines = [];
    // 항 번호 없이 바로 호(1. 2. …)가 오는 조문은 본문 문장이 조문내용에 들어 있음
    const head = flat(p.항내용) || (i === 0 ? intro : '');
    if (head) lines.push(head);
    for (const h of list(p.호)) {
      const ho = flat(h.호내용);
      if (ho) lines.push(ho);
      for (const m of list(h.목)) {
        const mok = flat(m.목내용);
        if (mok) lines.push('  ' + mok);
      }
    }
    return lines.join('\n');
  }).filter(Boolean);
  // 항 아래에 호가 있으면 항 사이를 한 줄 띄워 읽기 쉽게
  return blocks.join(hasItems ? '\n\n' : '\n');
}

async function getArticle(lawId, no) {
  const jo = toJO(no);
  if (!jo) throw new Error('조문 번호를 알 수 없어요.');
  const data = await callApi('lawService.do', { target: 'law', ID: lawId, JO: jo });
  const law = data?.법령;
  const unit = list(law?.조문?.조문단위).find(u => u.조문여부 === '조문');
  if (!unit) throw new Error('이 조문을 찾지 못했어요. 삭제되었거나 번호가 바뀌었을 수 있어요.');
  return {
    kind: 'article',
    title: unit.조문제목 || '',
    text: articleText(unit),
    effectiveDate: ymd(unit.조문시행일자 || law?.기본정보?.시행일자),
    promulgated: ymd(law?.기본정보?.공포일자),
  };
}

// 별표는 표가 선 문자로 그려져 있어 화면에 그대로 옮기기 어려워, 최신 공식 PDF 링크를 알려 줌
async function getAttachment(lawName, lawId, no) {
  const num = /^별표\s*(\d+)(?:의(\d+))?$/.exec(no.replace(/\s/g, ''));
  if (!num) throw new Error('별표 번호를 알 수 없어요.');
  const code = num[1].padStart(4, '0') + (num[2] || '0').padStart(2, '0');
  const data = await callApi('lawSearch.do', { target: 'licbyl', query: lawName, search: '2', display: '100' });
  const found = list(data?.licBylSearch?.licbyl).find(b =>
    b.관련법령ID === lawId && b.별표종류 === '별표' && b.별표번호 === code);
  if (!found) throw new Error('이 별표를 찾지 못했어요.');
  const abs = (p) => (p ? 'https://www.law.go.kr' + p : '');
  return {
    kind: 'attachment',
    title: String(found.별표명 || '').replace(/<[^>]+>/g, ''),
    pdfUrl: abs(found.별표서식PDF파일링크),
    fileUrl: abs(found.별표서식파일링크),
    promulgated: ymd(found.공포일자),
  };
}

export async function GET(request) {
  const sp = new URL(request.url).searchParams;
  const lawName = sp.get('law') || '';
  const no = sp.get('no') || '';
  const lawId = LAW_IDS[lawName];
  if (!lawId || !no) return Response.json({ error: '잘못된 요청이에요.' }, { status: 400 });

  try {
    const result = no.startsWith('별표')
      ? await getAttachment(lawName, lawId, no)
      : await getArticle(lawId, no);
    return Response.json(result, { headers: { 'Cache-Control': 'private, max-age=3600' } });
  } catch (e) {
    return Response.json({ error: e.message || '최신 원문을 불러오지 못했어요.' }, { status: 502 });
  }
}
