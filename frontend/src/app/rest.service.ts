import { Injectable } from '@angular/core';
import {
  HttpClient,
  HttpHeaders,
  HttpErrorResponse
} from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { map, catchError, tap } from 'rxjs/operators';
import { Graph } from './shared/graph';

const endpoint = '/api/v1/';
const httpOptions = {
  headers: new HttpHeaders({
    'Content-Type': 'application/json'
  })
};

@Injectable({
  providedIn: 'root'
})
export class RestService {
  constructor(private http: HttpClient) {}

  httpOptions = {
    headers: new HttpHeaders({
      'Content-Type': 'application/json',
      Authorization: 'my-auth-token'
    })
  };

  deleteGraph(key: string): Observable<any> {
    return this.http.delete(endpoint + 'restgraph/' + key);
    // .pipe(map(this.extractData));
  }

  private extractData(res: Response) {
    const body = res;
    return body || {};
  }

  private extractData2(res: Graph) {
    const body = res;
    return Graph.decode(body);
  }

  getGraphs(): Observable<any> {
    return this.http.get(endpoint + 'restgraph').pipe(map(this.extractData));
  }

  getGraphsInLibrary(): Observable<any> {
    return this.http.get(endpoint + 'libraryGraph').pipe(map(this.extractData));
  }

  getGraph(key: string): Observable<Graph> {
    // this.graph = Graph.decode(JSON.parse(req.responseText));
    return this.http
      .get(endpoint + 'graph?graph_key=' + key)
      .pipe(map(this.extractData2));
  }

  getGraphFromLibrary(key: string): Observable<Graph> {
    // this.graph = Graph.decode(JSON.parse(req.responseText));
    return this.http
      .get(endpoint + 'graph?graph_key=' + key)
      .pipe(map(this.extractData2));
  }

  putGraph(name: string, body: any) {
    return this.http
      .post(endpoint + 'restgraph/' + name, body, httpOptions)
      .pipe(map(this.extractData2));
  }

  addTestGraph(): void {
    this.http.get(endpoint + 'graph/addTestGraph');
  }

  private handleError<T>(operation = 'operation', result?: T) {
    return (error: any): Observable<T> => {
      // TODO: send the error to remote logging infrastructure
      console.error(error); // log to console instead

      // TODO: better job of transforming error for user consumption
      console.log(`${operation} failed: ${error.message}`);

      // Let the app keep running by returning an empty result.
      return of(result as T);
    };
  }
}
