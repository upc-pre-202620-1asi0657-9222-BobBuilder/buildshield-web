import {ActivatedRouteSnapshot, RouterStateSnapshot} from '@angular/router';
import {HasUnsavedChanges, UNSAVED_CHANGES_MESSAGE, unsavedChangesGuard} from './unsaved-changes.guard';

describe('unsavedChangesGuard', () => {
  const route = {} as ActivatedRouteSnapshot;
  const state = {} as RouterStateSnapshot;
  const run = (component: HasUnsavedChanges) => unsavedChangesGuard(component, route, state, state);

  it('deja salir sin preguntar cuando no hay cambios', () => {
    const confirmSpy = spyOn(window, 'confirm');
    expect(run({hasUnsavedChanges: () => false})).toBeTrue();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('pregunta cuando hay cambios y respeta la respuesta', () => {
    const confirmSpy = spyOn(window, 'confirm').and.returnValues(false, true);
    const component = {hasUnsavedChanges: () => true};
    expect(run(component)).toBeFalse();
    expect(run(component)).toBeTrue();
    expect(confirmSpy).toHaveBeenCalledWith(UNSAVED_CHANGES_MESSAGE);
  });
});
