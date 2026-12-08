// Line icons, 20 px, drawn with the current text colour.

import type { ReactNode } from 'react';

function Icon({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <svg className="icon" viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {children}
    </svg>
  );
}

export const PlusIcon = () => <Icon><path d="M10 4v12M4 10h12" /></Icon>;
export const MinusIcon = () => <Icon><path d="M4 10h12" /></Icon>;
export const UndoIcon = () => <Icon><path d="M7 5 3.5 8.5 7 12" /><path d="M4 8.5h8a4 4 0 0 1 0 8H9" /></Icon>;
export const RedoIcon = () => <Icon><path d="m13 5 3.5 3.5L13 12" /><path d="M16 8.5H8a4 4 0 0 0 0 8h3" /></Icon>;
export const TrashIcon = () => <Icon><path d="M4 6h12M8 6V4h4v2M6 6l.8 10h6.4L14 6" /></Icon>;
export const PenIcon = () => <Icon><path d="M4 16l1-4 8-8 3 3-8 8-4 1Z" /><path d="m11 6 3 3" /></Icon>;
export const CheckIcon = () => <Icon><path d="m4.5 10.5 3.5 3.5 7.5-8" /></Icon>;
export const CrossIcon = () => <Icon><path d="m5 5 10 10M15 5 5 15" /></Icon>;
export const AlertIcon = () => <Icon><path d="M10 3.5 2.8 16h14.4L10 3.5Z" /><path d="M10 8.5v3.5M10 14.2v.1" /></Icon>;
export const CompassIcon = () => <Icon><path d="m10 2.8 3 7.2h-6l3-7.2Z" fill="currentColor" /><path d="m7 10 3 7.2 3-7.2" /></Icon>;
export const TurnLeftIcon = () => <Icon><path d="M5 7.5A6 6 0 1 1 4 11" /><path d="M4.5 3.5V7.5H8.5" /></Icon>;
export const TurnRightIcon = () => <Icon><path d="M15 7.5A6 6 0 1 0 16 11" /><path d="M15.5 3.5V7.5H11.5" /></Icon>;
export const FrameIcon = () => <Icon><path d="M3.5 7V3.5H7M13 3.5h3.5V7M16.5 13v3.5H13M7 16.5H3.5V13" /><circle cx="10" cy="10" r="2" /></Icon>;
export const SunIcon = () => <Icon><circle cx="10" cy="10" r="3.2" /><path d="M10 2.5v1.6M10 15.9v1.6M2.5 10h1.6M15.9 10h1.6M4.7 4.7l1.1 1.1M14.2 14.2l1.1 1.1M4.7 15.3l1.1-1.1M14.2 5.8l1.1-1.1" /></Icon>;
export const MoonIcon = () => <Icon><path d="M15.5 12.5A6 6 0 0 1 7.5 4.5a6 6 0 1 0 8 8Z" /></Icon>;
export const ChevronIcon = () => <Icon><path d="m6 8 4 4 4-4" /></Icon>;
export const InfoIcon = () => <Icon><circle cx="10" cy="10" r="7" /><path d="M10 9v4.5M10 6.4v.1" /></Icon>;
export const LinkIcon = () => <Icon><path d="M8.5 11.5a3 3 0 0 0 4.2 0l2.6-2.6a3 3 0 0 0-4.2-4.2l-1 1" /><path d="M11.5 8.5a3 3 0 0 0-4.2 0l-2.6 2.6a3 3 0 0 0 4.2 4.2l1-1" /></Icon>;
export const PrintIcon = () => <Icon><path d="M6 7V3.5h8V7M6 14H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-2" /><path d="M6 11.5h8v5H6z" /></Icon>;
export const ExternalIcon = () => <Icon><path d="M11 4h5v5M16 4l-7 7M14 11.5V16H4V6h4.5" /></Icon>;
export const DownloadIcon = () => <Icon><path d="M10 3.5v9M6 9l4 4 4-4M4 16.5h12" /></Icon>;
export const DocIcon =() => <Icon><path d="M5.5 2.8h6l3 3v11.4h-9z" /><path d="M11.5 2.8v3h3M8 10h4.5M8 13h4.5" /></Icon>;
export const MicIcon = () => <Icon><rect x="7.5" y="2.8" width="5" height="9.2" rx="2.5" /><path d="M4.8 9.5a5.2 5.2 0 0 0 10.4 0M10 14.7v2.5" /></Icon>;
export const SendIcon = () => <Icon><path d="M10 16V4.5M5 9.5l5-5 5 5" /></Icon>;
export const StopIcon = () => <Icon><rect x="6" y="6" width="8" height="8" rx="1.5" fill="currentColor" /></Icon>;
export const PanelLeftIcon = () => <Icon><rect x="3" y="4" width="14" height="12" rx="2" /><path d="M8 4v12" /></Icon>;
export const PanelRightIcon = () => <Icon><rect x="3" y="4" width="14" height="12" rx="2" /><path d="M12 4v12" /></Icon>;
export const ChatIcon = () => <Icon><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h9A1.5 1.5 0 0 1 16 5.5v6a1.5 1.5 0 0 1-1.5 1.5H9l-3.5 3v-3h0A1.5 1.5 0 0 1 4 11.5Z" /></Icon>;
