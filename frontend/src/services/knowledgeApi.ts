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
  DuplicateKnowledge,
} from '../types';

export const knowledgeApi = {
  /** POST /knowledge/audio/transcribe */
  transcribeAudio: (audio: Blob, filename: string) => {
    const form = new FormData();
    form.append('file', audio, filename);
    return apiClient.postForm<{
      original_transcript: string;
      english_translation: string;
      language: 'english' | 'kannada' | 'mixed' | 'uncertain';
      confidence: 'high' | 'medium' | 'low' | 'unknown';
      warning: string | null;
      translation_valid: boolean;
      translation_error?: string | null;
    }>('/knowledge/audio/transcribe', form);
  },
  /** POST /knowledge/audio/translate */
  translateAudioTranscript: (originalTranscript: string, language: 'kn' | 'en' | 'auto' = 'kn') =>
    apiClient.post<{
      original_transcript: string;
      english_translation: string;
      language: 'english' | 'kannada' | 'mixed' | 'uncertain';
      translation_valid: boolean;
      translation_error: string | null;
      warning: string | null;
    }>('/knowledge/audio/translate', { original_transcript: originalTranscript, language }),
  /** POST /knowledge/duplicates/check */
  checkDuplicate: (rawText: string) =>
    apiClient.post<{ duplicate: DuplicateKnowledge | null }>('/knowledge/duplicates/check', { raw_text: rawText }),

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
    original_transcript?: string;
    allow_duplicate?: boolean;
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
