import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AgGridAngular } from 'ag-grid-angular';
import {
  CellClassParams, CellStyleModule, CellValueChangedEvent, ClientSideRowModelModule, ColDef, GetRowIdParams,
  GridApi, GridReadyEvent, ModuleRegistry, NumberEditorModule, RenderApiModule, RowApiModule, RowSelectionModule,
  RowSelectionOptions, ScrollApiModule, TextEditorModule, UndoRedoEditModule, ValueGetterParams, ValueSetterParams,
  themeBalham
} from 'ag-grid-community';
import { Subscription } from 'rxjs';

import { LanguageService } from '../i18n/language.service';
import { NotificationService } from '../notifications/notification.service';
import { RestService } from '../rest.service';
import { Graph } from '../shared/graph';

// AG Grid only bundles the features that are registered: in-memory rows, text/number editing,
// row selection (to delete rows), cell classes (invalid cells), undo/redo of cell edits, and the
// API calls used here (refreshCells, ensureIndexVisible, getRowNode).
// Registered here so it stays in this lazily loaded page.
ModuleRegistry.registerModules([
  ClientSideRowModelModule, TextEditorModule, NumberEditorModule, RowSelectionModule, CellStyleModule,
  UndoRedoEditModule, RenderApiModule, ScrollApiModule, RowApiModule
]);

type Tab = 'general' | 'nodes' | 'links';
type Attributes = Record<string, number | string>;

/** A node as edited in the grid. `original` keeps the stored label (often a number). */
interface NodeRow {
  id: number;
  label: string;
  original?: unknown;
  attributes: Attributes;
}

/** A link as edited in the grid: its ends are node labels (easier to type than indices). */
interface LinkRow {
  id: number;
  source: string;
  target: string;
  value: number | null;
}

/** What is sent to the server, also used to tell whether something changed. */
interface Payload {
  name: string;
  nodes: { label: unknown; attributes: Attributes }[];
  links: { source: number; target: number; value: number | null }[];
}

/** A problem that prevents saving, translated with `edit.<key>`. */
interface Problem {
  tab: Tab;
  rowId: number;
  field: string;
  key: string;
  params: Record<string, unknown>;
}

const MAX_SHOWN_PROBLEMS = 5;

