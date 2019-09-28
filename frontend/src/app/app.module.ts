import { BrowserModule } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { HttpClientModule } from '@angular/common/http';
import { NgModule } from '@angular/core';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { EditGraphComponent } from './edit-graph/edit-graph.component';
import { GraphViewComponent } from './graph-view/graph-view.component';
import { ListGraphsComponent } from './list-graphs/list-graphs.component';
import { AboutComponent } from './about/about.component';
import { AgGridModule } from 'ag-grid-angular';
import { NotifierModule } from 'angular-notifier';
import { FilterPipe } from './shared/pipes/pipe';

import { TabsModule } from 'ngx-bootstrap';




@NgModule({
  declarations: [
    AppComponent,
    EditGraphComponent,
    GraphViewComponent,
    ListGraphsComponent,
    AboutComponent,
    FilterPipe
  ],
  imports: [
    BrowserModule,
    AppRoutingModule,
    AgGridModule.withComponents([]),
    FormsModule,
    HttpClientModule,
    NotifierModule,
    TabsModule.forRoot()
  ],
  providers: [],
  bootstrap: [AppComponent]
})
export class AppModule { }
