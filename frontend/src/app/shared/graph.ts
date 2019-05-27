export class Graph {
  id: string;
  name: string;
  nodes: Array<any>;
  links: Array<any>;


  static decode(json: any): Graph {
    const g = Object.create(Graph.prototype);
    return Object.assign(g, json, {
    });
  }

}