@Component({
  selector: 'app-edit-graph',
  imports: [FormsModule, RouterLink, TranslatePipe, AgGridAngular],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './edit-graph.html',
  styleUrl: './edit-graph.less',
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
    '(window:keydown)': 'onKeydown($event)'
  }
})
export class EditGraph {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly rest = inject(RestService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  private readonly notifications = inject(NotificationService);

  protected readonly key = signal('');
  /** Generator arguments the graph was built with (generated graphs only). */
  protected readonly generatorParams = signal('');
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  /** The key names a generator: saving creates a new stored graph. */
  protected readonly isGenerated = signal(false);
  protected readonly graphName = signal('');
  protected readonly nodes = signal<NodeRow[]>([]);
  protected readonly links = signal<LinkRow[]>([]);
  protected readonly attributeKeys = signal<string[]>([]);
  protected readonly tab = signal<Tab>('general');
  protected readonly selectedNodes = signal(0);
  protected readonly selectedLinks = signal(0);
  protected newAttribute = '';

  /** Bumped on every grid edit: the rows are edited in place, signals can't see it. */
  private readonly version = signal(0);
  /** Last loaded or saved state (JSON of the payload). */
  private readonly savedState = signal('');
  private nextId = 0;
  private loadSub?: Subscription;
  private nodeApi?: GridApi<NodeRow>;
  private linkApi?: GridApi<LinkRow>;

  protected readonly payload = computed(() => {
    this.version();
    return this.buildPayload();
  });
  protected readonly dirty = computed(() =>
    !this.loading() && JSON.stringify(this.payload()) !== this.savedState());
  protected readonly canSave = computed(() =>
    !this.loading() && !this.saving() && (this.dirty() || this.isGenerated()));

  protected readonly problems = computed(() => {
    this.version();
    return this.validate();
  });
  /** One message per row and kind (a link missing both ends is one problem, two red cells). */
  protected readonly messages = computed(() => {
    const seen = new Set<string>();
    return this.problems().filter(p => {
      const id = `${p.tab}:${p.rowId}:${p.key}`;
      return !seen.has(id) && !!seen.add(id);
    });
  });
  protected readonly shownProblems = computed(() => this.messages().slice(0, MAX_SHOWN_PROBLEMS));
  protected readonly nodeProblems = computed(() => this.messages().filter(p => p.tab === 'nodes').length);
  protected readonly linkProblems = computed(() => this.messages().filter(p => p.tab === 'links').length);
  /** "rowId:field" of invalid cells, highlighted in the grids. */
  private readonly invalidCells = computed(() => new Set(this.problems().map(p => `${p.tab}:${p.rowId}:${p.field}`)));

  protected readonly theme = themeBalham;
  protected readonly defaultColDef: ColDef = { editable: true, resizable: true, sortable: true, filter: false };
  protected readonly rowSelection: RowSelectionOptions = { mode: 'multiRow' };
  protected readonly getRowId = <T extends { id: number }>(p: GetRowIdParams<T>) => String(p.data.id);

  // Grid headers are plain strings: recomputed when the language changes.
  private readonly lang = toSignal(this.translate.onLangChange);
  protected readonly nodeColumnDefs = computed<ColDef<NodeRow>[]>(() => {
    this.lang();
    return [
      { headerName: this.t('edit.colLabel'), field: 'label', cellClassRules: this.invalidRule<NodeRow>('nodes', 'label') },
      ...this.attributeKeys().map((name): ColDef<NodeRow> => ({
        headerName: name,
        colId: 'attr:' + name,
        valueGetter: (p: ValueGetterParams<NodeRow>) => p.data?.attributes[name] ?? '',
        valueSetter: (p: ValueSetterParams<NodeRow>) => setAttribute(p.data.attributes, name, p.newValue)
      }))
    ];
  });
  protected readonly linkColumnDefs = computed<ColDef<LinkRow>[]>(() => {
    this.lang();
    return [
      { headerName: this.t('edit.colSource'), field: 'source', cellClassRules: this.invalidRule<LinkRow>('links', 'source') },
      { headerName: this.t('edit.colTarget'), field: 'target', cellClassRules: this.invalidRule<LinkRow>('links', 'target') },
      {
        headerName: this.t('edit.colValue'), field: 'value', cellEditor: 'agNumberCellEditor',
        cellClassRules: this.invalidRule<LinkRow>('links', 'value')
      }
    ];
  });

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(params => {
      this.key.set(params.get('graphKey') ?? '');
      // Generator arguments chosen on the graph view (absent for stored graphs).
      this.generatorParams.set(this.route.snapshot.queryParamMap.get('params') ?? '');
      this.load();
    });
  }

  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params) as string;
  }

  // ---------------------------------------------------------------- loading

  private load(): void {
    const key = this.key();
    this.loading.set(true);
    this.isGenerated.set(false);
    this.loadSub?.unsubscribe();
    // A generator name is not a stored graph: saving it creates a new one.
    this.rest.getGenerator(key).subscribe({ next: () => this.isGenerated.set(true), error: () => {} });
    this.loadSub = this.rest.getGraph(key, this.generatorParams()).subscribe({
      next: graph => {
        this.fromGraph(graph);
        this.savedState.set(JSON.stringify(this.buildPayload()));
        this.loading.set(false);
      },
      error: (err: HttpErrorResponse) =>
        this.notifications.notify('error', this.language.errorMessage(err.error, err.status))
    });
  }

  /** Fill the grids from the graph as returned by the server. */
  private fromGraph(graph: Graph): void {
    this.nextId = 0;
    const nodes: NodeRow[] = graph.nodes.map(n => ({
      id: this.nextId++, label: String(n.label), original: n.label, attributes: { ...(n.attributes ?? {}) }
    }));
    const labelOf = (end: unknown) =>
      typeof end === 'number' ? nodes[end]?.label ?? String(end) : String((end as { label?: unknown })?.label ?? '');
    const links: LinkRow[] = graph.links.map(l => ({
      id: this.nextId++, source: labelOf(l.source), target: labelOf(l.target), value: l.value
    }));
    const keys = new Set<string>();
    nodes.forEach(n => Object.keys(n.attributes).forEach(k => keys.add(k)));
    this.graphName.set(graph.name);
    this.nodes.set(nodes);
    this.links.set(links);
    this.attributeKeys.set([...keys]);
    this.selectedNodes.set(0);
    this.selectedLinks.set(0);
    this.touch();
  }

  private buildPayload(): Payload {
    const nodes = this.nodes();
    const index = new Map<string, number>();
    nodes.forEach((n, i) => index.set(n.label.trim(), i));
    return {
      name: this.graphName().trim(),
      // An unchanged label keeps its type (numbers stay numbers, as stored).
      nodes: nodes.map(n => ({
        label: n.original !== undefined && String(n.original) === n.label.trim() ? n.original : n.label.trim(),
        attributes: n.attributes
      })),
      links: this.links().map(l => ({
        source: index.get(l.source.trim()) ?? -1, target: index.get(l.target.trim()) ?? -1, value: l.value
      }))
    };
  }

  // ---------------------------------------------------------------- validation

  private validate(): Problem[] {
    const problems: Problem[] = [];
    const counts = new Map<string, number>();
    for (const n of this.nodes()) {
      const label = n.label.trim();
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    this.nodes().forEach((n, i) => {
      const label = n.label.trim();
      if (!label) {
        problems.push({ tab: 'nodes', rowId: n.id, field: 'label', key: 'errEmptyLabel', params: { row: i + 1 } });
      } else if (counts.get(label)! > 1) {
        problems.push({ tab: 'nodes', rowId: n.id, field: 'label', key: 'errDuplicateLabel', params: { label } });
      }
    });
    const pairs = new Set<string>();
    this.links().forEach((l, i) => {
      const row = i + 1;
      const ends = [l.source.trim(), l.target.trim()];
      for (const [field, label] of [['source', ends[0]], ['target', ends[1]]]) {
        if (!label) {
          problems.push({ tab: 'links', rowId: l.id, field, key: 'errMissingEnd', params: { row } });
        } else if (!counts.has(label)) {
          problems.push({ tab: 'links', rowId: l.id, field, key: 'errUnknownNode', params: { row, label } });
        }
      }
      if (typeof l.value !== 'number' || !Number.isFinite(l.value) || l.value <= 0) {
        problems.push({ tab: 'links', rowId: l.id, field: 'value', key: 'errBadValue', params: { row } });
      }
      if (ends[0] && ends[1]) {
        const pair = [...ends].sort().join('\u0000');  // undirected graph: a-b is b-a
        if (pairs.has(pair)) {
          problems.push({
            tab: 'links', rowId: l.id, field: 'source', key: 'errDuplicateLink',
            params: { row, source: ends[0], target: ends[1] }
          });
        }
        pairs.add(pair);
      }
    });
    return problems;
  }

  private invalidRule<T extends { id: number }>(tab: Tab, field: string) {
    return { 'cell-invalid': (p: CellClassParams<T>) => this.invalidCells().has(`${tab}:${p.data?.id}:${field}`) };
  }

  protected problemText(p: Problem): string {
    return this.t('edit.' + p.key, p.params);
  }

  /** Show the row of a problem. */
  protected goTo(p: Problem): void {
    this.selectTab(p.tab);
    this.whenRow(p.tab, p.rowId, (api, rowIndex) => {
      api.ensureIndexVisible(rowIndex, 'middle');
      api.setFocusedCell(rowIndex, p.field);
    });
  }

  /**
   * Run `action` once the row is in its grid: after a tab switch the grid is created,
   * and new rowData reaches it at the next change detection.
   */
  private whenRow(tab: Tab, id: number, action: (api: GridApi, rowIndex: number) => void, attempts = 40): void {
    setTimeout(() => {
      const api: GridApi | undefined = tab === 'nodes' ? this.nodeApi : this.linkApi;
      const rowIndex = api?.getRowNode(String(id))?.rowIndex;
      if (api && rowIndex != null) {
        action(api, rowIndex);
      } else if (attempts > 0) {
        this.whenRow(tab, id, action, attempts - 1);
      }
    }, 25);
  }

  // ---------------------------------------------------------------- edits

  /** Something changed in the rows (edited in place): recompute the state and the cell colours. */
  private touch(): void {
    this.version.update(v => v + 1);
    this.nodeApi?.refreshCells({ force: true });
    this.linkApi?.refreshCells({ force: true });
  }

  protected onNodesReady(event: GridReadyEvent<NodeRow>): void {
    this.nodeApi = event.api;
  }

  protected onLinksReady(event: GridReadyEvent<LinkRow>): void {
    this.linkApi = event.api;
  }

  protected onNodeChanged(event: CellValueChangedEvent<NodeRow>): void {
    if (event.colDef.field === 'label') {
      const row = event.data;
      row.label = String(row.label ?? '');
      // Renaming a node renames it in its links, unless another node still has the old label.
      const before = String(event.oldValue ?? '').trim();
      const after = row.label.trim();
      const stillUsed = this.nodes().some(n => n !== row && n.label.trim() === before);
      if (before && after && before !== after && !stillUsed) {
        let count = 0;
        for (const l of this.links()) {
          if (l.source.trim() === before) {
            l.source = after;
            count++;
          }
          if (l.target.trim() === before) {
            l.target = after;
            count++;
          }
        }
        if (count) {
          this.notifications.notify('info', this.t('edit.renamedInLinks', { count }));
        }
      }
    }
    this.touch();
  }

  protected onLinkChanged(event: CellValueChangedEvent<LinkRow>): void {
    const row = event.data;
    row.source = String(row.source ?? '');
    row.target = String(row.target ?? '');
    this.touch();
  }

  protected addNode(): void {
    const labels = new Set(this.nodes().map(n => n.label.trim()));
    // Graphs labelled 0..n-1 get the next number, others n1, n2...
    const numeric = labels.size > 0 && [...labels].every(l => /^-?\d+$/.test(l));
    let label = '';
    if (numeric) {
      label = String(Math.max(...[...labels].map(Number)) + 1);
    } else {
      for (let i = labels.size + 1; !label || labels.has(label); i++) {
        label = 'n' + i;
      }
    }
    const row: NodeRow = { id: this.nextId++, label, attributes: {} };
    this.nodes.update(rows => [...rows, row]);
    this.touch();
    this.editNew('nodes', row.id, 'label');
  }

  protected addLink(): void {
    const row: LinkRow = { id: this.nextId++, source: '', target: '', value: 1 };
    this.links.update(rows => [...rows, row]);
    this.touch();
    this.editNew('links', row.id, 'source');
  }

  /** Scroll to a new row and start typing in it. */
  private editNew(tab: Tab, id: number, colKey: string): void {
    this.whenRow(tab, id, (api, rowIndex) => {
      api.ensureIndexVisible(rowIndex, 'bottom');
      api.setFocusedCell(rowIndex, colKey);
      api.startEditingCell({ rowIndex, colKey });
    });
  }

  protected deleteNodes(): void {
    const selected = new Set(this.nodeApi?.getSelectedRows() ?? []);
    if (!selected.size) {
      return;
    }
    const remaining = this.nodes().filter(n => !selected.has(n));
    // Links of deleted nodes go too (unless another node keeps the same label).
    const kept = new Set(remaining.map(n => n.label.trim()));
    const gone = new Set([...selected].map(n => n.label.trim()).filter(l => !kept.has(l)));
    const links = this.links().filter(l => !gone.has(l.source.trim()) && !gone.has(l.target.trim()));
    const removedLinks = this.links().length - links.length;
    this.nodes.set(remaining);
    this.links.set(links);
    this.selectedNodes.set(0);
    this.touch();
    this.notifications.notify('info', this.t('edit.deletedNodes', { nodes: selected.size, links: removedLinks }));
  }

  protected deleteLinks(): void {
    const selected = new Set(this.linkApi?.getSelectedRows() ?? []);
    if (!selected.size) {
      return;
    }
    this.links.update(rows => rows.filter(l => !selected.has(l)));
    this.selectedLinks.set(0);
    this.touch();
    this.notifications.notify('info', this.t('edit.deletedLinks', { count: selected.size }));
  }

  protected addAttribute(): void {
    const name = this.newAttribute.trim();
    if (!name) {
      return;
    }
    if (this.attributeKeys().includes(name) || name === 'label') {
      this.notifications.notify('error', this.t('edit.attributeExists', { name }));
      return;
    }
    this.attributeKeys.update(keys => [...keys, name]);
    this.newAttribute = '';
  }

  protected onSelectionChanged(which: 'nodes' | 'links'): void {
    if (which === 'nodes') {
      this.selectedNodes.set(this.nodeApi?.getSelectedRows().length ?? 0);
    } else {
      this.selectedLinks.set(this.linkApi?.getSelectedRows().length ?? 0);
    }
  }

  protected onNameChange(name: string): void {
    this.graphName.set(name);
  }

  protected selectTab(tab: Tab): void {
    if (tab === this.tab()) {
      return;
    }
    this.stopEditing();  // commit the cell being typed before its grid goes away
    // The grid of the other tab is destroyed: forget its API (the new one comes with gridReady).
    this.nodeApi = undefined;
    this.linkApi = undefined;
    this.tab.set(tab);
  }

  private stopEditing(): void {
    this.nodeApi?.stopEditing();
    this.linkApi?.stopEditing();
  }

  /** Back to the last loaded or saved state. */
  protected revert(): void {
    if (!this.dirty() || !window.confirm(this.t('edit.confirmRevert'))) {
      return;
    }
    // Rebuild from the saved payload (same shape as the server's graph); new rows also
    // reset the grids' undo history.
    const saved = JSON.parse(this.savedState()) as Payload;
    this.fromGraph({
      name: saved.name,
      nodes: saved.nodes.map(n => ({ name: String(n.label), label: n.label, group: 0, attributes: n.attributes })),
      links: saved.links.map(l => ({ source: l.source, target: l.target, value: l.value ?? 1 }))
    });
  }

  // ---------------------------------------------------------------- saving

  protected saveGraph(): void {
    this.stopEditing();
    if (!this.canSave()) {
      return;
    }
    const payload = this.buildPayload();
    if (!payload.name) {
      this.notifications.notify('error', this.t('edit.nameRequired'));
      this.selectTab('general');
      return;
    }
    this.version.update(v => v + 1);  // validate the last committed edit
    const problems = this.messages();
    if (problems.length) {
      this.notifications.notify('error', this.t('edit.cannotSave', { count: problems.length }));
      this.goTo(problems[0]);
      return;
    }
    const name = payload.name;
    // Only a stored graph is updated in place; a generated one becomes a new graph.
    const body = { key: this.isGenerated() ? null : this.key(), nodes: payload.nodes, links: payload.links };
    this.saving.set(true);
    this.rest.putGraph(name, body).subscribe({
      next: res => {
        this.saving.set(false);
        this.savedState.set(JSON.stringify(payload));
        this.graphName.set(name);
        this.notifications.notify('success', this.t('edit.saved', { name }));
        // Stay on the graph that was just saved/renamed.
        if (res.keyUrl !== this.key()) {
          this.router.navigate(['/editGraph', res.keyUrl], { replaceUrl: true });
        }
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.notifications.notify('error', err.error?.code
          ? this.language.errorMessage(err.error, err.status)
          : this.t('edit.saveFailed', { name }));
      }
    });
  }

  // ---------------------------------------------------------------- leaving

  /** Route guard: ask before dropping unsaved changes. */
  canLeave(): boolean {
    this.stopEditing();
    return !this.dirty() || window.confirm(this.t('edit.confirmLeave'));
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    this.stopEditing();
    if (this.dirty()) {
      event.preventDefault();
      event.returnValue = '';  // older browsers need it to show their prompt
    }
  }

  protected onKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') {
      event.preventDefault();  // not the browser's "save page"
      this.saveGraph();
    }
  }
}

/** Typed attribute value: numbers stay numbers (2-mod Louvain uses them); empty removes it. */
function setAttribute(attributes: Attributes, name: string, value: unknown): boolean {
  const text = String(value ?? '').trim();
  const previous = attributes[name];
  if (text === '') {
    delete attributes[name];
  } else {
    const number = Number(text);
    attributes[name] = Number.isFinite(number) ? number : text;
  }
  return attributes[name] !== previous;
}
