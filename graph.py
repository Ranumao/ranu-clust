#!/usr/bin/env python

from __future__ import print_function
from __future__ import print_function
from flask import Flask
from flask import request

import networkx as nx
from pprint import pformat
import json
import webapp2
import random
import inspect
import sys
import logging
from main import testGraph
# from networkx.readwrite import d3_js

from google.appengine.ext import ndb

import pickle
import community
import louvainPara

app = Flask(__name__)


class DsGraph(ndb.Model):
    name = ndb.StringProperty()
    pickled = ndb.PickleProperty()
    attributes = ndb.PickleProperty()


def storedGraph(keyUrl):
    # greetings_query = DsGraph.query(ancestor=guestbook_key(guestbook_name)).order(-Greeting.date)
    entity_key = ndb.Key(urlsafe=keyUrl)
    return entity_key.get()


def condensedGraph(G):
    """
    Graph using Louvain
    """
    dicmod = community.best_partition(G)

    dicmodnames = {}

    cG = nx.Graph()

    for nod in dicmod.values():
        name = ""
        for node in dicmod:
            if dicmod[node] == nod:
                name = str(name) + str(node) + ","
        for nod2 in dicmod:
            if dicmod[nod2] == nod:
                dicmodnames[nod2] = name
        cG.add_node(name)
    # iterate edges
    for a, b, data in G.edges_iter(data=True):
        w_prec = cG.get_edge_data(a, b, {"weight": 0}).get("weight", 0)
        cG.add_edge(dicmodnames[a], dicmodnames[b], {"weight": data.get("weight", 0) + w_prec})

    return cG


def basicGraph():
    G = nx.Graph()
    G.add_node("Coucou")
    G.add_node("Salut")
    G.add_node("Salut2")
    G.add_node("Salut3")
    G.add_node("Salut4")
    G.add_node("Bonjour")
    G.add_edge("Coucou", "Bonjour", weight=1)
    G.add_edge("Salut2", "Salut3", weight=1)
    G.add_edge("Salut", "Salut3", weight=5)
    G.add_edge("Salut2", "Salut4", weight=1)
    G.add_edge("Salut2", "Bonjour", weight=1)
    G.add_edge("Coucou", "Salut4", weight=1)
    return G


def d3_json(globself, G, group=None):
    """Converts a NetworkX Graph to a properly D3.js JSON formatted dictionary
    
    Parameters
    ----------
    G : graph
        a NetworkX graph
    group : string, optional
        The name 'group' key for each node in the graph. This is used to 
        assign nodes to exclusive partitions, and for node coloring if visualizing.
        
    Examples
    --------
    >>> from networkx.readwrite import d3_js
    >>> G = nx.path_graph(4)
    >>> G.add_nodes_from(map(lambda i: (i, {'group': i}), G.nodes()))
    >>> d3_js.d3_json(G)
    {'links': [{'source': 0, 'target': 1, 'value': 1},
      {'source': 1, 'target': 2, 'value': 1},
      {'source': 2, 'target': 3, 'value': 1}],
     'nodes': [{'group': 0, 'nodeName': 0},
      {'group': 1, 'nodeName': 1},
      {'group': 2, 'nodeName': 2},
      {'group': 3, 'nodeName': 3}]}
    """
    # globself.response.write(pformat(G.nodes()))
    # globself.response.write(pformat(G.links()))

    ints_graph = nx.convert_node_labels_to_integers(G, label_attribute="old_label")
    graph_nodes = ints_graph.nodes(data=True)
    graph_edges = ints_graph.edges(data=True)

    node_labels2 = nx.get_node_attributes(ints_graph,
                                          "old_label")  # [(b,a) for (a,b) in ints_graph.node_labels.items()]
    # globself.response.write(pformat(node_labels2))
    print (pformat(graph_nodes))
    # exit()

    node_labels = [(b, a) for (a, b) in node_labels2.items()]

    # globself.response.write(pformat(node_labels))

    # node_labels = [(b,a) for (a,b) in ints_graph.node_labels().items()] #nodes_iter().items()]
    node_labels.sort()

    # Build up node dictionary in JSON format
    if group is None:
        graph_json = {'nodes': map(
            lambda n: {'name': str(node_labels[n][1]), 'group': 0, 'label': ints_graph.node[n]['old_label']},
            xrange(len(node_labels)))}
    else:
        try:
            from pprint import pprint
            pprint(ints_graph.nodes())
            {'name': str(node_labels[0][1]),
             'group': graph_nodes[0][1][group],
             'label': ints_graph.node[0]['old_label']}
            graph_json = {'nodes': map(lambda n: {'name': str(node_labels[n][1]), 'group': graph_nodes[n][1][group],
                                                  'label': ints_graph.node[n]['old_label']}, xrange(len(node_labels)))}
        except KeyError:
            raise nx.NetworkXError("The graph had no node attribute for '" + group + "'")

    # Build up edge dictionary in JSON format
    json_edges = list()
    for j, k, w in graph_edges:
        e = {'source': j, 'target': k}
        if any(map(lambda k: k == 'weight', w.keys())):
            e['value'] = w['weight']
        else:
            e['value'] = 1
        json_edges.append(e)

    graph_json['links'] = json_edges
    return graph_json


