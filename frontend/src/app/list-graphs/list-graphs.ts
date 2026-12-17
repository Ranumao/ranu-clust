import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { LanguageService } from '../i18n/language.service';
import { NotificationService } from '../notifications/notification.service';
import { EDGE_LIST_FORMATS, Generator, IMPORT_FORMATS, RestService, StoredGraph } from '../rest.service';
import { FilterPipe } from '../shared/filter.pipe';

@Component({
  selector: 'app-list-graphs',
  imports: [FormsModule, RouterLink, TranslatePipe, FilterPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './list-graphs.html',
  styleUrl: './list-graphs.less'
})
export class ListGraphs {
  private readonly rest = inject(RestService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);

  protected readonly graphs = signal<StoredGraph[]>([]);
  protected readonly library = signal<Generator[]>([]);
  protected readonly searchText = signal('');

  // Import form
  protected readonly accept = IMPORT_FORMATS.join(',');
  protected readonly edgeListAccept = EDGE_LIST_FORMATS.join(',');
  protected readonly importFile = signal<File | null>(null);
  protected readonly nodesFile = signal<File | null>(null);
  protected readonly importName = signal('');
  protected readonly importing = signal(false);
  /** A CSV/TSV edge list can come with a second CSV file of node attributes. */
  protected readonly isEdgeList = computed(() => {
    const name = this.importFile()?.name.toLowerCase() ?? '';
    return EDGE_LIST_FORMATS.some(ext => name.endsWith(ext));
  });

  constructor() {
    this.load();
  }

  private load(): void {
    this.rest.getGraphs().subscribe(data => this.graphs.set(data));
    this.rest.getGraphsInLibrary().subscribe(data => this.library.set(data));
  }

  protected deleteGraph(key: string): void {
    if (window.confirm(this.translate.instant('list.confirmDelete') as string)) {
      this.rest.deleteGraph(key).subscribe(() => this.load());
    }
  }

  protected onFile(event: Event, which: 'graph' | 'nodes'): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    if (which === 'graph') {
      this.importFile.set(file);
      if (file && !this.importName()) {
        this.importName.set(file.name.replace(/\.[^.]+$/, ''));
      }
    } else {
      this.nodesFile.set(file);
    }
  }

  protected importGraph(): void {
    const file = this.importFile();
    if (!file || this.importing()) {
      return;
    }
    this.importing.set(true);
    this.rest.importGraph(file, this.isEdgeList() ? this.nodesFile() : null, this.importName()).subscribe({
      next: result => {
        this.importing.set(false);
        const attributes = result.attributes.length
          ? this.translate.instant('list.importAttributes', { attributes: result.attributes.join(', ') })
          : this.translate.instant('list.importNoAttributes');
        this.notifications.notify('success', this.translate.instant('list.imported',
          { name: result.name, nodes: result.nodes, edges: result.edges }) + ' ' + attributes);
        this.router.navigate(['/viewGraph', result.keyUrl]);
      },
      error: (err: HttpErrorResponse) => {
        this.importing.set(false);
        this.notifications.notify('error', this.language.errorMessage(err.error, err.status));
      }
    });
  }
}
