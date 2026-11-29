// `require` des modules `shared/` pour les Edge Functions chargées dans un contexte vm.
import * as clubSlug from '../../shared/clubSlug.mjs';
import * as accountCopy from '../../shared/accountCopy.mjs';
export function sharedRequire(name) {
  if (name.endsWith('/shared/clubSlug.mjs')) return clubSlug;
  if (name.endsWith('/shared/accountCopy.mjs')) return accountCopy;
  throw new Error(`Unexpected import: ${name}`);
}
