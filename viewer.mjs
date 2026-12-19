// Ship one self-contained example. The trace and rule text are compiled from
// the tested engine and verified receipt files. No dependency is loaded at run time.
import { readFileSync, writeFileSync } from 'node:fs';
import { json, path } from './lib.mjs';
import { evidence } from './verify.mjs';

const cards = evidence();
const input = json(path('examples', 'night.json'));
const engine = readFileSync(path('reconcile.mjs'), 'utf8')
  .replace("import { isDeepStrictEqual } from 'node:util';", '')
  .replace(/^export /gm, '')
  .trimStart();
// normalize() constructs the fields of each accepted row in a fixed order.
const data = JSON.stringify({ cards, input }).replaceAll('<', '\\u003c');
const html = readFileSync(path('viewer.template.html'), 'utf8')
  .replace('/*ENGINE*/', () => engine)
  .replace('/*DATA*/', () => 'const {cards, input} = ' + data + ';');
writeFileSync(path('Cafe-Stock-Demo.html'), html);
