import type { EdgeDetail } from '../data/resolve';
import { englishRoadName } from '../data/placeNames';

/** The name to show for the road an edge faces: English where known, else the Thai name. */
export function roadTitle(d: EdgeDetail): string {
  if (!d.road) return 'A road not in the city data';
  return englishRoadName(d.road.name) ?? d.road.name ?? 'Unnamed road';
}

/** For a road taken as the nearest one: how far it is from the edge, in whole metres. */
export function nearestText(gap: number): string {
  const m = Math.round(gap);
  return m < 1 ? 'Nearest road, under 1 m from this edge.' : `Nearest road, ${m} m from this edge.`;
}
