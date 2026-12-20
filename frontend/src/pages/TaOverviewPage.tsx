import { useCallback, useEffect, useMemo, useState } from 'react';
import { LayoutDashboard } from 'lucide-react';
import { describeError, isAbort } from '../api/client';
import type { ClassSummary, ListedLab } from '../api/types';
import { Badge, EmptyState, ErrorBanner, PageHeader, Spinner } from '../components/ui';
import { formatLocal } from '../lib/format';
import { rememberLab, useData } from '../state/data';
import { useClient } from '../state/session';

export function TaOverviewPage({ navigate }: { navigate: (to: string) => void }) {
  const client = useClient();
  const { setTa } = useData();
  const [classes, setClasses] = useState<ClassSummary[]>([]);
  const [labs, setLabs] = useState<ListedLab[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [classResponse, labResponse] = await Promise.all([
        client.getClasses(),
        client.getLabs(),
      ]);
      setClasses(classResponse.data.items);
      setLabs(labResponse.data.items);
    } catch (nextError) {
      if (!isAbort(nextError)) setError(nextError);
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const classNames = useMemo(() => new Map(classes.map((item) => [item.id, item.name])), [classes]);
  const open = (lab: ListedLab, to: string) => {
    setTa((previous) => ({
      ...rememberLab(previous, {
        labId: lab.labId,
        classId: lab.classId,
        origin: 'opened',
        deadlineIso: lab.deadline,
        constraints: [],
        statement: lab.statement,
      }),
      activeLabId: lab.labId,
    }));
    navigate(to);
  };
  return (
    <>
      <PageHeader
        title="Assigned labs"
        icon={<LayoutDashboard size={20} />}
        actions={
          <div className="row">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void reload()}
              disabled={loading}
            >
              {loading ? <Spinner label="Loading…" /> : 'Reload'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate('/ta/create')}
            >
              ＋ Create lab
            </button>
          </div>
        }
      />
      {error ? <ErrorBanner english error={error} title="Could not load labs" /> : null}
      <section className="card" aria-busy={loading}>
        <div className="card-head">
          <h2>Assigned classes ({classes.length})</h2>
        </div>
        {classes.length === 0 && !loading ? (
          <EmptyState title="No classes assigned">
            Contact an administrator for a class assignment.
          </EmptyState>
        ) : (
          <div className="row">
            {classes.map((item) => (
              <span className="badge badge-gray" key={item.id}>
                #{item.id} · {item.name}
              </span>
            ))}
          </div>
        )}
      </section>
      <section className="card top-gap" aria-busy={loading}>
        <div className="card-head">
          <h2>Lab ({labs.length})</h2>
        </div>
        {loading ? (
          <Spinner label="Loading labs…" />
        ) : labs.length === 0 ? (
          <EmptyState title="No labs yet">
            Create a lab for one of your assigned classes to get started.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Lab</th>
                  <th>Class</th>
                  <th>Deadline</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {labs.map((lab) => (
                  <tr key={lab.labId}>
                    <td>
                      <strong>
                        #{lab.labId}{' '}
                        {lab.statement
                          .trim()
                          .split('\n', 1)[0]
                          ?.replace(/^#{1,6}[ \t]+/, '')
                          .trim()
                          .slice(0, 90) || 'Lab'}
                      </strong>
                    </td>
                    <td>{classNames.get(lab.classId) ?? `Class #${lab.classId}`}</td>
                    <td>{formatLocal(lab.deadline, 'en-GB')}</td>
                    <td>
                      <Badge tone={lab.published ? 'green' : 'gray'}>
                        {lab.published ? 'Published' : 'Unpublished'}
                      </Badge>
                    </td>
                    <td>
                      <div className="row">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => open(lab, '/ta/reviews')}
                        >
                          Review
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => open(lab, '/ta/publish')}
                        >
                          Publish
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {error ? <p className="sr-only">{describeError(error, true)}</p> : null}
    </>
  );
}
