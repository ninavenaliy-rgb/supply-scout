export interface CostEstimate {
  inputTokens: number
  outputTokens: number
  estimatedUsd: number
}

const RATES = {
  sonnet: { input: 3.0, output: 15.0 },   // per 1M tokens
  haiku: { input: 0.25, output: 1.25 },
} as const

export function estimateCost(
  inputTokens: number,
  outputTokens: number,
  model: keyof typeof RATES
): number {
  const r = RATES[model]
  return (inputTokens * r.input + outputTokens * r.output) / 1_000_000
}
