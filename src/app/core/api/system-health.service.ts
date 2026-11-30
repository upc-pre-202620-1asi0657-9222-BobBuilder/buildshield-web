import {Injectable, signal} from '@angular/core';

/** Tipo de bounded context según el Context Map. */
export type ContextKind = 'core' | 'soporte' | 'generico';

/** Estado observado de una pieza de la plataforma. */
export type ServiceState = 'up' | 'slow' | 'down' | 'unknown';

export interface ServiceInfo {
  /** Identificador de la ruta del gateway (/v3/api-docs/{id}). */
  readonly id: string;
  readonly name: string;
  readonly kind: ContextKind;
  readonly port: number;
  /** Tópico de Kafka donde publica sus eventos. */
  readonly topic: string;
  /** Qué hace, en una línea. */
  readonly role: string;
}

export interface ServiceStatus {
  readonly state: ServiceState;
  /** Tiempo de respuesta medido desde el navegador, en ms. */
  readonly latencyMs: number | null;
  readonly checkedAt: Date | null;
}

/** Los ocho microservicios, uno por bounded context (plan de microservicios, puertos 8081 a 8088). */
export const SERVICES: readonly ServiceInfo[] = [
  {id: 'ordering', name: 'Pedidos y Entregas', kind: 'core', port: 8084, topic: 'buildshield.ordering', role: 'Pedido, despacho, recepción y cálculo de la merma'},
  {id: 'discrepancy', name: 'Discrepancias', kind: 'core', port: 8085, topic: 'buildshield.discrepancy', role: 'Merma fuera de tolerancia, evidencia y cierre'},
  {id: 'inventory', name: 'Inventario', kind: 'soporte', port: 8083, topic: 'buildshield.inventory', role: 'Stock de almacén y obra, reserva y devolución de saldos'},
  {id: 'organization', name: 'Organización', kind: 'soporte', port: 8082, topic: 'buildshield.organization', role: 'Obras, almacenes, materiales y tolerancia'},
  {id: 'audit', name: 'Auditoría', kind: 'soporte', port: 8088, topic: 'buildshield.audit', role: 'Bitácora de custodia sin edición ni borrado'},
  {id: 'iam', name: 'Identidad y Acceso', kind: 'generico', port: 8081, topic: 'buildshield.iam', role: 'Usuarios, roles y tokens JWT'},
  {id: 'subscription', name: 'Suscripción y Pagos', kind: 'generico', port: 8086, topic: 'buildshield.subscription', role: 'Planes, prueba gratuita y webhook de Stripe'},
  {id: 'notification', name: 'Notificaciones', kind: 'generico', port: 8087, topic: 'buildshield.notification', role: 'Avisos dentro de la app y por correo'},
];

/** Sobre este tiempo de respuesta la pieza se marca como lenta. */
export const SLOW_THRESHOLD_MS = 1500;
/** Tiempo máximo de espera de cada sondeo. */
export const PROBE_TIMEOUT_MS = 4000;

const UNKNOWN: ServiceStatus = {state: 'unknown', latencyMs: null, checkedAt: null};

/**
 * Estado en vivo de la plataforma visto desde el navegador. Cada sondeo pasa por
 * el API Gateway, igual que una petición real:
 * - Gateway: GET /actuator/health (público).
 * - Cada microservicio: HEAD /v3/api-docs/{id}, ruta pública que el gateway envía
 *   al servicio dueño; si el servicio no responde, el gateway devuelve 503.
 * Kafka no se expone al navegador: no se mide desde aquí.
 */
@Injectable({providedIn: 'root'})
export class SystemHealthService {
  readonly gateway = signal<ServiceStatus>(UNKNOWN);
  readonly services = signal<ReadonlyMap<string, ServiceStatus>>(
    new Map(SERVICES.map((s) => [s.id, UNKNOWN])),
  );
  readonly checking = signal(false);

  async refresh(): Promise<void> {
    if (this.checking()) {
      return;
    }
    this.checking.set(true);
    try {
      const gateway = await this.probe('/actuator/health', 'GET');
      this.gateway.set(gateway);
      if (gateway.state === 'down') {
        // Sin gateway no hay camino hacia los servicios: su estado es desconocido.
        this.services.set(new Map(SERVICES.map((s) => [s.id, {...UNKNOWN, checkedAt: gateway.checkedAt}])));
        return;
      }
      const results = await Promise.all(
        SERVICES.map(async (s) => [s.id, await this.probe(`/v3/api-docs/${s.id}`, 'HEAD')] as const),
      );
      this.services.set(new Map(results));
    } finally {
      this.checking.set(false);
    }
  }

  private async probe(url: string, method: 'GET' | 'HEAD'): Promise<ServiceStatus> {
    const started = performance.now();
    try {
      let response = await fetch(url, {method, cache: 'no-store', signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)});
      if (response.status === 405 && method === 'HEAD') {
        response = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)});
      }
      const latencyMs = Math.round(performance.now() - started);
      const state: ServiceState = !response.ok ? 'down' : latencyMs > SLOW_THRESHOLD_MS ? 'slow' : 'up';
      return {state, latencyMs: response.ok ? latencyMs : null, checkedAt: new Date()};
    } catch {
      return {state: 'down', latencyMs: null, checkedAt: new Date()};
    }
  }
}
