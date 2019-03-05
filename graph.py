#!/usr/bin/env python
#
# Copyright 2007 Google Inc.
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.
#
from flask import Flask
from flask import request

import networkx as nx
from pprint import pformat
import json
#from networkx.readwrite import d3_js

from google.appengine.ext import ndb

import pickle
import community

app = Flask(__name__)

class DsGraph(ndb.Model):
    name = ndb.StringProperty()
    pickled = ndb.PickleProperty()
    attributes = ndb.PickleProperty()

def storedGraph(key):
        #greetings_query = Greeting.query(ancestor=guestbook_key(guestbook_name)).order(-Greeting.date)
        #greetings_query = DsGraph.query()
        #greetings = greetings_query.fetch(10)
        
        return basicGraph() #greetings
        

def condensedGraph(G):
    """
    Graph using Louvain
    """
    dicmod = community.best_partition(G)
    
    dicmodnames = {}
    
    
    
    cG = nx.Graph()
    
    for nod in dicmod.values():
        name=""
        for node in dicmod:
            if dicmod[node] == nod:
                name=name+node+","
        for nod2 in dicmod:
            if dicmod[nod2]==nod:
                dicmodnames[nod2]  = name
        cG.add_node(name)
    #iterate edges
    for a,b,data in G.edges_iter(data=True):
        w_prec = cG.get_edge_data(a, b, {"weight":0}).get("weight", 0)
        cG.add_edge(dicmodnames[a],dicmodnames[b],{"weight":data.get("weight",0)+w_prec})
    
    return cG
    
    
def basicGraph():
        G=nx.Graph() 
        G.add_node("Coucou")
        G.add_node("Salut")
        G.add_node("Salut2")
        G.add_node("Salut3")
        G.add_node("Salut4")
        G.add_node("Bonjour")
        G.add_edge("Coucou","Bonjour",weight=1)
        G.add_edge("Salut2","Salut3",weight=1)
        G.add_edge("Salut","Salut3",weight=5)
        G.add_edge("Salut2","Salut4",weight=1)
        G.add_edge("Salut2","Bonjour",weight=1)
        G.add_edge("Coucou","Salut4",weight=1)
        return G


def d3_json(globself,G, group=None):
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
    #globself.response.write(pformat(G.nodes()))
    #globself.response.write(pformat(G.links()))
    
    ints_graph = nx.convert_node_labels_to_integers(G,label_attribute="old_label")
    graph_nodes = ints_graph.nodes(data=True)
    graph_edges = ints_graph.edges(data=True)
    
    node_labels2 = nx.get_node_attributes(ints_graph,"old_label")  #[(b,a) for (a,b) in ints_graph.node_labels.items()]
    #globself.response.write(pformat(node_labels2))
    print (pformat(graph_nodes))
    #exit()
    
    
    node_labels = [(b,a) for (a,b) in node_labels2.items()]
    
    #globself.response.write(pformat(node_labels))
    
    
    #node_labels = [(b,a) for (a,b) in ints_graph.node_labels().items()] #nodes_iter().items()] 
    node_labels.sort()
    
    # Build up node dictionary in JSON format
    if group is None:
        graph_json = {'nodes': map(lambda n: {'name': str(node_labels[n][1]), 'group' : 0, 'label' : ints_graph.node[n]['old_label']}, xrange(len(node_labels)))}
    else:
        try:
            from pprint import pprint
            pprint(ints_graph.nodes())
            {'name': str(node_labels[0][1]),
            'group' : graph_nodes[0][1][group], 
            'label' : ints_graph.node[0]['old_label']} 
            graph_json = {'nodes' : map(lambda n: {'name': str(node_labels[n][1]), 'group' : graph_nodes[n][1][group], 'label' : ints_graph.node[n]['old_label']}, xrange(len(node_labels)))}
        except KeyError:
            raise nx.NetworkXError("The graph had no node attribute for '"+group+"'")
    
    # Build up edge dictionary in JSON format
    json_edges = list()
    for j, k, w in graph_edges:
        e = {'source' : j, 'target' : k}
        if any(map(lambda k: k=='weight', w.keys())):
            e['value'] = w['weight']
        else:
            e['value'] = 1
        json_edges.append(e)

    graph_json['links'] = json_edges
    return graph_json

    
    
@app.route('/graph.json')
def getFromId():
    MainHandler().get(request)


class MainHandler(): #webapp2.RequestHandler):
    
    def get(self, request):
        globself = self
        G=None
        key = request.args['graph_key']
        
        print key
        
        if  key != "":
            pickled_graph = storedGraph(key)
            #dsg.pickled = pickle.dumps(graph.basicGraph())
            G = (pickled_graph[0].pickled)
            #G.add_node(key)
            
        else:
            
            G = basicGraph()
            #G.add_node("BasicGraphWWWW")
            
        #self.response.write(pformat(G.node["Coucou"]))
        #data = json_graph.node_link_data(G)
        
        dicmod = community.best_partition(G)
        #self.response.write(pformat(dicmod))
        #self.response.write(G.node["Lyna"])
        #self.response.write(pformat(G.node))
        nx.set_node_attributes(G,'group',dicmod)
        #self.response.write(G.node["Lyna"])
        #self.response.write(pformat(G.node))
        #self.response.write("\n")
        #self.response.write("\n")
        #self.response.write(json.dumps(d3_json(globself,G,group="group")))
        
        self.response.write(json.dumps(d3_json(globself,condensedGraph(G))))
        
        

#app = webapp2.WSGIApplication([
#    ('/.*', MainHandler)
#], debug=True)
