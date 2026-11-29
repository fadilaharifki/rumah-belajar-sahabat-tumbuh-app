export function hasEvaluation(journal?: { activities?: string; results_recommendations?: string } | null) {
  return Boolean(journal && [journal.activities, journal.results_recommendations].every((value) =>
    value?.replace(/<[^>]*>/g, '').replace(/\s|&nbsp;|&#160;|&#xA0;/gi, '').length
  ));
}
