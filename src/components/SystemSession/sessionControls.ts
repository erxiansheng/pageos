import { createContext, useContext } from 'react';

type PowerAction = 'shutdown' | 'restart';

export const SessionControls = createContext<{
  showGuide: () => void;
  power: (action: PowerAction) => void;
}>({ showGuide: () => {}, power: () => {} });

export const useSessionControls = () => useContext(SessionControls);
