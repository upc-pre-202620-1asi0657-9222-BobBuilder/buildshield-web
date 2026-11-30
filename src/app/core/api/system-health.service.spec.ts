import {TestBed} from '@angular/core/testing';

import {homeRouteFor} from '../models/role';
import {SERVICES, SystemHealthService} from './system-health.service';

describe('SystemHealthService', () => {
  let service: SystemHealthService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(SystemHealthService);
  });

  it('marca conectado el gateway y los servicios que responden, y sin respuesta al que da 503', async () => {
    spyOn(window, 'fetch').and.callFake(async (input: RequestInfo | URL) => {
      const url = String(input);
      return new Response(null, {status: url.endsWith('/audit') ? 503 : 200});
    });

    await service.refresh();

    expect(service.gateway().state).toBe('up');
    expect(service.services().get('ordering')?.state).toBe('up');
    expect(service.services().get('audit')?.state).toBe('down');
    expect(service.services().get('audit')?.latencyMs).toBeNull();
    expect(service.services().size).toBe(SERVICES.length);
  });

  it('sin gateway no consulta los servicios y los deja sin datos', async () => {
    const fetchSpy = spyOn(window, 'fetch').and.rejectWith(new TypeError('Failed to fetch'));

    await service.refresh();

    expect(service.gateway().state).toBe('down');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect([...service.services().values()].every((s) => s.state === 'unknown')).toBeTrue();
  });

  it('el administrador entra al panel general', () => {
    expect(homeRouteFor('ADMINISTRATOR')).toBe('/dashboard');
  });
});
