import { Tree } from 'react-arborist'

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
