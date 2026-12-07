'use client';

// 모든 페이지에서 로그인 유지 규칙을 지키게 하는 부분 (layout.js 에 한 번만 넣음)
// - 브라우저를 닫았다 열면 로그아웃
// - 로그인 1시간 후 자동 로그아웃, 5분 남으면 '연장 / 연장하지 않음' 창
// - 한 창에서 로그아웃하면 다른 창도 로그인 화면으로

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { createClient } from '../../lib/supabase/client';
import {
  WARN_MS, BEAT_MS,
  checkOnLoad, beat, leave, getExpiry, getDismissed, getLogoutSignal,
  extendSession, dismissWarning, endSession,
} from '../../lib/session';

const fmt = (ms) => {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}분 ${String(sec % 60).padStart(2, '0')}초`;
};

export default function SessionGuard() {
  const pathname = usePathname() || '';
  const onLogin = pathname.startsWith('/login');
  const [warn, setWarn] = useState(null); // { exp, left }
  const loggingOut = useRef(false);

  const forceLogout = async (reason) => {
    if (loggingOut.current) return;
    loggingOut.current = true;
    document.documentElement.setAttribute('data-session-check', '1');
    try { await createClient().auth.signOut({ scope: 'local' }); } catch {}
    endSession();
    window.location.replace('/login' + (reason === 'expired' ? '?expired=1' : ''));
  };

  // 처음 열릴 때 한 번: 브라우저를 닫았다 연 것인지, 1시간이 지났는지 확인
  useEffect(() => {
    if (!window.location.pathname.startsWith('/login')) {
      const result = checkOnLoad();
      if (result !== 'ok') { forceLogout(result); return; }
    }
    document.documentElement.removeAttribute('data-session-check');
  }, []);

  // 이 창이 열려 있다는 표시를 계속 남기고, 닫힐 때 지움
  useEffect(() => {
    const tabId = Math.random().toString(36).slice(2) + Date.now().toString(36);
    const tick = () => beat(tabId);
    tick();
    const t = setInterval(tick, BEAT_MS);
    const onHide = () => leave(tabId);
    const onShow = () => tick();
    const onVis = () => { if (document.visibilityState === 'visible') tick(); };
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(t);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onShow);
      document.removeEventListener('visibilitychange', onVis);
      leave(tabId);
    };
  }, []);

  // 1초마다 남은 시간 확인 (다른 창에서 연장·로그아웃한 것도 여기서 반영됨)
  useEffect(() => {
    if (onLogin) { setWarn(null); return; }
    const baseline = getLogoutSignal(); // 이 시점 이후에 다른 창에서 로그아웃하면 따라서 나감
    const check = () => {
      if (loggingOut.current) return;
      if (getLogoutSignal() > baseline) {
        loggingOut.current = true;
        window.location.replace('/login');
        return;
      }
      const exp = getExpiry();
      if (!exp) { setWarn(null); return; }
      const left = exp - Date.now();
      if (left <= 0) { setWarn(null); forceLogout('expired'); return; }
      if (left <= WARN_MS && getDismissed() !== exp) setWarn({ exp, left });
      else setWarn(null);
    };
    check();
    const t = setInterval(check, 1000);
    return () => clearInterval(t);
  }, [onLogin]);

  if (!warn) return null;

  return (
    <div
      role="dialog" aria-modal="true" aria-labelledby="session-warn-title"
      style={{
        position:'fixed', inset:0, background:'rgba(28,34,48,0.45)',
        display:'flex', alignItems:'center', justifyContent:'center', zIndex:200, padding:16,
      }}
    >
      <div
        className="auth-card"
        style={{maxWidth:380, width:'100%', margin:0, textAlign:'center', boxShadow:'inset 0 4px 0 var(--red), 0 20px 50px rgba(0,0,0,0.3)'}}
      >
        <div id="session-warn-title" className="auth-logo">로그인 시간 연장</div>
        <p style={{fontSize:15, lineHeight:1.7, margin:'10px 0 4px'}}>
          로그인 유지 시간이 <b style={{color:'var(--red)'}}>{fmt(warn.left)}</b> 남았어요.<br />
          연장하면 지금부터 다시 1시간 동안 로그인이 유지돼요.
        </p>
        <button className="auth-submit" type="button" autoFocus onClick={() => { extendSession(); setWarn(null); }}>
          연장
        </button>
        <button
          type="button"
          onClick={() => { dismissWarning(warn.exp); setWarn(null); }}
          style={{
            width:'100%', marginTop:8, padding:13, borderRadius:10, background:'#fff',
            border:'1.5px solid #d5dae0', color:'var(--ink)', fontSize:15, fontWeight:700, cursor:'pointer',
          }}
        >
          연장하지 않음
        </button>
        <p style={{fontSize:13, color:'#6b7280', marginTop:12, lineHeight:1.6}}>
          연장하지 않으면 남은 시간이 지난 뒤 자동으로 로그아웃돼요.
        </p>
      </div>
    </div>
  );
}
