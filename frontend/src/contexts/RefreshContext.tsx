import { createContext, useContext, useState, type ReactNode } from 'react';

/** Señal de "Actualizar" global del encabezado. Las páginas la incluyen en sus dependencias. */
const Ctx = createContext<{ signal: number; refresh: () => void }>({ signal: 0, refresh: () => {} });

export function RefreshProvider({ children }: { children: ReactNode }) {
  const [signal, setSignal] = useState(0);
  return <Ctx.Provider value={{ signal, refresh: () => setSignal((s) => s + 1) }}>{children}</Ctx.Provider>;
}
export const useRefresh = () => useContext(Ctx);
