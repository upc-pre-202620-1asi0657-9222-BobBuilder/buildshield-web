import {DatePipe, DecimalPipe} from '@angular/common';
import {Component, OnInit, computed, inject, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {RouterLink} from '@angular/router';
import {Observable, catchError, forkJoin, interval, map, of} from 'rxjs';

import {InventoryApiService} from '../../core/api/inventory-api.service';
import {LogisticsApi} from '../../core/api/logistics-api';
import {OrdersApiService} from '../../core/api/orders-api.service';
import {OrganizationApiService} from '../../core/api/organization-api.service';
import {SystemHealthService} from '../../core/api/system-health.service';
import {Discrepancy, discrepancyStatusLabel, discrepancyTypeLabel} from '../../core/models/discrepancy';
import {Dispatch} from '../../core/models/logistics';
import {MaterialReturn} from '../../core/models/inventory';
import {Order} from '../../core/models/order';
import {Worksite} from '../../core/models/organization';
import {SubscriptionStateService} from '../../core/subscription/subscription-state.service';
import {IconComponent} from '../../shared/icon.component';
import {nameIndex, statusBadgeClass} from '../../shared/status';
import {PlatformStatusComponent} from './platform-status.component';

/** Cada cuánto se recargan los indicadores del negocio. */
export const KPI_POLL_MS = 60_000;

const OPEN_DISCREPANCY = new Set(['OPEN', 'RESPONDED', 'ESCALATED']);
const PENDING_RETURN = new Set(['REGISTERED', 'REQUESTED', 'APPROVED', 'IN_TRANSIT']);

interface Snapshot {
  orders: Order[] | null;
  dispatches: Dispatch[] | null;
  discrepancies: Discrepancy[] | null;
  returns: MaterialReturn[] | null;
  worksites: Worksite[] | null;
}

/** Toma la lista o null si la fuente falló, para que un servicio caído no tumbe el panel. */
function safe<T>(source: Observable<T[]>): Observable<T[] | null> {
  return source.pipe(catchError(() => of(null)));
}

/**
 * Panel general del administrador: estado del flujo del material, lo que espera
 * su decisión y la conexión en vivo con los ocho microservicios (PlatformStatusComponent).
 */
@Component({
  selector: 'app-admin-dashboard-page',
  standalone: true,
  imports: [RouterLink, DatePipe, DecimalPipe, IconComponent, PlatformStatusComponent],
  templateUrl: './admin-dashboard-page.component.html',
  styleUrl: './admin-dashboard-page.component.scss',
})
export class AdminDashboardPageComponent implements OnInit {
  private readonly orders = inject(OrdersApiService);
  private readonly logistics = inject(LogisticsApi);
  private readonly inventory = inject(InventoryApiService);
  private readonly organization = inject(OrganizationApiService);
  private readonly health = inject(SystemHealthService);
  protected readonly subscription = inject(SubscriptionStateService).subscription;


  protected readonly checking = this.health.checking;
  protected readonly data = signal<Snapshot | null>(null);
  protected readonly loading = signal(false);
  protected readonly updatedAt = signal<Date | null>(null);

  // Indicadores ---------------------------------------------------------------

  private readonly count = <T>(list: T[] | null | undefined, keep: (item: T) => boolean): number | null =>
    list ? list.filter(keep).length : null;

  protected readonly pendingOrders = computed(() => this.count(this.data()?.orders, (o) => o.status === 'REGISTERED'));
  protected readonly preparedDispatches = computed(() => this.count(this.data()?.dispatches, (d) => d.status === 'PREPARED'));
  protected readonly inTransit = computed(() => this.count(this.data()?.dispatches, (d) => d.status === 'IN_TRANSIT'));
  protected readonly received = computed(() => this.count(this.data()?.dispatches, (d) => d.status === 'RECEIVED'));
  protected readonly openDiscrepancies = computed(() =>
    this.count(this.data()?.discrepancies, (d) => OPEN_DISCREPANCY.has(d.status)),
  );
  protected readonly escalated = computed(() => this.count(this.data()?.discrepancies, (d) => d.status === 'ESCALATED'));
  protected readonly pendingReturns = computed(() => this.count(this.data()?.returns, (r) => PENDING_RETURN.has(r.status)));
  protected readonly activeWorksites = computed(() =>
    this.count(this.data()?.worksites, (w) => !w.endDate || new Date(w.endDate) >= new Date()),
  );
  protected readonly worksiteLimit = computed(() => this.subscription()?.maxActiveWorksites ?? null);

  /** Lo que espera una decisión del administrador: discrepancias escaladas y pedidos por aprobar. */
  protected readonly escalatedList = computed(() =>
    (this.data()?.discrepancies ?? []).filter((d) => d.status === 'ESCALATED').slice(0, 5),
  );
  protected readonly ordersToApprove = computed(() =>
    (this.data()?.orders ?? [])
      .filter((o) => o.status === 'REGISTERED')
      .sort((a, b) => a.placedAt.localeCompare(b.placedAt))
      .slice(0, 5),
  );
  protected readonly worksiteNames = computed(() => nameIndex(this.data()?.worksites ?? []));

  constructor() {
    interval(KPI_POLL_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
  }

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    forkJoin({
      orders: safe(this.orders.list()),
      dispatches: safe(this.logistics.listDispatches()),
      discrepancies: safe(this.logistics.listDiscrepancies()),
      returns: safe(this.inventory.listReturns()),
      worksites: safe(this.organization.listWorksites()),
    })
      .pipe(map((snapshot): Snapshot => snapshot))
      .subscribe((snapshot) => {
        this.data.set(snapshot);
        this.updatedAt.set(new Date());
        this.loading.set(false);
      });
  }

  protected refreshAll(): void {
    this.load();
    void this.health.refresh();
  }

  protected typeLabel(d: Discrepancy): string {
    return discrepancyTypeLabel(d);
  }

  protected discrepancyStatus(d: Discrepancy): string {
    return discrepancyStatusLabel(d);
  }

  protected badge(status: string): string {
    return statusBadgeClass(status);
  }
}
