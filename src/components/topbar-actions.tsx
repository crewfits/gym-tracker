"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const TopbarActionsTarget = createContext<HTMLDivElement | null>(null);

export function TopbarActions({ children }: { children: ReactNode }) {
  const target = useContext(TopbarActionsTarget);
  return target ? createPortal(children, target) : null;
}

export const TopbarInfoTarget = createContext<HTMLDivElement | null>(null);

export function TopbarInfo({ children }: { children: ReactNode }) {
  const target = useContext(TopbarInfoTarget);
  return target ? createPortal(children, target) : null;
}
