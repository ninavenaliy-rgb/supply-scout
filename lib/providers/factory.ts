import { MockProvider } from './mock'
import { ExaProvider } from './exa'
import type { SearchProvider } from './search'

export function createSearchProvider(): { provider: SearchProvider; isMock: boolean } {
  const exaKey = process.env.EXA_API_KEY
  if (exaKey) {
    return { provider: new ExaProvider(exaKey), isMock: false }
  }
  return { provider: new MockProvider(), isMock: true }
}
