// Export of one design for an architect: IFC4 (the hand-over format), DXF R2000 (2D outlines by layer) and
// OBJ (plain 3D fallback). Pure: no React, map or DOM; the same result and meta give byte-identical files.

import type { EngineResult } from '../engine/types';
import { writeDxf } from './dxf';
import { writeIfc } from './ifc';
import { buildModel, exportFilename } from './model';
import { writeObj } from './obj';

export type ExportFormat = 'ifc' | 'dxf' | 'obj';

export interface ExportFile {
  filename: string;
  mime: string;
  text: string;
}

const MIME: Record<ExportFormat, string> = {
  ifc: 'application/x-step',
  dxf: 'image/vnd.dxf',
  obj: 'model/obj',
};

/**
 * The chosen design as a file. Throws when the result is not valid or the design is missing or was not built.
 * `preparedOn` is the date to print (for example "2026-12-08"); `link` is the address that reopens the case.
 */
export function exportDesign(result: EngineResult, designId: string, format: ExportFormat, meta: { preparedOn?: string; link?: string } = {}): ExportFile {
  const model = buildModel(result, designId, meta);
  const filename = exportFilename(model.designId, format);
  const text = format === 'ifc' ? writeIfc(model, meta, filename) : format === 'dxf' ? writeDxf(model) : writeObj(model);
  return { filename, mime: MIME[format], text };
}
