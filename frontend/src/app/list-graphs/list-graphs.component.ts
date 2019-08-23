import { Component, OnInit } from '@angular/core';
import { RestService } from '../rest.service';
import { FilterPipe } from '../shared/pipes/pipe';



@Component({
  selector: 'app-list-graphs',
  templateUrl: './list-graphs.component.html',
  styleUrls: ['./list-graphs.component.less']
})
export class ListGraphsComponent implements OnInit {
  Graphs: any = [];
  graphsInLibrary: any = [];

  constructor(public restApi: RestService) {}

  ngOnInit() {
      this.loadEmployees();
  }

  loadEmployees() {
    this.restApi.getGraphs().subscribe((data: {}) => {
      this.Graphs = data;
    });

    return this.restApi.getGraphsInLibrary().subscribe((data: {}) => {
      this.graphsInLibrary = data;
    });
  }

  deleteGraph(id) {
    if (window.confirm('Are you sure, you want to delete?')) {
      this.restApi.deleteGraph(id).subscribe((data: {}) => {
        this.loadEmployees();
      });
    }
  }
}
