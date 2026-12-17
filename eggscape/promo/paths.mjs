// Where things live. The toolkit sits in eggscape/promo, so the game folder is one level up.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const EGG = process.env.EGG_DIR || path.resolve(HERE, '..');     // the game folder; needs the dev build (see README)
export const WORK = process.env.PROMO_WORK || path.join(HERE, 'work');  // takes/, scan/, music/, vo/, cuts/ (large files, not in git)
