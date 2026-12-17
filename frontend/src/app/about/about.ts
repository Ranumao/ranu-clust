import { ChangeDetectionStrategy, Component, VERSION } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/** A bibliographic reference; `role` names what it is for here (translated: about.ref.<role>). */
interface Reference {
  role: string;
  authors: string;
  year: number;
  title: string;
  venue: string;
  doi?: string;
  url?: string;
}

const doi = (id: string) => ({ doi: id, url: 'https://doi.org/' + id });

/** Titles stay in their original language. */
const REFERENCES: Reference[] = [
  {
    role: 'louvain', authors: 'V. D. Blondel, J.-L. Guillaume, R. Lambiotte, E. Lefebvre', year: 2008,
    title: 'Fast unfolding of communities in large networks',
    venue: 'Journal of Statistical Mechanics: Theory and Experiment, P10008',
    ...doi('10.1088/1742-5468/2008/10/P10008')
  },
  {
    role: 'modularity', authors: 'M. E. J. Newman, M. Girvan', year: 2004,
    title: 'Finding and evaluating community structure in networks',
    venue: 'Physical Review E 69, 026113', ...doi('10.1103/PhysRevE.69.026113')
  },
  {
    role: 'twoModLouvain', authors: 'D. Combe, C. Largeron, M. Géry, E. Egyed-Zsigmond', year: 2015,
    title: 'I-Louvain: An Attributed Graph Clustering Method',
    venue: 'Advances in Intelligent Data Analysis XIV (IDA 2015), LNCS 9385, Springer, p. 181-192',
    ...doi('10.1007/978-3-319-24465-5_16')
  },
  {
    role: 'thesis', authors: 'D. Combe', year: 2013,
    title: 'Détection de communautés dans les réseaux d\'information utilisant liens et attributs',
    venue: 'Thèse de doctorat en informatique, Université Jean Monnet, Saint-Étienne, soutenue le 15/10/2013',
    url: 'https://theses.fr/2013STET4018'
  },
  {
    role: 'anc', authors: 'C. Largeron, P.-N. Mougel, R. Rabbany, O. R. Zaïane', year: 2015,
    title: 'Generating Attributed Networks with Communities',
    venue: 'PLoS ONE 10(4), e0122777', ...doi('10.1371/journal.pone.0122777')
  },
  {
    role: 'networkx', authors: 'A. A. Hagberg, D. A. Schult, P. J. Swart', year: 2008,
    title: 'Exploring Network Structure, Dynamics, and Function using NetworkX',
    venue: 'Proceedings of the 7th Python in Science Conference (SciPy 2008), p. 11-15',
    url: 'https://conference.scipy.org/proceedings/SciPy2008/paper_2/'
  },
  {
    role: 'd3', authors: 'M. Bostock, V. Ogievetsky, J. Heer', year: 2011,
    title: 'D³: Data-Driven Documents',
    venue: 'IEEE Transactions on Visualization and Computer Graphics 17(12), p. 2301-2309',
    ...doi('10.1109/TVCG.2011.185')
  }
];

@Component({
  selector: 'app-about',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './about.html',
  styleUrl: './about.less'
})
export class About {
  /** Angular version actually running, so this page cannot drift from it. */
  protected readonly angularVersion = VERSION.full;
  protected readonly references = REFERENCES;
}
