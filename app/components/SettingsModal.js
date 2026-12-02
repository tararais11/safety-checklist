'use client';

import { useState } from 'react';
import { createClient } from '../../lib/supabase/client';

export default function SettingsModal({ userEmail, onClose }) {
  const supabase = createClient();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const [fieldErr, setFieldErr] = useState({}); // { cur, next, confirm }
  const clearErr = (key) => setFieldErr(prev => (prev[key] ? { ...prev, [key]: null } : prev));

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setMsg(null);
    // 문제가 있는 칸 옆에 바로 알려줌
    const errs = {};
    if (!currentPassword) errs.cur = '현재 비밀번호를 입력해 주세요.';
    if (!newPassword) errs.next = '새 비밀번호를 입력해 주세요.';
    else if (newPassword.length < 6) errs.next = '6자 이상 입력해 주세요.';
    else if (currentPassword && newPassword === currentPassword) errs.next = '현재 비밀번호와 달라야 해요.';
    if (!confirmPassword) errs.confirm = '새 비밀번호를 한 번 더 입력해 주세요.';
    else if (newPassword && confirmPassword !== newPassword) errs.confirm = '새 비밀번호와 일치하지 않아요.';
    setFieldErr(errs);
    if (Object.keys(errs).length > 0) return;

    setBusy(true);
    // 현재 비밀번호가 맞는지 먼저 확인
    const { error: verifyErr } = await supabase.auth.signInWithPassword({ email: userEmail, password: currentPassword });
    if (verifyErr) {
      setBusy(false);
      setFieldErr({ cur: '현재 비밀번호가 맞지 않아요.' });
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setBusy(false);
    if (error) {
      const t = (error.message || '').toLowerCase();
      if (error.code === 'same_password' || t.includes('different from the old')) setFieldErr({ next: '현재 비밀번호와 달라야 해요.' });
      else if (error.code === 'weak_password' || t.includes('password')) setFieldErr({ next: '더 안전한 비밀번호를 입력해 주세요.' });
      else setMsg({ type: 'error', text: '변경 실패: ' + error.message });
      return;
    }
    setMsg({ type: 'success', text: '비밀번호가 변경되었어요.' });
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };

  return (
    <div
      style={{
        position:'fixed', inset:0, background:'rgba(28,34,48,0.45)',
        display:'flex', alignItems:'center', justifyContent:'center', zIndex:100,
      }}
      onClick={onClose}
    >
      <div
        className="auth-card"
        style={{maxWidth:380, margin:0, boxShadow:'inset 0 4px 0 var(--red), 0 20px 50px rgba(0,0,0,0.3)'}}
        onClick={e => e.stopPropagation()}
      >
        <div className="auth-logo" style={{textAlign:'left'}}>개인 설정</div>
        <div className="auth-sub" style={{textAlign:'left'}}>{userEmail}</div>

        <form onSubmit={handleChangePassword} noValidate>
          <div className={"auth-field" + (fieldErr.cur ? " has-err" : "")}>
            <label htmlFor="s-cur">현재 비밀번호{fieldErr.cur && <span className="field-err" role="alert">{fieldErr.cur}</span>}</label>
            <input id="s-cur" type="password" autoComplete="current-password" value={currentPassword} onChange={e => { setCurrentPassword(e.target.value); clearErr('cur'); }} required aria-invalid={!!fieldErr.cur} />
          </div>
          <div className={"auth-field" + (fieldErr.next ? " has-err" : "")}>
            <label htmlFor="s-next">새 비밀번호{fieldErr.next && <span className="field-err" role="alert">{fieldErr.next}</span>}</label>
            <input id="s-next" type="password" autoComplete="new-password" value={newPassword} onChange={e => { setNewPassword(e.target.value); clearErr('next'); }} required minLength={6} aria-invalid={!!fieldErr.next} />
          </div>
          <div className={"auth-field" + (fieldErr.confirm ? " has-err" : "")}>
            <label htmlFor="s-confirm">새 비밀번호 확인{fieldErr.confirm && <span className="field-err" role="alert">{fieldErr.confirm}</span>}</label>
            <input id="s-confirm" type="password" autoComplete="new-password" value={confirmPassword} onChange={e => { setConfirmPassword(e.target.value); clearErr('confirm'); }} required minLength={6} aria-invalid={!!fieldErr.confirm} />
          </div>
          <button className="auth-submit" type="submit" disabled={busy}>
            {busy ? '변경 중...' : '비밀번호 변경'}
          </button>
        </form>

        {msg && <div className={"auth-msg " + msg.type}>{msg.text}</div>}

        <button
          onClick={onClose}
          style={{width:'100%', marginTop:14, padding:9, background:'none', border:'1px solid var(--line)', borderRadius:5, color:'var(--muted)', fontSize:13, fontWeight:600, cursor:'pointer'}}
        >
          닫기
        </button>
      </div>
    </div>
  );
}
