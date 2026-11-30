import { ClipboardCheck, History, ListPlus, Settings2 } from 'lucide-react';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import '../../../packages/ui-tokens/shortus.css';
import './styles.css';
import { NewJob } from './pages/new-job';
import { JobProgress } from './pages/job-progress';
import { EvaluationDetail } from './pages/evaluation-detail';
import { Evaluations } from './pages/evaluations';
import { Settings } from './pages/settings';

const navigation = [
  { href: '#/new', title: '새 판정', icon: ListPlus },
  { href: '#/evaluations', title: '판정 목록', icon: History },
  { href: '#/settings', title: '설정', icon: Settings2 },
];

function App() {
  const [hash, setHash] = useState(window.location.hash || '#/new');
  useEffect(() => {
    const onHashChange = () => {
      setHash(window.location.hash || '#/new');
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const [path, query] = hash.slice(1).split('?');
  const params = new URLSearchParams(query);
  const job = /^\/jobs\/([\w-]+)(\/result)?$/.exec(path);
  const current = path === '/settings' ? '#/settings' : path === '/evaluations' || job?.[2] ? '#/evaluations' : '#/new';
  let page;

  if (job) {
    page = job[2] ? <EvaluationDetail jobId={job[1]} /> : <JobProgress jobId={job[1]} />;
  } else if (path === '/evaluations') {
    page = <Evaluations demoOnly={params.get('demo') === 'only'} />;
  } else if (path === '/settings') {
    page = <Settings initialProvider={params.get('provider')} />;
  } else {
    page = <NewJob initialScriptId={params.get('scriptId') ?? ''} />;
  }

  return <div className="app-shell">
    <aside className="su-sidebar app-sidebar">
      <a className="brand" href="#/new"><ClipboardCheck size={21} aria-hidden="true" /> 대본 판정</a>
      <p className="brand-note">쇼더스 연동 판정 도구 · 과제 제출물</p>
      <nav className="su-nav su-sidebar-sep" aria-label="주 메뉴">
        {navigation.map(({ href, title, icon: Icon }) => <a className="su-nav-row" href={href} key={href}
          aria-current={current === href ? 'page' : undefined}><Icon size={18} aria-hidden="true" />{title}</a>)}
      </nav>
    </aside>
    <main className="main-panel">
      {__MOCK_API__ && <p className="mock-notice" role="status">개발 모드 · 모의 응답</p>}
      <div className="page" key={hash}>{page}</div>
    </main>
  </div>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
