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

  async searchContacts(siteName: string, siteUrl: string): Promise<SourceDoc[]> {
    try {
      const response = await fetch('https://api.exa.ai/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
        },
        body: JSON.stringify({
          query: `${siteName} контакты телефон email адрес`,
          numResults: 3,
          includeDomains: [new URL(siteUrl).hostname],
          contents: {
            text: { maxCharacters: 5000 },
            livecrawl: 'always',
          },
          type: 'neural',
        }),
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

  async searchPrices(siteName: string, siteUrl: string): Promise<SourceDoc[]> {
    try {
      const response = await fetch('https://api.exa.ai/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
        },
        body: JSON.stringify({
          query: `${siteName} прайс цены стоимость оптом`,
          numResults: 3,
          includeDomains: [new URL(siteUrl).hostname],
          contents: { text: { maxCharacters: 5000 }, livecrawl: 'always' },
          type: 'neural',
        }),
      })
      if (!response.ok) return []
      const data = await response.json()
      return (data.results ?? []).map((r: ExaResult) => ({
        url: r.url, title: r.title, text: r.text ?? '',
      }))
    } catch {
      return []
    }
  }

  async search(query: string): Promise<SourceDoc[]> {
    const response = await fetch('https://api.exa.ai/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
      },
      body: JSON.stringify({
        query,
        numResults: 5,
        contents: {
          text: { maxCharacters: 8000 },
          livecrawl: 'always',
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
