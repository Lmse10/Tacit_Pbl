import { apiClient } from '../lib/apiClient';
import type {
  ApprovalDecisionRequest,
  ApprovalDecisionResponse,
  KnowledgeHistoryResponse,
  PendingKnowledgeResponse,
} from '../types';

export const approvalApi = {
  /** GET /approval/pending */
  getPending: () => apiClient.get<PendingKnowledgeResponse>('/approval/pending'),

  /** PATCH /approval/{record_id} */
  decide: (recordId: string, payload: ApprovalDecisionRequest) =>
    apiClient.patch<ApprovalDecisionResponse>(`/approval/${recordId}`, payload),

  /** GET /approval/history/{record_id} */
  getHistory: (recordId: string) =>
    apiClient.get<KnowledgeHistoryResponse>(`/approval/history/${recordId}`),
};
