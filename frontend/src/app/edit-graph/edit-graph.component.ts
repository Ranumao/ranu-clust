import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { RestService } from '../rest.service';

@Component({
  selector: 'app-edit-graph',
  templateUrl: './edit-graph.component.html',
  styleUrls: ['./edit-graph.component.less']
})
export class EditGraphComponent implements OnInit {
  private sub: any;
  public key: string;
  public nodes: any;
  public links: any;


  columnDefs = [
    {headerName: 'Source', field: 'source' },
    {headerName: 'Target', field: 'target' },
    {headerName: 'Value', field: 'value'}
  ];

  columnDefs2 = [
    {headerName: 'Label', field: 'label' },
    {headerName: 'Name', field: 'name' }
    //{headerName: 'Value', field: 'value'}
  ];

  rowData = [
      { make: 'Toyota', model: 'Celica', price: 35000 },
      { make: 'Ford', model: 'Mondeo', price: 32000 },
      { make: 'Porsche', model: 'Boxter', price: 72000 }
  ];


  constructor(private route: ActivatedRoute,
              public restService: RestService) {

  }

  ngOnInit() {
    this.sub = this.route.params.subscribe(params => {
      this.key = params.graphKey;
      this.restService.getGraph(this.key).subscribe(graph => {
        this.nodes = graph.nodes; //.map(node => node.label + ' ' + node.name).join('\n');
        this.links = graph.links; //.map(link => link.source + ' ' + link.target + ' ' + link.value).join('\n');
      });
    });
  }

}
