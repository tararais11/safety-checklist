'use client';

import { useState, useEffect, useCallback } from 'react';
import { createClient } from '../../lib/supabase/client';
import ClipIcon from './ClipIcon';
import ActionIcon from './ActionIcons';
import { nfc } from '../../lib/fileName';

export default function TemplatesLibrary({ note }) {
  const supabase = createClient();
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('일반');
  const [signedUrls, setSignedUrls] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('templates')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });
    setTemplates(data || []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  const getSignedUrl = async (path) => {
    if (signedUrls[path]) return signedUrls[path];
    const { data, error } = await supabase.storage.from('templates').createSignedUrl(path, 3600);
    if (error || !data) return null;
    setSignedUrls(prev => ({ ...prev, [path]: data.signedUrl }));
    return data.signedUrl;
  };

  const downloadTemplate = async (tpl) => {
    const url = await getSignedUrl(tpl.file_url);
    if (!url) { alert('파일을 여는 데 실패했어요.'); return; }
    try {
      const resp = await fetch(url);
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = nfc(tpl.file_name);
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch (e) {
      alert('다운로드 중 오류가 발생했어요: ' + e.message);
    }
  };

  if (loading) return <div className="loading-box" role="status" aria-live="polite"><span className="loader" aria-hidden="true"></span><b>불러오는 중</b><small>잠시만 기다려 주세요</small><span className="sk-list" aria-hidden="true"><i></i><i></i><i></i></span></div>;

  const defaultCategories = ['일반', '현장서류', '중대재해처벌법'];
  const usedCategories = [...new Set(templates.map(t => t.category || '일반'))];
  const allCategories = [...new Set([...defaultCategories, ...usedCategories])];
  const filteredTemplates = templates.filter(t => (t.category || '일반') === category);

  return (
    <>
      {note && <div className="disclaimer">{note}</div>}

      <div className="ws">
        <aside className="ws-side">
          <div className="ws-side-tit">양식 분류</div>
          <nav className="period-nav">
            {allCategories.map(cat => (
              <div key={cat} className={"period-link folder-link" + (category === cat ? " on" : "")} onClick={() => setCategory(cat)}>
                <div className="pl-top">
                  <span className="pl-name">{cat}</span>
                  <span className="pl-count">{templates.filter(t => (t.category || '일반') === cat).length}</span>
                </div>
              </div>
            ))}
          </nav>
        </aside>

        <section className="ws-main">
          <div className="ws-title">
            <div>
              <div className="ws-eyebrow">양식함</div>
              <h2>{category} <span className="ws-count">{filteredTemplates.length}개</span></h2>
            </div>
          </div>

          {filteredTemplates.length === 0 && <div className="empty-card">이 분류에는 아직 올라온 양식이 없어요.</div>}

          <div className="file-grid">
            {filteredTemplates.map(tpl => {
              const ext = ((tpl.file_name || '').split('.').pop() || '').toLowerCase();
              return (
                <div className="file-card" key={tpl.id}>
                  <div className={"file-type ft-" + ext}>{ext ? ext.toUpperCase() : 'FILE'}</div>
                  <div className="file-name" title={nfc(tpl.file_name)}>{nfc(tpl.file_name)}</div>
                  <div className="file-date">{new Date(tpl.created_at).toLocaleDateString('ko-KR')} 업로드</div>
                  <div className="file-foot">
                    <button className="add-btn file-dl" onClick={() => downloadTemplate(tpl)}>
                      <ClipIcon size={13} /> 다운로드
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </>
  );
}
