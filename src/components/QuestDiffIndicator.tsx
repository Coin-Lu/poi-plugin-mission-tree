import React, { useState } from 'react'
import { Dialog, DialogBody, PopoverInteractionKind, PopoverNext } from '@blueprintjs/core'
import type { QuestNodeData } from '../types.ts'
import { questDifferenceData } from '../core/questDiff.ts'
import { getTsunKitQuest } from '../core/tsunkit.ts'
import { QuestDiffContent } from './QuestDiffContent.tsx'
import { useQuestWorkspace } from './QuestWorkspace.tsx'

interface QuestDiffIndicatorProps {
  node: QuestNodeData
  onOpen: (id: string) => void
}

/**
 * Yellow discrepancy marker next to the provenance help button. The hover
 * popover is mounted lazily because the list can render hundreds of cards.
 */
export function QuestDiffIndicator(props: QuestDiffIndicatorProps): React.ReactElement | null {
  const { node } = props
  const { graph, tsunkit } = useQuestWorkspace()
  const tsunkitQuest = getTsunKitQuest(tsunkit, node.id)
  const differences = questDifferenceData(node, tsunkitQuest)
  const [armed, setArmed] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)

  if (!differences) return null

  const trigger = (props: React.ButtonHTMLAttributes<HTMLButtonElement> & {
    ref?: React.Ref<HTMLButtonElement>
  }): React.ReactElement => (
    <button
      {...props}
      type="button"
      className="mt-diff-trigger"
      aria-label={`查看数据差异：${node.wikiId}`}
      title="存在数据差异，点击查看"
    >
      !
    </button>
  )

  return (
    <>
      {armed ? (
        <PopoverNext
          defaultIsOpen
          interactionKind={PopoverInteractionKind.HOVER}
          hoverOpenDelay={100}
          hoverCloseDelay={0}
          openOnTargetFocus
          popoverClassName="mt-help-popover mt-diff-popover"
          content={
            <div className="mt-help-pop mt-diff-pop" role="tooltip">
              <QuestDiffContent graph={graph} differences={differences} />
            </div>
          }
          renderTarget={({ isOpen: _isOpen, ref, ...targetProps }) => (
            <button
              {...targetProps}
              ref={ref}
              type="button"
              className="mt-diff-trigger"
              aria-label={`查看数据差异：${node.wikiId}`}
              title="存在数据差异，点击查看"
              onClick={(event) => {
                event.stopPropagation()
                setArmed(false)
                setDialogOpen(true)
              }}
            >
              !
            </button>
          )}
        />
      ) : (
        trigger({
          onClick: (event) => {
            event.stopPropagation()
            setDialogOpen(true)
          },
          onMouseEnter: () => setArmed(true),
          onFocus: () => setArmed(true),
        })
      )}
      {dialogOpen ? (
        <Dialog
          isOpen
          className="mt-modal mt-diff-dialog"
          title={`数据差异 · ${node.wikiId}`}
          onClose={() => setDialogOpen(false)}
          canOutsideClickClose
          canEscapeKeyClose
        >
          <DialogBody className="mt-modal-body mt-diff-dialog-body">
            <QuestDiffContent
              graph={graph}
              differences={differences}
              onOpen={(id) => {
                setDialogOpen(false)
                props.onOpen(id)
              }}
            />
          </DialogBody>
        </Dialog>
      ) : null}
    </>
  )
}