@app.route('/api/v1/graph')
def getFromId():
    return MainHandler().get(request)


@app.route('/api/v1/graph/addTestGraph')
def addTestGraph():
    dsg = DsGraph()

    G = basicGraph()
    # string2Graph(self, request.form["links"])

    dsg.name = str(random.randint(100, 500))
    dsg.pickled = G
    dsg.attributes = None

    dsg.put()
    return "Added!"


@app.route('/api/v1/restgraph/<graphname>', methods=['POST'])
def saveGraph(graphname):
    if request.method == 'POST':
        dsg = DsGraph()
        G = nx.Graph()

        for link in request.json["links"]:
            # G.add_node("Coucou")
            G.add_edge(link["source"], link["target"], weight=int(link["value"]))
        dsg.name = graphname
        dsg.pickled = G
        dsg.attributes = None
        dsg.put()

        reqJson = request.get_json()
        print (reqJson)
    else:
        reqJson = request.get_json()
        print (reqJson)
    return json.dumps({"message": graphname + " saved"}), 200


@app.route('/api/v1/restgraph/<keyUrl>', methods=['DELETE'])
def deleteGraph(keyUrl):
    entity_key = ndb.Key(urlsafe=keyUrl)
    entity_key.delete()
    return (json.dumps({"message": keyUrl + " deleted"}), 200)


@app.route('/api/v1/restgraph')
def getAll():
    tab = []
    # json.dumps([dsgToJson(p) for p in DsGraph.query().fetch()])
    for p in DsGraph.query().fetch():
        tab.append(dsgToJson(p))

    # for generator in inspect.getmembers(nx.generators):
    #     try:
    #         print generator
    #         tab.append({'name':generator[0]})
    #     except:
    #         print "exception"

    return json.dumps(tab)


@app.route('/api/v1/libraryGraph')
def getAllGraphsInLibrary():
    tab = []
    # json.dumps([dsgToJson(p) for p in DsGraph.query().fetch()])
    # for p in DsGraph.query().fetch():
    #     tab.append(dsgToJson(p))

    for generator in inspect.getmembers(nx.generators):
        try:
            print(generator)
            tab.append({'name': generator[0], 'help': generator[1].__doc__})
        except:
            print("exception")

    return json.dumps(tab)


def dsgToJson(dsg):
    obj = {'name': dsg.name, 'keyUrl': dsg.key.urlsafe()}

    return obj


class MainHandler(webapp2.RequestHandler):

    def __init__(self):
        pass

    def get(self, request):
        print("EEEE")
        globself = self
        g = None
        print("EEEE")
        key = request.args['graph_key']
        #if request.args['method']:
        #    clusteringMethod = request.args['method']
        #else:
        #    clusteringMethod = ""
        logging.info(key)
        print("EEEE")
        if key != "":
            if hasattr(nx.generators, key):
                graphName = key
                method_to_call = getattr(nx.generators, key)
                logging.info(method_to_call)
                if inspect.isfunction(method_to_call):
                    # method_to_call = getattr(nx.generators, key)
                    try:
                        g = method_to_call()
                    except:
                        try:
                            g = method_to_call(6)
                        except:
                            try:
                                g = method_to_call(5, 7)
                            except:
                                return json.dumps({'error': key + " arguments pas trouves"}), 500
                    logging.info("introspection")
            else:
                logging.info("not introspection")
                # try:
                pickled_graph = storedGraph(key)
                # dsg.pickled = pickle.dumps(graph.basicGraph())
                g = pickled_graph.pickled
                graphName = pickled_graph.name
                # g.add_node(key)
                # except:
                # response.status_int = 500
                # return (json.dumps({'error': "Could not get "+key}), 500)

        else:
            return json.dumps({'error': "key is empty"}), 500
            # g.add_node("BasicGraphWWWW")

        # self.response.write(pformat(g.node["Coucou"]))
        # data = json_graph.node_link_data(g)

        # self.response.write(pformat(dicmod))
        # self.response.write(g.node["Lyna"])
        # self.response.write(pformat(g.node))

        # if clusteringMethod != "":
        #    if clusteringMethod == "2ml":
        #        partition = louvainPara.best_partition(grap, authorIndex, tfIdfTab) 
        #    if clusteringMethod == "louvain":
        #        pass
        # else:

        #dicmod = community.best_partition(g.to_undirected())
        #nx.set_node_attributes(g, 'group', dicmod)

        # self.response.write(g.node["Lyna"])
        # self.response.write(pformat(g.node))
        # self.response.write("\n")
        # self.response.write("\n")
        # self.response.write(json.dumps(d3_json(globself,g,group="group")))

        #return json.dumps(d3_json(globself, condensedGraph(g)))

        d3Graph = d3_json(globself, g)
        d3Graph['name'] = graphName

        return json.dumps(d3Graph, indent=4)

# app = webapp2.WSGIApplication([
#    ('/.*', MainHandler)
# ], debug=True)
