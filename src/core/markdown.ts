/**
 * A small Markdown → HTML converter for `<rich-text>`, which renders the same on H5, the App and
 * the mini program. Model text is untrusted: everything is escaped first and only the tags built
 * here are emitted; links become plain text plus the URL (rich-text cannot navigate anyway).
 * Covers what chat replies use: fenced code, inline code, headings, bold/italic, lists, quotes,
 * tables as preformatted text, and paragraphs.
 */

function escape(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const STYLE = {
  code: 'font-family:Menlo,Consolas,monospace;font-size:13px;background:#f2f3f5;border-radius:4px;padding:1px 4px;',
  pre: 'font-family:Menlo,Consolas,monospace;font-size:12px;line-height:1.5;background:#f2f3f5;border-radius:8px;padding:10px;white-space:pre-wrap;word-break:break-all;margin:6px 0;',
  quote: 'border-left:3px solid #d0d3d9;padding-left:10px;color:#5c6370;margin:6px 0;',
  p: 'margin:6px 0;line-height:1.6;word-break:break-word;',
  li: 'margin:2px 0;line-height:1.6;',
  list: 'margin:6px 0;padding-left:20px;',
}

/** Inline formatting of one escaped line. */
function inline(escaped: string): string {
  const codes: string[] = []
  let text = escaped.replace(/`([^`]+)`/g, (_match, code: string) => {
    codes.push(`<code style="${STYLE.code}">${code}</code>`)
    return `\u0000${codes.length - 1}\u0000`
  })
  text = text
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/__([^_]+)__/g, '<b>$1</b>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
    .replace(/!?\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, (_match, label: string, url: string) =>
      label === '' || label === url ? url : `${label} (${url})`)
  return text.replace(/\u0000(\d+)\u0000/g, (_match, index: string) => codes[Number(index)])
}

export function markdownToHtml(source: string): string {
  const lines = escape(source.replace(/\r\n?/g, '\n')).split('\n')
  const out: string[] = []
  let paragraph: string[] = []
  let list: { ordered: boolean; items: string[] } | null = null

  const flushParagraph = (): void => {
    if (paragraph.length > 0) out.push(`<p style="${STYLE.p}">${paragraph.map(inline).join('<br/>')}</p>`)
    paragraph = []
  }
  const flushList = (): void => {
    if (list !== null) {
      const tag = list.ordered ? 'ol' : 'ul'
      out.push(`<${tag} style="${STYLE.list}">${list.items.map(item => `<li style="${STYLE.li}">${inline(item)}</li>`).join('')}</${tag}>`)
    }
    list = null
  }
  const flush = (): void => {
    flushParagraph()
    flushList()
  }

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const fence = /^\s*(```|~~~)/.exec(line)
    if (fence !== null) {
      flush()
      const body: string[] = []
      index++
      while (index < lines.length && !lines[index].trimStart().startsWith(fence[1])) body.push(lines[index++])
      out.push(`<pre style="${STYLE.pre}">${body.join('\n')}</pre>`)
      continue
    }
    if (line.trim() === '') {
      flush()
      continue
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading !== null) {
      flush()
      const size = [20, 18, 16, 15, 15, 15][heading[1].length - 1]
      out.push(`<p style="margin:10px 0 6px;font-weight:600;font-size:${size}px;">${inline(heading[2])}</p>`)
      continue
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush()
      out.push('<p style="border-top:1px solid #e5e6eb;margin:10px 0;"></p>')
      continue
    }
    const quote = /^&gt;\s?(.*)$/.exec(line)
    if (quote !== null) {
      flush()
      out.push(`<p style="${STYLE.quote}">${inline(quote[1])}</p>`)
      continue
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      flush()
      const rows: string[] = [line]
      while (index + 1 < lines.length && /^\s*\|.*\|\s*$/.test(lines[index + 1])) rows.push(lines[++index])
      out.push(`<pre style="${STYLE.pre}">${rows.filter(row => !/^\s*\|[\s:|-]+\|\s*$/.test(row)).join('\n')}</pre>`)
      continue
    }
    const item = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/.exec(line)
    if (item !== null) {
      flushParagraph()
      const ordered = item[2] !== undefined
      if (list === null || list.ordered !== ordered) {
        flushList()
        list = { ordered, items: [] }
      }
      list.items.push(item[3])
      continue
    }
    if (list !== null && /^\s+\S/.test(line)) {
      list.items[list.items.length - 1] += ` ${line.trim()}`
      continue
    }
    flushList()
    paragraph.push(line)
  }
  flush()
  return out.join('')
}
