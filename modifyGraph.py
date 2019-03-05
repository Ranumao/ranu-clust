#!/usr/bin/env python
#
#import webapp2
from flask import Flask
from flask import request
import networkx as nx
from pprint import pformat, pprint
import json
from google.appengine.ext import ndb

import community
import numpy as np
from networkx.readwrite import json_graph
#from community import best_partition
#from louvainPara import best_partition

#from networkx.readwrite import d3_js



@app.route('/modifyAreas', methods=['GET'])
def modifyAreas():
    key = request.form['graph_key']
    response = ""
    response+=("""<a href="/?graph_key="""+key+"""">Back</a><br><h1>Modifying the graph</h1>
<form method="post" target="modifyAreas.html">
Links / weight<br>

<input type="text" name="graphkey" value=\""""+key+"""\"><br>
<textarea name="links">"""+  graph2string(graph.storedGraph(key)[0].pickled)   +
"""</textarea>

<p>
<input type="submit">
</form>

<p>
<form method="post" target="modifyAreas.html">

Attributes<br>

<input type="text" name="graphkey" value=\""""+key+"""\"><br>

<textarea name="attribs">



</textarea>
<p>
<input type="submit">


</form>
""")
    return response
    

def headerGraph(graph_key):
    import graph
    try:
        out = '<a href="/?graph_key='+graph_key+'&method=2ml">2modLouvain</a> - <a href="/?graph_key='+graph_key+'&method=louvain">Louvain</a><br>'
        greetings = ndb.gql('SELECT * '
                            'FROM DsGraph '
                            #'WHERE ANCESTOR IS :1 '
                            'ORDER BY name DESC LIMIT 10')
            
    except Error:
        return "erro"
    print "before_greetings"
    for greeting in greetings:
        #if greeting.author:
        out = out +('<a href="/?graph_key='+greeting.name+'"><b> >'+greeting.name+'<</b></a>\n' )
    #else:
    #    self.response.out.write('An anonymous person wrote:')
    out = out + "<p><a href=\"/\">Defaut</a> <a href=\"/?graph_key=David\">David</a></p>"
    return out