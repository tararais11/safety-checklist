'use client';

import { useState } from 'react';
import { LAW_INDEX, lawSearchUrl } from '../../lib/lawData';
import ActionIcon from './ActionIcons';

export default function LawSearchPanel() {
  const [activeLawCategory, setActiveLawCategory] = useState(null);
  const [expandedArticle, setExpandedArticle] = useState(null);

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
          원문은 특정 시점 기준 스냅샷이에요. 법이 개정될 수 있으니 중요한 판단은 law.go.kr 최신본으로 다시 확인하세요.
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
                  {!a.text && <div className="item-meta"><span className="file-none">원문 준비 중 · law.go.kr에서 확인</span></div>}
                </div>
                <span className={"chev" + (isOpen ? " up" : "")}><ActionIcon name="down" /></span>
              </div>
              {isOpen && (
                <div className="task-drawer law-text">
                  {a.text ? (
                    <>
                      {a.text}
                      <div className="law-foot">
                        확인일: {a.lastChecked} · 개정 여부는{' '}
                        <a href={lawSearchUrl(currentLaw, a.no)} target="_blank" rel="noopener noreferrer">
                          law.go.kr 최신 원문
                        </a>
                        에서 다시 확인하세요.
                      </div>
                    </>
                  ) : (
                    <>
                      아직 이 조문의 원문은 앱에 넣어두지 않았어요.{' '}
                      <a href={lawSearchUrl(currentLaw, a.no)} target="_blank" rel="noopener noreferrer">
                        law.go.kr에서 바로 확인하기 ↗
                      </a>
                    </>
                  )}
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
