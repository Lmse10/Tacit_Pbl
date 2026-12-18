import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Edit3,
  Eye,
  History,
  Info,
  Loader2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { approvalApi, knowledgeApi } from '../services';
import type {
  KnowledgeRecord,
  KnowledgeRecordUpdateRequest,
  KnowledgeVersion,
} from '../types';

const RECORD_FIELDS: { key: keyof KnowledgeRecord; label: string }[] = [
  { key: 'decision', label: 'Decision' },
  { key: 'reason', label: 'Reason' },
  { key: 'condition_text', label: 'Condition' },
  { key: 'exception_text', label: 'Exception' },
  { key: 'previous_experience', label: 'Previous Experience' },
  { key: 'risk', label: 'Risk' },
  { key: 'advice', label: 'Advice' },
  { key: 'related_entity', label: 'Related Entity' },
];

type EditableFieldKey =
  | 'category'
  | 'title'
  | 'decision'
  | 'reason'
  | 'condition_text'
  | 'exception_text'
  | 'previous_experience'
  | 'risk'
  | 'advice'
  | 'related_entity';

const REVISION_FORM_FIELDS: {
  key: EditableFieldKey;
  label: string;
  multiline?: boolean;
}[] = [
  { key: 'title', label: 'Title' },
  { key: 'category', label: 'Category' },
  { key: 'related_entity', label: 'Related Entity' },
  { key: 'decision', label: 'Decision', multiline: true },
  { key: 'reason', label: 'Reason', multiline: true },
  { key: 'condition_text', label: 'Condition', multiline: true },
  { key: 'exception_text', label: 'Exception', multiline: true },
  { key: 'previous_experience', label: 'Previous Experience', multiline: true },
  { key: 'risk', label: 'Risk', multiline: true },
  { key: 'advice', label: 'Advice', multiline: true },
];

