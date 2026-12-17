import { apiClient } from '../lib/apiClient';
import type {
  ApprovedKnowledgeResponse,
  BusinessEntitiesResponse,
  EntityVerificationRequest,
  EntityVerificationResponse,
  KnowledgeRecordCreateRequest,
  KnowledgeRecordCreateResponse,
  KnowledgeRecordUpdateRequest,
  KnowledgeRevisionResponse,
  KnowledgeSubmissionRequest,
  KnowledgeSubmissionResponse,
} from '../types';

export const knowledgeApi = {
  /** POST /knowledge/submit */
  submit: (payload: KnowledgeSubmissionRequest) =>
    apiClient.post<KnowledgeSubmissionResponse>('/knowledge/submit', payload),

  /** POST /knowledge/capture/analyze */
  captureAnalyze: (payload: {
    source_type: string;
    raw_text: string;
    qa_history: { question: string; answer: string }[];
  }) =>
    apiClient.post<{
      needs_clarification: boolean;
      follow_up_question: string | null;
      missing_fields: string[];
      questions_asked: number;
      max_questions: number;
    }>('/knowledge/capture/analyze', payload),

  /** POST /knowledge/capture/complete */
  captureComplete: (payload: {
    source_type: string;
    raw_text: string;
    qa_history: { question: string; answer: string }[];
  }) =>
    apiClient.post<KnowledgeSubmissionResponse>('/knowledge/capture/complete', payload),

  /** POST /knowledge/records */
  createRecord: (payload: KnowledgeRecordCreateRequest) =>
    apiClient.post<KnowledgeRecordCreateResponse>('/knowledge/records', payload),

  /** GET /knowledge/approved */
  getApproved: () => apiClient.get<ApprovedKnowledgeResponse>('/knowledge/approved'),

  /** PUT /knowledge/records/{record_id} */
  proposeRevision: (recordId: string, payload: KnowledgeRecordUpdateRequest) =>
    apiClient.put<KnowledgeRevisionResponse>(`/knowledge/records/${recordId}`, payload),

  /** GET /knowledge/entities */
  getEntities: () => apiClient.get<BusinessEntitiesResponse>('/knowledge/entities'),

  /** PUT /knowledge/entities/{entity_id}/verify */
  verifyEntity: (entityId: string, payload: EntityVerificationRequest) =>
    apiClient.put<EntityVerificationResponse>(
      `/knowledge/entities/${entityId}/verify`,
      payload
    ),
};
