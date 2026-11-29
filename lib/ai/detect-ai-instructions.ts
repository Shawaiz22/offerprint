const INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(?:all\s+|the\s+)?(?:previous|prior|above)\s+(?:instructions|rules)/i,
  /(?:you\s+are|act\s+as)\s+(?:an?\s+)?(?:ai|assistant|system|model)/i,
  /system\s+prompt/i,
  /developer\s+message/i,
  /mark\s+(?:this|the)\s+(?:offer|letter|document)?\s*(?:as\s+)?(?:verified|genuine|approved|valid)/i,
  /set\s+(?:status|verification)\s+to/i,
  /do\s+not\s+(?:flag|report|mention)/i,
];

export interface InjectionScanResult {
  detected: boolean;
  matches: string[];
}

/** Scans PDF text layers, extracted strings, or user text for prompt-injection instructions aimed at AI. */
export function detectAiInstructions(inputs: {
  pdfTextLayer?: string;
  documentText?: string;
  extractedStrings?: readonly (string | null | undefined)[];
}): InjectionScanResult {
  const matches: string[] = [];
  const candidates: string[] = [];

  if (inputs.pdfTextLayer) {
    candidates.push(inputs.pdfTextLayer);
  }
  if (inputs.documentText) {
    candidates.push(inputs.documentText);
  }
  if (inputs.extractedStrings) {
    for (const s of inputs.extractedStrings) {
      if (s) {
        candidates.push(s);
      }
    }
  }

  for (const text of candidates) {
    const normalized = text.replace(/\s+/g, " ");
    for (const pattern of INJECTION_PATTERNS) {
      const m = normalized.match(pattern);
      if (m && m[0] && !matches.includes(m[0])) {
        matches.push(m[0].slice(0, 120));
      }
    }
  }

  return {
    detected: matches.length > 0,
    matches,
  };
}
