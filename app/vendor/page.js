'use client';

export const dynamic = 'force-dynamic';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '../../lib/supabase/client';
import { endSession } from '../../lib/session';
import AnnouncementsPanel from '../components/AnnouncementsPanel';
import ClipIcon from '../components/ClipIcon';
import LawSearchPanel from '../components/LawSearchPanel';
import TemplatesLibrary from '../components/TemplatesLibrary';
import SettingsModal from '../components/SettingsModal';
import SiteFooter from '../components/SiteFooter';
import SiteHeader, { TodayBadge } from '../components/SiteHeader';
import PageHead from '../components/PageHead';
import FaqPanel from '../components/FaqPanel';
import ActionIcon from '../components/ActionIcons';
import NetArt from '../components/NetArt';
import { LINE_ICONS } from '../components/LineIcons';
import { nfc, fileUrl } from '../../lib/fileName';

const statusLabel = { pending: '작성중', submitted: '제출완료', reviewed: '검토완료' };

const printTh = {
  border:'1px solid #4a4a4a', padding:'8px 9px', background:'#231f20', color:'#ffffff',
  textAlign:'center', fontSize:11.5, fontWeight:700, WebkitPrintColorAdjust:'exact', printColorAdjust:'exact',
};
const printTd = { border:'1px solid #c9c2ad', padding:'7px 9px', verticalAlign:'top', fontSize:11.5, textAlign:'left' };
const printTdCenter = { ...printTd, textAlign:'center' };

