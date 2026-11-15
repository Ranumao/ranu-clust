/** Graph as returned by GET /api/v1/graph (D3 node-link format). */
export interface GraphNode {
  name: string;
  label: unknown;
  group: number;
  // set by the d3 force simulation
  x?: number;
  y?: number;
  fx?: number | null;
  fy?: number | null;
}

export interface GraphLink {
  source: number | GraphNode;
  target: number | GraphNode;
  value: number;
}

export interface Clustering {
  method: string;
  communities: number;
  attributes: string | null;
}

export interface Graph {
  name: string;
  nodes: GraphNode[];
  links: GraphLink[];
  clustering?: Clustering;
}
