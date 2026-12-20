import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { describeError, isAbort } from '../api/client';
import type { SubmissionListItem } from '../api/types';
import { PublishedGradePanel } from '../components/Appeals';
import { SubmissionStatusPanel } from '../components/SubmissionStatus';
import { SubmittedSourceCard } from '../components/SubmittedSourceCard';
import { Badge, EmptyState, JudgeBadge } from '../components/ui';
import { formatLocal, shortId } from '../lib/format';
import { normalizeUuid } from '../lib/validation';
import { useData } from '../state/data';
import { useClient } from '../state/session';

export function StudentSubmissionsPage() {
  const { student, setStudent } = useData();
  const client = useClient();
  const [lookup, setLookup] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [history, setHistory] = useState<
    (SubmissionListItem & { labId: number; labTitle: string })[]
  >([]);
  const [loading, setLoading] = useState(true);
  const resultPanel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void client
      .getLabs(signal)
      .then(async ({ data }) =>
        Promise.all(
          data.items.map(async (lab) => {
            const { items } = (await client.getSubmissions(lab.labId, signal)).data;
            const labTitle =
              /^#{1,6}[ \t]+([^\r\n]+)/.exec(lab.statement.trimStart())?.[1]?.trim() ?? '';
            return items.map((item) => ({ ...item, labId: lab.labId, labTitle }));
          }),
        ),
      )
      .then((lists) => {
        if (!signal.aborted) {
          const sorted = lists
            .flat()
            .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
          setHistory(sorted);
          const latest = sorted[0];
          if (latest) {
            setStudent((previous) =>
              previous.selectedId ? previous : { ...previous, selectedId: latest.submissionId },
            );
          }
        }
      })
      .catch((error: unknown) => {
        if (!signal.aborted && !isAbort(error)) setHistoryError(describeError(error));
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [client, setStudent]);

  const selectSubmission = (id: string) => {
    setErr(null);
    setStudent((previous) => ({ ...previous, selectedId: id }));
    if (window.matchMedia('(max-width: 820px)').matches) resultPanel.current?.focus();
  };

  const open = () => {
    const id = normalizeUuid(lookup);
    if (!id) {
      setErr('Enter a valid submission UUID.');
      return;
    }
    selectSubmission(id);
    setLookup('');
  };

  return (
    <div className="grid-2 student-submissions">
      <form
        className="submission-search"
        role="search"
        aria-label="Find a submission"
        onSubmit={(e) => {
          e.preventDefault();
          open();
        }}
      >
        <div className="submission-search-field">
          <input
            type="text"
            aria-label="Submission UUID"
            aria-invalid={Boolean(err)}
            aria-describedby={err ? 'submission-search-error' : undefined}
            placeholder="Find by submission ID"
            value={lookup}
            spellCheck={false}
            onChange={(e) => {
              setLookup(e.target.value);
              setErr(null);
            }}
          />
          <button
            type="submit"
            className="btn btn-ghost btn-icon"
            title="Find submission"
            aria-label="Find submission"
          >
            <Search size={16} aria-hidden="true" />
          </button>
        </div>
        {err && (
          <p id="submission-search-error" role="alert" className="field-error">
            {err}
          </p>
        )}
      </form>
      <div className="submission-browser">
        <section className="card submission-history" aria-labelledby="sub-list">
          <div className="card-head">
            <h1 id="sub-list" className="sr-only">
              My submissions
            </h1>
            <h2>History ({history.length})</h2>
          </div>
          {loading ? (
            <p className="muted">Loading submissions…</p>
          ) : historyError ? (
            <p role="alert" className="banner banner-error">
              {historyError}
            </p>
          ) : history.length === 0 ? (
            <EmptyState title="No submissions yet" />
          ) : (
            <div className="receipt-list submission-history-list">
              {history.map((r) => (
                <button
                  key={r.submissionId}
                  type="button"
                  className={
                    r.submissionId === student.selectedId ? 'group-item selected' : 'group-item'
                  }
                  aria-pressed={r.submissionId === student.selectedId}
                  onClick={() => selectSubmission(r.submissionId)}
                >
                  <div className="submission-history-heading">
                    <strong>
                      #{r.labId}
                      {r.labTitle ? ` ${r.labTitle}` : ''}
                    </strong>
                    <div className="row submission-history-status">
                      {r.judgeVerdict && <JudgeBadge verdict={r.judgeVerdict} />}
                      {r.status !== 'completed' || !r.judgeVerdict ? (
                        <Badge
                          tone={
                            r.status === 'failed'
                              ? 'red'
                              : r.status === 'completed'
                                ? 'gray'
                                : 'blue'
                          }
                        >
                          {r.status}
                        </Badge>
                      ) : null}
                    </div>
                  </div>
                  <div className="submission-history-meta small muted">
                    <time dateTime={r.createdAt}>{formatLocal(r.createdAt, 'en-GB')}</time>
                    <code className="mono">{shortId(r.submissionId)}</code>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
        <SubmittedSourceCard submissionId={student.selectedId} />
      </div>
      <div ref={resultPanel} className="submission-results" tabIndex={-1}>
        {student.selectedId ? (
          <SubmissionStatusPanel submissionId={student.selectedId} />
        ) : (
          <EmptyState title="No submission selected">
            Select a submission or enter its UUID.
          </EmptyState>
        )}
        {student.selectedId && (
          <PublishedGradePanel key={student.selectedId} submissionId={student.selectedId} />
        )}
      </div>
    </div>
  );
}
