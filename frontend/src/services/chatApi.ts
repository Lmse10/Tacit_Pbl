import { apiClient } from '../lib/apiClient';
import type { ChatAskRequest, ChatAskResponse } from '../types';

export const chatApi = {
  /** POST /chat/audio/transcribe */
  transcribeAudio: (audio: Blob, filename: string, language: 'kn' | 'en' | 'auto') => {
    const form = new FormData();
    form.append('file', audio, filename);
    form.append('language', language);
    return apiClient.postForm<{
      blocked: boolean;
      message?: string;
      original_transcript: string;
      english_question: string | null;
      detected_language: 'kn' | 'en' | 'mixed' | 'unknown';
      warning: string | null;
      translation_valid: boolean;
      translation_error?: string | null;
    }>('/chat/audio/transcribe', form);
  },

  /** POST /chat/audio/translate */
  translateAudioTranscript: (originalTranscript: string, language: 'kn' | 'en' | 'auto') =>
    apiClient.post<{
      blocked: boolean;
      message?: string;
      original_transcript: string;
      english_question: string | null;
      detected_language: 'kn' | 'en' | 'mixed' | 'unknown';
      warning: string | null;
      translation_valid: boolean;
      translation_error: string | null;
    }>('/chat/audio/translate', { original_transcript: originalTranscript, language }),

  /** POST /chat/ask */
  ask: (payload: ChatAskRequest) =>
    apiClient.post<ChatAskResponse>('/chat/ask', payload),
};
