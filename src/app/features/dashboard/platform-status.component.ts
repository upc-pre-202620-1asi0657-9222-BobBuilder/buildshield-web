import {DatePipe} from '@angular/common';
import {Component, OnInit, computed, effect, inject, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {interval} from 'rxjs';

import {SERVICES, ServiceState, ServiceStatus, SystemHealthService} from '../../core/api/system-health.service';
import {IconComponent} from '../../shared/icon.component';

/** Cada cuánto se vuelve a sondear la plataforma. */
export const HEALTH_POLL_MS = 10_000;

const STATE_LABEL: Readonly<Record<ServiceState, string>> = {
  up: 'Conectado',
  slow: 'Lento',
  down: 'Sin respuesta',
  unknown: 'Sin datos',
};

const KIND_LABEL = {core: 'Core', soporte: 'Soporte', generico: 'Genérico'} as const;

/**
 * Conexión en vivo con el API Gateway y los ocho microservicios: cada 10 s se
 * sondea cada pieza a través del gateway, con pausa y aviso accesible de cambios.
 */
@Component({
  selector: 'app-platform-status',
  standalone: true,
  imports: [DatePipe, IconComponent],
  templateUrl: './platform-status.component.html',
  styleUrl: './platform-status.component.scss',
})
export class PlatformStatusComponent implements OnInit {
  private readonly health = inject(SystemHealthService);

  protected readonly services = SERVICES;
  protected readonly kindLabel = KIND_LABEL;
  protected readonly stateLabel = STATE_LABEL;
  protected readonly gateway = this.health.gateway;
  protected readonly live = signal(true);
  /** Mensaje de la región viva: solo cambia cuando cambia el estado de la plataforma. */
  protected readonly announcement = signal('');

  protected readonly statusOf = (id: string): ServiceStatus =>
    this.health.services().get(id) ?? {state: 'unknown', latencyMs: null, checkedAt: null};

  protected readonly upCount = computed(
    () => [...this.health.services().values()].filter((s) => s.state === 'up' || s.state === 'slow').length,
  );
  protected readonly lastCheck = computed(() => this.gateway().checkedAt);
  protected readonly averageLatency = computed(() => {
    const values = [...this.health.services().values()]
      .map((s) => s.latencyMs)
      .filter((v): v is number => v !== null);
    return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
  });
  protected readonly platformState = computed<ServiceState>(() => {
    const gw = this.gateway().state;
    if (gw === 'unknown') return 'unknown';
    if (gw === 'down') return 'down';
    const up = this.upCount();
    if (up === SERVICES.length) {
      return [...this.health.services().values()].some((s) => s.state === 'slow') ? 'slow' : 'up';
    }
    return up === 0 ? 'down' : 'slow';
  });
  protected readonly platformSummary = computed(() => {
    switch (this.platformState()) {
      case 'up':
        return 'Todo conectado: el gateway y los ocho microservicios responden.';
      case 'slow':
        return `${this.upCount()} de ${SERVICES.length} microservicios responden; revisa los marcados.`;
      case 'down':
        return this.gateway().state === 'down'
          ? 'El API Gateway no responde: la web no llega a ningún microservicio.'
          : 'Ningún microservicio responde a través del gateway.';
      default:
        return 'Comprobando la conexión con la plataforma…';
    }
  });

  constructor() {
    interval(HEALTH_POLL_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (this.live()) void this.health.refresh();
      });

    // Anuncia solo los cambios de estado, no cada sondeo.
    let previous = '';
    effect(
      () => {
        if (this.platformState() === 'unknown') return;
        const summary = this.platformSummary();
        if (summary !== previous) {
          previous = summary;
          this.announcement.set(summary);
        }
      },
      {allowSignalWrites: true},
    );
  }

  ngOnInit(): void {
    void this.health.refresh();
  }

  protected toggleLive(): void {
    this.live.update((on) => !on);
    if (this.live()) void this.health.refresh();
  }
}
