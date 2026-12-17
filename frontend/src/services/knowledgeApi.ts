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
