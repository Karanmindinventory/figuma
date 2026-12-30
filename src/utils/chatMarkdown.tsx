import type { ReactNode } from 'react'

function renderInlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  // Matches: `code`, **bold**, *italic*, or [label](https://...)
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g
  const nodes: ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  let idx = 0

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    const k = `${keyPrefix}-${idx++}`

    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={k} className="figuma-ai-md-code">
          {token.slice(1, -1)}
        </code>
      )
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={k} className="figuma-ai-md-strong">
          {renderInlineMarkdown(token.slice(2, -2), `${k}-b`)}
        </strong>
      )
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={k} className="figuma-ai-md-em">
          {token.slice(1, -1)}
        </em>
      )
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(token)
      if (linkMatch) {
        nodes.push(
          <a
            key={k}
            href={linkMatch[2]}
            target="_blank"
            rel="noreferrer"
            className="figuma-ai-md-link"
          >
            {linkMatch[1]}
          </a>
        )
      } else {
        nodes.push(token)
      }
    }

    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }
  return nodes
}

interface ListItem {
  text: string
  children: string[]
}

export function ChatMarkdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let i = 0
  let blockIdx = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i++
      }
      if (i < lines.length) i++
      blocks.push(
        <pre key={`pre-${blockIdx++}`} className="figuma-ai-md-pre">
          <code>{codeLines.join('\n')}</code>
        </pre>
      )
      continue
    }

    // Headings (#, ##, ###)
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed)
    if (headingMatch) {
      const level = headingMatch[1].length
      const content = renderInlineMarkdown(headingMatch[2], `h-${blockIdx}`)
      blocks.push(
        <div
          key={`h-${blockIdx++}`}
          className={`figuma-ai-md-heading level-${level}`}
        >
          {content}
        </div>
      )
      i++
      continue
    }

    // Ordered list (1. ..., 2. ...) with optional indented sub-bullets (- ...)
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: ListItem[] = []
      while (i < lines.length) {
        const cur = lines[i]
        const curTrim = cur.trim()
        const olMatch = /^\d+\.\s+(.+)$/.exec(curTrim)
        if (olMatch && !/^\s{2,}/.test(cur)) {
          items.push({ text: olMatch[1], children: [] })
          i++
        } else if (/^\s{2,}[-*]\s+/.test(cur) && items.length > 0) {
          items[items.length - 1].children.push(curTrim.replace(/^[-*]\s+/, ''))
          i++
        } else if (!curTrim) {
          // Peek ahead: if next non-empty line continues the ordered list, skip blank line
          if (i + 1 < lines.length && /^\d+\.\s+/.test(lines[i + 1].trim())) {
            i++
          } else {
            break
          }
        } else {
          break
        }
      }
      blocks.push(
        <ol key={`ol-${blockIdx++}`} className="figuma-ai-md-ol">
          {items.map((item, idx) => (
            <li key={idx}>
              {renderInlineMarkdown(item.text, `ol-${blockIdx}-${idx}`)}
              {item.children.length > 0 && (
                <ul className="figuma-ai-md-ul is-nested">
                  {item.children.map((sub, sIdx) => (
                    <li key={sIdx}>
                      {renderInlineMarkdown(sub, `ol-${blockIdx}-${idx}-sub-${sIdx}`)}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )
      continue
    }

    // Unordered list (- ... or * ...)
    if (/^[-*]\s+/.test(trimmed)) {
      const items: ListItem[] = []
      while (i < lines.length) {
        const cur = lines[i]
        const curTrim = cur.trim()
        const isNested = /^\s{2,}[-*]\s+/.test(cur)
        if (isNested && items.length > 0) {
          items[items.length - 1].children.push(curTrim.replace(/^[-*]\s+/, ''))
          i++
        } else if (/^[-*]\s+/.test(curTrim)) {
          items.push({ text: curTrim.replace(/^[-*]\s+/, ''), children: [] })
          i++
        } else if (!curTrim) {
          if (i + 1 < lines.length && /^[-*]\s+/.test(lines[i + 1].trim())) {
            i++
          } else {
            break
          }
        } else {
          break
        }
      }
      blocks.push(
        <ul key={`ul-${blockIdx++}`} className="figuma-ai-md-ul">
          {items.map((item, idx) => (
            <li key={idx}>
              {renderInlineMarkdown(item.text, `ul-${blockIdx}-${idx}`)}
              {item.children.length > 0 && (
                <ul className="figuma-ai-md-ul is-nested">
                  {item.children.map((sub, sIdx) => (
                    <li key={sIdx}>
                      {renderInlineMarkdown(sub, `ul-${blockIdx}-${idx}-sub-${sIdx}`)}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )
      continue
    }

    // Paragraph (collect consecutive non-special lines)
    const paraLines: string[] = []
    while (i < lines.length) {
      const curTrim = lines[i].trim()
      if (
        !curTrim ||
        curTrim.startsWith('```') ||
        /^(#{1,3})\s+/.test(curTrim) ||
        /^\d+\.\s+/.test(curTrim) ||
        /^[-*]\s+/.test(curTrim)
      ) {
        break
      }
      paraLines.push(curTrim)
      i++
    }
    blocks.push(
      <p key={`p-${blockIdx++}`} className="figuma-ai-md-p">
        {renderInlineMarkdown(paraLines.join(' '), `p-${blockIdx}`)}
      </p>
    )
  }

  return <div className="figuma-ai-chat-md">{blocks}</div>
}

