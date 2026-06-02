import type { SearchProvider, SourceDoc } from './search'

export class FirecrawlProvider implements SearchProvider {
  readonly name = 'FirecrawlProvider'
  readonly isMock = false
  private apiKey: string

  constructor(apiKey: string) {
    this.apiKey = apiKey
  }

  async scrape(url: string): Promise<string> {
    const response = await fetch('https://api.firecrawl.dev/v1/scrape', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ url, formats: ['markdown'] }),
    })

    if (!response.ok) return ''
    const data = await response.json()
    return (data.data?.markdown as string | undefined) ?? ''
  }

  // Firecrawl is used for deep scraping, not primary search
  async search(_query: string): Promise<SourceDoc[]> {
    return []
  }
}
