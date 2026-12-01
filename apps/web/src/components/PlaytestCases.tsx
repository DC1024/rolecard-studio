import { useEffect, useState, type FormEvent } from 'react';
import type { PlaytestCaseRun, SavePlaytestCaseRequest } from '@rolecard/shared';
import { api } from '../api/client';

type CasesList = Awaited<ReturnType<typeof api.listPlaytestCases>>;
type Expected = SavePlaytestCaseRequest['assertions'][number]['expected'];

const buttonClass = 'rounded-sm border border-line bg-surface px-2 py-1 hover:bg-subtle disabled:opacity-50';
const fieldClass = 'min-w-0 rounded-sm border border-line bg-surface px-2 py-1';
const statusLabels = { passed: '通过', failed: '失败', missing: '目标已失效' };

export function PlaytestCases({ cardId, draft }: {
  cardId: string;
  draft: SavePlaytestCaseRequest['input'] | null;
}) {
  const [data, setData] = useState<CasesList | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [title, setTitle] = useState('');
  const [expectations, setExpectations] = useState<Record<number, Expected | undefined>>({});
  const [result, setResult] = useState<{ caseId: string; run: PlaytestCaseRun } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.listPlaytestCases(cardId).then(
      (list) => { if (!cancelled) setData(list); },
      (err: unknown) => { if (!cancelled) setError(err instanceof Error ? err.message : '加载试聊用例失败'); },
    );
    return () => { cancelled = true; };
  }, [cardId, loadAttempt]);

  const perform = async (operation: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await operation();
    } catch (err) {
      setError(err instanceof Error ? err.message : '试聊用例操作失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  const assertions = data?.targets.flatMap(({ lorebookId, uid }, index) => {
    const expected = expectations[index];
    return expected ? [{ lorebookId, uid, expected }] : [];
  }) ?? [];

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft || !title.trim() || !assertions.length || assertions.length > 50 || busy) return;
    void perform(async () => {
      const saved = await api.savePlaytestCase(cardId, { title, input: draft, assertions });
      setData((list) => list && { ...list, cases: [saved.case, ...list.cases] });
      setTitle('');
      setExpectations({});
      setNotice('试聊用例已保存');
    });
  };

  return (
    <section aria-label="试聊用例" className="space-y-3 border-t border-line-subtle bg-subtle/40 p-3 text-xs text-content-primary">
      {error && <p role="alert" className="text-status-danger">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!data && (error ? (
        <button type="button" className={buttonClass} onClick={() => { setError(''); setLoadAttempt(loadAttempt + 1); }}>重试加载</button>
      ) : <p role="status">正在加载试聊用例…</p>)}
      {data && (
        <>
          {data.cases.length === 0 && <p className="text-content-muted">暂无已保存的试聊用例。</p>}
          <ul className="space-y-2">
            {data.cases.map((item) => (
              <li key={item.id} className="space-y-1 rounded-sm border border-line-subtle bg-surface p-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="break-all font-medium">{item.title}</span>
                  <div className="flex gap-2">
                    <button type="button" className={buttonClass} disabled={busy} onClick={() => {
                      setConfirmDelete(null);
                      setResult(null);
                      void perform(async () => setResult({ caseId: item.id, run: await api.runPlaytestCase(cardId, item.id) }));
                    }}>运行</button>
                    {confirmDelete === item.id ? (
                      <>
                        <button type="button" className={buttonClass} disabled={busy} onClick={() => void perform(async () => {
                          await api.deletePlaytestCase(cardId, item.id);
                          setData((list) => list && { ...list, cases: list.cases.filter((entry) => entry.id !== item.id) });
                          setResult((current) => current?.caseId === item.id ? null : current);
                          setConfirmDelete(null);
                          setNotice('试聊用例已删除');
                        })}>确认删除</button>
                        <button type="button" className={buttonClass} disabled={busy} onClick={() => setConfirmDelete(null)}>取消</button>
                      </>
                    ) : <button type="button" className={buttonClass} disabled={busy} onClick={() => setConfirmDelete(item.id)}>删除</button>}
                  </div>
                </div>
                {result?.caseId === item.id && (
                  <ul role="status" className="space-y-1 border-t border-line-subtle pt-1">
                    {result.run.results.map((entry) => (
                      <li key={JSON.stringify([entry.lorebookId, entry.uid])} className="break-words">
                        {statusLabels[entry.status]} · {entry.label} · {entry.expected === 'hit' ? '预期命中' : '预期不命中'}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
          {data.targets.length === 0 ? <p className="text-content-muted">关联含有词条的世界书后，即可添加断言。</p> : (
            <form onSubmit={save} className="space-y-2 border-t border-line-subtle pt-2">
              <p className="text-content-secondary">用当前输入和对话历史测试世界书触发，无需调用模型。</p>
              {!draft && <p className="text-content-muted">请填写试聊输入并等待会话加载完成。</p>}
              <fieldset disabled={busy} className="space-y-2">
                <input className={`${fieldClass} w-full`} aria-label="用例名称" placeholder="用例名称" value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} />
                <div className="max-h-48 space-y-1 overflow-y-auto">
                  {data.targets.map((target, index) => (
                    <label key={JSON.stringify([target.lorebookId, target.uid])} className="flex items-center justify-between gap-2">
                      <span className="min-w-0 break-words">{target.label}</span>
                      <select className={`${fieldClass} shrink-0`} value={expectations[index] ?? ''} onChange={(event) => {
                        const value = event.target.value;
                        setExpectations((current) => ({ ...current, [index]: value === 'hit' || value === 'miss' ? value : undefined }));
                      }}>
                        <option value="">不检查</option>
                        <option value="hit">应命中</option>
                        <option value="miss">应不命中</option>
                      </select>
                    </label>
                  ))}
                </div>
                {assertions.length > 50 && <p role="alert" className="text-status-danger">一条用例最多保存 50 个断言。</p>}
                <button type="submit" className={buttonClass} disabled={!draft || !title.trim() || !assertions.length || assertions.length > 50}>保存用例</button>
              </fieldset>
            </form>
          )}
        </>
      )}
    </section>
  );
}
