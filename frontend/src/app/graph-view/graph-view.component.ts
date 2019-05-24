import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import * as d3 from 'd3';

@Component({
  selector: 'app-graph-view',
  templateUrl: './graph-view.component.html',
  styleUrls: ['./graph-view.component.less']
})
export class GraphViewComponent implements OnInit {
  public title = 'RanuClust';
  private sub: any;
  public key: String;


  constructor(private route: ActivatedRoute) {
    //init() {

    /*function MyController($scope, $http) {

          $scope.add = function(){
          $http.get('graph.json')
          .then(function(res){
      });
      };
      }*/
    // var graph="+json.dumps(d3_json(G))+";"
    //}
  }

  ngAfterContentInit() {
    const width = 960;
    const height = 500;

    const color = d3.schemeCategory10;

        const svg = d3
        .select('p')
        .append('svg')
        .attr('width', width)
        .attr('height', height);

      let graph;
      const req = new XMLHttpRequest();
      req.overrideMimeType('application/json');
      req.open('GET', 'graph.json?graph_key='+this.key, true);
      const target = this;
      req.onload = function() {
        parseJSON(req, 'graph.json?graph_key=abc');
      };
      req.send(null);

      function parseJSON(req, url) {
        if (req.status === 200) {
          // var jsonResponse = req.responseJSON;

          graph = JSON.parse(req.responseText);

          // graph = req.responseJSON; //res.data;

          // d3.json("miserables.json", function(error, graph) {

          const force = d3
            .forceSimulation(graph.nodes)
            .force('charge', d3.forceManyBody().strength(-120))
            .force('center', d3.forceCenter(width / 2, height / 2))
            .force('link', d3.forceLink().links(graph.links))
            //.size([width, height])
            ;

          //force
          //  .nodes(graph.nodes)
          //  .links(graph.links)
          //  .start();

          const link = svg
            .selectAll('.link')
            .data(graph.links)
            .enter()
            .append('line')
            .attr('class', 'link')
            .style('stroke', "black")
            .style('stroke-width', function(d: any) {
              return d.value; /*Math.sqrt(d.value);*/
            });

          const node = svg
            .selectAll('.node')
            .data(graph.nodes)
            .enter()
            .append('circle')
            .attr('class', 'node')
            .attr('r', 5)
            .style('fill', function(d: any) {
              return color[d.group];
            })
            .call(d3.drag);



          // var node = svg.selectAll(".node").data(graph.nodes).enter().append("rect").attr("weight", 5).attr("height", 5);;

          // var node = svg.selectAll(".node").data(graph.nodes)
          //  .enter()

          node.append('title').text(function(d: any) {
            return d.label;
          });

          node.append('text').text(function(d: any) {
            return d.label;
          });

          const texts = svg
            .selectAll('text.label')
            .data(graph.nodes)
            .enter()
            .append('text')
            .attr('class', 'label')
            .attr('fill', 'black')
            .text(function(d: any) {
              return d.label;
            });

          /*
                    function tick() {
                        link.attr("d", function(d) {
                            var x1 = d.source.x,
                                y1 = d.source.y,
                                x2 = d.target.x,
                                y2 = d.target.y,
                                dx = x2 - x1,
                                dy = y2 - y1,
                                dr = Math.sqrt(dx * dx + dy * dy),

                                // Defaults for normal edge.
                                drx = dr,
                                dry = dr,
                                xRotation = 0, // degrees
                                largeArc = 0, // 1 or 0
                                sweep = 1; // 1 or 0

                                // Self edge.
                                if ( x1 === x2 && y1 === y2 ) {
                                // Fiddle with this angle to get loop oriented.
                                xRotation = -45;

                                // Needs to be 1.
                                largeArc = 1;

                                // Change sweep to change orientation of loop.
                                //sweep = 0;

                                // Make drx and dry different to get an ellipse
                                // instead of a circle.
                                drx = 30;
                                dry = 20;

                                // For whatever reason the arc collapses to a point if the beginning
                                // and ending points of the arc are the same, so kludge it.
                                x2 = x2 + 1;
                                y2 = y2 + 1;
                                }

                            return "M" + x1 + "," + y1 + "A" + drx + "," + dry + " " + xRotation + "," + largeArc + "," + sweep + " " + x2 + "," + y2;
                        });

                        node.attr("transform", function(d) { return "translate(" + d.x + "," + d.y + ")"; });
                    }*/

          // force.on("tick", tick);

          force.on('tick', function() {
            link
              .attr('x1', function(d: any) {
                return d.source.x;
              })
              .attr('y1', function(d: any) {
                return d.source.y;
              })
              .attr('x2', function(d: any) {
                return d.target.x;
              })
              .attr('y2', function(d: any) {
                return d.target.y;
              });

            node
              .attr('cx', function(d: any) {
                return d.x;
              })
              .attr('cy', function(d: any) {
                return d.y;
              });

            texts.attr('transform', function(d: any) {
              return 'translate(' + d.x + ',' + d.y + ')';
            });
          });

          /*force.on("tick", function() {
                    link.attr("x1", function(d) { return d.source.x; })
                        .attr("y1", function(d) { return d.source.y; })
                        .attr("x2", function(d) { return d.target.x; })
                        .attr("y2", function(d) { return d.target.y; });

                    node.attr("cx", function(d) { return d.x; })
                        .attr("cy", function(d) { return d.y; });
                    });*/
          // });
        }
      }
  }

  ngOnInit() {
    this.sub = this.route.params.subscribe(params => {
      this.key = params['graphKey'];
    });
  }
}
