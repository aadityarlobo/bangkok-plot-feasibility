import type { EdgeDetail } from '../data/resolve';
import { englishRoadName } from '../data/placeNames';

/** The name to show for the road an edge faces: English where known, else the Thai name. */
export function roadTitle(d: EdgeDetail): string {
  if (!d.road) return 'A road not in the city data';
  return englishRoadName(d.road.name) ?? d.road.name ?? 'Unnamed road';
}
