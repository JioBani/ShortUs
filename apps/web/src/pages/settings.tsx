import { KeyRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api/client';
import { ErrorNotice, PageHeading, useRemote } from '../shared';
import { HealthPanel } from './new-job';

export function Settings() {
  const health = useRemote(api.health);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ success: boolean; message: string }>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const key = String(new FormData(form).get('shortus-key') ?? '').trim();
    form.reset();
    setNotice(undefined);
    if (!key) {
      setNotice({ success: false, message: '쇼더스 API 키를 입력해 주세요.' });
      return;
    }
    setSaving(true);
    try {
      await api.saveKey(key);
      setNotice({ success: true, message: '쇼더스 API 키를 저장했습니다.' });
      health.reload();
    } catch (problem) {
      setNotice({ success: false, message: errorMessage(problem) });
    } finally {
      setSaving(false);
    }
  }

  return <>
    <PageHeading title="설정" context="서비스 연동">쇼더스 API 키와 LLM 공급자 상태를 확인할 수 있어요.</PageHeading>
    <div className="workspace-grid">
      <form className="su-card form-card" onSubmit={submit}>
        <h2 className="su-section-title"><KeyRound size={17} aria-hidden="true" /> 쇼더스 API 키</h2>
        <label className="field"><span className="su-label">새 쇼더스 API 키</span>
          <input type="password" className="su-input" autoComplete="off" name="shortus-key" required
            aria-describedby="key-help" placeholder="API 키를 입력해 주세요" disabled={saving} />
        </label>
        <p className="su-hint" id="key-help">키는 서버가 실행되는 동안 적용돼요. 서버를 재시작하면 환경 변수의 키를 사용해요.</p>
        {notice && (notice.success ? <div className="su-notice su-notice--success" role="status">{notice.message}</div> :
          <ErrorNotice>{notice.message}</ErrorNotice>)}
        <div className="form-actions"><button type="submit" className="su-btn su-btn--primary" disabled={saving}>
          {saving ? '검증 중…' : '키 저장'}
        </button></div>
      </form>
      <HealthPanel health={health} />
    </div>
  </>;
}
