import { Routes } from '@angular/router';

import type { EditGraph } from './edit-graph/edit-graph';
import { GraphView } from './graph-view/graph-view';
import { startPage } from './shared/start-page';

// "/" opens a graph (old ?graph_key= links, else the last one viewed, else a demo);
// the other pages are loaded on demand (the editor alone pulls in AG Grid).
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: startPage },
  { path: 'viewGraph/:graphKey', component: GraphView },
  { path: 'listGraphs', loadComponent: () => import('./list-graphs/list-graphs').then(m => m.ListGraphs) },
  {
    path: 'editGraph/:graphKey',
    loadComponent: () => import('./edit-graph/edit-graph').then(m => m.EditGraph),
    // Ask before leaving the editor with unsaved changes.
    canDeactivate: [(editor: EditGraph) => editor.canLeave()]
  },
  { path: 'about', loadComponent: () => import('./about/about').then(m => m.About) },
  // Unknown address: back to the start page.
  { path: '**', redirectTo: startPage }
];
