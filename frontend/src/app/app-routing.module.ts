import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';
import { EditGraphComponent as EditGraphComponent } from './edit-graph/edit-graph.component';
import { GraphViewComponent } from './graph-view/graph-view.component';
import { AboutComponent } from './about/about.component';
import { ListGraphsComponent } from './list-graphs/list-graphs.component';

const routes: Routes = [
  { path: '', component: GraphViewComponent },
  { path: 'viewGraph/:graphKey', component: GraphViewComponent },
  { path: 'listGraphs', component: ListGraphsComponent },
  { path: 'editGraph/:graphKey', component: EditGraphComponent },
  { path: 'about', component: AboutComponent }

];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule]
})
export class AppRoutingModule { }
