'use client';
// Whether the season on screen is a manager season, where owners choose and nobody votes. For words that mean something else there.
import { createContext, useContext, type ReactNode } from 'react';

const Context = createContext(false);
export const Managed = ({ on, children }: { on: boolean; children: ReactNode }) => <Context.Provider value={on}>{children}</Context.Provider>;
export const useManaged = () => useContext(Context);
