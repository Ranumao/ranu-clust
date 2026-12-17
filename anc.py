"""ANC: generator of attributed graphs with communities.

Python implementation of the generator described in
    C. Largeron, P.-N. Mougel, R. Rabbany, O. R. Zaiane,
    "Generating Attributed Networks with Communities", PLoS ONE 10(4), 2015,
    doi:10.1371/journal.pone.0122777
(reference implementation in Java, GPL v3: perso.univ-st-etienne.fr/largeron/ANC_Generator/).

Steps of the paper:
 1. N vertices, each with one real attribute per entry of `sigmas`, drawn from N(0, sigma).
 2. Initialisation: K x NbRep vertices sampled, clustered by K-medoids (Euclidean distance);
    clusters cut to the size of the smallest one (vertices farthest from the cluster's
    center of gravity removed); within edges added among the members of each cluster.
 3. The other vertices are inserted by batches. Each one joins, with probability theta, a
    random community, otherwise the community C minimising
        dist(v, C) = mean_{r in Rep(C)} d(v, r) + min_{r in Rep(C)} d(v, r)
    over the community representatives Rep(C). It then gets
      - E_wth = Rand_PL(Ewthmax) within edges, endpoints in its community chosen by
        preferential attachment (probability proportional to the degree),
      - E_btw = Rand_PL(Ebtwmax) between edges, endpoints among the representatives of the
        other communities with probability proportional to 1 / d(v, u),
    where Rand_PL(m) draws x in {1..m} with probability proportional to x^-2.
    After each batch, the representatives are resampled (NbRep per community).
 4. While the graph has fewer than MTE edges: random triadic closure inside communities.

Points the paper leaves open (its pseudo-code is only given as images), and the choice made here:
 * batch size: 5 % of N (at least 1 vertex);
 * random community (theta): uniform over the K communities;
 * draws of neighbours are without replacement, capped by the number of candidates;
 * preferential attachment uses degree + 1, so that vertices without edges can be chosen;
 * vertices removed in step 2 are inserted later like the others (step 3);
 * initial within edges: E_wth = Rand_PL(Ewthmax) per vertex, endpoints uniform in its cluster.
"""

import random

import networkx as nx
import numpy as np


def _rand_pl(rnd, m):
    """Rand_PL: x in {1..m} with probability proportional to x^-2 (0 if m < 1)."""
    if m < 1:
        return 0
    weights = [x ** -2 for x in range(1, m + 1)]
    return rnd.choices(range(1, m + 1), weights=weights)[0]


def _sample_without_replacement(rnd, candidates, weights, k):
    """Draw k distinct candidates, each draw proportional to the remaining weights."""
    candidates = list(candidates)
    weights = [float(w) for w in weights]
    chosen = []
    for _ in range(min(k, len(candidates))):
        total = sum(weights)
        if total <= 0:
            i = rnd.randrange(len(candidates))
        else:
            i = rnd.choices(range(len(candidates)), weights=weights)[0]
        chosen.append(candidates.pop(i))
        weights.pop(i)
    return chosen


def _kmedoids(X, k, rnd, iterations=50):
    """Simple alternating K-medoids (Euclidean). Returns the cluster index of each row."""
    n = len(X)
    D = np.sqrt(((X[:, None, :] - X[None, :, :]) ** 2).sum(axis=2))
    # k-medoids++ style seeding
    medoids = [rnd.randrange(n)]
    while len(medoids) < k:
        d2 = D[:, medoids].min(axis=1) ** 2
        medoids.append(rnd.choices(range(n), weights=d2.tolist())[0] if d2.sum() > 0 else rnd.randrange(n))
    labels = D[:, medoids].argmin(axis=1)
    for _ in range(iterations):
        new_medoids = []
        for c in range(k):
            members = np.flatnonzero(labels == c)
            if len(members) == 0:
                new_medoids.append(medoids[c])
                continue
            costs = D[np.ix_(members, members)].sum(axis=1)
            new_medoids.append(int(members[costs.argmin()]))
        new_labels = D[:, new_medoids].argmin(axis=1)
        if new_medoids == medoids and (new_labels == labels).all():
            break
        medoids, labels = new_medoids, new_labels
    return labels


