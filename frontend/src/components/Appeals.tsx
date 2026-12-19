import { useEffect, useState } from 'react';
import { ApiError, isAbort } from '../api/client';
import type { Appeal, AppealOutcome, PublishedGrade, TaAppeal } from '../api/types';
import { formatLocal } from '../lib/format';
import { useClient } from '../state/session';
import { ErrorBanner } from './ui';
import { CodeView } from './CodeView';

const labels = { pending: 'Đang chờ', accepted: 'Đã chấp nhận', rejected: 'Đã bác' };

function AppealState({ appeal }: { appeal: Appeal }) {
  return (
    <div>
      <p>
        {labels[appeal.status]} · {formatLocal(appeal.createdAt)} · {appeal.reason}
      </p>
      {appeal.decision && (
        <p>
          Lý do quyết định: {appeal.decision.reason} · {formatLocal(appeal.decision.at)} · TA:{' '}
          {appeal.decision.actorId}
        </p>
      )}
    </div>
  );
}

function ReasonForm({
  action,
  label,
}: {
  action: (reason: string) => Promise<void>;
  label: string;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || !reason.trim()) return;
        setBusy(true);
        setError(null);
        void action(reason.trim())
          .then(() => setReason(''))
          .catch(setError)
          .finally(() => setBusy(false));
      }}
    >
      <label className="field">
        <span>Lý do</span>
        <textarea
          required
          maxLength={2000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <button type="submit" className="btn btn-secondary" disabled={busy || !reason.trim()}>
        {label}
      </button>
      {error != null && <ErrorBanner error={error} title="Không lưu được" />}
    </form>
  );
}

export function PublishedGradePanel({ submissionId }: { submissionId: string }) {
  const client = useClient();
  const [grade, setGrade] = useState<PublishedGrade | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [revision, refresh] = useState(0);
  const [pending, setPending] = useState(true);
  const [source, setSource] = useState<string | null>(null);
  const [sourceError, setSourceError] = useState<unknown>(null);
  const [loadingSource, setLoadingSource] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    void client
      .getPublishedGrade(submissionId, ac.signal)
      .then(({ data }) => {
        if (!ac.signal.aborted) {
          setGrade(data);
          setError(null);
        }
      })
      .catch((failure: unknown) => {
        if (!ac.signal.aborted && !isAbort(failure)) {
          setGrade(null);
          setError(failure);
        }
      })
      .finally(() => {
        if (!ac.signal.aborted) setPending(false);
      });
    return () => ac.abort();
  }, [client, submissionId, revision]);

  if (pending) return <p>Đang đọc kết quả công bố…</p>;
  if (error instanceof ApiError && error.status === 404)
    return <p>Chưa có kết quả công bố. Bạn chỉ có thể khiếu nại sau khi TA công bố điểm.</p>;
  if (error != null) return <ErrorBanner error={error} title="Không đọc được điểm" />;
  if (!grade) return null;

  return (
    <section className="card top-gap">
      <h2>Điểm đã công bố</h2>
      <p>
        Điểm hiện tại: {grade.effectiveMarkTenths / 10} · Điểm gốc: {grade.originalMarkTenths / 10}
      </p>
      <p>Hạn khiếu nại: {formatLocal(grade.appealDeadline)}</p>
      <button type="button" className="btn btn-secondary" onClick={() => refresh((n) => n + 1)}>
        Cập nhật điểm
      </button>
      {grade.deductions.some((item) => item.evidence?.length) && source === null && (
        <button
          type="button"
          className="btn btn-secondary"
          disabled={loadingSource}
          onClick={() => {
            setLoadingSource(true);
            setSourceError(null);
            void client
              .getPublishedSource(submissionId)
              .then(({ data }) => setSource(data.source))
              .catch(setSourceError)
              .finally(() => setLoadingSource(false));
          }}
        >
          Xem bài nộp và dòng bị đánh dấu
        </button>
      )}
      {sourceError != null && <ErrorBanner error={sourceError} title="Không đọc được bài nộp" />}
      {source !== null && (
        <CodeView
          source={source}
          highlight={
            new Set(
              grade.deductions
                .filter((item) => item.appeal?.status !== 'accepted')
                .flatMap((item) => (item.evidence ?? []).map((line) => line.line)),
            )
          }
          label="Bản nộp và các dòng đang bị trừ điểm"
        />
      )}
      {grade.deductions.map((item) => (
        <article key={item.constraintId} className="top-gap">
          <h3>
            {item.constraintText ?? item.constraintId} · Trừ {item.deductionTenths / 10}
          </h3>
          <p>{item.reason ?? 'Bản công bố cũ không lưu lý do.'}</p>
          {item.evidence?.map((line) => (
            <p key={line.line}>
              <code>
                {line.line}: {line.text}
              </code>
            </p>
          ))}
          {item.appeal ? (
            <AppealState appeal={item.appeal} />
          ) : Date.now() >= Date.parse(grade.appealDeadline) ? (
            <p>Đã hết hạn khiếu nại.</p>
          ) : (
            <ReasonForm
              label="Gửi khiếu nại"
              action={async (reason) => {
                await client.openAppeal(submissionId, item.constraintId, reason);
                refresh((n) => n + 1);
              }}
            />
          )}
        </article>
      ))}
    </section>
  );
}

