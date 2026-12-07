// Usage: node sam.mjs <modelId> <dtype> <prompts.json> <outDir>
// prompts.json: [{image, id, points:[[x,y],...]|null, labels:[1,...]|null, box:[x1,y1,x2,y2]|null}]
import { SamModel, Sam2Model, AutoProcessor, RawImage, env } from '@huggingface/transformers';
import fs from 'node:fs';
import path from 'node:path';

const [modelId, dtype, promptsPath, outDir] = process.argv.slice(2);
env.cacheDir = path.resolve('hfcache');
env.allowLocalModels = false;
fs.mkdirSync(outDir, { recursive: true });

let peakRss = 0;
const mem = () => { const r = process.memoryUsage().rss; if (r > peakRss) peakRss = r; };
const timer = setInterval(mem, 50);

const t0 = performance.now();
const isSam2 = /sam2/i.test(modelId);
const Model = isSam2 ? Sam2Model : SamModel;
const model = await Model.from_pretrained(modelId, { dtype, device: 'cpu' });
const processor = await AutoProcessor.from_pretrained(modelId);
const tLoad = performance.now() - t0;
mem();

const prompts = JSON.parse(fs.readFileSync(promptsPath, 'utf8'));
const byImage = new Map();
for (const p of prompts) { if (!byImage.has(p.image)) byImage.set(p.image, []); byImage.get(p.image).push(p); }

const results = [];
const encTimes = [], decTimes = [];
for (const [image, ps] of byImage) {
  const raw = await RawImage.read(image);
  const t1 = performance.now();
  const base = await processor(raw);
  const emb = await model.get_image_embeddings(base);
  const tEnc = performance.now() - t1; encTimes.push(tEnc); mem();
  for (const p of ps) {
    const opts = {};
    if (p.points) { opts.input_points = [[p.points]]; opts.input_labels = [[p.labels]]; }
    if (p.box) { opts.input_boxes = [[p.box]]; }
    const inp = await processor(raw, opts);
    const t2 = performance.now();
    const out = await model({ ...emb, input_points: inp.input_points, input_labels: inp.input_labels, input_boxes: inp.input_boxes });
    const tDec = performance.now() - t2; decTimes.push(tDec); mem();
    const masks = await processor.post_process_masks(out.pred_masks, inp.original_sizes, inp.reshaped_input_sizes);
    const m = masks[0]; // dims [1, 3, H, W] (bool)
    const [, n, H, W] = m.dims;
    const buf = Buffer.alloc(n * H * W);
    const d = m.data; for (let i = 0; i < buf.length; i++) buf[i] = d[i] ? 1 : 0;
    const f = path.join(outDir, `${p.id}.bin`);
    fs.writeFileSync(f, buf);
    results.push({ id: p.id, image, n, H, W, scores: Array.from(out.iou_scores.data), file: f, encMs: tEnc, decMs: tDec });
  }
  process.stdout.write('.');
}
clearInterval(timer); mem();

function dirSize(p) {
  if (!fs.existsSync(p)) return 0; let s = 0;
  for (const e of fs.readdirSync(p, { withFileTypes: true })) {
    const q = path.join(p, e.name); s += e.isDirectory() ? dirSize(q) : fs.statSync(q).size;
  }
  return s;
}
const files = [];
(function walk(p) { if (!fs.existsSync(p)) return; for (const e of fs.readdirSync(p, { withFileTypes: true })) { const q = path.join(p, e.name); if (e.isDirectory()) walk(q); else files.push([path.relative(env.cacheDir, q), fs.statSync(q).size]); } })(path.join(env.cacheDir, modelId));
const med = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const summary = { modelId, dtype, loadMs: tLoad, encMedianMs: med(encTimes), encFirstMs: encTimes[0], decMedianMs: med(decTimes), nImages: encTimes.length, nPrompts: decTimes.length, peakRssMB: peakRss / 1e6, cacheMB: dirSize(path.join(env.cacheDir, modelId)) / 1e6, files };
fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify({ summary, results }, null, 1));
console.log('\n' + JSON.stringify(summary, null, 1));
