import { async, ComponentFixture, TestBed } from '@angular/core/testing';

import { ListGraphsComponent } from './list-graphs.component';

describe('ListGraphsComponent', () => {
  let component: ListGraphsComponent;
  let fixture: ComponentFixture<ListGraphsComponent>;

  beforeEach(async(() => {
    TestBed.configureTestingModule({
      declarations: [ ListGraphsComponent ]
    })
    .compileComponents();
  }));

  beforeEach(() => {
    fixture = TestBed.createComponent(ListGraphsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
