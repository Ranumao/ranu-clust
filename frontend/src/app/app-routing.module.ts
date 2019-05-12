import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';
import { EditGraphComponent as EditGraphComponent } from './edit-graph/edit-graph.component';
import { GraphViewComponent } from './graph-view/graph-view.component';

const routes: Routes = [

  { path: 'editGraph', component: EditGraphComponent },

  { path: '', component: GraphViewComponent }
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule]
})
export class AppRoutingModule { }
