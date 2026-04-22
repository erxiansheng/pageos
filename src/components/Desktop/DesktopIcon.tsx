import React from 'react';

interface Props {
  icon: string;
  label: string;
  onOpen: () => void;
}

export const DesktopIcon: React.FC<Props> = ({ icon, label, onOpen }) => {
  return (
    <div className="desktop-icon" onDoubleClick={onOpen}>
      <span style={{ fontSize: 32 }}>{icon}</span>
      <span style={{ fontSize: 11, lineHeight: '14px', textAlign: 'center' }}>
        {label}
      </span>
    </div>
  );
};
