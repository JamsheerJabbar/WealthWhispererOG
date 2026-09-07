/**
 * The plain attribute list the frontend needs for its own conversation state
 * machine — keys, sidebar labels, and the question to ask for each. This is
 * intentionally thin: the Anthropic tool schema and system prompt that do the
 * actual extraction live server-side in server/profile_fields.py, since only
 * the Python backend talks to Claude. Keep the key order in sync with that
 * file by hand — it drives which question gets asked next.
 */

export const PROFILE_FIELDS = [
  { key: 'goal', label: 'goal', question: 'What are you saving for?' },
  { key: 'horizonYears', label: 'horizon', question: 'And roughly when do you need the money?' },
  {
    key: 'maxHorizonYears',
    label: 'max commitment',
    question: "What's the most years you'd be comfortable staying committed, even if it's less than that?",
  },
  { key: 'target', label: 'target', question: 'Do you have a rough target amount in mind?' },
  { key: 'monthly', label: 'monthly', question: 'What monthly commitment would feel comfortable?' },
  { key: 'risk', label: 'risk', question: 'If this dipped 15% in a bad year, would you hold, worry, or sell?' },
  { key: 'age', label: 'age', question: 'And how old are you, roughly?' },
  { key: 'liquidity', label: 'liquidity', question: 'Might you need to dip into this money before then?' },
]
