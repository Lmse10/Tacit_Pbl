import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  RefreshCw,
  Search,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { useAuth } from '../context/AuthContext';
import { knowledgeApi } from '../services';
import { useTranslation } from 'react-i18next';
import type { BusinessEntity, EntityType, EntityVerificationStatus } from '../types';

type TypeFilter = 'all' | EntityType;
type StatusFilter = 'all' | EntityVerificationStatus;

function formatDate(iso: string | null): string {
  if (!iso) return 'Unknown date';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown date';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function EntitiesPage() {
  const { role } = useAuth();
  const { t } = useTranslation();
  const isOwner = role === 'owner';

  const [entities, setEntities] = useState<BusinessEntity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [selectedEntity, setSelectedEntity] = useState<BusinessEntity | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    entity: BusinessEntity;
    status: 'verified' | 'rejected';
  } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const loadEntities = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await knowledgeApi.getEntities();
      setEntities(res.entities ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Failed to load entities.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEntities();
  }, [loadEntities]);

  const filteredEntities = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entities.filter((ent) => {
      if (q && !ent.name.toLowerCase().includes(q)) return false;
      if (typeFilter !== 'all' && ent.entity_type !== typeFilter) return false;
      if (isOwner && statusFilter !== 'all' && ent.verification_status !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [entities, search, typeFilter, statusFilter, isOwner]);

  const handleConfirmVerify = async () => {
    if (!confirmAction || actionLoading) return;
    setActionLoading(true);
    setNotice(null);
    try {
      await knowledgeApi.verifyEntity(confirmAction.entity.id, {
        status: confirmAction.status,
      });
      setNotice({
        type: 'success',
        text: t('Entity "{{name}}" marked as {{status}}.', {
          name: confirmAction.entity.name,
          status: t(confirmAction.status),
        }),
      });
      setConfirmAction(null);
      await loadEntities();
    } catch (err) {
      setNotice({
        type: 'danger',
        text: err instanceof Error ? t(err.message) : t('Failed to update entity status.'),
      });
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <AppShell title="Entities">
      <div className="dashboard-stack">
        <section className="card">
          <div className="placeholder-header">
            <div>
              <h2 className="placeholder-title">{t('Entities')}</h2>
              <p className="placeholder-subtitle">
                {t('View customers, suppliers, and products referenced in business knowledge')}
                {isOwner ? ` ${t('and verify or reject pending entities.')}` : '.'}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void loadEntities()}
              disabled={loading}
            >
              <RefreshCw size={15} /> {t('Refresh')}
            </button>
          </div>

          {notice && (
            <div
              className={`alert ${notice.type === 'success' ? 'alert-success' : 'alert-danger'}`}
              style={{ marginBottom: 16 }}
            >
              {notice.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
              <span>{notice.text}</span>
            </div>
          )}

          {/* Filters */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              marginBottom: 20,
              alignItems: 'center',
            }}
          >
            <div style={{ position: 'relative', flex: '1 1 240px' }}>
              <Search
                size={16}
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                }}
              />
              <input
                type="text"
                className="form-input"
                style={{ paddingLeft: 36, width: '100%' }}
                placeholder={t('Search entities by name...')}
                aria-label={t('Search entities by name...')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              className="form-select"
              style={{ width: 'auto', minWidth: 150 }}
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
              aria-label={t('Filter by entity type')}
            >
              <option value="all">{t('All Types')}</option>
              <option value="customer">{t('Customers')}</option>
              <option value="supplier">{t('Suppliers')}</option>
              <option value="product">{t('Products')}</option>
            </select>

            {isOwner && (
              <select
                className="form-select"
                style={{ width: 'auto', minWidth: 150 }}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                aria-label={t('Filter by verification status')}
              >
                <option value="all">{t('All Statuses')}</option>
                <option value="pending">{t('Pending')}</option>
                <option value="verified">{t('Verified')}</option>
                <option value="rejected">{t('Rejected')}</option>
              </select>
            )}
          </div>

          {/* Loading Skeleton */}
          {loading && (
            <div style={{ display: 'grid', gap: 12 }}>
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="card"
                  style={{ height: 84, background: 'var(--bg-app)', opacity: 0.7 }}
                />
              ))}
            </div>
          )}

          {/* Error State */}
          {!loading && error && (
            <div className="alert alert-danger" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertCircle size={18} />
                <span>{error}</span>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void loadEntities()}
              >
                {t('Retry')}
              </button>
            </div>
          )}

          {/* Empty State */}
          {!loading && !error && entities.length === 0 && (
            <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)' }}>
              <Building2 size={32} style={{ marginBottom: 8, opacity: 0.6 }} />
              <p style={{ margin: 0, fontWeight: 500 }}>{t('No entities found for your business.')}</p>
            </div>
          )}

          {/* No Filter Matches */}
          {!loading && !error && entities.length > 0 && filteredEntities.length === 0 && (
            <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-muted)' }}>
              <p style={{ margin: 0 }}>{t('No entities match your current search or filters.')}</p>
            </div>
          )}

          {/* Entity List */}
          {!loading && !error && filteredEntities.length > 0 && (
            <div style={{ display: 'grid', gap: 12 }}>
              {filteredEntities.map((ent) => (
                <div
                  key={ent.id}
                  style={{
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    padding: '1rem 1.25rem',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                    background: 'var(--bg-surface)',
                  }}
                >
                  <div style={{ flex: '1 1 280px' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: '0.98rem', color: 'var(--text-primary)' }}>
                        {ent.name}
                      </strong>
                      <span className="role-badge">{t(ent.entity_type)}</span>
                      <span
                        className="role-badge"
                        style={{
                          background:
                            ent.verification_status === 'verified'
                              ? 'var(--success-bg)'
                              : ent.verification_status === 'rejected'
                              ? 'var(--danger-bg)'
                              : 'var(--warning-bg)',
                          color:
                            ent.verification_status === 'verified'
                              ? 'var(--success-text)'
                              : ent.verification_status === 'rejected'
                              ? 'var(--danger-text)'
                              : 'var(--warning-text)',
                        }}
                      >
                        {t(ent.verification_status)}
                      </span>
                    </div>
                    {ent.description && (
                      <p style={{ margin: '6px 0 4px', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                        {ent.description}
                      </p>
                    )}
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {t('Created')} {formatDate(ent.created_at)}
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setSelectedEntity(ent)}
                    >
                      {t('Details')}
                    </button>
                    {isOwner && ent.verification_status === 'pending' && (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => setConfirmAction({ entity: ent, status: 'verified' })}
                        >
                          <CheckCircle2 size={15} /> {t('Verify')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ color: 'var(--danger-text)' }}
                          onClick={() => setConfirmAction({ entity: ent, status: 'rejected' })}
                        >
                          <XCircle size={15} /> {t('Reject')}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Details Modal */}
      {selectedEntity && (
        <div className="modal-backdrop" onClick={() => setSelectedEntity(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{selectedEntity.name}</h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              {t('Type:')} <strong>{t(selectedEntity.entity_type)}</strong> · {t('Status:')}{' '}
              <strong>{t(selectedEntity.verification_status)}</strong> · {t('Created:')}{' '}
              {formatDate(selectedEntity.created_at)}
            </p>
            {selectedEntity.description && (
              <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                {selectedEntity.description}
              </p>
            )}
            <div style={{ marginTop: 12 }}>
              <strong style={{ fontSize: '0.85rem' }}>{t('Details JSON')}</strong>
              <pre
                style={{
                  marginTop: 6,
                  padding: 12,
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-app)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '0.8rem',
                  overflowX: 'auto',
                }}
              >
                {JSON.stringify(selectedEntity.details ?? {}, null, 2)}
              </pre>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSelectedEntity(null)}
              >
                {t('Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Verify/Reject Modal */}
      {confirmAction && (
        <div className="modal-backdrop" onClick={() => !actionLoading && setConfirmAction(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>
              {confirmAction.status === 'verified' ? t('Verify Entity') : t('Reject Entity')}
            </h3>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              {t('Are you sure you want to mark')}{' '}
              <strong>{confirmAction.entity.name}</strong> as{' '}
                <strong>{t(confirmAction.status)}</strong>?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={actionLoading}
                onClick={() => setConfirmAction(null)}
              >
                {t('Cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={actionLoading}
                onClick={() => void handleConfirmVerify()}
              >
                {actionLoading ? 'Updating...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
