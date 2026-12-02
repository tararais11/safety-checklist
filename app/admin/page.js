'use client';

export const dynamic = 'force-dynamic';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '../../lib/supabase/client';
import AdminShell from '../components/AdminShell';
import PageHead from '../components/PageHead';

export default function AdminPage() {
  const supabase = createClient();
  const router = useRouter();
  const [profiles, setProfiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [currentUserId, setCurrentUserId] = useState(null);

  const [roleChoices, setRoleChoices] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.push('/login'); return; }
    setCurrentUserId(user.id);

    const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    if (me?.role !== 'admin') { setIsAdmin(false); setLoading(false); return; }
    setIsAdmin(true);

    const { data, error: err } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });
    if (err) { setError(err.message); setLoading(false); return; }
    setProfiles(data || []);
    setLoading(false);
  }, [router, supabase]);

  useEffect(() => { load(); }, [load]);

  const approveUser = async (id, role) => {
    const { error: err } = await supabase.from('profiles').update({ approved: true, role }).eq('id', id);
    if (err) { setError(err.message); return; }
    setProfiles(prev => prev.map(p => p.id === id ? { ...p, approved: true, role } : p));
  };

  const revokeUser = async (id) => {
    if (!confirm('이 사용자의 승인을 취소할까요? 다시 로그인할 수 없게 돼요.')) return;
    const { error: err } = await supabase.from('profiles').update({ approved: false }).eq('id', id);
    if (err) { setError(err.message); return; }
    setProfiles(prev => prev.map(p => p.id === id ? { ...p, approved: false } : p));
  };

  const makeAdmin = async (id) => {
    if (!confirm('이 사용자를 관리자로 지정할까요?')) return;
    const { error: err } = await supabase.from('profiles').update({ role: 'admin' }).eq('id', id);
    if (err) { setError(err.message); return; }
    setProfiles(prev => prev.map(p => p.id === id ? { ...p, role: 'admin' } : p));
  };

  const demoteAdmin = async (id) => {
    if (!confirm('이 사용자의 관리자 권한을 해제할까요? 일반 사용자로 바뀌어요.')) return;
    const { error: err } = await supabase.from('profiles').update({ role: 'user' }).eq('id', id);
    if (err) { setError(err.message); return; }
    setProfiles(prev => prev.map(p => p.id === id ? { ...p, role: 'user' } : p));
  };

  const deleteUserCompletely = async (id, email) => {
    if (!confirm(`"${email}" 계정을 완전히 삭제할까요?\n이 작업은 되돌릴 수 없고, 이 사용자의 모든 데이터(체크리스트, 첨부파일 등)도 함께 삭제돼요.`)) return;
    setError(null);
    try {
      const res = await fetch('/api/admin/delete-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUserId: id }),
      });
      const result = await res.json();
      if (!res.ok) { setError('삭제 실패: ' + result.error); return; }
      setProfiles(prev => prev.filter(p => p.id !== id));
    } catch (e) {
      setError('삭제 중 오류가 발생했어요: ' + e.message);
    }
  };

  if (loading) return <AdminShell active="users"><div className="loading-box" role="status" aria-live="polite"><span className="loader" aria-hidden="true"></span><b>ë¶ë¬ì¤ë ì¤</b><small>ì ìë§ ê¸°ë¤ë ¤ ì£¼ì¸ì</small><span className="sk-list" aria-hidden="true"><i></i><i></i><i></i></span></div></AdminShell>;

  if (!isAdmin) {
    return (
      <AdminShell active="users">
        <div className="disclaimer">관리자만 접근할 수 있는 페이지예요.</div>
      </AdminShell>
    );
  }

  const pending = profiles.filter(p => !p.approved);
  const approved = profiles.filter(p => p.approved);

  return (
    <AdminShell active="users">
      <PageHead crumbs={['관리', '회원 관리']} title="관리자 페이지" lead="회원가입 승인 및 사용자 관리" />

      {error && <div className="disclaimer">{error}</div>}

      <div className="panel" style={{marginBottom:20}}>
        <div className="panel-head">
          <h2>승인 대기 중</h2>
          <div className="cycle-label">{pending.length}명</div>
        </div>
        {pending.length === 0 && <div className="empty">대기 중인 가입 신청이 없어요.</div>}
        {pending.map(p => {
          const chosenRole = roleChoices[p.id] || (p.company_name ? 'vendor' : 'user');
          return (
          <div className="item" key={p.id}>
            <div className="item-body">
              <div className="item-name">{p.email}</div>
              <div className="item-meta">
                가입일: {new Date(p.created_at).toLocaleDateString('ko-KR')}
                {p.company_name && <span style={{marginLeft:8}}>· 회사명: {p.company_name}</span>}
              </div>
            </div>
            <div className="item-actions">
              <select
                value={chosenRole}
                onChange={e => setRoleChoices(prev => ({ ...prev, [p.id]: e.target.value }))}
                style={{padding:'6px 8px', border:'1px solid var(--line)', borderRadius:4, fontSize:12.5}}
              >
                <option value="user">일반 사용자</option>
                <option value="vendor">협력업체</option>
              </select>
              <button className="add-btn" style={{fontSize:12, padding:'6px 12px'}} onClick={() => approveUser(p.id, chosenRole)}>승인</button>
              <button className="icon-btn" style={{color:'var(--warn)'}} onClick={() => deleteUserCompletely(p.id, p.email)}>거절(삭제)</button>
            </div>
          </div>
          );
        })}
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2>승인된 사용자</h2>
          <div className="cycle-label">{approved.length}명</div>
        </div>
        {approved.map(p => (
          <div className="item" key={p.id}>
            <div className="item-body">
              <div className="item-name">
                {p.email} {p.role === 'admin' && <span className="badge ok">관리자</span>} {p.role === 'vendor' && <span className="badge warn">협력업체</span>}
                {p.company_name && <span style={{marginLeft:8, color:'var(--muted)', fontWeight:400}}>({p.company_name})</span>}
              </div>
              <div className="item-meta">가입일: {new Date(p.created_at).toLocaleDateString('ko-KR')}</div>
            </div>
            <div className="item-actions">
              {p.role === 'admin' ? (
                p.id !== currentUserId && (
                  <button className="icon-btn" onClick={() => demoteAdmin(p.id)}>관리자 해제</button>
                )
              ) : (
                <>
                  <button className="icon-btn" onClick={() => makeAdmin(p.id)}>관리자로 지정</button>
                  <button className="icon-btn" onClick={() => revokeUser(p.id)}>승인 취소</button>
                  <button className="icon-btn" style={{color:'var(--warn)'}} onClick={() => deleteUserCompletely(p.id, p.email)}>완전 탈퇴</button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </AdminShell>
  );
}
