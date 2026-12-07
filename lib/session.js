// 로그인 유지 규칙 (브라우저 안에서만 동작)
// 1) 브라우저(사이트 창)를 모두 닫았다가 다시 열면 로그아웃
// 2) 로그인 후 1시간이 지나면 자동 로그아웃 (5분 남으면 연장 여부를 묻는 창)
//
// 열려 있는 창마다 localStorage 에 "살아 있음" 표시(sc_tab_<id>)를 몇 초마다 남기고,
// 창이 닫힐 때 지워요. 새로 페이지를 열 때 살아 있는 다른 창이 없고,
// 방금(새로고침·페이지 이동) 닫힌 창도 없으면 브라우저를 닫았다 연 것으로 보고 로그아웃해요.

export const SESSION_MS = 60 * 60 * 1000;   // 로그인 유지 시간: 1시간
export const WARN_MS = 5 * 60 * 1000;       // 5분 남으면 연장 여부 묻기
export const BEAT_MS = 5 * 1000;            // 살아 있음 표시 간격
export const TAB_STALE_MS = 3 * 60 * 1000;  // 이보다 오래된 표시는 닫힌 창으로 봄 (백그라운드 창은 타이머가 느려짐)
export const RELOAD_GRACE_MS = 15 * 1000;   // 새로고침·페이지 이동으로 잠깐 닫힌 경우

const K_EXP = 'sc_exp';             // 로그인 만료 시각
const K_DISMISSED = 'sc_dismissed'; // '연장하지 않음'을 누른 만료 시각
const K_LEFT = 'sc_left_at';        // 마지막으로 창(페이지)이 닫힌 시각
const K_LOGOUT = 'sc_logout';       // 다른 창에 로그아웃을 알리는 신호
const TAB_PREFIX = 'sc_tab_';

const ls = () => {
  try { return window.localStorage; } catch { return null; }
};
const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function getExpiry() {
  const s = ls();
  return s ? num(s.getItem(K_EXP)) : 0;
}

export function getDismissed() {
  const s = ls();
  return s ? num(s.getItem(K_DISMISSED)) : 0;
}

export function getLogoutSignal() {
  const s = ls();
  return s ? num(s.getItem(K_LOGOUT)) : 0;
}

// 로그인 성공 직후 호출: 1시간 타이머 시작
export function startSession() {
  const s = ls();
  if (!s) return;
  const now = Date.now();
  s.setItem(K_EXP, String(now + SESSION_MS));
  s.removeItem(K_DISMISSED);
  s.setItem(K_LEFT, String(now)); // 로그인 직후 이동하는 페이지가 '닫혔다 열림'으로 오해되지 않게
}

// '연장' 버튼: 지금부터 다시 1시간
export function extendSession() {
  const s = ls();
  if (!s) return;
  s.setItem(K_EXP, String(Date.now() + SESSION_MS));
  s.removeItem(K_DISMISSED);
}

// '연장하지 않음' 버튼: 이번 만료 시각에 대해서는 다시 묻지 않음 (다른 창도 같이 닫힘)
export function dismissWarning(exp) {
  const s = ls();
  if (s) s.setItem(K_DISMISSED, String(exp));
}

// 로그아웃할 때 호출: 타이머를 지우고 다른 창에도 알림
export function endSession() {
  const s = ls();
  if (!s) return;
  s.removeItem(K_EXP);
  s.removeItem(K_DISMISSED);
  s.setItem(K_LOGOUT, String(Date.now()));
}

// 이 창이 살아 있다고 표시 / 창이 닫힐 때 지우기
export function beat(tabId) {
  const s = ls();
  if (s) s.setItem(TAB_PREFIX + tabId, String(Date.now()));
}

export function leave(tabId) {
  const s = ls();
  if (!s) return;
  s.removeItem(TAB_PREFIX + tabId);
  s.setItem(K_LEFT, String(Date.now()));
}

// 페이지를 처음 열 때: 계속 로그인 상태여도 되는지 판단
// 반환값: 'ok' | 'closed'(브라우저를 닫았다 엶) | 'expired'(1시간 지남)
export function checkOnLoad() {
  const s = ls();
  if (!s) return 'ok';
  const now = Date.now();

  let otherAlive = false;
  for (let i = s.length - 1; i >= 0; i--) {
    const key = s.key(i);
    if (!key || !key.startsWith(TAB_PREFIX)) continue;
    if (now - num(s.getItem(key)) < TAB_STALE_MS) otherAlive = true;
    else s.removeItem(key); // 오래된 표시 정리
  }
  const justLeft = now - num(s.getItem(K_LEFT)) < RELOAD_GRACE_MS;
  if (!otherAlive && !justLeft) return 'closed';

  const exp = num(s.getItem(K_EXP));
  if (!exp) return 'closed';
  if (now >= exp) return 'expired';
  return 'ok';
}

// 화면이 그려지기 전에 실행할 짧은 스크립트(layout의 <head>):
// 로그아웃해야 하는 상황이면 화면을 숨겨서 이전 사용자 정보가 잠깐이라도 보이지 않게 함
export const PREPAINT_SCRIPT = `(function(){try{
if(location.pathname.indexOf('/login')===0)return;
var s=localStorage,now=Date.now(),alive=false;
for(var i=0;i<s.length;i++){var k=s.key(i);if(k&&k.indexOf('${TAB_PREFIX}')===0&&now-Number(s.getItem(k))<${TAB_STALE_MS})alive=true;}
var left=now-Number(s.getItem('${K_LEFT}')||0)<${RELOAD_GRACE_MS};
var exp=Number(s.getItem('${K_EXP}')||0);
if((!alive&&!left)||!exp||now>=exp){document.documentElement.setAttribute('data-session-check','1');}
}catch(e){}})();`;
