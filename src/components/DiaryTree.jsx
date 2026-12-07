import { Tree } from 'react-arborist'

export function DiaryTreeIcon({ kind, className = '' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === 'folder' ? (
        <path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h5l2 2H19A1.5 1.5 0 0 1 20.5 9v8A1.5 1.5 0 0 1 19 18.5H5A1.5 1.5 0 0 1 3.5 17z" />
      ) : (
        <path d="M6 3.5h8l4 4V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1zM14 3.5V8h4M8 12h8M8 16h8" />
      )}
    </svg>
  )
}

export default function DiaryTree({
  data,
  children,
  ariaLabel,
  openByDefault = false,
  initialOpenState,
  onToggle,
  onMove,
  disableDrag = false,
  disableDrop = false,
}) {
  return (
    <div className="diary-arborist">
      <Tree
        data={data}
        width="100%"
        height="auto"
        maxHeight={580}
        rowHeight={40}
        indent={20}
        paddingTop={6}
        paddingBottom={6}
        overscanCount={4}
        openByDefault={openByDefault}
        initialOpenState={initialOpenState}
        disableMultiSelection
        disableDrag={disableDrag}
        disableDrop={disableDrop}
        onToggle={onToggle}
        onMove={onMove}
        aria-label={ariaLabel}
      >
        {children}
      </Tree>
    </div>
  )
}
