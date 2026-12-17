import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, signal, viewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Subscription, combineLatest } from 'rxjs';
import * as d3 from 'd3';

import { LanguageService } from '../i18n/language.service';
import { NotificationService } from '../notifications/notification.service';
import { Generator, GeneratorParam, RestService } from '../rest.service';
import { ArrayEditor } from '../shared/array-editor/array-editor';
import { Graph, GraphLink, GraphNode } from '../shared/graph';
import { forgetGraph, rememberGraph } from '../shared/start-page';

type Svg = d3.Selection<SVGSVGElement, unknown, null, undefined>;
type Group = d3.Selection<SVGGElement, unknown, null, undefined>;

const MIN_WIDTH = 300;
const MIN_HEIGHT = 400;
const PARAMS_OPEN_KEY = 'ranuclust.paramsOpen';
/** Clustering methods that can be asked for in the URL (?method=...). */
const METHODS = ['louvain', '2modLouvain'];

@Component({
  selector: 'app-graph-view',
  imports: [FormsModule, RouterLink, TranslatePipe, ArrayEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './graph-view.html',
  styleUrl: './graph-view.less',
  host: { '(window:resize)': 'resize()' }
})
export class GraphView {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly rest = inject(RestService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  private readonly notifications = inject(NotificationService);

  private readonly canvas = viewChild.required<ElementRef<HTMLDivElement>>('canvas');

  protected readonly key = signal<string | null>(null);
  /** Generator arguments as a JSON string, kept in the URL (?params=...). */
  protected readonly params = signal('');
  protected readonly graphName = signal('');
  /** Clustering shown, kept in the URL (?method=...) so that it survives a reload or a shared link. */
  protected readonly method = signal('');
  /** The same graph as JSON (API), for the JSON link. */
  protected readonly jsonUrl = computed(() => {
    const query = new URLSearchParams({ graph_key: this.key() ?? '' });
    if (this.params()) {
      query.set('params', this.params());
    }
    if (this.method()) {
      query.set('method', this.method());
    }
    return '/api/v1/graph?' + query.toString();
  });
  /** Set when `key` is a networkx generator: its description and example parameters. */
  protected readonly generator = signal<Generator | null>(null);
  /** Form values by parameter name (plain object: edited through ngModel). */
  protected paramValues: Record<string, unknown> = {};
  protected readonly showHelp = signal(false);
  /** Parameter card unfolded (remembered across visits). */
  protected readonly paramsOpen = signal(readStoredFlag(PARAMS_OPEN_KEY, true));
  /** Parsed URL parameters: what the drawn graph was generated with (besides the examples). */
  private readonly appliedParams = computed<Record<string, unknown>>(() => {
    try {
      const value = this.params() ? JSON.parse(this.params()) : {};
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch {
      return {};
    }
  });
  /** Shown in the folded card header: "n=500 · k=4" (empty with the example values). */
  protected readonly appliedSummary = computed(() =>
    Object.entries(this.appliedParams()).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(' · '));
  protected readonly helpSummary = computed(() =>
    (this.generator()?.help ?? '').trim().split(/\n\s*\n/)[0].replace(/\s+/g, ' '));
  protected readonly editQueryParams = computed(() => (this.params() ? { params: this.params() } : {}));
  /** Parameters edited in the inline form (numbers, text, booleans)... */
  protected readonly scalarParams = computed(() => (this.generator()?.params ?? []).filter(p => !this.isArray(p)));
  /** ...and those edited with the list/matrix editor, each on its own line. */
  protected readonly arrayParams = computed(() => (this.generator()?.params ?? []).filter(p => this.isArray(p)));

  private width = 960;
  private height = 500;
  private svg?: Svg;
  private container?: Group;
  private zoom?: d3.ZoomBehavior<SVGSVGElement, unknown>;
  private simulation?: d3.Simulation<GraphNode, GraphLink>;
  private readonly color = d3.schemeCategory10;
  private loadSub?: Subscription;
  private generatorSub?: Subscription;
  private viewReady = false;
  private pendingGraph?: Graph;

  constructor() {
    combineLatest([this.route.paramMap, this.route.queryParamMap])
      .pipe(takeUntilDestroyed())
      .subscribe(([p, q]) => {
        const key = p.get('graphKey');
        const keyChanged = key !== this.key();
        this.key.set(key);
        this.params.set(q.get('params') ?? '');
        const method = q.get('method') ?? '';
        this.method.set(METHODS.includes(method) ? method : '');
        if (keyChanged) {
          this.loadGenerator();
        } else {
          this.fillForm();
        }
        this.load(this.method());
      });

    // Texts above the drawing change length with the language: refit it.
    this.translate.onLangChange.pipe(takeUntilDestroyed()).subscribe(() => setTimeout(() => this.resize()));

    afterNextRender(() => {
      this.viewReady = true;
      if (this.pendingGraph) {
        this.draw(this.pendingGraph);
        this.pendingGraph = undefined;
      }
    });

    inject(DestroyRef).onDestroy(() => {
      this.simulation?.stop();
      this.loadSub?.unsubscribe();
      this.generatorSub?.unsubscribe();
    });
  }

  /** Fetch the graph (optionally clustered with `method`) and draw it. */
  protected load(method: string): void {
    const key = this.key();
    if (!key) {
      return;
    }
    this.loadSub?.unsubscribe();  // only the latest request matters
    this.loadSub = this.rest.getGraph(key, this.params(), method).subscribe({
      next: graph => this.onGraph(graph),
      error: (err: HttpErrorResponse) => {
        if (err.error?.code === 'graph_not_found') {
          forgetGraph(key);  // deleted: "/" must not come back to it
        }
        this.notifications.notify('error', this.language.errorMessage(err.error, err.status));
      }
    });
  }

  /**
   * Clustering links navigate (?method=...). Clicking the method already shown runs it
   * again (the router ignores a navigation to the current URL): useful without a seed.
   */
  protected cluster(method: string): void {
    if (method === this.method()) {
      this.load(method);
    }
  }

  private onGraph(graph: Graph): void {
    this.graphName.set(graph.name);
    rememberGraph(this.key()!, this.params());
    const c = graph.clustering;
    if (c) {
      let text = this.t('view.communities', { method: c.method, count: c.communities });
      if (c.attributes) {
        text = this.t('view.attributesUsed', { text, attributes: c.attributes });
      }
      this.notifications.notify('success', text);
    }
    if (this.viewReady) {
      this.draw(graph);
    } else {
      this.pendingGraph = graph;
    }
  }

  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params) as string;
  }

  // ---------------------------------------------------------------- generator form

  private loadGenerator(): void {
    this.generator.set(null);
    this.paramValues = {};
    this.showHelp.set(false);
    this.generatorSub?.unsubscribe();
    const key = this.key();
    if (!key) {
      return;
    }
    this.generatorSub = this.rest.getGenerator(key).subscribe({
      next: g => {
        this.fillForm(g);
        this.generator.set(g);
        setTimeout(() => this.resize());  // the parameter card pushes the drawing down
      },
      error: () => {}  // not a generator: stored graph
    });
  }

  /** Form values: example parameters overridden by the ones in the URL. */
  private fillForm(generator = this.generator()): void {
    if (!generator) {
      return;
    }
    const values: Record<string, unknown> = {};
    for (const p of generator.params) {
      const v = this.appliedValue(p);
      if (this.isArray(p)) {
        values[p.name] = structuredClone(v);  // edited as a real array by <app-array-editor>
      } else {
        values[p.name] = this.isBoolean(p) || this.isString(p) ? v : (v === null ? '' : JSON.stringify(v));
      }
    }
    this.paramValues = values;
  }

  protected isArray(p: GeneratorParam): boolean {
    return Array.isArray(p.value);
  }

  protected isBoolean(p: GeneratorParam): boolean {
    return typeof p.value === 'boolean';
  }

  protected isString(p: GeneratorParam): boolean {
    return typeof p.value === 'string';
  }

  /** Value the drawn graph was generated with: from the URL, else the example. */
  private appliedValue(p: GeneratorParam): unknown {
    const applied = this.appliedParams();
    // Own properties only: a parameter can be called "constructor" (random_shell_graph).
    return Object.hasOwn(applied, p.name) ? applied[p.name] : p.value;
  }

  /** Form field -> value sent to the server (numbers and lists typed as JSON text). */
  private fieldValue(p: GeneratorParam): unknown {
    const raw = this.paramValues[p.name];
    if (this.isArray(p) || this.isBoolean(p) || this.isString(p)) {
      return raw;
    }
    const text = String(raw ?? '').trim();
    if (text === '' || text === 'None' || text === 'null') {
      return null;
    }
    try {
      return JSON.parse(text);
    } catch {
      return text;  // the server reports a precise error
    }
  }

  /** The field differs from the value the drawn graph was generated with. */
  protected isChanged(p: GeneratorParam): boolean {
    return JSON.stringify(this.fieldValue(p)) !== JSON.stringify(this.appliedValue(p));
  }

  /** Some edited parameters are not applied yet (evaluated at each change detection: few fields). */
  protected formDirty(): boolean {
    return (this.generator()?.params ?? []).some(p => this.isChanged(p));
  }

  protected toggleParams(): void {
    this.paramsOpen.update(v => !v);
    storeFlag(PARAMS_OPEN_KEY, this.paramsOpen());
    setTimeout(() => this.resize());  // the drawing gets (or gives back) the card's height
  }

  /** Back to the values of the drawn graph. */
  protected cancelParams(): void {
    this.fillForm();
  }

  protected toggleHelp(event: Event): void {
    event.preventDefault();
    this.showHelp.update(v => !v);
    setTimeout(() => this.resize());  // the parameter card height changed
  }

  /** Rebuild the generator with the form values (only differences from the examples go in the URL). */
  protected generate(): void {
    const generator = this.generator();
    if (!generator) {
      return;
    }
    const diff: Record<string, unknown> = {};
    for (const p of generator.params) {
      const value = this.fieldValue(p);
      if (JSON.stringify(value) !== JSON.stringify(p.value)) {
        diff[p.name] = value;
      }
    }
    const params = Object.keys(diff).length ? JSON.stringify(diff) : '';
    if (params === this.params() && !this.method()) {
      this.load('');  // same parameters: just redraw
    } else {
      // A new graph is shown without clustering.
      this.router.navigate([], { relativeTo: this.route, queryParams: params ? { params } : {} });
    }
  }

  protected resetParams(): void {
    if (this.params() || this.method()) {
      this.router.navigate([], { relativeTo: this.route, queryParams: {} });
    } else {
      this.fillForm();
      this.load('');
    }
  }

  // ---------------------------------------------------------------- drawing

  /**
   * Fit the drawing area to the page: full width, and the height left between
   * its top and the fixed bottom navbar (at least MIN_HEIGHT).
   */
  protected resize(): void {
    const el = this.canvas().nativeElement;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const bottomNav = document.querySelector<HTMLElement>('nav.fixed-bottom');
    const reserved = (bottomNav?.offsetHeight ?? 0) + 8;
    const width = Math.max(MIN_WIDTH, el.clientWidth);
    const height = Math.max(MIN_HEIGHT, window.innerHeight - top - reserved);
    if (width === this.width && height === this.height && this.svg) {
      return;
    }
    this.width = width;
    this.height = height;
    if (this.svg) {
      this.svg.attr('width', width).attr('height', height);
      if (this.simulation) {
        // Re-centre the graph in the new area.
        this.simulation.force('center', d3.forceCenter(width / 2, height / 2));
        this.simulation.alpha(0.1).restart();
      }
    }
  }

  /** Back to the initial zoom level and position. */
  protected resetZoom(): void {
    if (this.svg && this.zoom) {
      this.svg.transition().duration(300).call(this.zoom.transform, d3.zoomIdentity);
    }
  }

  private createSvg(): Svg {
    this.resize();
    const svg = d3.select(this.canvas().nativeElement)
      .append('svg')
      .attr('width', this.width)
      .attr('height', this.height)
      .style('display', 'block')
      .style('box-sizing', 'border-box')  // keep the border inside the computed width
      .style('border', '1px solid #dee2e6')
      .style('cursor', 'move');
    // Zoom (wheel) and pan (drag on the background) move the whole drawing.
    this.zoom = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.1, 10])
      .on('zoom', event => this.container?.attr('transform', event.transform.toString()));
    svg.call(this.zoom).on('dblclick.zoom', null);
    return svg;
  }

  private draw(graph: Graph): void {
    const svg = this.svg ??= this.createSvg();

    // Redraw from scratch, keeping the current zoom level.
    this.simulation?.stop();
    svg.selectAll('*').remove();
    const container = svg.append('g').attr('transform', d3.zoomTransform(svg.node()!).toString());
    this.container = container;

    const nodes = graph.nodes;
    const links = graph.links;
    const simulation = d3.forceSimulation<GraphNode, GraphLink>(nodes)
      .force('charge', d3.forceManyBody().strength(-120))
      .force('center', d3.forceCenter(this.width / 2, this.height / 2))
      .force('link', d3.forceLink<GraphNode, GraphLink>(links));
    this.simulation = simulation;

    // Dragging a node pins it under the pointer while the simulation re-adjusts the others.
    const drag = d3.drag<SVGCircleElement, GraphNode>()
      .on('start', (event, d) => {
        if (!event.active) {
          simulation.alphaTarget(0.3).restart();
        }
        d.fx = d.x;
        d.fy = d.y;
      })
      .on('drag', (event, d) => {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on('end', (event, d) => {
        if (!event.active) {
          simulation.alphaTarget(0);
        }
        d.fx = null;
        d.fy = null;
      });

    const link = container.selectAll<SVGLineElement, GraphLink>('.link')
      .data(links)
      .join('line')
      .attr('class', 'link')
      .style('stroke', 'black')
      .style('stroke-width', d => d.value);

    const node = container.selectAll<SVGCircleElement, GraphNode>('.node')
      .data(nodes)
      .join('circle')
      .attr('class', 'node')
      .attr('r', 5)
      .style('fill', d => this.color[d.group % this.color.length])
      .style('cursor', 'pointer')
      .call(drag);
    node.append('title').text(d => [String(d.label),
      ...Object.entries(d.attributes ?? {}).map(([k, v]) => `${k}: ${v}`)].join('\n'));

    const labels = container.selectAll<SVGTextElement, GraphNode>('text.label')
      .data(nodes)
      .join('text')
      .attr('class', 'label')
      .attr('fill', 'black')
      .style('pointer-events', 'none')  // labels must not block node dragging
      .text(d => String(d.label));

    const pos = (end: number | GraphNode, axis: 'x' | 'y') => (end as GraphNode)[axis] ?? 0;
    simulation.on('tick', () => {
      link
        .attr('x1', d => pos(d.source, 'x'))
        .attr('y1', d => pos(d.source, 'y'))
        .attr('x2', d => pos(d.target, 'x'))
        .attr('y2', d => pos(d.target, 'y'));
      node
        .attr('cx', d => d.x ?? 0)
        .attr('cy', d => d.y ?? 0);
      labels.attr('transform', d => `translate(${d.x ?? 0},${d.y ?? 0})`);
    });
  }
}

function readStoredFlag(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value === 'true';
  } catch {
    return fallback;
  }
}

function storeFlag(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // storage unavailable: the choice just isn't remembered
  }
}
