// Files for the architect: the selected design as IFC, DXF or OBJ, made by src/export and saved through a
// Blob link. The design is the one picked in the cards, as the engine offered it (a push is not exported).

import { exportDesign, type ExportFile, type ExportFormat } from '../export';
import { useResultsStore, type ResultsState } from '../state/results';

export const FILE_FORMATS: readonly { format: ExportFormat; label: string; hint: string }[] = [
  { format: 'ifc', label: 'IFC', hint: 'Opens in Revit, ArchiCAD, Rhino and Blender.' },
  { format: 'dxf', label: 'DXF', hint: 'Plan outlines for AutoCAD.' },
  { format: 'obj', label: 'OBJ', hint: 'A simple 3D model for any 3D program.' },
];

/** Why the files cannot be made now, in plain words, or null when they can. */
export function filesBlocked(s: Pick<ResultsState, 'result' | 'selected' | 'stale'>): string | null {
  if (!s.result) return 'Draw a plot first.';
  if (!s.result.designs.some((d) => d.id === s.selected && d.available)) return 'No design fits this plot, so there is nothing to export.';
  if (s.stale) return 'Wait until the figures are up to date.';
  return null;
}

/** Today as YYYY-MM-DD in the user's own time zone. */
export function localDate(now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** The file for the selected design, or null when there is none to make. */
export function architectFile(format: ExportFormat, link: string, now = new Date()): ExportFile | null {
  const s = useResultsStore.getState();
  if (filesBlocked(s) !== null || !s.result || !s.selected) return null;
  return exportDesign(s.result, s.selected, format, { preparedOn: localDate(now), link });
}

/** Hands a file to the browser's downloads. */
export function saveFile(file: ExportFile): void {
  const url = URL.createObjectURL(new Blob([file.text], { type: file.mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = file.filename;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  // Some browsers read the link after the click returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
