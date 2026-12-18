import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured, supabase } from '../lib/supabase';
import { useTranslation } from 'react-i18next';
import { businessApi } from '../services';
import type { BusinessProfile, BusinessRole } from '../types';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  businesses: BusinessProfile[];
  activeBusiness: BusinessProfile | null;
  role: BusinessRole | null;
  isLoading: boolean;
  isConfigured: boolean;
  businessError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<{ needsEmailConfirmation: boolean }>;
  signOut: () => Promise<void>;
  refreshBusinessProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [session, setSession] = useState<Session | null>(null);
  const [businesses, setBusinesses] = useState<BusinessProfile[]>([]);
  const [businessError, setBusinessError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(supabase));

  const loadBusinessProfile = useCallback(async () => {
    try {
      setBusinessError(null);
      const response = await businessApi.getProfile();
      setBusinesses(response.businesses ?? []);
    } catch (error) {
      setBusinesses([]);
      setBusinessError(
        error instanceof Error ? t(error.message) : t('Unable to load business profile')
      );
    }
  }, [t]);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      const currentSession = data.session ?? null;
      setSession(currentSession);
      if (currentSession) {
        await loadBusinessProfile();
      }
      if (mounted) {
        setIsLoading(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession) {
        void loadBusinessProfile();
      } else {
        setBusinesses([]);
        setBusinessError(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadBusinessProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    const client = getSupabaseClient();
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) {
      throw error;
    }
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    const client = getSupabaseClient();
    const { data, error } = await client.auth.signUp({ email, password });
    if (error) {
      throw error;
    }
    return {
      needsEmailConfirmation: !data.session,
    };
  }, []);

  const signOut = useCallback(async () => {
    const client = getSupabaseClient();
    const { error } = await client.auth.signOut();
    if (error) {
      throw error;
    }
    setBusinesses([]);
    setBusinessError(null);
  }, []);

  const activeBusiness = businesses[0] ?? null;
  const role = activeBusiness?.role ?? null;

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      businesses,
      activeBusiness,
      role,
      isLoading,
      isConfigured: isSupabaseConfigured,
      businessError,
      signIn,
      signUp,
      signOut,
      refreshBusinessProfile: loadBusinessProfile,
    }),
    [
      session,
      businesses,
      activeBusiness,
      role,
      isLoading,
      businessError,
      signIn,
      signUp,
      signOut,
      loadBusinessProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
