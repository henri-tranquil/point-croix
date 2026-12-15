import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { GridView } from './grid-view/grid-view';

// jsdom n'a ni canvas ni ResizeObserver : la vue grille est remplacée par un bouchon.
@Component({ selector: 'app-grid-view', template: '' })
class GridViewStub {}

describe('App', () => {
  it("affiche le titre de l'application", async () => {
    TestBed.overrideComponent(App, { remove: { imports: [GridView] }, add: { imports: [GridViewStub] } });
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toContain('Ma grille de point de croix');
  });
});
