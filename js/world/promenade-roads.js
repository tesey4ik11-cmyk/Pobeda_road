// Remove the OSM road under the explicitly modelled pedestrian boulevard.
// Other streets crossing it retain their full geometry.
export function roadsWithPromenade(roads, chain, sections) {
  const walks = (sections || []).filter(s => s.kind === 'promenade' || s.kind === 'plaza');
  if (!chain || !walks.length) return roads;
  const result = [];
  for (const road of roads || []) {
    if (!/моторостроител/i.test(road.l || '') || !Array.isArray(road.p) || road.p.length < 2) {
      result.push(road);
      continue;
    }
    let part = [], parts = [], removed = false;
    const finish = () => { if (part.length >= 2) parts.push(part); part = []; };
    for (let i=1; i<road.p.length; i++) {
      const a=road.p[i-1], b=road.p[i];
      const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if (length < .01) continue;
      const n=Math.max(1,Math.ceil(length/2));
      for (let j=0; j<n; j++) {
        const point=t=>[a[0]+(b[0]-a[0])*t/n,a[1]+(b[1]-a[1])*t/n];
        const middle=point(j+.5), p=chain.project(...middle);
        const covered=p.distance<3 && walks.some(s=>p.s>=Number(s.from) && p.s<=Number(s.to));
        if (covered) { removed=true; finish(); continue; }
        if (!part.length) part.push(point(j));
        part.push(point(j+1));
      }
    }
    finish();
    if (!removed) result.push(road);
    else for (const p of parts) result.push({ ...road, p });
  }
  return result;
}
