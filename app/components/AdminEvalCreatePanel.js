'use client';

import { useState, useEffect, useCallback } from 'react';
import ActionIcon from './ActionIcons';
import { createClient } from '../../lib/supabase/client';

export default function AdminEvalCreatePanel() {
  const supabase = createClient();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [templates, setTemplates] = useState([]);
  const [vendors, setVendors] = useState([]);

  const [newTitle, setNewTitle] = useState('');
  const [newLegalBasis, setNewLegalBasis] = useState('');
  const [newNotes, setNewNotes] = useState('');

  const [criterionDraft, setCriterionDraft] = useState({});
  const [expandedTemplateId, setExpandedTemplateId] = useState(null);
  const [editingTemplateId, setEditingTemplateId] = useState(null);
  const [editTemplateDraft, setEditTemplateDraft] = useState({ title: '', legal_basis: '', notes: '' });
  const [editingCriterionId, setEditingCriterionId] = useState(null);
  const [editCriterionDraft, setEditCriterionDraft] = useState({ content: '', criteria_text: '', max_score: 10, is_bonus: false });

  const [assignTemplateId, setAssignTemplateId] = useState('');
  const [assignVendorId, setAssignVendorId] = useState('');
  const [assignStart, setAssignStart] = useState('');
  const [assignEnd, setAssignEnd] = useState('');
  const [assignMsg, setAssignMsg] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }

    const { data: tpls } = await supabase
      .from('eval_templates')
      .select('*, eval_criteria(*)')
      .order('created_at', { ascending: false });
    setTemplates((tpls || []).map(t => ({
      ...t,
      eval_criteria: (t.eval_criteria || []).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
    })));

    const { data: vs } = await supabase
      .from('profiles')
      .select('id, email, company_name')
      .eq('role', 'vendor')
      .eq('approved', true);
    setVendors(vs || []);

    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  const createTemplate = async () => {
    if (!newTitle.trim()) return;
    const { data: { user } } = await supabase.auth.getUser();
    const { data, error: err } = await supabase
      .from('eval_templates')
      .insert({ admin_id: user.id, title: newTitle.trim(), legal_basis: newLegalBasis, notes: newNotes })
      .select('*, eval_criteria(*)');
    if (err) { setError(err.message); return; }
    setTemplates(prev => [{ ...data[0], eval_criteria: [] }, ...prev]);
    setExpandedTemplateId(data[0].id);
    setNewTitle(''); setNewLegalBasis(''); setNewNotes('');
  };

  const deleteTemplate = async (id) => {
    if (!confirm('이 평가 템플릿을 삭제할까요? 배정된 평가가 있으면 함께 영향을 받을 수 있어요.')) return;
    await supabase.from('eval_templates').delete().eq('id', id);
    setTemplates(prev => prev.filter(t => t.id !== id));
  };

  const startEditTemplate = (t) => {
    setEditingTemplateId(t.id);
    setEditTemplateDraft({ title: t.title, legal_basis: t.legal_basis || '', notes: t.notes || '' });
  };

  const cancelEditTemplate = () => setEditingTemplateId(null);

  const saveEditTemplate = async (id) => {
    if (!editTemplateDraft.title.trim()) return;
    const { data, error: err } = await supabase
      .from('eval_templates')
      .update({
        title: editTemplateDraft.title.trim(),
        legal_basis: editTemplateDraft.legal_basis,
        notes: editTemplateDraft.notes,
      })
      .eq('id', id)
      .select();
    if (err) { setError(err.message); return; }
    setTemplates(prev => prev.map(t => t.id === id ? { ...t, ...data[0] } : t));
    setEditingTemplateId(null);
  };

  const addCriterion = async (templateId) => {
    const draft = criterionDraft[templateId];
    if (!draft?.content?.trim()) return;
    const template = templates.find(t => t.id === templateId);
    const nextOrder = (template?.eval_criteria?.length || 0);
    const { data, error: err } = await supabase
      .from('eval_criteria')
      .insert({
        template_id: templateId,
        sort_order: nextOrder,
        content: draft.content.trim(),
        criteria_text: draft.criteria_text || '',
        max_score: Number(draft.max_score) || 10,
        is_bonus: !!draft.is_bonus,
      })
      .select();
    if (err) { setError(err.message); return; }
    setTemplates(prev => prev.map(t => t.id === templateId ? { ...t, eval_criteria: [...t.eval_criteria, data[0]] } : t));
    setCriterionDraft(prev => ({ ...prev, [templateId]: { content: '', criteria_text: '', max_score: 10, is_bonus: false } }));
  };

  const removeCriterion = async (templateId, criterionId, content) => {
    if (!confirm(`"${content}" 항목을 삭제할까요? 되돌릴 수 없어요.`)) return;
    await supabase.from('eval_criteria').delete().eq('id', criterionId);
    setTemplates(prev => prev.map(t => t.id === templateId ? { ...t, eval_criteria: t.eval_criteria.filter(c => c.id !== criterionId) } : t));
  };

  const startEditCriterion = (c) => {
    setEditingCriterionId(c.id);
    setEditCriterionDraft({ content: c.content, criteria_text: c.criteria_text || '', max_score: c.max_score, is_bonus: !!c.is_bonus });
  };

  const cancelEditCriterion = () => setEditingCriterionId(null);

  const saveEditCriterion = async (templateId, criterionId) => {
    if (!editCriterionDraft.content.trim()) return;
    const { data, error: err } = await supabase
      .from('eval_criteria')
      .update({
        content: editCriterionDraft.content.trim(),
        criteria_text: editCriterionDraft.criteria_text,
        max_score: Number(editCriterionDraft.max_score) || 10,
        is_bonus: !!editCriterionDraft.is_bonus,
      })
      .eq('id', criterionId)
      .select();
    if (err) { setError(err.message); return; }
    setTemplates(prev => prev.map(t => t.id === templateId
      ? { ...t, eval_criteria: t.eval_criteria.map(c => c.id === criterionId ? data[0] : c) }
      : t));
    setEditingCriterionId(null);
  };

  const createEvaluation = async () => {
    if (!assignTemplateId || !assignVendorId) { setError('평가 템플릿과 협력업체를 선택해주세요.'); return; }
    const { data: { user } } = await supabase.auth.getUser();

    // 배정 시점의 항목들을 그대로 고정(스냅샷)해서 저장 — 나중에 템플릿을 수정해도 이 평가는 안 바뀌어요
    const template = templates.find(t => t.id === assignTemplateId);
    const snapshot = (template?.eval_criteria || []).map(c => ({
      id: c.id, content: c.content, criteria_text: c.criteria_text, max_score: c.max_score, sort_order: c.sort_order, is_bonus: !!c.is_bonus,
    }));

    if (assignVendorId !== '__all__') {
      const vendorLabel = vendors.find(v => v.id === assignVendorId);
      if (!confirm(`"${vendorLabel?.company_name || vendorLabel?.email}"에 "${template?.title}" 평가를 배정할까요?`)) return;
    }

    if (assignVendorId === '__all__') {
      if (vendors.length === 0) { setError('배정할 협력업체가 없어요.'); return; }
      if (!confirm(`협력업체 전체(${vendors.length}곳)에 이 평가를 배정할까요?`)) return;
      const rows = vendors.map(v => ({
        template_id: assignTemplateId,
        admin_id: user.id,
        vendor_id: v.id,
        period_start: assignStart || null,
        period_end: assignEnd || null,
        criteria_snapshot: snapshot,
      }));
      const { data: created, error: err } = await supabase.from('evaluations').insert(rows).select('id');
      if (err) { setError(err.message); return; }
      (created || []).forEach(row => {
        fetch('/api/notify/evaluation-assigned', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ evaluationId: row.id }),
        }).catch(() => {});
      });
      setAssignTemplateId(''); setAssignVendorId(''); setAssignStart(''); setAssignEnd('');
      setAssignMsg(`협력업체 ${vendors.length}곳 전체에 평가가 배정되었어요. "평가검토" 메뉴에서 확인할 수 있어요.`);
      setTimeout(() => setAssignMsg(null), 5000);
      return;
    }

    const { data, error: err } = await supabase
      .from('evaluations')
      .insert({
        template_id: assignTemplateId,
        admin_id: user.id,
        vendor_id: assignVendorId,
        period_start: assignStart || null,
        period_end: assignEnd || null,
        criteria_snapshot: snapshot,
      })
      .select('*, eval_templates(title), profiles!evaluations_vendor_id_fkey(email, company_name)');
    if (err) { setError(err.message); return; }
    fetch('/api/notify/evaluation-assigned', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ evaluationId: data[0].id }),
    }).catch(() => {});
    setAssignTemplateId(''); setAssignVendorId(''); setAssignStart(''); setAssignEnd('');
    setAssignMsg(`"${data[0].profiles?.company_name || data[0].profiles?.email}"에 평가가 배정되었어요. "평가검토" 메뉴에서 확인할 수 있어요.`);
    setTimeout(() => setAssignMsg(null), 5000);
  };

  if (loading) return <div className="loading-box" role="status" aria-live="polite"><span className="loader" aria-hidden="true"></span><b>ë¶ë¬ì¤ë ì¤</b><small>ì ìë§ ê¸°ë¤ë ¤ ì£¼ì¸ì</small><span className="sk-list" aria-hidden="true"><i></i><i></i><i></i></span></div>;

  return (
    <>
      {error && <div className="disclaimer">{error}</div>}

      {/* 진행 단계 + 요약 */}
      <div className="steps">
        <div className="step"><span className="step-no">1</span><div><b>템플릿 만들기</b><p>평가명·근거·유의사항</p></div><span className="step-val">{templates.length}<small>개</small></span></div>
        <div className="step"><span className="step-no">2</span><div><b>평가 항목 채우기</b><p>내용·기준·배점</p></div><span className="step-val">{templates.reduce((n, t) => n + t.eval_criteria.length, 0)}<small>항목</small></span></div>
        <div className="step"><span className="step-no">3</span><div><b>협력업체 배정</b><p>기간을 정해 보내기</p></div><span className="step-val">{vendors.length}<small>곳</small></span></div>
      </div>

      <div className="ws ws-right">
        {/* 왼쪽: 템플릿 목록 */}
        <section className="ws-main">
          <div className="ws-title">
            <div>
              <div className="ws-eyebrow">평가 템플릿</div>
              <h2>템플릿 목록 <span className="ws-count">{templates.length}개</span></h2>
            </div>
          </div>

          {templates.length === 0 && <div className="empty-card">아직 만든 템플릿이 없어요.<br/>오른쪽 ‘새 템플릿 만들기’에서 시작하세요.</div>}

          <div className="task-list">
        {templates.map(t => {
          const isOpen = expandedTemplateId === t.id;
          const isEditingTemplate = editingTemplateId === t.id;
          const baseScore = t.eval_criteria.filter(c => !c.is_bonus).reduce((n, c) => n + (Number(c.max_score) || 0), 0);
          return (
          <div key={t.id} className={"task tpl-card" + (isOpen ? " is-open" : "")}>
            {isEditingTemplate ? (
              <div className="tpl-edit">
                <label className="fld"><span>평가명</span>
                  <input
                    placeholder="평가명"
                    value={editTemplateDraft.title}
                    onChange={e => setEditTemplateDraft(prev => ({ ...prev, title: e.target.value }))}
                  />
                </label>
                <label className="fld"><span>평가근거</span>
                  <input
                    placeholder="평가근거"
                    value={editTemplateDraft.legal_basis}
                    onChange={e => setEditTemplateDraft(prev => ({ ...prev, legal_basis: e.target.value }))}
                  />
                </label>
                <label className="fld"><span>제출 유의사항</span>
                  <input
                    placeholder="평가제출 유의사항"
                    value={editTemplateDraft.notes}
                    onChange={e => setEditTemplateDraft(prev => ({ ...prev, notes: e.target.value }))}
                  />
                </label>
                <div className="drawer-btns">
                  <button className="add-btn" onClick={() => saveEditTemplate(t.id)}>저장</button>
                  <button className="icon-btn text-btn" onClick={cancelEditTemplate}>취소</button>
                </div>
              </div>
            ) : (
            <div className="tpl-head" onClick={() => setExpandedTemplateId(isOpen ? null : t.id)}>
              <span className="avatar co tpl-ico" aria-hidden="true"><ActionIcon name="doc" /></span>
              <div className="item-body">
                <div className="item-name">{t.title}</div>
                <div className="tpl-meta">
                  <span className="file-chip">{t.eval_criteria.length}개 항목</span>
                  <span className="file-chip">기본 {baseScore}점</span>
                  {t.legal_basis && <span className="tpl-basis">근거: {t.legal_basis}</span>}
                </div>
              </div>
              <div className="item-actions ev-actions">
                <button className="icon-btn" title="수정" onClick={e => { e.stopPropagation(); startEditTemplate(t); }}><ActionIcon name="edit" /></button>
                <button className="icon-btn" title="템플릿 삭제" data-tone="danger" onClick={e => { e.stopPropagation(); deleteTemplate(t.id); }}><ActionIcon name="del" /></button>
                <span className={"chev" + (isOpen ? " up" : "")}><ActionIcon name="down" /></span>
              </div>
            </div>
            )}

            {isOpen && (
              <div className="tpl-body">
                {t.eval_criteria.length === 0 && <div className="crit-empty">아직 평가 항목이 없어요. 아래에서 첫 항목을 추가하세요.</div>}
                {t.eval_criteria.map((c, ci) => {
                  const isEditingCriterion = editingCriterionId === c.id;
                  return (
                  <div className={"crit" + (isEditingCriterion ? " editing" : "")} key={c.id}>
                    {isEditingCriterion ? (
                      <div className="crit-form">
                        <label className="fld"><span>평가내용</span>
                          <input
                            placeholder="평가내용"
                            value={editCriterionDraft.content}
                            onChange={e => setEditCriterionDraft(prev => ({ ...prev, content: e.target.value }))}
                          />
                        </label>
                        <label className="fld"><span>평가기준 설명</span>
                          <textarea
                            placeholder="평가기준 설명"
                            value={editCriterionDraft.criteria_text}
                            onChange={e => setEditCriterionDraft(prev => ({ ...prev, criteria_text: e.target.value }))}
                            rows={3}
                          />
                        </label>
                        <div className="crit-form-foot">
                          <label className="fld fld-score"><span>배점</span>
                            <input
                              type="number" placeholder="배점"
                              value={editCriterionDraft.max_score}
                              onChange={e => setEditCriterionDraft(prev => ({ ...prev, max_score: e.target.value }))}
                            />
                          </label>
                          <label className="chk">
                            <input
                              type="checkbox"
                              checked={!!editCriterionDraft.is_bonus}
                              onChange={e => setEditCriterionDraft(prev => ({ ...prev, is_bonus: e.target.checked }))}
                            />
                            가점 항목
                          </label>
                          <div className="drawer-btns">
                            <button className="add-btn" onClick={() => saveEditCriterion(t.id, c.id)}>저장</button>
                            <button className="icon-btn text-btn" onClick={cancelEditCriterion}>취소</button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        <span className="crit-no">{String(ci + 1).padStart(2, '0')}</span>
                        <div className="item-body">
                          <div className="item-name">{c.content}</div>
                          {c.criteria_text && <div className="crit-text">{c.criteria_text}</div>}
                        </div>
                        <span className={"score-pill" + (c.is_bonus ? " bonus" : "")}>{c.is_bonus ? '가점 ' : ''}{c.max_score}<small>점</small></span>
                        <div className="item-actions">
                          <button className="icon-btn" title="수정" onClick={() => startEditCriterion(c)}><ActionIcon name="edit" size={16} /></button>
                          <button className="icon-btn" onClick={() => removeCriterion(t.id, c.id, c.content)} title="삭제" data-tone="danger"><ActionIcon name="del" size={16} /></button>
                        </div>
                      </>
                    )}
                  </div>
                  );
                })}

                <div className="crit-add">
                  <div className="crit-add-tit">+ 평가 항목 추가</div>
                  <label className="fld"><span>평가내용</span>
                    <input
                      placeholder="예: 안전보건관리체계 구축 여부"
                      value={criterionDraft[t.id]?.content || ''}
                      onChange={e => setCriterionDraft(prev => ({ ...prev, [t.id]: { ...prev[t.id], content: e.target.value } }))}
                    />
                  </label>
                  <label className="fld"><span>평가기준 설명</span>
                    <textarea
                      placeholder="줄바꿈 가능: 우수/보통/미흡 기준을 줄마다 나눠서 써보세요"
                      value={criterionDraft[t.id]?.criteria_text || ''}
                      onChange={e => setCriterionDraft(prev => ({ ...prev, [t.id]: { ...prev[t.id], criteria_text: e.target.value } }))}
                      rows={3}
                    />
                  </label>
                  <div className="crit-form-foot">
                    <label className="fld fld-score"><span>배점</span>
                      <input
                        type="number" placeholder="0"
                        value={criterionDraft[t.id]?.max_score ?? ''}
                        onChange={e => setCriterionDraft(prev => ({ ...prev, [t.id]: { ...prev[t.id], max_score: e.target.value } }))}
                      />
                    </label>
                    <label className="chk">
                      <input
                        type="checkbox"
                        checked={!!criterionDraft[t.id]?.is_bonus}
                        onChange={e => setCriterionDraft(prev => ({ ...prev, [t.id]: { ...prev[t.id], is_bonus: e.target.checked } }))}
                      />
                      가점 항목
                    </label>
                    <button className="add-btn add-red" onClick={() => addCriterion(t.id)}>항목 추가</button>
                  </div>
                </div>
              </div>
            )}
          </div>
          );
        })}
          </div>
        </section>

        {/* 오른쪽: 만들기 · 배정 */}
        <aside className="ws-side side-forms">
          <div className="form-card">
            <div className="form-tit"><span className="step-no sm">1</span>새 템플릿 만들기</div>
            <label className="fld"><span>평가명</span>
              <input placeholder="예: 2026년 협력업체 안전보건수준평가" value={newTitle} onChange={e => setNewTitle(e.target.value)} />
            </label>
            <label className="fld"><span>평가근거</span>
              <input placeholder="예: 산업안전보건법 제61조" value={newLegalBasis} onChange={e => setNewLegalBasis(e.target.value)} />
            </label>
            <label className="fld"><span>제출 유의사항</span>
              <input placeholder="협력업체에 안내할 내용" value={newNotes} onChange={e => setNewNotes(e.target.value)} />
            </label>
            <button className="add-btn btn-block" onClick={createTemplate}>+ 템플릿 만들기</button>
          </div>

          <div className="form-card">
            <div className="form-tit"><span className="step-no sm">3</span>협력업체에 평가 배정</div>
            <label className="fld"><span>평가 템플릿</span>
              <select value={assignTemplateId} onChange={e => setAssignTemplateId(e.target.value)}>
                <option value="">평가 템플릿 선택</option>
                {templates.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
            </label>
            <label className="fld"><span>협력업체</span>
              <select value={assignVendorId} onChange={e => setAssignVendorId(e.target.value)}>
                <option value="">협력업체 선택</option>
                {vendors.length > 0 && <option value="__all__">전체 협력업체 ({vendors.length}곳)</option>}
                {vendors.map(v => <option key={v.id} value={v.id}>{v.company_name || v.email}</option>)}
              </select>
            </label>
            <div className="fld-2">
              <label className="fld"><span>시작일</span>
                <input type="date" value={assignStart} onChange={e => setAssignStart(e.target.value)} />
              </label>
              <label className="fld"><span>마감일</span>
                <input type="date" value={assignEnd} onChange={e => setAssignEnd(e.target.value)} />
              </label>
            </div>
            <button className="add-btn add-red btn-block" onClick={createEvaluation}>평가 배정하기</button>
            {assignMsg && <div className="auth-msg success" style={{marginTop:12}}>{assignMsg}</div>}
            {vendors.length === 0 && <div className="form-note">아직 승인된 협력업체 계정이 없어요. "회원 관리"에서 회원가입을 "협력업체"로 승인해주세요.</div>}
          </div>
        </aside>
      </div>
    </>
  );
}
