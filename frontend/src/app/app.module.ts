import { BrowserModule } from '@angular/platform-browser';
import { HttpClientModule } from '@angular/common/http';
import { NgModule } from '@angular/core';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { EditGraphComponent } from './edit-graph/edit-graph.component';
import { GraphViewComponent } from './graph-view/graph-view.component';
import { ListGraphsComponent } from './list-graphs/list-graphs.component';
import { AboutComponent } from './about/about.component';
import { AgGridModule } from 'ag-grid-angular';


@NgModule({
  declarations: [
    AppComponent,
    EditGraphComponent,
    GraphViewComponent,
    ListGraphsComponent,
    AboutComponent
  ],
  imports: [
    BrowserModule,
    AppRoutingModule,
    AgGridModule.withComponents([]),
    HttpClientModule
  ],
  providers: [],
  bootstrap: [AppComponent]
})
export class AppModule { }
