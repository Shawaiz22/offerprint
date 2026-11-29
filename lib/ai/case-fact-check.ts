export interface KeyFactInput {
  statement: string;
  citedIds: string[];
}

export interface KeyFactWithVerification extends KeyFactInput {
  verified: boolean;
}

/** Checks every AI-cited record ID against the IDs actually returned by tools in this run. */
export function verifyCaseAssistantCitations(
  facts: readonly KeyFactInput[],
  returnedIds: ReadonlySet<string>,
): KeyFactWithVerification[] {
  return facts.map((fact) => {
    const verified =
      fact.citedIds.length > 0 && fact.citedIds.every((id) => returnedIds.has(id));
    return {
      statement: fact.statement,
      citedIds: fact.citedIds,
      verified,
    };
  });
}
