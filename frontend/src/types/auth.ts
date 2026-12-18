export type BusinessRole = 'owner' | 'successor' | 'employee' | 'admin';

export interface BusinessProfile {
  id: string;
  name: string;
  business_type: string | null;
  description: string | null;
  created_at: string;
  role: BusinessRole;
}

export interface BusinessProfileResponse {
  message: string;
  businesses: BusinessProfile[];
}
