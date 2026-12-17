"""Import of graph files uploaded by users.

Supported formats (by file extension):
  .graphml, .gexf, .gml, .net (Pajek), .json (networkx / D3 node-link),
  .csv, .tsv, .txt: edge list "source,target[,weight,...]", with an optional
  second CSV file of node attributes "id,attr1,attr2,...".

Every graph becomes a simple undirected networkx Graph (parallel edges merged,
their weights added). Text values that look like numbers become numbers, so
that 2-mod Louvain can use them as attributes.
"""

import csv
import io
import json
import numbers
import os

import networkx as nx

from errors import ApiError

FORMATS = {
    ".graphml": "graphml", ".gexf": "gexf", ".gml": "gml", ".net": "pajek",
    ".json": "json", ".csv": "csv", ".tsv": "csv", ".txt": "csv",
}
IDENTITY_KEYS = {"label", "id", "name"}
EDGE_HEADER_WORDS = {"source", "target", "from", "to", "src", "dst", "node1", "node2", "weight", "value"}


class ImportFailed(ApiError):
    pass


def _number(value):
    """Number for numeric-looking text, the value itself otherwise."""
    if isinstance(value, str):
        text = value.strip()
        try:
            number = float(text)
        except ValueError:
            return value
        return int(number) if number.is_integer() and "." not in text and "e" not in text.lower() else number
    return value


def _text(data):
    for encoding in ("utf-8-sig", "latin-1"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise ImportFailed("parse_failed", "cannot decode the file", detail="encoding")


def _check_xml(text):
    # Entity declarations allow "billion laughs" style attacks: real graph files do not need them.
    head = text[:4096].upper()
    if "<!DOCTYPE" in head or "<!ENTITY" in text.upper():
        raise ImportFailed("unsafe_xml", "XML files with a DOCTYPE or entities are refused")


def _rows(text):
    sample = text[:4096]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t ")
    except csv.Error:
        dialect = csv.excel_tab if "\t" in sample else csv.excel
    rows = [[cell.strip() for cell in row] for row in csv.reader(io.StringIO(text), dialect)]
    return [row for row in rows if row and any(row) and not row[0].startswith("#")]


def _read_edge_list(text):
    rows = _rows(text)
    if not rows:
        raise ImportFailed("empty_graph", "the file contains no edge")
    header = None
    if {c.lower() for c in rows[0]} & EDGE_HEADER_WORDS:
        header, rows = [c.lower() for c in rows[0]], rows[1:]
    G = nx.MultiGraph()
    for line, row in enumerate(rows, start=2 if header else 1):
        if len(row) < 2 or not row[0] or not row[1]:
            raise ImportFailed("parse_failed", "line %d: two node ids expected" % line,
                               detail="line %d: two node ids expected" % line)
        data = {}
        if header:
            for name, value in zip(header[2:], row[2:]):
                if value != "":
                    data["weight" if name == "value" else name] = _number(value)
        elif len(row) > 2 and row[2] != "":
            data["weight"] = _number(row[2])
        G.add_edge(row[0], row[1], **data)
    return G


def _add_node_attributes(G, text):
    rows = _rows(text)
    if len(rows) < 2:
        raise ImportFailed("parse_failed", "the node file needs a header and one row per node",
                           detail="node file: header + one row per node expected")
    header = rows[0]
    for row in rows[1:]:
        if not row[0]:
            continue
        node = row[0]
        if node not in G:
            G.add_node(node)
        for name, value in zip(header[1:], row[1:]):
            if value != "":
                G.nodes[node][name] = _number(value)


def _read(fmt, text, data):
    if fmt == "graphml":
        _check_xml(text)
        return nx.parse_graphml(text)
    if fmt == "gexf":
        _check_xml(text)
        return nx.read_gexf(io.BytesIO(data))
    if fmt == "gml":
        return nx.parse_gml(text.splitlines(), label="label")
    if fmt == "pajek":
        return nx.parse_pajek(text.splitlines())
    if fmt == "json":
        data = json.loads(text)
        links = "links" if "links" in data else "edges"
        return nx.node_link_graph(data, edges=links)
    return _read_edge_list(text)


def _simple_graph(G):
    """Undirected simple graph; parallel / reciprocal edges merged, weights added."""
    H = nx.Graph()
    for n, data in G.nodes(data=True):
        # Names and ids stay text: they are not attributes to cluster on.
        H.add_node(n, **{k: (str(v) if k in IDENTITY_KEYS else _number(v)) for k, v in data.items()})
    for u, v, data in G.edges(data=True):
        data = {k: _number(val) for k, val in data.items()}
        weight = data.pop("weight", 1)
        if not isinstance(weight, numbers.Real) or isinstance(weight, bool) or weight <= 0:
            raise ImportFailed("bad_weight", "edge %s-%s: weight must be a positive number" % (u, v),
                               edge="%s - %s" % (u, v), weight=str(weight))
        if H.has_edge(u, v):
            H[u][v]["weight"] += weight
        else:
            H.add_edge(u, v, weight=weight, **data)
    return H


def parse(filename, data, nodes_data=None, max_nodes=2000, max_edges=20000):
    """Graph read from an uploaded file (and optional node attribute CSV file)."""
    ext = os.path.splitext(filename or "")[1].lower()
    fmt = FORMATS.get(ext)
    if fmt is None:
        raise ImportFailed("unsupported_format", "unsupported file type: " + (ext or filename),
                           ext=ext or filename, formats=", ".join(sorted(FORMATS)))
    text = _text(data)
    try:
        G = _read(fmt, text, data)
        if nodes_data is not None:
            if fmt != "csv":
                raise ImportFailed("parse_failed", "a node file only goes with a CSV edge list",
                                   detail="node file only with a CSV edge list")
            _add_node_attributes(G, _text(nodes_data))
    except ApiError:
        raise
    except Exception as exc:
        detail = str(exc) or type(exc).__name__
        raise ImportFailed("parse_failed", "cannot read the file: " + detail, detail=detail)
    G = _simple_graph(G)
    if G.number_of_nodes() == 0:
        raise ImportFailed("empty_graph", "the file contains no node")
    if G.number_of_nodes() > max_nodes or G.number_of_edges() > max_edges:
        raise ImportFailed(
            "graph_too_large",
            "graph too large (%d nodes, %d edges; max %d nodes, %d edges)"
            % (G.number_of_nodes(), G.number_of_edges(), max_nodes, max_edges),
            nodes=G.number_of_nodes(), edges=G.number_of_edges(), maxNodes=max_nodes, maxEdges=max_edges)
    return G


def numeric_attributes(G):
    """Names of the node attributes that are numbers on every node (used by 2-mod Louvain)."""
    keys = {k for _, d in G.nodes(data=True) for k in d}
    return sorted(k for k in keys
                  if all(isinstance(G.nodes[n].get(k), numbers.Real)
                         and not isinstance(G.nodes[n].get(k), bool) for n in G))
