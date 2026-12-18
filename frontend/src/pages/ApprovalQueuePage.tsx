import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  GitBranch,
  History,
  Loader2,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { useAuth } from '../context/AuthContext';
import { approvalApi } from '../services';
import { useTranslation } from 'react-i18next';
import type { KnowledgeRecord, KnowledgeVersion } from '../types';

const REVIEW_FIELDS: { key: keyof KnowledgeRecord; label: string }[] = [
  { key: 'decision', label: 'Decision' },
  { key: 'reason', label: 'Reason' },
  { key: 'condition_text', label: 'Condition' },
  { key: 'exception_text', label: 'Exception' },
  { key: 'previous_experience', label: 'Previous Experience' },
  { key: 'risk', label: 'Risk' },
  { key: 'advice', label: 'Advice' },
  { key: 'related_entity', label: 'Related Entity' },
];

function formatDateTime(isoString: string | null): string {
  if (!isoString) return 'Unknown date';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface PendingAction {
  record: KnowledgeRecord;
  decision: 'approved' | 'rejected';
}

export function ApprovalQueuePage() {
  const { role } = useAuth();
  const { t } = useTranslation();
  const isOwner = role === 'owner';

  const [records, setRecords] = useState<KnowledgeRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [confirmAction, setConfirmAction] = useState<PendingAction | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [historyRecord, setHistoryRecord] = useState<KnowledgeRecord | null>(null);
  const [historyItems, setHistoryItems] = useState<KnowledgeVersion[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const loadPending = useCallback(async () => {
    if (!isOwner) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await approvalApi.getPending();
      setRecords(response.records ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? t(err.message) : t('Unable to retrieve pending knowledge.')
      );
    } finally {
      setLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    void loadPending();
  }, [loadPending]);

  const handleConfirmDecision = async () => {
    if (!confirmAction || !isOwner) return;

    const { record, decision } = confirmAction;
    setProcessingId(record.id);
    setError(null);
    setFeedback(null);

    try {
      const response = await approvalApi.decide(record.id, { status: decision });
      setRecords((prev) => prev.filter((item) => item.id !== record.id));
      setFeedback(
        t(response.message || `Knowledge record ${decision === 'approved' ? 'approved' : 'rejected'} successfully.`)
      );
      setConfirmAction(null);
    } catch (err) {
      setError(
        err instanceof Error ? t(err.message) : t('Unable to update knowledge approval.')
      );
    } finally {
      setProcessingId(null);
    }
  };

  const handleOpenHistory = async (record: KnowledgeRecord) => {
    const targetId =
      record.is_revision && record.parent_record_id
        ? record.parent_record_id
        : record.id;

    setHistoryRecord(record);
    setHistoryItems([]);
    setHistoryError(null);
    setHistoryLoading(true);

    try {
      const response = await approvalApi.getHistory(targetId);
      setHistoryItems(response.history ?? []);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? t(err.message) : t('Unable to retrieve version history.')
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  if (!isOwner) {
    return (
      <AppShell title="Approval Queue">
        <div className="card">
          <div className="alert alert-warning">
            <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>{t('Owner access required:')}</strong> {t('Only business owners can view pending knowledge or approve/reject records.')}
            </div>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="Approval Queue">
      <div className="dashboard-stack">
        {/* Header Card */}
        <section className="card dashboard-hero">
          <div>
            <h2 className="dashboard-hero-title">{t('Pending Knowledge Review')}</h2>
            <div className="dashboard-hero-meta">
              <span className="role-badge">{t('owner')}</span>
              <span>
                {loading
                  ? t('Loading pending records...')
                  : t(records.length === 1 ? '{{count}} pending record awaiting review' : '{{count}} pending records awaiting review', { count: records.length })}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-outline"
            onClick={() => void loadPending()}
            disabled={loading || Boolean(processingId)}
          >
            <RefreshCw size={16} />
            <span>{loading ? t('Refreshing...') : t('Refresh')}</span>
          </button>
        </section>

        {/* Feedback & Error Banners */}
        {feedback && (
          <div className="alert alert-success" role="status">
            <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{feedback}</span>
          </div>
        )}

        {error && (
          <div className="alert alert-danger" role="alert">
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <div style={{ flex: 1 }}>{error}</div>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => void loadPending()}
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading Skeletons */}
        {loading ? (
          <div className="approval-list">
            {[1, 2].map((item) => (
              <div key={item} className="approval-card">
                <div
                  className="skeleton-line"
                  style={{ width: '45%', height: 22, marginBottom: 14 }}
                />
                <div
                  className="skeleton-line"
                  style={{ width: '90%', marginBottom: 10 }}
                />
                <div className="skeleton-line" style={{ width: '70%' }} />
              </div>
            ))}
          </div>
        ) : records.length === 0 ? (
          <div className="card empty-state">
            <CheckCircle2
              size={32}
              color="var(--success-text)"
              style={{ marginBottom: 10 }}
            />
            <p style={{ margin: '0 0 6px', fontWeight: 600, color: 'var(--text-primary)' }}>
              No pending knowledge records
            </p>
            <p style={{ margin: 0 }}>
              All submitted records and proposed revisions have been reviewed.
            </p>
          </div>
        ) : (
          <div className="approval-list">
            {records.map((record) => {
              const isBusy = processingId === record.id;

              return (
                <article key={record.id} className="approval-card">
                  <div className="approval-card-header">
                    <div>
                      <h3 className="extracted-record-title" style={{ fontSize: '1.1rem' }}>
                        {record.title || 'Untitled Knowledge Record'}
                      </h3>
                      <div className="activity-item-meta" style={{ marginTop: 6 }}>
                        {record.category && (
                          <span className="endpoint-chip">{record.category}</span>
                        )}
                        {record.is_revision && (
                          <span
                            className="role-badge"
                            style={{ gap: 4 }}
                          >
                            <GitBranch size={12} />
                            {t('Revision')}
                          </span>
                        )}
                        <span>{t('Created:')} {formatDateTime(record.created_at)}</span>
                        {record.source_id && (
                          <span>
                            • {t('Source ID:')} <code>{record.source_id}</code>
                          </span>
                        )}
                      </div>
                    </div>

                    <span className="status-badge status-pending">
                      {t(record.verification_status)}
                    </span>
                  </div>

                  {record.is_revision && (
                    <div className="revision-banner">
                      <strong>{t('Proposed Revision')}</strong>
                      {record.parent_record_id && (
                        <span>
                          {' '}
                          {t('for original record')} <code>{record.parent_record_id}</code>
                        </span>
                      )}
                      {record.revision_reason && (
                        <div style={{ marginTop: 4 }}>
                          {t('Change reason:')} {record.revision_reason}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="extracted-fields">
                    {REVIEW_FIELDS.map(({ key, label }) => {
                      const value = record[key];
                      if (!value || typeof value !== 'string') return null;
                      return (
                        <div key={key}>
                          <div className="extracted-field-label">{t(label)}</div>
                          <div className="extracted-field-value">{value}</div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="approval-card-actions">
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => void handleOpenHistory(record)}
                      disabled={isBusy}
                    >
                      <History size={16} />
                        <span>{t('Version History')}</span>
                    </button>

                    <div className="approval-action-buttons">
                      <button
                        type="button"
                        className="btn btn-danger"
                        disabled={Boolean(processingId)}
                        onClick={() =>
                          setConfirmAction({ record, decision: 'rejected' })
                        }
                      >
                        <X size={16} />
                        <span>{t('Reject')}</span>
                      </button>

                      <button
                        type="button"
                        className="btn btn-success"
                        disabled={Boolean(processingId)}
                        onClick={() =>
                          setConfirmAction({ record, decision: 'approved' })
                        }
                      >
                        <Check size={16} />
                        <span>{t('Approve')}</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {confirmAction && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h3 className="modal-title">
                {t('Confirm')} {t(confirmAction.decision === 'approved' ? 'Approval' : 'Rejection')}
              </h3>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: '4px 8px' }}
                onClick={() => setConfirmAction(null)}
                disabled={Boolean(processingId)}
                aria-label={t('Close confirmation dialog')}
              >
                <X size={16} />
              </button>
            </div>

            <p style={{ margin: '0 0 12px', color: 'var(--text-secondary)', fontSize: '0.94rem' }}>
              {t('Are you sure you want to')}{' '}
              <strong>
                {t(confirmAction.decision === 'approved' ? 'approve' : 'reject')}
              </strong>{' '}
              &ldquo;{confirmAction.record.title || t('Untitled Knowledge Record')}&rdquo;?
            </p>

            {confirmAction.record.is_revision &&
              confirmAction.decision === 'approved' && (
                <div className="alert alert-warning" style={{ marginBottom: 12 }}>
                  <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>
                    {t('Approving this revision will snapshot the current approved record and overwrite it with these revised values.')}
                  </span>
                </div>
              )}

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setConfirmAction(null)}
                disabled={Boolean(processingId)}
              >
                {t('Cancel')}
              </button>
              <button
                type="button"
                className={`btn ${
                  confirmAction.decision === 'approved' ? 'btn-success' : 'btn-danger'
                }`}
                onClick={() => void handleConfirmDecision()}
                disabled={Boolean(processingId)}
              >
                {processingId ? (
                  <>
                    <Loader2 size={16} className="spin" />
                    <span>{t('Saving...')}</span>
                  </>
                ) : confirmAction.decision === 'approved' ? (
                  t('Confirm Approve')
                ) : (
                  t('Confirm Reject')
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Version History Modal */}
      {historyRecord && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: 680 }}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">{t('Version History')}</h3>
                <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                  {historyRecord.title || t('Untitled Knowledge Record')}
                  {historyRecord.is_revision && historyRecord.parent_record_id && (
                    <span> ({t('Original ID:')} {historyRecord.parent_record_id})</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: '4px 8px' }}
                onClick={() => setHistoryRecord(null)}
                aria-label={t('Close version history')}
              >
                <X size={16} />
              </button>
            </div>

            {historyLoading ? (
              <div className="empty-state">{t('Loading version history...')}</div>
            ) : historyError ? (
              <div className="alert alert-danger">{historyError}</div>
            ) : historyItems.length === 0 ? (
              <div className="empty-state">
                No saved version snapshots exist for this record yet. Versions are
                recorded once a record is approved.
              </div>
            ) : (
              <div className="version-list">
                {historyItems.map((version) => (
                  <div key={version.id} className="version-item">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                        marginBottom: 6,
                      }}
                    >
                      <strong>{t('Version {{number}}', { number: version.version_number })}</strong>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        {formatDateTime(version.created_at)}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
                      {t('Reason:')} {version.change_reason}
                    </div>
                    {version.record_snapshot?.decision && (
                      <div style={{ fontSize: '0.88rem' }}>
                        <strong>{t('Decision:')}</strong> {version.record_snapshot.decision}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setHistoryRecord(null)}
              >
                {t('Close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
