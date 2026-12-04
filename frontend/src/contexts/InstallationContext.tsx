import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Installation } from '@shared/types';
import { useAuth } from './AuthContext';

interface InstState {
  installations: Installation[];
  selectedId: string | null;
  selected: Installation | null;
  select: (id: string) => void;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

const Ctx = createContext<InstState | null>(null);
const KEY = 'gm_selected_installation';

export function InstallationProvider({ children }: { children: ReactNode }) {
  const { api, status, has } = useAuth();
  const [installations, setInstallations] = useState<Installation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (status !== 'authenticated' || !has('installations:view')) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    api
      .listInstallations()
      .then((list) => {
        if (!alive) return;
        setInstallations(list);
        setError(null);
        setSelectedId((cur) => (cur && list.some((i) => i.id === cur) ? cur : (list[0]?.id ?? null)));
      })
      .catch((e: Error) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [api, status, has, tick]);

  const select = (id: string) => {
    setSelectedId(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {
      /* */
    }
  };

  return (
    <Ctx.Provider
      value={{ installations, selectedId, selected: installations.find((i) => i.id === selectedId) ?? null, select, loading, error, reload: () => setTick((t) => t + 1) }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useInstallations(): InstState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useInstallations debe usarse dentro de InstallationProvider');
  return v;
}