function DecisionForm({
  decide,
}: {
  decide: (outcome: AppealOutcome, reason: string) => Promise<void>;
}) {
  const [outcome, setOutcome] = useState<AppealOutcome>('accepted');
  return (
    <>
      <label className="field">
        <span>Quyết định</span>
        <select
          value={outcome}
          onChange={(e) => setOutcome(e.target.value === 'rejected' ? 'rejected' : 'accepted')}
        >
          <option value="accepted">Chấp nhận</option>
          <option value="rejected">Bác</option>
        </select>
      </label>
      <ReasonForm label="Lưu quyết định" action={(reason) => decide(outcome, reason)} />
    </>
  );
}

export function TaAppealsPanel({ labId }: { labId: number }) {
  const client = useClient();
  const [items, setItems] = useState<TaAppeal[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    void client
      .getAppeals(labId, ac.signal)
      .then(({ data }) => {
        if (!ac.signal.aborted) {
          setItems(data.items);
          setError(null);
        }
      })
      .catch((failure: unknown) => {
        if (!ac.signal.aborted && !isAbort(failure)) {
          setItems(null);
          setError(failure);
        }
      });
    return () => ac.abort();
  }, [client, labId, revision]);
  return (
    <section className="card top-gap">
      <h2>Khiếu nại của lab</h2>
      <button type="button" className="btn btn-secondary" onClick={() => refresh((n) => n + 1)}>
        Tải lại khiếu nại
      </button>
      {error != null ? (
        <ErrorBanner error={error} title="Không đọc được khiếu nại" />
      ) : (
        <>
          {items === null ? <p>Đang tải…</p> : items.length === 0 && <p>Chưa có khiếu nại.</p>}
          {items?.map((item) => (
            <article key={item.id} className="top-gap">
              <h3>
                {item.constraintId} · <code>{item.submissionId}</code>
              </h3>
              {item.deduction && (
                <>
                  <p>
                    {item.deduction.text} · {item.deduction.reason}
                  </p>
                  {item.deduction.evidence.map((line) => (
                    <p key={line.line}>
                      <code>
                        {line.line}: {line.text}
                      </code>
                    </p>
                  ))}
                </>
              )}
              <AppealState appeal={item} />
              {item.status === 'pending' && (
                <DecisionForm
                  decide={async (outcome, reason) => {
                    const { data } = await client.decideAppeal(item.id, outcome, reason);
                    setItems(
                      (current) =>
                        current?.map((row) => (row.id === data.id ? { ...row, ...data } : row)) ??
                        null,
                    );
                    refresh((n) => n + 1);
                  }}
                />
              )}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
