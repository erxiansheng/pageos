import React from 'react';

export type WindowState = 'normal' | 'minimized' | 'maximized' | 'snap-left' | 'snap-right' | 'snap-topleft' | 'snap-topright' | 'snap-bottomleft' | 'snap-bottomright';

export interface WindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WindowInstance {
  id: string;
  appId: string;
  title: string;
  icon: React.ReactNode;
  state: WindowState;
  rect: WindowRect;
  prevRect: WindowRect; // rect before maximize/snap
  zIndex: number;
  isClosing: boolean;
  isMinimizing: boolean;
  stateBeforeMinimize?: Exclude<WindowState, 'minimized'>;
  isRestoring?: boolean;
  props?: Record<string, unknown>; // app-specific initial props
}
