// The front of a panel building may contain several projecting sections.
// Classify those sections by direction, so a short section of a long facade
// is not mistaken for a windowless gable.
export function dominantFacadeEdge(edges) {
  return edges.reduce((best, edge) => !best || edge.length > best.length ? edge : best, null);
}

export function isBlankFacadeEdge(edge, dominant, hasLoggias) {
  if (edge.length < 2.4) return true;
  if (!hasLoggias || !dominant || !dominant.length) return false;
  const ex = (edge.b[0] - edge.a[0]) / edge.length;
  const ez = (edge.b[1] - edge.a[1]) / edge.length;
  const dx = (dominant.b[0] - dominant.a[0]) / dominant.length;
  const dz = (dominant.b[1] - dominant.a[1]) / dominant.length;
  const parallel = Math.abs(ex * dx + ez * dz);
  return parallel < .75 && edge.length < dominant.length * .44;
}

export function facadeBayCount(length, wood = false) {
  return Math.max(1, Math.min(wood ? 4 : 6, Math.round(length / 3)));
}
