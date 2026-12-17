'use client';

import { useState, useEffect } from 'react';
import { LAW_INDEX, lawSearchUrl } from '../../lib/lawData';
import ActionIcon from './ActionIcons';

export default function LawSearchPanel() {
  const [activeLawCategory, setActiveLawCategory] = useState(null);
  const [expandedArticle, setExpandedArticle] = useState(null);
  // 국가법령정보센터에서 불러온 최신 원문 (조문별로 한 번만 불러옴)
  const [live, setLive] = useState({});

  useEffect(() => {
    if (!expandedArticle || live[expandedArticle]) return;
    const key = expandedArticle;
    const [law, no] = key.split('|');
    setLive(prev => ({ ...prev, [key]: { status: 'loading' } }));
    fetch(`/api/law?law=${encodeURIComponent(law)}&no=${encodeURIComponent(no)}`)
      .then(async r => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.error) throw new Error(j.error || '불러오지 못했어요');
        return j;
      })
      .then(data => setLive(prev => ({ ...prev, [key]: { status: 'ok', data } })))
      .catch(e => setLive(prev => ({ ...prev, [key]: { status: 'error', message: e.message } })));
  }, [expandedArticle, live]);

  const lawNames = Object.keys(LAW_INDEX);
  const currentLaw = activeLawCategory && lawNames.includes(activeLawCategory) ? activeLawCategory : lawNames[0];
  const articles = LAW_INDEX[currentLaw];

  return (
    <div className="ws">
      {/* 왼쪽: 법령 목록 */}
      <aside className="ws-side">
        <div className="ws-side-tit">법령</div>
        <nav className="period-nav">
          {lawNames.map(name => (
            <div key={name} className={"period-link law-link" + (currentLaw === name ? " on" : "")} onClick={() => setActiveLawCategory(name)}>
              <div className="pl-top">
                <span className="pl-name">{name}</span>
                <span className="pl-count">{LAW_INDEX[name].length}</span>
              </div>
            </div>
          ))}
        </nav>
        <div className="side-note">
          조문을 열면 국가법령정보센터에서 지금 시행 중인 원문을 바로 불러와요. 별표는 요약과 함께 최신 공식 PDF 링크를 보여드려요.
        </div>
      </aside>

      {/* 오른쪽: 조문 */}
      <section className="ws-main">
        <div className="ws-title">
          <div>
            <div className="ws-eyebrow">법령검색</div>
            <h2>{currentLaw} <span className="ws-count">{articles.length}개 조문</span></h2>
          </div>
          <span className="ws-hint">조문을 누르면 원문이 펼쳐져요</span>
        </div>

        <div className="task-list">
        {articles.map(a => {
          const key = `${currentLaw}|${a.no}`;
          const isOpen = expandedArticle === key;
          return (
            <div key={a.no} className={"task" + (isOpen ? " is-open" : "")}>
              <div
                className="item task-row"
                style={{cursor:'pointer'}}
                onClick={() => setExpandedArticle(isOpen ? null : key)}
              >
                <span className="law-no">{a.no}</span>
                <div className="item-body">
                  <div className="item-name">{a.title}</div>
                </div>
                <span className={"chev" + (isOpen ? " up" : "")}><ActionIcon name="down" /></span>
              </div>
              {isOpen && (
                <div className="task-drawer law-text">
                  <LawDrawer article={a} lawName={currentLaw} state={live[key]} />
                </div>
              )}
            </div>
          );
        })}
        </div>
      </section>
    </div>
  );
}

const fmt = d => (d || '').replace(/-/g, '.');

// 조문을 펼쳤을 때 보이는 내용
function LawDrawer({ article: a, lawName, state }) {
  const link = lawSearchUrl(lawName, a.no);

  if (!state || state.status === 'loading') {
    return <div className="law-loading">국가법령정보센터에서 최신 원문을 불러오는 중이에요…</div>;
  }

  // 불러오지 못했을 때: 앱에 저장해 둔 원문으로 대신 보여줌
  if (state.status === 'error') {
    return (
      <>
        <div className="law-warn">
          최신 원문을 불러오지 못했어요({state.message}).{a.text ? ' 앱에 저장해 둔 원문을 대신 보여드려요.' : ''}
        </div>
        {a.text}
        <div className="law-foot">
          {a.text && <>저장일: {a.lastChecked} · </>}
          <a href={link} target="_blank" rel="noopener noreferrer">law.go.kr 최신 원문</a>에서 다시 확인하세요.
        </div>
      </>
    );
  }

  const d = state.data;

  // 별표: 표가 커서 앱의 요약을 보여 주고, 공식 최신 PDF로 연결
  if (d.kind === 'attachment') {
    return (
      <>
        {a.text}
        <div className="law-foot">
          위 내용은 요약이에요(요약 확인일: {a.lastChecked}). 현행 원문({fmt(d.promulgated)} 공포 기준)은{' '}
          <a href={d.pdfUrl || link} target="_blank" rel="noopener noreferrer">{a.no} 공식 PDF 보기 ↗</a>
          에서 확인하세요.
        </div>
      </>
    );
  }

  return (
    <>
      {d.text}
      <div className="law-foot">
        국가법령정보센터 현행 원문 · 시행일 {fmt(d.effectiveDate)} ·{' '}
        <a href={link} target="_blank" rel="noopener noreferrer">law.go.kr에서 보기 ↗</a>
      </div>
    </>
  );
}
