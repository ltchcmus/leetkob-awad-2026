import { Badge, PageHeader } from '../components/ui';

export function HelpPage() {
  return (
    <>
      <PageHeader title={'Help'} />
      <div className="help-grid">
        <section className="card">
          <h2>{'Workflow'}</h2>
          <ol className="help-list">
            <li>{'TAs create labs for their assigned classes.'}</li>
            <li>{'Students select a lab and submit C++ code before the deadline.'}</li>
            <li>{'TAs check the results and save decisions for the required reviews.'}</li>
            <li>{'TAs publish after the deadline and once all required reviews are complete.'}</li>
          </ol>
        </section>
        <section className="card">
          <h2>{'Judge verdicts'}</h2>
          <ul className="help-list">
            <li>
              <Badge tone="green" icon="✓">
                AC
              </Badge>{' '}
              {'Accepted: all tests passed.'}
            </li>
            <li>
              <Badge tone="red" icon="✕">
                WA
              </Badge>{' '}
              {'Wrong Answer: incorrect output.'}
            </li>
            <li>
              <Badge tone="amber" icon="✕">
                TLE
              </Badge>{' '}
              Time Limit Exceeded.
            </li>
            <li>
              <Badge tone="amber" icon="✕">
                MLE
              </Badge>{' '}
              Memory Limit Exceeded.
            </li>
            <li>
              <Badge tone="red" icon="✕">
                RE
              </Badge>{' '}
              Runtime Error.
            </li>
            <li>
              <Badge tone="red" icon="✕">
                CE
              </Badge>{' '}
              Compile Error.
            </li>
          </ul>
        </section>
        <section className="card">
          <h2>{'Common errors'}</h2>
          <ul className="help-list">
            <li>
              <strong>401</strong>{' '}
              {'Your session expired or your access token is invalid. Sign in again.'}
            </li>
            <li>
              <strong>403</strong> {'Your account does not have permission for this action.'}
            </li>
            <li>
              <strong>404</strong> {'The resource does not exist or you cannot access it.'}
            </li>
            <li>
              <strong>409</strong>{' '}
              {'The requirements were not met or the data changed. Check the message on screen.'}
            </li>
            <li>
              <strong>413 / 415</strong>{' '}
              {'The request is too large or has an unsupported content type.'}
            </li>
            <li>
              <strong>503</strong> {'The service is temporarily unavailable. Wait and try again.'}
            </li>
          </ul>
        </section>
      </div>
    </>
  );
}
