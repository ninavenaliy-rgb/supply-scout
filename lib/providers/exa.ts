import type { SearchProvider, SourceDoc } from './search'

interface ExaResult {
  url: string
  title: string
  text?: string
}

export class ExaProvider implements SearchProvider {
  readonly name = 'ExaProvider'
  readonly isMock = false
  private apiKey: string

  constructor(apiKey: string) {
    this.apiKey = apiKey
  }

  private async makeRequest(query: string, numResults: number, includeDomains?: string[], livecrawl: 'always' | 'fallback' = 'fallback'): Promise<SourceDoc[]> {
    try {
      const body: Record<string, unknown> = {
        query,
        numResults,
        contents: { text: { maxCharacters: 5000 }, livecrawl },
        type: 'neural',
      }
      if (includeDomains?.length) {
        body.includeDomains = includeDomains
      }

      const response = await fetch('https://api.exa.ai/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
        },
        body: JSON.stringify(body),
      })
      if (!response.ok) return []
      const data = await response.json()
      return (data.results ?? []).map((r: ExaResult) => ({
        url: r.url,
        title: r.title,
        text: r.text ?? '',
      }))
    } catch {
      return []
    }
  }

  async searchContacts(siteName: string, siteUrl: string): Promise<SourceDoc[]> {
    const domain = new URL(siteUrl).hostname
    return this.makeRequest(
      `${siteName} контакты телефон email адрес`,
      3,
      [domain],
      'always'
    )
  }

  async searchPrices(siteName: string, siteUrl: string): Promise<SourceDoc[]> {
    const domain = new URL(siteUrl).hostname
    return this.makeRequest(
      `${siteName} прайс цены стоимость оптом`,
      3,
      [domain],
      'always'
    )
  }

  async search(query: string): Promise<SourceDoc[]> {
    const response = await fetch('https://api.exa.ai/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
      },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        query,
        numResults: 10,
        contents: {
          text: { maxCharacters: 8000 },
          livecrawl: 'fallback',
        },
        type: 'neural',
      }),
    })

    if (!response.ok) {
      throw new Error(`Exa API error: ${response.status}`)
    }

    const data = await response.json()
    return (data.results ?? []).map((r: ExaResult) => ({
      url: r.url,
      title: r.title,
      text: r.text ?? '',
    }))
  }
}
