'use client';
import { createContext, useContext, type ReactNode } from 'react';
import type { Look } from '../../api/src/domain/look';
import { siteName } from '../lib/look';

const Context = createContext<Look>({});
export const useLook = () => useContext(Context);
export const LookProvider = ({ look, children }: { look: Look; children: ReactNode }) => <Context.Provider value={look}>{children}</Context.Provider>;

/** The site's name in capitals, with its last word in the accent color. */
export function BrandName() {
  const words = siteName(useLook()).toUpperCase().split(' '), last = words.pop();
  return <>{words.length > 0 && `${words.join(' ')} `}<strong>{last}</strong></>;
}
