import { inject } from '@angular/core';
import { Params, Router, UrlTree } from '@angular/router';

/** Shown on a first visit: two groups told apart by links and attributes together. */
export const DEFAULT_GRAPH = 'attributed_two_cities';

const LAST_GRAPH_KEY = 'ranuclust.lastGraph';

interface LastGraph {
  key: string;
  params?: string;
}

/** Remember the graph being viewed, so that "/" comes back to it. */
export function rememberGraph(key: string, params: string): void {
  try {
    localStorage.setItem(LAST_GRAPH_KEY, JSON.stringify({ key, params: params || undefined }));
  } catch {
    // storage unavailable: "/" shows the default graph
  }
}

/** Forget it (e.g. it was deleted), if it is the remembered one. */
export function forgetGraph(key: string): void {
  try {
    if (readLastGraph()?.key === key) {
      localStorage.removeItem(LAST_GRAPH_KEY);
    }
  } catch {
    // ignore
  }
}

function readLastGraph(): LastGraph | null {
  try {
    const value = JSON.parse(localStorage.getItem(LAST_GRAPH_KEY) ?? 'null');
    return value && typeof value.key === 'string' && value.key ? value : null;
  } catch {
    return null;
  }
}

/**
 * Where "/" leads:
 * - old URLs of the first version, /?graph_key=K[&method=M], open graph K (clustered with M);
 * - otherwise the last graph viewed, else the default demo graph.
 */
export function startPage({ queryParams }: { queryParams: Params }): UrlTree {
  const router = inject(Router);
  const legacyKey = typeof queryParams['graph_key'] === 'string' ? queryParams['graph_key'] : '';
  if (legacyKey) {
    const method: unknown = queryParams['method'];
    const legacyMethods: Record<string, string> = {
      louvain: 'louvain', '2ml': '2modLouvain', '2modLouvain': '2modLouvain'
    };
    const methodParams = typeof method === 'string' && Object.hasOwn(legacyMethods, method)
      ? { method: legacyMethods[method] } : {};
    return router.createUrlTree(['/viewGraph', legacyKey], { queryParams: methodParams });
  }
  const last = readLastGraph();
  if (last) {
    return router.createUrlTree(['/viewGraph', last.key], { queryParams: last.params ? { params: last.params } : {} });
  }
  return router.createUrlTree(['/viewGraph', DEFAULT_GRAPH]);
}
