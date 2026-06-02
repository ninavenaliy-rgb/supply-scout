export interface SourceDoc {
  url: string
  title: string
  text: string
}

export interface SearchProvider {
  search(query: string): Promise<SourceDoc[]>
  readonly name: string
  readonly isMock: boolean
}
