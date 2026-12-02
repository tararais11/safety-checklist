'use client';

import { FAQ } from '../../lib/faqData';

// 로그인 후 '자주 묻는 질문' 화면 (로그인 전 화면과 같은 질문·답변)
export default function FaqPanel() {
  return (
    <div className="faq-card">
      <div className="faq">
        {FAQ.map(f => (
          <details key={f.q}>
            <summary>{f.q}</summary>
            <div className="a">{f.a}</div>
          </details>
        ))}
      </div>
      <p className="faq-more">찾는 답이 없으면 안전보건관리팀에 문의해 주세요.</p>
    </div>
  );
}
