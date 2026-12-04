import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, it, beforeEach } from 'vitest';
import App from '@/App';
import { createDemoApi } from '@/services/api/demoApi';
import type { Role } from '@shared/roles';

function renderAs(role: Role | null) {
  window.history.pushState({}, '', '/');
  try {
    if (role) sessionStorage.setItem('gm_demo_role', role);
    else sessionStorage.removeItem('gm_demo_role');
  } catch {
    /* */
  }
  return render(<App api={createDemoApi(() => role)} />);
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

describe('Dashboard (modo demostración)', () => {
  it('muestra el indicador de datos simulados y los KPIs', async () => {
    renderAs('VISUALIZADOR');
    expect(await screen.findByText('MODO DEMOSTRACIÓN — DATOS SIMULADOS')).toBeInTheDocument();
    expect(await screen.findByText('Dispositivos registrados')).toBeInTheDocument();
    expect(screen.getByText('Con datos recientes')).toBeInTheDocument();
    expect(screen.getByText('Alertas activas')).toBeInTheDocument();
    expect(screen.getByText('Última actualización')).toBeInTheDocument();
  });

  it('renderiza los tres monitores con sus estados diferenciados', async () => {
    renderAs('VISUALIZADOR');
    expect(await screen.findByText('MONITOR#1')).toBeInTheDocument();
    expect(screen.getByText('MONITOR#2')).toBeInTheDocument();
    expect(screen.getByText('MONITOR#3')).toBeInTheDocument();
    expect(screen.getAllByText('En línea')).toHaveLength(3);
    expect(screen.getAllByText(/America\/Guayaquil/).length).toBeGreaterThan(0);
  });

  it('selección de dispositivo abre su detalle', async () => {
    renderAs('VISUALIZADOR');
    const links = await screen.findAllByText('Ver detalle');
    fireEvent.click(links[0]);
    expect(await screen.findByText('Información general')).toBeInTheDocument();
    expect(await screen.findByText('Evolución histórica')).toBeInTheDocument();
  });
});

describe('Acceso por niveles', () => {
  it('el visualizador no ve Administración en el menú', async () => {
    renderAs('VISUALIZADOR');
    const [nav] = await screen.findAllByRole('navigation', { name: 'Navegación principal' });
    expect(within(nav).getByText('Dashboard')).toBeInTheDocument();
    expect(within(nav).queryByText('Administración')).toBeNull();
  });

  it('el visualizador recibe "Sin permisos" si navega a /administracion', async () => {
    window.history.pushState({}, '', '/administracion');
    sessionStorage.setItem('gm_demo_role', 'VISUALIZADOR');
    render(<App api={createDemoApi(() => 'VISUALIZADOR')} />);
    expect(await screen.findByText('Sin permisos')).toBeInTheDocument();
  });

  it('el superadministrador ve Administración y la matriz de niveles', async () => {
    renderAs('SUPERADMIN');
    const [nav] = await screen.findAllByRole('navigation', { name: 'Navegación principal' });
    fireEvent.click(within(nav).getByText('Administración'));
    fireEvent.click(await screen.findByRole('tab', { name: 'Niveles de acceso' }));
    expect(await screen.findByText('Gestionar usuarios y niveles')).toBeInTheDocument();
  });

  it('el superadministrador agrega un dispositivo por ID y genera su token', async () => {
    window.history.pushState({}, '', '/administracion');
    sessionStorage.setItem('gm_demo_role', 'SUPERADMIN');
    render(<App api={createDemoApi(() => 'SUPERADMIN')} />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Dispositivos' }));
    fireEvent.click(await screen.findByText('Agregar dispositivo'));
    fireEvent.change(await screen.findByLabelText('Nombre'), { target: { value: 'Monitor Caldera' } });
    expect((screen.getByLabelText('ID del dispositivo') as HTMLInputElement).value).toBe('monitor-caldera');
    fireEvent.change(document.getElementById('d-inst')!, { target: { value: 'demo-inst-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar dispositivo' }));
    const row = (await screen.findByText('monitor-caldera')).closest('tr')!;
    expect(within(row).getByText('Sin token')).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: /Generar token/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Generar' }));
    const token = await screen.findByTestId('device-token');
    expect(token.textContent).toMatch(/^[a-z0-9]{8}\.[A-Za-z0-9]{32}$/);
    expect(screen.getByText(/#define DEVICE_ID\s+"monitor-caldera"/)).toBeInTheDocument();
  });

  it('sin sesión muestra el selector de nivel de demostración', async () => {
    renderAs(null);
    expect(await screen.findByText('Modo demostración')).toBeInTheDocument();
    expect(screen.getByText('Operador')).toBeInTheDocument();
  });
});

describe('Cambio de períodos', () => {
  it('permite cambiar a 7 días en el detalle', async () => {
    window.history.pushState({}, '', '/monitores/monitor-1');
    sessionStorage.setItem('gm_demo_role', 'OPERADOR');
    render(<App api={createDemoApi(() => 'OPERADOR')} />);
    const btn = await screen.findByRole('button', { name: 'Últimos 7 días' });
    fireEvent.click(btn);
    await waitFor(() => expect(btn).toHaveAttribute('aria-pressed', 'true'));
    expect(await screen.findByText(/Promedios cada 60 min/)).toBeInTheDocument();
  });
});