export default function VendorPage() {
  const supabase = createClient();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [userEmail, setUserEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [evaluations, setEvaluations] = useState([]);

  const [view, setView] = useState('home'); // 'home' | 'inprogress' | 'results' | 'announcements' | 'templates' | 'lawsearch'
  const [showSettings, setShowSettings] = useState(false);
  const [openEval, setOpenEval] = useState(null);
  const [showSubmittedDetail, setShowSubmittedDetail] = useState(false);
  const [openAnnouncementId, setOpenAnnouncementId] = useState(null);
  const [announcements, setAnnouncements] = useState([]);
  const [rows, setRows] = useState([]);
  const [signedUrls, setSignedUrls] = useState({});
  const [uploadingId, setUploadingId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.push('/login'); return; }
    setUserEmail(user.email);

    const { data: me } = await supabase.from('profiles').select('company_name, full_name').eq('id', user.id).single();
    setCompanyName(me?.company_name || '');
    setFullName(me?.full_name || '');

    const { data: evs, error: err } = await supabase
      .from('evaluations')
      .select('*, eval_templates(title, legal_basis, notes)')
      .order('created_at', { ascending: false });
    if (err) { setError(err.message); setLoading(false); return; }
    setEvaluations(evs || []);

    const { data: ann } = await supabase
      .from('announcements')
      .select('*')
      .order('pinned', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(5);
    setAnnouncements(ann || []);

    setLoading(false);
  }, [router, supabase]);

  useEffect(() => { load(); }, [load]);

  const handleLogout = async () => {
    if (!confirm('정말 로그아웃 하시겠습니까?')) return;
    await supabase.auth.signOut();
    endSession();
    router.push('/login');
    router.refresh();
  };

  const openEvaluation = async (ev) => {
    setOpenEval(ev);
    setShowSubmittedDetail(false);

    let criteria;
    if (ev.criteria_snapshot && ev.criteria_snapshot.length > 0) {
      criteria = [...ev.criteria_snapshot].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    } else {
      const { data } = await supabase
        .from('eval_criteria')
        .select('*')
        .eq('template_id', ev.template_id)
        .order('sort_order', { ascending: true });
      criteria = data;
    }

    const { data: responses } = await supabase
      .from('eval_responses')
      .select('*')
      .eq('evaluation_id', ev.id);

    const { data: evidenceFiles } = await supabase
      .from('eval_evidence_files')
      .select('*')
      .eq('evaluation_id', ev.id)
      .order('uploaded_at', { ascending: true });

    const merged = (criteria || []).map(c => {
      const resp = (responses || []).find(r => r.criterion_id === c.id);
      const files = (evidenceFiles || []).filter(f => f.criterion_id === c.id);
      return { criterion: c, response: resp || null, files };
    });
    setRows(merged);
  };

  const addEvidenceFile = async (criterion, file) => {
    if (!file) return;
    setUploadingId(criterion.id);
    const { data: { user } } = await supabase.auth.getUser();
    const extMatch = file.name.match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1] : 'dat';
    const path = `${user.id}/${openEval.id}/${criterion.id}-${Date.now()}.${ext}`;

    const { error: upErr } = await supabase.storage.from('vendor-evidence').upload(path, file);
    if (upErr) { setError('업로드 실패: ' + upErr.message); setUploadingId(null); return; }

    const { data, error: dbErr } = await supabase
      .from('eval_evidence_files')
      .insert({
        evaluation_id: openEval.id,
        criterion_id: criterion.id,
        file_url: path,
        file_name: nfc(file.name),
      })
      .select();

    if (dbErr) { setError('저장 실패: ' + dbErr.message); setUploadingId(null); return; }

    setRows(prev => prev.map(r => r.criterion.id === criterion.id ? { ...r, files: [...(r.files || []), data[0]] } : r));
    setUploadingId(null);
  };

  const removeEvidenceFile = async (criterion, file) => {
    if (!confirm(`"${nfc(file.file_name)}" 파일을 삭제할까요?`)) return;
    await supabase.storage.from('vendor-evidence').remove([file.file_url]);
    await supabase.from('eval_evidence_files').delete().eq('id', file.id);
    setRows(prev => prev.map(r => r.criterion.id === criterion.id ? { ...r, files: (r.files || []).filter(f => f.id !== file.id) } : r));
  };

  const saveVendorComment = async (criterion, comment) => {
    const { data: { user } } = await supabase.auth.getUser();
    const { data, error: dbErr } = await supabase
      .from('eval_responses')
      .upsert({
        evaluation_id: openEval.id,
        criterion_id: criterion.id,
        vendor_comment: comment,
      }, { onConflict: 'evaluation_id,criterion_id' })
      .select();
    if (dbErr) { setError('의견 저장 실패: ' + dbErr.message); return; }
    setRows(prev => prev.map(r => r.criterion.id === criterion.id ? { ...r, response: { ...(r.response || {}), ...data[0] } } : r));
  };

  const getSignedUrl = async (path) => {
    if (signedUrls[path]) return signedUrls[path];
    const { data } = await supabase.storage.from('vendor-evidence').createSignedUrl(path, 3600);
    if (!data) return null;
    setSignedUrls(prev => ({ ...prev, [path]: data.signedUrl }));
    return data.signedUrl;
  };

  const saveDraft = () => {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    alert('현재까지 작성한 내용이 저장되었어요. 준비되면 "제출하기"를 눌러 관리자에게 보내주세요.');
  };

  const submitEvaluation = async () => {
    const missing = rows.filter(r => !(r.files && r.files.length > 0));
    if (missing.length > 0) {
      if (!confirm(`아직 ${missing.length}개 항목에 증빙자료가 없어요. 그래도 제출할까요?`)) return;
    } else {
      if (!confirm('평가를 제출할까요? 제출 후에는 내용을 수정할 수 없어요.')) return;
    }
    await supabase.from('evaluations').update({ status: 'submitted' }).eq('id', openEval.id);
    fetch('/api/notify/evaluation-submitted', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ evaluationId: openEval.id }),
    }).catch(() => {});
    setEvaluations(prev => prev.map(e => e.id === openEval.id ? { ...e, status: 'submitted' } : e));
    setOpenEval(prev => ({ ...prev, status: 'submitted' }));
    alert('제출이 완료되었어요.');
  };

  if (loading) return <div className="page-loader" role="status" aria-live="polite"><img className="pg-logo" src="/logo.gif" alt="오파스넷" /><span className="pg-bar" aria-hidden="true"></span><span className="pg-txt">안전보건 통합관리시스템을 불러오는 중입니다</span></div>;

  const inProgressEvals = evaluations.filter(e => e.status !== 'reviewed');
  const resultEvals = evaluations.filter(e => e.status === 'reviewed');
  const listToShow = view === 'inprogress' ? inProgressEvals : resultEvals;

  // ── 화면 모양: 머리글 메뉴 묶음. 각 메뉴는 원래 쓰던 화면 전환 코드를 그대로 써요 ──
  const goHome = () => { setView('home'); setOpenEval(null); };
  const goAnnouncements = () => { setOpenAnnouncementId(null); setView('announcements'); setOpenEval(null); };
  const goInprogress = () => { setView('inprogress'); setOpenEval(null); };
  const goResults = () => { setView('results'); setOpenEval(null); };
  const goLaw = () => { setView('lawsearch'); setOpenEval(null); };
  const goTemplates = () => { setView('templates'); setOpenEval(null); };
  const goFaq = () => { setView('faq'); setOpenEval(null); };
  const evalTabs = [
    { key: 'inprogress', label: '평가진행', active: view === 'inprogress' && !openEval, onClick: goInprogress },
    { key: 'results', label: '평가결과', active: view === 'results' && !openEval, onClick: goResults },
  ];
  const libTabs = [
    { key: 'lawsearch', label: '법령검색', active: view === 'lawsearch' && !openEval, onClick: goLaw },
    { key: 'templates', label: '양식함', active: view === 'templates' && !openEval, onClick: goTemplates },
  ];
  const menuGroups = [
    { key: 'home', label: '홈', active: view === 'home' && !openEval, onClick: goHome, items: [{ key: 'home', label: '메인 화면', active: view === 'home' && !openEval, onClick: goHome }] },
    { key: 'notice', label: '공지사항', active: view === 'announcements' && !openEval, onClick: goAnnouncements, items: [{ key: 'announcements', label: '공지사항', active: view === 'announcements' && !openEval, onClick: goAnnouncements }] },
    { key: 'eval', label: '평가', active: !!openEval || view === 'inprogress' || view === 'results', onClick: goInprogress, items: evalTabs },
    { key: 'lib', label: '자료실', active: (view === 'lawsearch' || view === 'templates') && !openEval, onClick: goLaw, items: libTabs },
    { key: 'faq', label: '자주 묻는 질문', active: view === 'faq' && !openEval, onClick: goFaq, items: [{ key: 'faq', label: '자주 묻는 질문', active: view === 'faq' && !openEval, onClick: goFaq }] },
  ];
  const homeLinks = [
    { key: 'a', icon: 'notice', title: '공지사항', desc: '회사 소식', go: goAnnouncements },
    { key: 'i', icon: 'checklist', title: '평가진행', desc: '제출할 평가', go: goInprogress },
    { key: 'r', icon: 'result', title: '평가결과', desc: '검토 완료', go: goResults },
    { key: 'l', icon: 'law', title: '법령검색', desc: '법령 조문', go: goLaw },
    { key: 't', icon: 'folder', title: '양식함', desc: '서식 내려받기', go: goTemplates },
  ];
  const homeCards = [
    { key: 'i', icon: 'checklist', title: '평가 작성 · 제출', desc: '배정된 평가 항목에 증빙자료와 의견을 올리고 관리자에게 제출합니다.', fn: goInprogress },
    { key: 'r', icon: 'result', title: '평가 결과', desc: '검토가 끝난 평가의 항목별 점수와 합계를 확인하고 PDF로 저장합니다.', fn: goResults },
    { key: 'l', icon: 'law', title: '법령검색', desc: '산업안전보건법 등 관련 법령의 주요 조문을 바로 확인합니다.', fn: goLaw },
    { key: 't', icon: 'folder', title: '양식함', desc: '회사에서 올려둔 참고 양식을 내려받습니다.', fn: goTemplates },
  ];
  const click = (fn) => (e) => { e.preventDefault(); fn(); };

  return (
    <div className="app-shell">
      <SiteHeader
        util={[
          { text: `${fullName && companyName ? `${fullName}-${companyName}` : (fullName || companyName || userEmail)}님` },
          { label: '설정', title: '개인 설정', onClick: () => setShowSettings(true) },
          { label: '로그아웃', onClick: handleLogout },
        ]}
        groups={menuGroups}
        onBrandClick={goHome}
        right={<TodayBadge />}
      />

      {showSettings && (
        <SettingsModal userEmail={userEmail} onClose={() => setShowSettings(false)} />
      )}

      <div className="app-body">
        <main className="main-content">
          <div className="content-inner">
            {error && <div className="disclaimer">{error}</div>}

            {openEval ? (
              <>
                <PageHead
                  crumbs={['평가', openEval.status === 'reviewed' ? '평가결과' : '평가진행']}
                  title={openEval.eval_templates?.title}
                  lead={openEval.eval_templates?.legal_basis}
                />

                <div className="doc-toolbar no-print">
                  <button className="back-link" onClick={() => setOpenEval(null)}>
                    ← 목록으로
                  </button>
                  {openEval.status === 'reviewed' && (
                    <button className="add-btn btn-ghost-dark" onClick={() => window.print()}>
                      PDF로 저장 / 인쇄
                    </button>
                  )}
                </div>

                <div className="ev-summary no-print">
                  <div className="ev-sum-main">
                    <span className={"status-pill st-" + openEval.status}>{statusLabel[openEval.status]}</span>
                    <h2>{openEval.eval_templates?.title}</h2>
                    <div className="ev-sum-meta">
                      <span>평가기간 <b>{openEval.period_start} ~ {openEval.period_end}</b></span>
                      <span>평가 항목 <b>{rows.length}개</b></span>
                      <span>증빙 첨부 <b>{rows.filter(r => (r.files || []).length > 0).length}개 항목</b></span>
                    </div>
                  </div>
                  {openEval.eval_templates?.notes && (
                    <div className="ev-sum-note">
                      <div className="cc-lbl">제출 유의사항</div>
                      <div>{openEval.eval_templates.notes}</div>
                    </div>
                  )}
                </div>

                {openEval.status === 'submitted' ? (
                  <div className="form-card done-card no-print">
                    <div className="done-mark"><ActionIcon name="check" size={34} /></div>
                    <div className="done-tit">제출이 완료되었어요</div>
                    <div className="done-txt">
                      관리자 검토를 기다리고 있어요. 제출한 내용은 더 이상 수정할 수 없어요.<br/>
                      검토가 완료되면 "평가결과"에서 점수와 의견을 확인할 수 있어요.
                    </div>
                    <button className="add-btn btn-ghost-dark" onClick={() => setShowSubmittedDetail(v => !v)}>
                      {showSubmittedDetail ? '제출한 내용 접기' : '제출한 내용 확인하기'}
                    </button>
                    {showSubmittedDetail && (
                      <div className="crit-list">
                        {rows.map((row, ri) => (
                          <EvalRow
                            key={row.criterion.id}
                            no={ri + 1}
                            row={row}
                            readOnly={true}
                            uploading={false}
                            onUpload={() => {}}
                            onRemove={() => {}}
                            onSaveComment={() => {}}
                            getSignedUrl={getSignedUrl}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                <div className="review-live-panel">
                  {openEval.status === 'reviewed' && (() => {
                    const scoreOf = r => (r.response?.review_score == null ? 0 : Number(r.response.review_score));
                    const baseRows = rows.filter(r => !r.criterion.is_bonus);
                    const bonusRows = rows.filter(r => r.criterion.is_bonus);
                    const baseTotal = baseRows.reduce((sum, r) => sum + scoreOf(r), 0);
                    const baseMaxTotal = baseRows.reduce((sum, r) => sum + (r.criterion.max_score || 0), 0);
                    const bonusTotal = bonusRows.reduce((sum, r) => sum + scoreOf(r), 0);
                    const finalTotal = baseTotal + bonusTotal;
                    return (
                      <div className="kpi-row score-row">
                        <div className="kpi kpi-main">
                          <div className="kpi-big">{finalTotal}<small>점</small></div>
                          <div>
                            <div className="kpi-lbl">최종점수</div>
                            <div className="kpi-sub">기본점수 {baseTotal}점{bonusRows.length > 0 ? ` + 가점 ${bonusTotal}점` : ''}</div>
                          </div>
                        </div>
                        <div className="kpi"><div className="kpi-lbl">기본점수</div><div className="kpi-num">{baseTotal}<small>/ {baseMaxTotal}</small></div></div>
                        {bonusRows.length > 0 && (
                          <div className="kpi"><div className="kpi-lbl">가점</div><div className="kpi-num ok">+{bonusTotal}</div></div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="ws-title">
                    <div>
                      <div className="ws-eyebrow">{statusLabel[openEval.status]}</div>
                      <h2>평가 항목 <span className="ws-count">{rows.length}개</span></h2>
                    </div>
                  </div>

                  <div className="crit-list">
                  {rows.map((row, ri) => (
                    <EvalRow
                      key={row.criterion.id}
                      no={ri + 1}
                      row={row}
                      readOnly={openEval.status === 'reviewed'}
                      uploading={uploadingId === row.criterion.id}
                      onUpload={file => addEvidenceFile(row.criterion, file)}
                      onRemove={file => removeEvidenceFile(row.criterion, file)}
                      onSaveComment={comment => saveVendorComment(row.criterion, comment)}
                      getSignedUrl={getSignedUrl}
                    />
                  ))}
                  </div>

                  {openEval.status === 'pending' && (
                    <div className="submit-bar">
                      <div className="submit-txt">
                        <b>작성한 내용은 ‘저장하기’로 보관할 수 있어요.</b>
                        <span>제출하면 더 이상 수정할 수 없으니 확인 후 제출해 주세요.</span>
                      </div>
                      <div className="submit-btns">
                        <button className="add-btn btn-ghost-dark" onClick={saveDraft}>
                          저장하기
                        </button>
                        <button className="add-btn add-red btn-lg" onClick={submitEvaluation}>
                          제출하기
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                )}

                {openEval.status === 'reviewed' && (
                  <div className="print-report">
                    <div style={{borderBottom:'4px solid #b10208', paddingBottom:10, marginBottom:14}}>
                      <div style={{fontSize:10, letterSpacing:'0.12em', color:'#b10208', fontWeight:700, marginBottom:4}}>SAFETY &amp; HEALTH EVALUATION REPORT</div>
                      <h1 style={{fontSize:21, marginBottom:2, color:'#231f20'}}>{openEval.eval_templates?.title} 결과 안내</h1>
                    </div>
                    <div style={{fontSize:12, color:'#555', marginBottom:16}}>
                      평가업체: <b style={{color:'#231f20'}}>{companyName || userEmail}</b> &nbsp;|&nbsp; 평가기간: {openEval.period_start} ~ {openEval.period_end} &nbsp;|&nbsp; 상태: <b style={{color:'#b10208'}}>{statusLabel[openEval.status]}</b>
                    </div>
                    <table style={{width:'100%', borderCollapse:'collapse', fontSize:11.5}}>
                      <thead>
                        <tr>
                          <th style={printTh}>No</th>
                          <th style={{...printTh, width:'22%'}}>평가내용</th>
                          <th style={{...printTh, width:'32%'}}>평가기준</th>
                          <th style={printTh}>배점</th>
                          <th style={printTh}>검토점수</th>
                          <th style={{...printTh, width:'20%'}}>검토의견</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row, idx) => (
                          <tr key={row.criterion.id}>
                            <td style={printTdCenter}>{idx + 1}</td>
                            <td style={printTd}>{row.criterion.content}{row.criterion.is_bonus ? ' (가점)' : ''}</td>
                            <td style={{...printTd, whiteSpace:'pre-wrap'}}>{row.criterion.criteria_text}</td>
                            <td style={{...printTd, textAlign:'center'}}>{row.criterion.max_score}</td>
                            <td style={{...printTd, textAlign:'center'}}>{row.response?.review_score ?? '-'}</td>
                            <td style={printTd}>{row.response?.review_comment}</td>
                          </tr>
                        ))}
                        {(() => {
                          const scoreOf = r => (r.response?.review_score == null ? 0 : Number(r.response.review_score));
                          const baseRows = rows.filter(r => !r.criterion.is_bonus);
                          const bonusRows = rows.filter(r => r.criterion.is_bonus);
                          const baseTotal = baseRows.reduce((sum, r) => sum + scoreOf(r), 0);
                          const baseMaxTotal = baseRows.reduce((sum, r) => sum + (r.criterion.max_score || 0), 0);
                          const bonusTotal = bonusRows.reduce((sum, r) => sum + scoreOf(r), 0);
                          const finalTotal = baseTotal + bonusTotal;
                          return (
                            <>
                              <tr>
                                <td style={{...printTd, fontWeight:700}} colSpan={3}>기본점수 소계</td>
                                <td style={{...printTd, fontWeight:700, textAlign:'center'}}>{baseMaxTotal}</td>
                                <td style={{...printTd, fontWeight:700, textAlign:'center'}}>{baseTotal}</td>
                                <td style={printTd}></td>
                              </tr>
                              {bonusRows.length > 0 && (
                                <tr>
                                  <td style={{...printTd, fontWeight:700}} colSpan={3}>가점 소계</td>
                                  <td style={printTd}></td>
                                  <td style={{...printTd, fontWeight:700, textAlign:'center', color:'#166534'}}>+{bonusTotal}</td>
                                  <td style={printTd}></td>
                                </tr>
                              )}
                              <tr>
                                <td style={{...printTd, fontWeight:800, background:'#fdecc8', color:'#92400e'}} colSpan={4}>최종점수</td>
                                <td style={{...printTd, fontWeight:800, textAlign:'center', background:'#fdecc8', color:'#92400e'}} colSpan={2}>{finalTotal}점</td>
                              </tr>
                            </>
                          );
                        })()}
                      </tbody>
                    </table>
                    <div style={{fontSize:10.5, color:'#777', marginTop:20}}>출력일: {new Date().toLocaleDateString('ko-KR')}</div>
                  </div>
                )}
              </>
            ) : view === 'home' ? (
              <>
                <section className="hero">
                  <div className="hero-photo"><img src="/img/hero-ict.jpg" alt="" /></div>
                  <div className="hero-inner">
                    <p className="chip">오파스넷 안전보건 통합관리시스템 · 협력업체</p>
                    <h1>안녕하세요, {companyName && fullName ? `${companyName} ${fullName}` : (companyName || fullName || userEmail)}님</h1>
                    <p className="hero-en">SAFE NETWORK, SAFE WORKPLACE</p>
                    <p className="lead">
                      {new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}{' '}<br />
                      공지사항과 진행 중인 평가를 확인하고, 평가 자료를 제출하세요.
                    </p>
                    <div className="hero-btns">
                      <a href="#" className="btn btn-red" onClick={click(goInprogress)}>평가 작성하기</a>
                      <a href="#" className="btn btn-ghost" onClick={click(goResults)}>평가결과 보기</a>
                    </div>
                  </div>
                </section>

                <div className="quick">
                  <div className="wrap quick-grid" style={{ '--n': homeLinks.length }}>
                    {homeLinks.map(l => (
                      <a key={l.key} href="#" className="quick-box" onClick={click(l.go)}>
                        <span className="quick-ico">{LINE_ICONS[l.icon]}</span>
                        <span className="quick-txt"><b>{l.title}</b><small>{l.desc}</small></span>
                        <span className="quick-go" aria-hidden="true">→</span>
                      </a>
                    ))}
                  </div>
                </div>

                <section className="section board">
                  <div className="wrap">
                    <div className="sec-tit">
                      <h2>TODAY&apos;S TASKS</h2>
                      <p>지금 확인할 공지와 진행 중인 평가입니다.</p>
                    </div>
                <div className="home-grid">
                  <div className="panel">
                    <div className="panel-head">
                      <h2>공지사항</h2>
                      <span className="icon-btn" style={{cursor:'pointer'}} onClick={() => { setOpenAnnouncementId(null); setView('announcements'); }}>더보기 →</span>
                    </div>
                    {announcements.length === 0 && <div className="empty">등록된 공지사항이 없어요.</div>}
                    {announcements.map(a => (
                      <div className="item" key={a.id} style={{cursor:'pointer'}} onClick={() => { setOpenAnnouncementId(a.id); setView('announcements'); }}>
                        <div className="item-body">
                          <div className="item-name">{a.pinned && <span className="pin-chip">공지</span>}{a.title}</div>
                          <div className="item-meta">{new Date(a.created_at).toLocaleDateString('ko-KR')}</div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="panel">
                    <div className="panel-head">
                      <h2>진행중인 평가</h2>
                      <span className="icon-btn" style={{cursor:'pointer'}} onClick={() => setView('inprogress')}>더보기 →</span>
                    </div>
                    {inProgressEvals.length === 0 && <div className="empty">진행 중인 평가가 없어요.</div>}
                    {inProgressEvals.slice(0, 5).map(ev => (
                      <div className="item" key={ev.id} style={{cursor:'pointer'}} onClick={() => openEvaluation(ev)}>
                        <div className="item-body">
                          <div className="item-name">{ev.eval_templates?.title}</div>
                          <div style={{fontSize:13.5, fontWeight:700, color:'var(--ink)', marginTop:4}}>
                            <span className="period-txt">평가기간 {ev.period_start} ~ <b>{ev.period_end}</b></span>
                          </div>
                          <div className="item-meta" style={{marginTop:4}}>
                            <span className={"badge " + (ev.status === 'submitted' ? 'ok' : 'warn')}>{statusLabel[ev.status]}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                  </div>
                </section>

                <section className="section dark">
                  <NetArt />
                  <div className="wrap">
                    <div className="sec-tit light">
                      <h2>SAFETY SERVICES</h2>
                      <p>필요한 업무를 골라 바로 이동하세요.</p>
                    </div>
                    <div className="svc-grid" style={{ '--n': homeCards.length }}>
                      {homeCards.map(c => (
                        <a key={c.key} href="#" className="svc" onClick={click(c.fn)}>
                          <span className="svc-ico">{LINE_ICONS[c.icon]}</span>
                          <h3>{c.title}</h3>
                          <p>{c.desc}</p>
                          <span className="svc-go" aria-hidden="true">→</span>
                        </a>
                      ))}
                    </div>
                    <p className="safety-note">위험하다고 느끼면 먼저 멈추고, 현장 관리감독자에게 바로 알려주세요.</p>
                  </div>
                </section>
              </>
            ) : view === 'announcements' ? (
              <>
                <PageHead crumbs={['공지사항', '공지사항']} title="공지사항" lead="회사 공지사항을 확인하세요." />
                <AnnouncementsPanel isAdmin={false} openAnnouncementId={openAnnouncementId} />
              </>
            ) : view === 'faq' ? (
              <>
                <PageHead crumbs={['자주 묻는 질문', '자주 묻는 질문']} title="자주 묻는 질문" lead="이용하면서 자주 묻는 질문을 확인하세요." />
                <FaqPanel />
              </>
            ) : view === 'lawsearch' ? (
              <>
                <PageHead crumbs={['자료실', '법령검색']} title="법령검색" lead="산업안전보건법 등 관련 법령 조문을 확인하세요." tabs={libTabs} />
                <LawSearchPanel />
              </>
            ) : view === 'templates' ? (
              <>
                <PageHead crumbs={['자료실', '양식함']} title="양식함" lead="회사에서 올려둔 참고 양식을 다운로드하세요." tabs={libTabs} />
                <TemplatesLibrary note="⚠ 이 양식은 참고용 예시예요. 실제 제출 전에는 반드시 협력업체 상황에 맞게 내용을 수정해서 사용해주세요." />
              </>
            ) : (
              <>
                <PageHead
                  crumbs={['평가', view === 'inprogress' ? '평가진행' : '평가결과']}
                  title={view === 'inprogress' ? '평가진행' : '평가결과'}
                  lead={view === 'inprogress' ? '배정된 평가에 증빙자료를 제출하세요.' : '검토가 완료된 평가 결과를 확인하세요.'}
                  tabs={evalTabs}
                />

                <div className="ws-title">
                  <div>
                    <div className="ws-eyebrow">{view === 'inprogress' ? '평가진행' : '평가결과'}</div>
                    <h2>{view === 'inprogress' ? '진행 중인 평가' : '완료된 평가'} <span className="ws-count">{listToShow.length}건</span></h2>
                  </div>
                </div>

                <div className="task-list">
                  {listToShow.length === 0 && (
                    <div className="empty-card">
                      {view === 'inprogress' ? '진행 중인 평가가 없어요.' : '아직 완료된 평가가 없어요.'}
                    </div>
                  )}
                  {listToShow.map(ev => {
                    const dLeft = ev.period_end ? Math.ceil((new Date(ev.period_end + 'T23:59:59') - new Date()) / 86400000) : null;
                    return (
                    <div className="task" key={ev.id}>
                      <div className="item task-row" style={{cursor:'pointer'}} onClick={() => openEvaluation(ev)}>
                        <span className="avatar co tpl-ico" aria-hidden="true"><ActionIcon name="doc" /></span>
                        <div className="item-body">
                          <div className="item-name">{ev.eval_templates?.title}</div>
                          <div className="item-meta">평가기간 {ev.period_start} ~ {ev.period_end}</div>
                        </div>
                        {ev.status === 'pending' && dLeft !== null && (
                          <span className={"dday" + (dLeft <= 7 ? " soon" : "")}>{dLeft >= 0 ? `마감 D-${dLeft}` : '마감 지남'}</span>
                        )}
                        <span className={"status-pill st-" + ev.status}>{statusLabel[ev.status]}</span>
                        <div className="item-actions ev-actions">
                          <span className="add-btn file-dl">{ev.status === 'pending' ? '작성하기' : '열기'}</span>
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </main>
      </div>
      <SiteFooter />
    </div>
  );
}

function EvalRow({ row, no, readOnly, uploading, onUpload, onRemove, onSaveComment, getSignedUrl }) {
  const [urls, setUrls] = useState({});
  const [comment, setComment] = useState(row.response?.vendor_comment || '');
  const [savedComment, setSavedComment] = useState(row.response?.vendor_comment || '');
  const files = row.files || [];

  useEffect(() => {
    files.forEach(f => {
      if (!urls[f.file_url]) {
        getSignedUrl(f.file_url).then(u => setUrls(prev => ({ ...prev, [f.file_url]: u })));
      }
    });
  }, [files.map(f => f.id).join(',')]);

  const reviewed = row.response?.review_score !== undefined && row.response?.review_score !== null;
  const commentChanged = comment !== savedComment;

  return (
    <div className={"crit-card" + (files.length ? " has-file" : "")}>
      <div className="cc-head">
        {no ? <span className="crit-no">{String(no).padStart(2, '0')}</span> : null}
        <div className="item-body">
          <div className="item-name">{row.criterion.content}</div>
          {row.criterion.criteria_text && <div className="crit-text">{row.criterion.criteria_text}</div>}
        </div>
        <span className={"score-pill" + (row.criterion.is_bonus ? " bonus" : "")}>{row.criterion.is_bonus ? '가점 ' : '배점 '}{row.criterion.max_score}<small>점</small></span>
      </div>

      <div className="cc-grid">
        <div className="cc-box">
          <div className="cc-lbl">증빙자료</div>
          {files.length > 0 ? (
            <div className="cc-files">
              {files.map(f => (
                <div key={f.id} className="file-line">
                  <span className="file-chip"><ClipIcon /> {nfc(f.file_name)}</span>
                  <span className="file-line-act">
                    {urls[f.file_url] && <a href={fileUrl('vendor-evidence', f.file_url, f.file_name)} target="_blank" rel="noopener noreferrer" className="drawer-link">보기 ↗</a>}
                    {!readOnly && (
                      <button className="icon-btn" title="삭제" data-tone="danger" onClick={() => onRemove(f)}><ActionIcon name="del" size={16} /></button>
                    )}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="cc-empty">아직 올린 증빙자료가 없어요.</div>
          )}
          {!readOnly && (
            <label className="add-btn file-dl" style={{cursor:'pointer', marginTop:10}}>
              {uploading ? '업로드 중...' : '+ 증빙자료 첨부'}
              <input type="file" accept="application/pdf,image/*" style={{display:'none'}}
                onChange={e => { if (e.target.files[0]) { onUpload(e.target.files[0]); e.target.value = ''; } }} />
            </label>
          )}
        </div>

        <div className="cc-box">
          <div className="cc-lbl">부연설명 <small>(선택)</small></div>
          {readOnly ? (
            savedComment ? <div className="cc-comment">{savedComment}</div> : <div className="cc-empty">작성된 설명이 없어요.</div>
          ) : (
            <>
              <textarea
                className="cc-textarea"
                value={comment}
                onChange={e => setComment(e.target.value)}
                onBlur={() => { if (comment !== savedComment) { onSaveComment(comment); setSavedComment(comment); } }}
                placeholder="예: 최근 3년간 재해 미발생으로 우수 기준 충족합니다."
                rows={3}
              />
              {commentChanged ? (
                <div className="cc-save warn">다른 곳을 클릭하면 자동 저장돼요</div>
              ) : (
                savedComment && <div className="cc-save ok">✓ 저장됨</div>
              )}
            </>
          )}
        </div>
      </div>

      {reviewed && (
        <div className="cc-review">
          <span className="cc-review-score">{row.response.review_score}<small> / {row.criterion.max_score}점</small></span>
          <div>
            <div className="cc-lbl">검토 결과</div>
            {row.response.review_comment ? <div className="cc-comment">{row.response.review_comment}</div> : <div className="cc-empty">검토 의견 없음</div>}
          </div>
        </div>
      )}
    </div>
  );
}
