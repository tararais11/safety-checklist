'use client';

import { useState, useEffect, useCallback } from 'react';
import { createClient } from '../../lib/supabase/client';
import ClipIcon from './ClipIcon';
import { nfc } from '../../lib/fileName';

export default function AnnouncementsPanel({ isAdmin, openAnnouncementId }) {
  const supabase = createClient();

  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('list'); // 'list' | 'write' | 'detail'
  const [selected, setSelected] = useState(null);

  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newPinned, setNewPinned] = useState(false);
  const [newFile, setNewFile] = useState(null); // 새로 선택한 파일 (업로드 전)
  const [existingFile, setExistingFile] = useState(null); // 수정 중 기존 첨부파일 {file_url, file_name}
  const [removeExistingFile, setRemoveExistingFile] = useState(false);
  const [posting, setPosting] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const [signedUrl, setSignedUrl] = useState(null);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 5;

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('announcements')
      .select('*')
      .order('pinned', { ascending: false })
      .order('created_at', { ascending: false });
    setAnnouncements(data || []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (openAnnouncementId && announcements.length > 0) {
      const target = announcements.find(a => a.id === openAnnouncementId);
      if (target) {
        setSelected(target);
        setMode('detail');
      }
    }
  }, [openAnnouncementId, announcements]);

  useEffect(() => {
    if (mode === 'detail' && selected?.file_url) {
      supabase.storage.from('announcement-files').createSignedUrl(selected.file_url, 3600)
        .then(({ data }) => setSignedUrl(data?.signedUrl || null));
    } else {
      setSignedUrl(null);
    }
  }, [mode, selected, supabase]);

  const downloadFile = async () => {
    if (!signedUrl || !selected) return;
    try {
      const resp = await fetch(signedUrl);
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = nfc(selected.file_name);
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch (e) {
      alert('다운로드 중 오류가 발생했어요: ' + e.message);
    }
  };

  const saveAnnouncement = async () => {
    if (!newTitle.trim()) return;
    const confirmMsg = editingId ? '수정하시겠습니까?' : '등록하시겠습니까?';
    if (!confirm(confirmMsg)) return;
    setPosting(true);

    const { data: { user } } = await supabase.auth.getUser();

    // 파일 처리: 새 파일이 있으면 업로드, 기존 파일 제거 요청이면 지움
    let file_url = editingId ? (removeExistingFile ? null : existingFile?.file_url || null) : null;
    let file_name = editingId ? (removeExistingFile ? null : existingFile?.file_name || null) : null;

    if (newFile) {
      const extMatch = newFile.name.match(/\.([a-zA-Z0-9]+)$/);
      const ext = extMatch ? extMatch[1] : 'dat';
      const path = `${user.id}/${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from('announcement-files').upload(path, newFile);
      if (upErr) { setPosting(false); alert('파일 업로드 실패: ' + upErr.message); return; }
      // 기존 파일이 있었고 새 파일로 교체하는 거면 예전 파일 삭제
      if (editingId && existingFile?.file_url) {
        await supabase.storage.from('announcement-files').remove([existingFile.file_url]);
      }
      file_url = path;
      file_name = nfc(newFile.name);
    } else if (editingId && removeExistingFile && existingFile?.file_url) {
      await supabase.storage.from('announcement-files').remove([existingFile.file_url]);
    }

    if (editingId) {
      const { data, error } = await supabase
        .from('announcements')
        .update({ title: newTitle.trim(), content: newContent.trim(), file_url, file_name, pinned: newPinned })
        .eq('id', editingId)
        .select();
      setPosting(false);
      if (error) { alert('수정 실패: ' + error.message); return; }
      setAnnouncements(prev => {
        const updated = prev.map(a => a.id === editingId ? data[0] : a);
        return [...updated].sort((x, y) => {
          if (x.pinned !== y.pinned) return x.pinned ? -1 : 1;
          return new Date(y.created_at) - new Date(x.created_at);
        });
      });
      setSelected(data[0]);
      resetForm();
      setMode('detail');
    } else {
      const { data, error } = await supabase
        .from('announcements')
        .insert({ admin_id: user.id, title: newTitle.trim(), content: newContent.trim(), file_url, file_name, pinned: newPinned })
        .select();
      setPosting(false);
      if (error) { alert('등록 실패: ' + error.message); return; }
      setAnnouncements(prev => {
        const updated = [data[0], ...prev];
        return updated.sort((x, y) => {
          if (x.pinned !== y.pinned) return x.pinned ? -1 : 1;
          return new Date(y.created_at) - new Date(x.created_at);
        });
      });
      resetForm();
      setPage(1);
      setMode('list');
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setNewTitle(''); setNewContent(''); setNewPinned(false);
    setNewFile(null); setExistingFile(null); setRemoveExistingFile(false);
  };

  const startEdit = (a) => {
    setEditingId(a.id);
    setNewTitle(a.title);
    setNewContent(a.content || '');
    setNewPinned(!!a.pinned);
    setExistingFile(a.file_url ? { file_url: a.file_url, file_name: a.file_name } : null);
    setNewFile(null);
    setRemoveExistingFile(false);
    setMode('write');
  };

  const cancelWrite = () => {
    const goBackTo = selected ? 'detail' : 'list';
    resetForm();
    setMode(goBackTo);
  };

  const togglePin = async (a) => {
    const nextPinned = !a.pinned;
    const { data, error } = await supabase
      .from('announcements')
      .update({ pinned: nextPinned })
      .eq('id', a.id)
      .select();
    if (error) { alert('고정 설정 실패: ' + error.message); return; }
    setAnnouncements(prev => {
      const updated = prev.map(x => x.id === a.id ? data[0] : x);
      return [...updated].sort((x, y) => {
        if (x.pinned !== y.pinned) return x.pinned ? -1 : 1;
        return new Date(y.created_at) - new Date(x.created_at);
      });
    });
    setSelected(data[0]);
  };

  const deleteAnnouncement = async (id) => {
    if (!confirm('이 공지사항을 삭제할까요?')) return;
    const target = announcements.find(a => a.id === id);
    if (target?.file_url) {
      await supabase.storage.from('announcement-files').remove([target.file_url]);
    }
    await supabase.from('announcements').delete().eq('id', id);
    setAnnouncements(prev => prev.filter(a => a.id !== id));
    setMode('list');
    setSelected(null);
  };

  if (loading) return <div className="loading-box" role="status" aria-live="polite"><span className="loader" aria-hidden="true"></span><b>불러오는 중</b><small>잠시만 기다려 주세요</small><span className="sk-list" aria-hidden="true"><i></i><i></i><i></i></span></div>;

  // 글쓰기 / 수정 화면
  if (mode === 'write') {
    return (
      <div className="doc-wrap">
        <div className="ws-title">
          <div>
            <div className="ws-eyebrow">공지사항</div>
            <h2>{editingId ? '공지사항 수정' : '새 공지 작성'}</h2>
          </div>
        </div>
        <div className="form-card doc-form">
          <label className="fld"><span>제목</span>
            <input
              placeholder="제목을 입력하세요"
              value={newTitle}
              onChange={e => setNewTitle(e.target.value)}
            />
          </label>
          <label className="fld"><span>내용</span>
            <textarea
              placeholder="내용을 입력하세요"
              value={newContent}
              onChange={e => setNewContent(e.target.value)}
              rows={12}
            />
          </label>

          <div className="doc-opts">
            <label className="switch-row">
              <input
                type="checkbox"
                checked={newPinned}
                onChange={e => setNewPinned(e.target.checked)}
              />
              <span className="switch" aria-hidden="true"></span>
              <span><b>상단 고정</b><small>목록 맨 위에 ‘공지’로 표시돼요</small></span>
            </label>

            <div className="attach-box">
              <div className="attach-tit">첨부파일 <small>(선택)</small></div>
              {existingFile && !removeExistingFile && !newFile && (
                <div className="attach-line">
                  <span className="file-chip"><ClipIcon /> {nfc(existingFile.file_name)}</span>
                  <button className="icon-btn text-btn" data-tone="danger" onClick={() => setRemoveExistingFile(true)}>제거</button>
                </div>
              )}
              {removeExistingFile && (
                <div className="attach-note">기존 파일이 제거될 예정이에요.</div>
              )}
              {newFile && (
                <div className="attach-line"><span className="file-chip"><ClipIcon /> {nfc(newFile.name)}</span><span className="attach-new">새 파일</span></div>
              )}
              <label className="add-btn file-dl" style={{cursor:'pointer'}}>
                {existingFile || newFile ? '파일 교체' : '+ 파일 첨부'}
                <input
                  type="file"
                  style={{display:'none'}}
                  onChange={e => { if (e.target.files[0]) { setNewFile(e.target.files[0]); setRemoveExistingFile(false); } }}
                />
              </label>
            </div>
          </div>

          <div className="doc-actions">
            <button className="add-btn btn-ghost-dark" onClick={cancelWrite}>취소</button>
            <button className="add-btn add-red" onClick={saveAnnouncement} disabled={posting}>
              {posting ? '저장 중...' : (editingId ? '수정 완료' : '등록하기')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 상세보기 화면
  if (mode === 'detail' && selected) {
    return (
      <div className="doc-wrap">
        <button className="back-link" onClick={() => { setMode('list'); setSelected(null); }}>
          ← 목록으로
        </button>

        <article className="form-card doc-view">
          <header className="doc-head">
            {selected.pinned && <span className="pin-chip">공지</span>}
            <h1>{selected.title}</h1>
            <div className="doc-date">{new Date(selected.created_at).toLocaleDateString('ko-KR')} 등록</div>
          </header>
          <div className="doc-body">
            {selected.content || <span style={{color:'var(--muted)'}}>내용이 없어요.</span>}
          </div>

          {selected.file_url && (
            <div className="doc-file">
              <span className="file-type ft-file">FILE</span>
              <span className="doc-file-name">{nfc(selected.file_name)}</span>
              {signedUrl ? (
                <button className="add-btn file-dl" onClick={downloadFile}>다운로드</button>
              ) : (
                <span style={{fontSize:12.5, color:'var(--muted)'}}>링크 불러오는 중...</span>
              )}
            </div>
          )}

          {isAdmin && (
            <div className="doc-actions">
              <button className={"add-btn " + (selected.pinned ? "add-red" : "btn-ghost-dark")} onClick={() => togglePin(selected)}>
                {selected.pinned ? '고정 해제' : '상단 고정'}
              </button>
              <button className="add-btn btn-ghost-dark" onClick={() => startEdit(selected)}>
                수정
              </button>
              <button className="add-btn btn-danger" onClick={() => deleteAnnouncement(selected.id)}>
                삭제
              </button>
            </div>
          )}
        </article>
      </div>
    );
  }

  // 목록 화면 (기본)
  const pinnedItems = announcements.filter(a => a.pinned);
  const regularItems = announcements.filter(a => !a.pinned);
  const totalPages = Math.max(1, Math.ceil(regularItems.length / PAGE_SIZE));
  const pageItems = regularItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <>
      {isAdmin && (
        <div style={{display:'flex', justifyContent:'flex-end', marginBottom:14}}>
          <button className="add-btn" onClick={() => { resetForm(); setMode('write'); }}>+ 글쓰기</button>
        </div>
      )}

      <div className="panel board-panel">
        <div className="board-head" aria-hidden="true">
          <span className="b-no">번호</span><span className="b-title">제목</span><span className="b-date">등록일</span>
        </div>
        {announcements.length === 0 && <div className="empty">등록된 공지사항이 없어요.</div>}

        {pinnedItems.map(a => (
          <div
            className="item board-row pinned"
            key={a.id}
            style={{cursor:'pointer'}}
            onClick={() => { setSelected(a); setMode('detail'); }}
          >
            <div className="b-no"><span className="pin-chip">공지</span></div>
            <div className="item-body b-title">
              <div className="item-name">{a.title} {a.file_url && <span className="b-clip"><ClipIcon size={12} /></span>}</div>
            </div>
            <div className="item-meta b-date">{new Date(a.created_at).toLocaleDateString('ko-KR')}</div>
          </div>
        ))}

        {pageItems.map((a, idx) => (
          <div
            className="item board-row"
            key={a.id}
            style={{cursor:'pointer'}}
            onClick={() => { setSelected(a); setMode('detail'); }}
          >
            <div className="b-no">
              {regularItems.length - ((page - 1) * PAGE_SIZE + idx)}
            </div>
            <div className="item-body b-title">
              <div className="item-name">{a.title} {a.file_url && <span className="b-clip"><ClipIcon size={12} /></span>}</div>
            </div>
            <div className="item-meta b-date">{new Date(a.created_at).toLocaleDateString('ko-KR')}</div>
          </div>
        ))}
      </div>

      {totalPages > 1 && (
        <div className="pager">
          {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
            <button
              key={p}
              className={p === page ? 'on' : undefined}
              onClick={() => setPage(p)}
            >
              {p}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
