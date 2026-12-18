import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  Clock,
  FilePlus2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { approvalApi, knowledgeApi } from '../services';
import type { BusinessEntity, KnowledgeRecord } from '../types';

type ActivityFilter = 'all' | 'approved' | 'pending' | 'revisions';

function formatDate(isoString: string | null): string {
  if (!isoString) return 'Unknown date';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function DashboardPage() {
  const { activeBusiness, role } = useAuth();
  const { t } = useTranslation();

  const [approvedRecords, setApprovedRecords] = useState<KnowledgeRecord[]>([]);
  const [pendingRecords, setPendingRecords] = useState<KnowledgeRecord[]>([]);
  const [entities, setEntities] = useState<BusinessEntity[]>([]);
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const isOwner = role === 'owner';

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const [approvedRes, entitiesRes, pendingRes] = await Promise.all([
        knowledgeApi.getApproved(),
        knowledgeApi.getEntities(),
        isOwner ? approvalApi.getPending() : Promise.resolve(null),
      ]);

      setApprovedRecords(approvedRes.records ?? []);
      setEntities(entitiesRes.entities ?? []);
      setPendingRecords(pendingRes?.records ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? t(err.message) : t('Failed to load dashboard data.')
      );
    } finally {
      setLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const verifiedEntitiesCount = useMemo(
    () => entities.filter((e) => e.verification_status === 'verified').length,
    [entities]
  );

  const allActivity = useMemo(() => {
    const byId = new Map<string, KnowledgeRecord>();
    for (const record of [...pendingRecords, ...approvedRecords]) {
      if (!byId.has(record.id)) {
        byId.set(record.id, record);
      }
    }

    return Array.from(byId.values()).sort((a, b) => {
      const timeA = new Date(a.updated_at || a.created_at).getTime();
      const timeB = new Date(b.updated_at || b.created_at).getTime();
      return timeB - timeA;
    });
  }, [approvedRecords, pendingRecords]);

  const filteredActivity = useMemo(() => {
    return allActivity
      .filter((record) => {
        if (activityFilter === 'approved') return record.verification_status === 'approved';
        if (activityFilter === 'pending') return record.verification_status === 'pending';
        if (activityFilter === 'revisions') return Boolean(record.is_revision);
        return true;
      })
      .slice(0, 6);
  }, [allActivity, activityFilter]);

  const entityProgressPct = entities.length
    ? Math.round((verifiedEntitiesCount / entities.length) * 100)
    : 0;

  return (
    <AppShell title="Dashboard">
      <div className="dashboard-stack">
        {/* Welcome Banner */}
        <section className="card dashboard-welcome-card">
          <div className="dashboard-welcome-main">
            <div className="dashboard-welcome-top">
              <h2 className="dashboard-hero-title">
                {activeBusiness ? activeBusiness.name : t('Your Business Workspace')}
              </h2>
              {role && <span className="role-badge">{t(role)}</span>}
            </div>
            {activeBusiness?.description && (
              <p className="dashboard-welcome-desc">{activeBusiness.description}</p>
            )}
            <div className="dashboard-status-pills">
              <span className="dashboard-status-pill">
                <span className="status-dot-violet" aria-hidden="true" />
                {t('Knowledge Intelligence')}
              </span>
              <span className="dashboard-status-pill">
                <span className="status-dot-cyan" aria-hidden="true" />
                {t('Role-Scoped Access')}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-outline"
            onClick={() => void loadDashboard()}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? 'spin' : ''} />
            <span>{loading ? t('Refreshing...') : t('Refresh')}</span>
          </button>
        </section>

        {/* Error Banner */}
        {error && (
          <div className="alert alert-danger" role="alert">
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <div style={{ flex: 1 }}>
              <strong>{t('Unable to load dashboard metrics:')}</strong> {error}
            </div>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => void loadDashboard()}
            >
              {t('Retry')}
            </button>
          </div>
        )}

        {/* KPI Cards */}
        <section className="stats-grid" aria-label={t('Knowledge summary metrics')}>
          <div className="stat-card kpi-card kpi-violet">
            <div className="stat-card-header">
              <span>{t('Approved Knowledge')}</span>
              <span className="stat-icon stat-icon-indigo">
                <CheckCircle2 size={18} />
              </span>
            </div>
            {loading ? (
              <div className="skeleton-line" style={{ width: '45%', height: 34 }} />
            ) : (
              <div className="stat-value">{approvedRecords.length}</div>
            )}
            <svg
              className="kpi-sparkline"
              viewBox="0 0 120 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M2 20 L24 16 L46 18 L70 10 L94 12 L118 4"
                stroke="rgba(167, 139, 250, 0.75)"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <div className="stat-subtext">{t('Approved business knowledge')}</div>
          </div>

          <div className="stat-card kpi-card kpi-amber">
            <div className="stat-card-header">
              <span>{t('Pending Approvals')}</span>
              <span className="stat-icon stat-icon-amber">
                <Clock size={18} />
              </span>
            </div>
            {loading ? (
              <div className="skeleton-line" style={{ width: '45%', height: 34 }} />
            ) : isOwner ? (
              <div className="kpi-value-row">
                <div className="stat-value">{pendingRecords.length}</div>
                {pendingRecords.length > 0 && (
                  <span className="kpi-attention-pill">{t('Requires Attention')}</span>
                )}
              </div>
            ) : (
              <div className="stat-value" style={{ fontSize: '1.25rem', paddingTop: 6 }}>
                {t('Owner only')}
              </div>
            )}
            <div className="kpi-progress-track">
              <div
                className="kpi-progress-fill amber"
                style={{ width: isOwner && pendingRecords.length > 0 ? '65%' : '0%' }}
              />
            </div>
            <div className="stat-subtext">
              {isOwner
                ? t('Awaiting owner review')
                : t('Approval queue is restricted to business owners')}
            </div>
          </div>

          <div className="stat-card kpi-card kpi-cyan">
            <div className="stat-card-header">
              <span>{t('Verified Entities')}</span>
              <span className="stat-icon stat-icon-emerald">
                <Building2 size={18} />
              </span>
            </div>
            {loading ? (
              <div className="skeleton-line" style={{ width: '45%', height: 34 }} />
            ) : (
              <div className="stat-value">{verifiedEntitiesCount}</div>
            )}
            <div className="kpi-progress-track">
              <div
                className="kpi-progress-fill cyan"
                style={{ width: `${entityProgressPct}%` }}
              />
            </div>
            <div className="stat-subtext">
              {isOwner && !loading
                ? t('Out of {{count}} total business entities', { count: entities.length })
                : t('Verified business entities')}
            </div>
          </div>
        </section>

        {/* Recent Activity & Quick Shortcuts */}
        <section className="dashboard-grid">
          <div className="card">
            <div className="section-header" style={{ flexWrap: 'wrap', gap: 10 }}>
              <h3 className="section-title">{t('Recent Knowledge Activity')}</h3>
              <Link to="/knowledge" className="dashboard-view-all">
                {t('View all')}
              </Link>
            </div>

            <div className="activity-filter-tabs" role="tablist" aria-label={t('Filter activity')}>
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'approved', label: 'Approved' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'revisions', label: 'Revisions' },
                ] as { id: ActivityFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activityFilter === tab.id}
                  onClick={() => setActivityFilter(tab.id)}
                  className={`activity-filter-tab ${activityFilter === tab.id ? 'active' : ''}`}
                >
                  {t(tab.label)}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="activity-list">
                {[1, 2, 3].map((item) => (
                  <div key={item} className="activity-item">
                    <div style={{ width: '100%' }}>
                      <div className="skeleton-line" style={{ width: '60%', marginBottom: 8 }} />
                      <div className="skeleton-line" style={{ width: '40%', height: 12 }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredActivity.length === 0 ? (
              <div className="empty-state">
                <p style={{ margin: '0 0 12px' }}>
                  {allActivity.length === 0
                    ? t('No knowledge records found for this business yet.')
                    : t('No records match the selected filter.')}
                </p>
                {allActivity.length === 0 && (
                  <Link to="/submit" className="btn btn-primary">
                    <FilePlus2 size={16} />
                    <span>{t('Submit First Knowledge')}</span>
                  </Link>
                )}
              </div>
            ) : (
              <div className="activity-list">
                {filteredActivity.map((record) => (
                  <div key={record.id} className="activity-item">
                    <div className="activity-item-main">
                      <p className="activity-item-title">
                        {record.title || t('Untitled Knowledge Record')}
                      </p>
                      <div className="activity-item-meta">
                        {record.category && <span>{record.category}</span>}
                        {record.related_entity && <span>• {record.related_entity}</span>}
                        {record.is_revision && <span className="role-badge">{t('Revision')}</span>}
                        <span>• {formatDate(record.updated_at || record.created_at)}</span>
                      </div>
                    </div>
                    <span
                      className={`status-badge ${
                        record.verification_status === 'approved'
                          ? 'status-approved'
                          : 'status-pending'
                      }`}
                    >
                      {t(record.verification_status)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <div className="section-header">
              <h3 className="section-title">{t('Quick Shortcuts')}</h3>
            </div>

            <div className="shortcuts-grid">
              <Link to="/submit" className="shortcut-card">
                <div className="shortcut-left">
                  <span className="stat-icon stat-icon-indigo">
                    <FilePlus2 size={18} />
                  </span>
                  <div>
                    <div className="shortcut-title">{t('Submit Knowledge')}</div>
                    <div className="shortcut-desc">
                      {t('Capture notes and extract structured decisions')}
                    </div>
                  </div>
                </div>
                <ArrowRight size={16} color="var(--text-muted)" />
              </Link>

              <Link to="/knowledge" className="shortcut-card">
                <div className="shortcut-left">
                  <span className="stat-icon stat-icon-emerald">
                    <BookOpen size={18} />
                  </span>
                  <div>
                    <div className="shortcut-title">{t('Knowledge Base')}</div>
                    <div className="shortcut-desc">
                      {t('Browse approved records and version history')}
                    </div>
                  </div>
                </div>
                <ArrowRight size={16} color="var(--text-muted)" />
              </Link>

              {isOwner && (
                <Link to="/approvals" className="shortcut-card">
                  <div className="shortcut-left">
                    <span className="stat-icon stat-icon-amber">
                      <Clock size={18} />
                    </span>
                    <div>
                      <div className="shortcut-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span>{t('Approval Queue')}</span>
                        {pendingRecords.length > 0 && (
                          <span className="sidebar-amber-badge">{pendingRecords.length}</span>
                        )}
                      </div>
                      <div className="shortcut-desc">
                        {t('Review pending records and proposed revisions')}
                      </div>
                    </div>
                  </div>
                  <ArrowRight size={16} color="var(--text-muted)" />
                </Link>
              )}

              <Link to="/chatbot" className="shortcut-card shortcut-card-featured">
                <div className="shortcut-left">
                  <span className="stat-icon stat-icon-indigo">
                    <Sparkles size={18} />
                  </span>
                  <div>
                    <div className="shortcut-title">{t('AI Chatbot')}</div>
                    <div className="shortcut-desc">
                      {t('Ask questions grounded in approved knowledge')}
                    </div>
                  </div>
                </div>
                <ArrowRight size={16} color="var(--accent-primary)" />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
