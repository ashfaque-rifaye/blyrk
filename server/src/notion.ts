import { config, has } from './config.js'

const NOTION_VERSION = '2022-06-28'

type Block = Record<string, unknown>
const text = (content: string) => [{ type: 'text', text: { content: content.slice(0, 1900) } }]
export const nb = {
  h2: (t: string): Block => ({ object: 'block', type: 'heading_2', heading_2: { rich_text: text(t) } }),
  p: (t: string): Block => ({ object: 'block', type: 'paragraph', paragraph: { rich_text: text(t) } }),
  bullet: (t: string): Block => ({ object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: text(t) } }),
  quote: (t: string): Block => ({ object: 'block', type: 'quote', quote: { rich_text: text(t) } }),
  callout: (t: string, emoji: string): Block => ({
    object: 'block',
    type: 'callout',
    callout: { rich_text: text(t), icon: { type: 'emoji', emoji } },
  }),
  divider: (): Block => ({ object: 'block', type: 'divider', divider: {} }),
}

async function notion(path: string, method: string, body: unknown) {
  const r = await fetch(`https://api.notion.com/v1/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${config.notionToken}`,
      'Notion-Version': NOTION_VERSION,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  })
  const j: any = await r.json()
  if (!r.ok) throw new Error(`Notion ${r.status}: ${j.message ?? JSON.stringify(j)}`)
  return j
}

/** Create a session page under the configured parent page. Returns its URL, or null if not configured / failed. */
export async function createSessionPage(title: string, blocks: Block[]): Promise<string | null> {
  if (!has.notion()) return null
  try {
    const first = blocks.slice(0, 100)
    const page = await notion('pages', 'POST', {
      parent: { page_id: config.notionParentPageId },
      icon: { type: 'emoji', emoji: '🎙️' },
      properties: { title: { title: text(title) } },
      children: first,
    })
    // Notion accepts at most 100 children per request.
    for (let i = 100; i < blocks.length; i += 100) {
      await notion(`blocks/${page.id}/children`, 'PATCH', { children: blocks.slice(i, i + 100) })
    }
    return page.url as string
  } catch (err) {
    console.warn('[notion] create page failed:', (err as Error).message)
    return null
  }
}
