import React from 'react';
import type { ComponentType } from 'react';

export interface AppDefinition {
  id: string;
  name: string;
  icon: React.ReactNode;
  component: ComponentType<AppProps>;
  category?: string;
  searchTerms?: string;
  defaultWidth: number;
  defaultHeight: number;
  minWidth?: number;
  minHeight?: number;
  singleton?: boolean; // only one instance at a time
  fileAssociations?: string[]; // mime type prefixes or extensions
}

export type CodeRunResult = { ok: boolean; output: string; programError?: boolean };

export interface AppProps {
  windowId: string;
  assistantFreshSheet?: boolean;
  assistantRun?: boolean;
  assistantRunSignal?: AbortSignal;
  onAssistantRunResult?: (result: CodeRunResult) => void;
  initialFile?: {
    uuid: string;
    name: string;
    content: string;
    mimeType: string;
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: any;
}

export type AppRegistry = Record<string, AppDefinition>;
