import { lazy, Suspense, useEffect, useId, useState } from 'react';
import { ApiError, isAbort, type ApiClient } from '../api/client';
import { useClient } from '../state/session';
import { CopyButton, ErrorBanner } from './ui';

const CodeEditor = lazy(async () => {
  const { CodeEditor } = await import('./CodeEditor');
  return { default: CodeEditor };
});

function SubmittedSource({ submissionId }: { submissionId: string }) {
  const client = useClient();
  const id = useId();
  const [result, setResult] = useState<
    { client: ApiClient; source: string } | { client: ApiClient; error: unknown } | null
  >(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void client
      .getPublishedSource(submissionId, signal)
      .then(({ data }) => {
        if (!signal.aborted) setResult({ client, source: data.source });
      })
      .catch((error: unknown) => {
        if (!signal.aborted && !isAbort(error)) setResult({ client, error });
      });
    return () => controller.abort();
  }, [client, submissionId]);

  if (result?.client !== client) return <p role="status">Loading submitted code…</p>;
  if ('error' in result) {
    if (result.error instanceof ApiError && result.error.status === 404)
      return <p className="muted">Source code is available for published results.</p>;
    return <ErrorBanner title="Could not load submitted code" error={result.error} />;
  }
  if (result.source.length === 0) return <p className="muted">No source code available.</p>;

  return (
    <>
      <div className="submitted-source-actions">
        <CopyButton value={result.source} label="Copy code" />
      </div>
      <Suspense fallback={<p role="status">Loading code viewer…</p>}>
        <CodeEditor id={id} label="Submitted C++ source" value={result.source} readOnly />
      </Suspense>
    </>
  );
}

export function SubmittedSourceCard({ submissionId }: { submissionId: string | null }) {
  const [open, setOpen] = useState(true);

  return (
    <details
      className="card submitted-source-card"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Submitted source code</summary>
      {open &&
        (submissionId ? (
          <SubmittedSource key={submissionId} submissionId={submissionId} />
        ) : (
          <p className="muted">Select a submission to view its code.</p>
        ))}
    </details>
  );
}
