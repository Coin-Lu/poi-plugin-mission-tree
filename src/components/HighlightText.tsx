import React from 'react'
import { highlightParts } from '../core/highlight.ts'

export function HighlightText(props: {
  text: string
  query?: string
}): React.ReactElement {
  const parts = highlightParts(props.text, props.query || '')
  return (
    <>
      {parts.map((part, index) =>
        part.match ? (
          <mark key={`${index}:${part.text}`} className="mt-search-hit">
            {part.text}
          </mark>
        ) : (
          part.text
        )
      )}
    </>
  )
}
