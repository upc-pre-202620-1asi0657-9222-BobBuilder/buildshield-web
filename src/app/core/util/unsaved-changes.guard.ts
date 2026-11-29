import {CanDeactivateFn} from '@angular/router';

/** Pantalla con trabajo a medias que se perdería al salir (pedido, devolución, recepción). */
export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

export const UNSAVED_CHANGES_MESSAGE =
  'Tienes cambios sin guardar. Si sales ahora se pierden. ¿Salir de todos modos?';

/**
 * Pregunta antes de salir de una pantalla con cambios sin guardar. El cierre o la recarga
 * de la pestaña se cubren aparte con `beforeunload` en cada pantalla.
 */
export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (component) =>
  !component?.hasUnsavedChanges() || window.confirm(UNSAVED_CHANGES_MESSAGE);