function formatDate(isoString: string | null): string {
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

export function KnowledgeBasePage() {
  const { role } = useAuth();
  const { t } = useTranslation();
  const isOwner = role === 'owner';

  const [records, setRecords] = useState<KnowledgeRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Detail Modal
  const [detailRecord, setDetailRecord] = useState<KnowledgeRecord | null>(null);

  // Version History Modal
  const [historyRecord, setHistoryRecord] = useState<KnowledgeRecord | null>(null);
  const [historyItems, setHistoryItems] = useState<KnowledgeVersion[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Propose Revision Modal
  const [revisionTarget, setRevisionTarget] = useState<KnowledgeRecord | null>(null);
  const [revisionDraft, setRevisionDraft] = useState<Record<EditableFieldKey, string>>({
    category: '',
    title: '',
    decision: '',
    reason: '',
    condition_text: '',
    exception_text: '',
    previous_experience: '',
    risk: '',
    advice: '',
    related_entity: '',
  });
  const [changeReason, setChangeReason] = useState('');
  const [revisionError, setRevisionError] = useState<string | null>(null);
  const [submittingRevision, setSubmittingRevision] = useState(false);

  const loadApproved = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await knowledgeApi.getApproved();
      const approvedOnly = (response.records ?? []).filter(
        (record) =>
          record.verification_status === 'approved' && !record.is_revision
      );
      setRecords(approvedOnly);
    } catch (err) {
      setError(
        err instanceof Error
          ? t(err.message)
          : t('Unable to retrieve approved knowledge.')
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadApproved();
  }, [loadApproved]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const record of records) {
      const cat = record.category?.trim();
      if (cat) set.add(cat);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((record) => {
      if (
        selectedCategory !== 'all' &&
        (record.category?.trim() || '') !== selectedCategory
      ) {
        return false;
      }

      if (!q) return true;

      const title = (record.title || '').toLowerCase();
      const decision = (record.decision || '').toLowerCase();
      const entity = (record.related_entity || '').toLowerCase();

      return title.includes(q) || decision.includes(q) || entity.includes(q);
    });
  }, [records, searchQuery, selectedCategory]);

  const handleOpenHistory = async (record: KnowledgeRecord) => {
    setHistoryRecord(record);
    setHistoryItems([]);
    setHistoryError(null);
    setHistoryLoading(true);

    try {
      const response = await approvalApi.getHistory(record.id);
      setHistoryItems(response.history ?? []);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : 'Unable to retrieve version history.'
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleOpenRevision = (record: KnowledgeRecord) => {
    setRevisionTarget(record);
    setRevisionDraft({
      category: record.category ?? '',
      title: record.title ?? '',
      decision: record.decision ?? '',
      reason: record.reason ?? '',
      condition_text: record.condition_text ?? '',
      exception_text: record.exception_text ?? '',
      previous_experience: record.previous_experience ?? '',
      risk: record.risk ?? '',
      advice: record.advice ?? '',
      related_entity: record.related_entity ?? '',
    });
    setChangeReason('');
    setRevisionError(null);
  };

  const handleSubmitRevision = async (event: FormEvent) => {
    event.preventDefault();
    if (!revisionTarget || submittingRevision || !isOwner) return;

    setRevisionError(null);

    if (!changeReason.trim()) {
      setRevisionError('Please provide a reason for this proposed revision.');
      return;
    }

    const payload: KnowledgeRecordUpdateRequest = {
      change_reason: changeReason.trim(),
    };

    let changedCount = 0;
    for (const { key } of REVISION_FORM_FIELDS) {
      const originalVal = (revisionTarget[key] ?? '').trim();
      const nextVal = revisionDraft[key].trim();
      if (nextVal !== originalVal) {
        payload[key] = nextVal || null;
        changedCount += 1;
      }
    }

    if (changedCount === 0) {
      setRevisionError(
        t('Modify at least one knowledge field before submitting a revision.')
      );
      return;
    }

    setSubmittingRevision(true);
    setFeedback(null);

    try {
      const response = await knowledgeApi.proposeRevision(
        revisionTarget.id,
        payload
      );
      setFeedback(
        `${response.message} (Revision ID: ${response.revision.id} is now pending in the Approval Queue.)`
      );
      setRevisionTarget(null);
    } catch (err) {
      setRevisionError(
        err instanceof Error ? t(err.message) : t('Unable to submit knowledge revision.')
      );
    } finally {
      setSubmittingRevision(false);
    }
  };

  return (
    <AppShell title="Knowledge Base">
      <div className="dashboard-stack">
        {/* Header & Search/Filter Toolbar */}
        <section className="card">
          <div className="dashboard-hero" style={{ marginBottom: 18 }}>
            <div>
              <h2 className="dashboard-hero-title">{t('Approved Knowledge Library')}</h2>
              <div className="dashboard-hero-meta">
                <span>
                  {loading
                    ? t('Loading approved records...')
                    : t('Showing {{filtered}} of {{total}} approved records', { filtered: filteredRecords.length, total: records.length })}
                </span>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-outline"
              onClick={() => void loadApproved()}
              disabled={loading}
            >
              <RefreshCw size={16} />
              <span>{loading ? t('Refreshing...') : t('Refresh')}</span>
            </button>
          </div>

          <div className="kb-toolbar">
            <div className="kb-search-wrap">
              <Search size={16} className="kb-search-icon" />
              <input
                type="search"
                className="form-input kb-search-input"
                placeholder={t('Search by title, decision, or related entity...')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label={t('Search approved knowledge')}
              />
            </div>

            <select
              className="form-select"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label={t('Filter by category')}
            >
              <option value="all">{t('All Categories ({{count}})', { count: categories.length })}</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* Feedback & Error Banners */}
        {feedback && (
          <div className="alert alert-success" role="status">
            <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <div style={{ flex: 1 }}>{feedback}</div>
            {isOwner && (
              <Link to="/approvals" className="btn btn-outline">
                {t('Open Approval Queue')}
              </Link>
            )}
          </div>
        )}

        {error && (
          <div className="alert alert-danger" role="alert">
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <div style={{ flex: 1 }}>{error}</div>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => void loadApproved()}
            >
              {t('Retry')}
            </button>
          </div>
        )}

        {/* Content States */}
        {loading ? (
          <div className="kb-grid">
            {[1, 2, 3, 4].map((item) => (
              <div key={item} className="kb-card">
                <div>
                  <div
                    className="skeleton-line"
                    style={{ width: '55%', height: 20, marginBottom: 12 }}
                  />
                  <div
                    className="skeleton-line"
                    style={{ width: '90%', marginBottom: 8 }}
                  />
                  <div className="skeleton-line" style={{ width: '70%' }} />
                </div>
              </div>
            ))}
          </div>
        ) : records.length === 0 ? (
          <div className="card empty-state">
            <BookOpen
              size={32}
              color="var(--text-muted)"
              style={{ marginBottom: 10 }}
            />
            <p style={{ margin: '0 0 6px', fontWeight: 600, color: 'var(--text-primary)' }}>
              {t('No approved knowledge records yet')}
            </p>
            <p style={{ margin: 0 }}>
              {t('Submitted knowledge appears here after an owner approves it in the Approval Queue.')}
            </p>
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="card empty-state">
            <p style={{ margin: '0 0 12px' }}>
              {t('No approved records match your current search or category filter.')}
            </p>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('all');
              }}
            >
              {t('Clear Filters')}
            </button>
          </div>
        ) : (
          <div className="kb-grid">
            {filteredRecords.map((record) => (
              <article key={record.id} className="kb-card">
                <div>
                  <div className="extracted-record-header">
                    <div>
                      <h3 className="extracted-record-title">
                        {record.title || t('Untitled Knowledge Record')}
                      </h3>
                      <div className="activity-item-meta" style={{ marginTop: 6 }}>
                        {record.category && (
                          <span className="endpoint-chip">{record.category}</span>
                        )}
                        <span>
                          {formatDate(record.updated_at || record.created_at)}
                        </span>
                      </div>
                    </div>
                    <span className="status-badge status-approved">{t('approved')}</span>
                  </div>

                  <div className="extracted-fields">
                    {RECORD_FIELDS.map(({ key, label }) => {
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
                </div>

                <div className="kb-card-footer">
                  <div className="kb-card-actions">
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => setDetailRecord(record)}
                    >
                      <Eye size={15} />
                      <span>{t('Details')}</span>
                    </button>

                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => void handleOpenHistory(record)}
                    >
                      <History size={15} />
                      <span>{t('History')}</span>
                    </button>
                  </div>

                  {isOwner && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => handleOpenRevision(record)}
                    >
                      <Edit3 size={15} />
                      <span>{t('Propose Revision')}</span>
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Detailed Record Modal */}
      {detailRecord && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: 680 }}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">
                  {detailRecord.title || 'Untitled Knowledge Record'}
                </h3>
                <div className="activity-item-meta" style={{ marginTop: 4 }}>
                  {detailRecord.category && (
                    <span className="endpoint-chip">{detailRecord.category}</span>
                  )}
                  <span className="status-badge status-approved">
                    {t(detailRecord.verification_status)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: '4px 8px' }}
                onClick={() => setDetailRecord(null)}
                aria-label={t('Close record details')}
              >
                <X size={16} />
              </button>
            </div>

            <div className="extracted-fields" style={{ marginBottom: 16 }}>
              {RECORD_FIELDS.map(({ key, label }) => {
                const value = detailRecord[key];
                if (!value || typeof value !== 'string') return null;
                return (
                  <div key={key}>
                    <div className="extracted-field-label">{t(label)}</div>
                    <div className="extracted-field-value">{value}</div>
                  </div>
                );
              })}
            </div>

            <div
              style={{
                paddingTop: 12,
                borderTop: '1px solid var(--border-subtle)',
                fontSize: '0.82rem',
                color: 'var(--text-muted)',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div>
                {t('Record ID:')} <code>{detailRecord.id}</code>
              </div>
              {detailRecord.source_id && (
                <div>
                  {t('Source ID:')} <code>{detailRecord.source_id}</code>
                </div>
              )}
              <div>{t('Created:')} {formatDate(detailRecord.created_at)}</div>
              {detailRecord.updated_at && (
                <div>{t('Last Updated:')} {formatDate(detailRecord.updated_at)}</div>
              )}
              {detailRecord.approved_at && (
                <div>{t('Approved:')} {formatDate(detailRecord.approved_at)}</div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setDetailRecord(null)}
              >
                Close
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
                <div
                  style={{
                    fontSize: '0.84rem',
                    color: 'var(--text-secondary)',
                    marginTop: 2,
                  }}
                >
                  {historyRecord.title || t('Untitled Knowledge Record')}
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
                {t('No version snapshots were found for this record.')}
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
                        {formatDate(version.created_at)}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: '0.86rem',
                        color: 'var(--text-secondary)',
                        marginBottom: 8,
                      }}
                    >
                      {t('Reason:')} {version.change_reason}
                    </div>
                    {version.record_snapshot?.title && (
                      <div style={{ fontSize: '0.86rem', marginBottom: 4 }}>
                        <strong>{t('Title:')}</strong> {version.record_snapshot.title}
                      </div>
                    )}
                    {version.record_snapshot?.decision && (
                      <div style={{ fontSize: '0.86rem' }}>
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

      {/* Propose Revision Modal (Owner Only) */}
      {revisionTarget && isOwner && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: 680 }}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">{t('Propose Knowledge Revision')}</h3>
                <div
                  style={{
                    fontSize: '0.84rem',
                    color: 'var(--text-secondary)',
                    marginTop: 2,
                  }}
                >
                  {t('Original Record:')} {revisionTarget.title || revisionTarget.id}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: '4px 8px' }}
                onClick={() => setRevisionTarget(null)}
                disabled={submittingRevision}
                aria-label={t('Close revision modal')}
              >
                <X size={16} />
              </button>
            </div>

            <div className="alert alert-warning" style={{ marginBottom: 16 }}>
              <Info size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                {t('Proposed revisions do not overwrite the approved record immediately. They are submitted as pending revisions and require owner approval in the Approval Queue.')}
              </span>
            </div>

            {revisionError && (
              <div className="alert alert-danger" style={{ marginBottom: 16 }}>
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{revisionError}</span>
              </div>
            )}

            <form onSubmit={handleSubmitRevision}>
              <div className="form-group">
                <label className="form-label" htmlFor="revision-change-reason">
                  {t('Change Reason')} *
                </label>
                <input
                  id="revision-change-reason"
                  type="text"
                  className="form-input"
                  value={changeReason}
                  onChange={(e) => setChangeReason(e.target.value)}
                  placeholder={t('Explain why this knowledge record needs an update')}
                  required
                  disabled={submittingRevision}
                />
              </div>

              {REVISION_FORM_FIELDS.map(({ key, label, multiline }) => (
                <div key={key} className="form-group">
                  <label className="form-label" htmlFor={`rev-${key}`}>
                    {t(label)}
                  </label>
                  {multiline ? (
                    <textarea
                      id={`rev-${key}`}
                      className="form-textarea"
                      style={{ minHeight: 80 }}
                      value={revisionDraft[key]}
                      onChange={(e) =>
                        setRevisionDraft((prev) => ({
                          ...prev,
                          [key]: e.target.value,
                        }))
                      }
                      disabled={submittingRevision}
                    />
                  ) : (
                    <input
                      id={`rev-${key}`}
                      type="text"
                      className="form-input"
                      value={revisionDraft[key]}
                      onChange={(e) =>
                        setRevisionDraft((prev) => ({
                          ...prev,
                          [key]: e.target.value,
                        }))
                      }
                      disabled={submittingRevision}
                    />
                  )}
                </div>
              ))}

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setRevisionTarget(null)}
                  disabled={submittingRevision}
                >
                  {t('Cancel')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submittingRevision}
                >
                  {submittingRevision ? (
                    <>
                      <Loader2 size={16} className="spin" />
                      <span>{t('Submitting Revision...')}</span>
                    </>
                  ) : (
                    <span>{t('Submit Revision for Approval')}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