def anc_graph(n=300, k=3, sigmas=(1.0, 7.0), theta=0.0, nb_rep=30,
              e_wth_max=6, e_btw_max=3, mte=0, seed=42, max_edges=None):
    """Attributed graph with K communities (ANC generator, Largeron et al. 2015).

    Returns a networkx Graph whose nodes 0..n-1 carry the attributes a1, a2, ...
    (one per entry of `sigmas`) and their true community as the text attribute
    `community` ("C1".."CK"), which clustering methods do not use.
    """
    n, k, nb_rep = int(n), int(k), int(nb_rep)
    e_wth_max, e_btw_max, mte = int(e_wth_max), int(e_btw_max), int(mte)
    sigmas = [float(s) for s in (sigmas if isinstance(sigmas, (list, tuple)) else [sigmas])]
    if k < 1 or n < k:
        raise ValueError("need 1 <= k <= n")
    if not sigmas or any(s <= 0 for s in sigmas):
        raise ValueError("sigmas must be a non-empty list of positive standard deviations")
    if nb_rep < 1 or k * nb_rep > n:
        raise ValueError("need 1 <= nb_rep and k * nb_rep <= n")
    if e_wth_max < 1:
        raise ValueError("e_wth_max must be >= 1")
    if not 0 <= e_btw_max <= e_wth_max:
        raise ValueError("e_btw_max must be between 0 and e_wth_max")
    if not 0 <= theta <= 1:
        raise ValueError("theta must be between 0 and 1")
    if max_edges is not None and mte > max_edges:
        raise ValueError("mte must be <= %d" % max_edges)

    rnd = random.Random(seed)
    nprnd = np.random.default_rng(seed)

    # 1. vertices and attributes
    X = np.column_stack([nprnd.normal(0.0, s, n) for s in sigmas])
    G = nx.Graph()
    for v in range(n):
        G.add_node(v, **{"a%d" % (j + 1): round(float(X[v, j]), 3) for j in range(len(sigmas))})

    def dist(u, v):
        return float(np.sqrt(((X[u] - X[v]) ** 2).sum()))

    community = {}
    members = [[] for _ in range(k)]

    # 2. initial communities: K-medoids on a sample of K x NbRep vertices
    init = rnd.sample(range(n), k * nb_rep)
    labels = _kmedoids(X[init], k, rnd)
    clusters = [[init[i] for i in range(len(init)) if labels[i] == c] for c in range(k)]
    smallest = min(len(c) for c in clusters)
    if smallest == 0:
        raise ValueError("K-medoids produced an empty cluster: increase nb_rep")
    for c, cluster in enumerate(clusters):
        center = X[cluster].mean(axis=0)
        cluster.sort(key=lambda v: ((X[v] - center) ** 2).sum())
        for v in cluster[:smallest]:          # farthest vertices are left for step 3
            community[v] = c
            members[c].append(v)
    for c in range(k):
        for v in members[c]:
            others = [u for u in members[c] if u != v and not G.has_edge(u, v)]
            for u in rnd.sample(others, min(_rand_pl(rnd, e_wth_max), len(others))):
                G.add_edge(v, u)

    def resample_representatives():
        return [rnd.sample(m, min(nb_rep, len(m))) for m in members]

    reps = resample_representatives()

    # 3. insertion of the other vertices, by batches
    to_add = [v for v in range(n) if v not in community]
    rnd.shuffle(to_add)
    batch_size = max(1, n // 20)
    while to_add:
        batch, to_add = to_add[:batch_size], to_add[batch_size:]
        for v in batch:
            if rnd.random() < theta:
                c = rnd.randrange(k)
            else:
                def score(c):
                    d = [dist(v, r) for r in reps[c]]
                    return sum(d) / len(d) + min(d)
                c = min(range(k), key=score)
            # within edges: preferential attachment inside the community
            candidates = list(members[c])
            for u in _sample_without_replacement(rnd, candidates,
                                                 [G.degree(u) + 1 for u in candidates],
                                                 _rand_pl(rnd, e_wth_max)):
                G.add_edge(v, u)
            # between edges: representatives of the other communities, closer = likelier
            candidates = [u for o in range(k) if o != c for u in reps[o]]
            for u in _sample_without_replacement(rnd, candidates,
                                                 [1.0 / max(dist(v, u), 1e-9) for u in candidates],
                                                 _rand_pl(rnd, e_btw_max)):
                G.add_edge(v, u)
            community[v] = c
            members[c].append(v)
        reps = resample_representatives()

    # 4. triadic closure inside communities until MTE edges (or every community is a clique)
    if G.number_of_edges() < mte:
        attempts = 0
        max_attempts = 50 * mte + 1000
        while G.number_of_edges() < mte and attempts < max_attempts:
            attempts += 1
            v = rnd.randrange(n)
            neigh = [u for u in G[v] if community[u] == community[v]]
            if len(neigh) < 2:
                continue
            a, b = rnd.sample(neigh, 2)
            if not G.has_edge(a, b):
                G.add_edge(a, b)

    nx.set_node_attributes(G, {v: "C%d" % (community[v] + 1) for v in G}, "community")
    return G
