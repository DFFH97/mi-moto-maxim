import { useState } from 'react';
import { Agregar } from './Agregar';
import { PantallaAjustes } from './Ajustes';
import { useAjustes, useMovimientos } from './datos';
import { Importar } from './Importar';
import { Inicio } from './Inicio';
import { FILTRO_VACIO, type FiltroMovimientos, Movimientos } from './Movimientos';
import { Resumen } from './Resumen';

type Pantalla = 'inicio' | 'importar' | 'agregar' | 'resumen' | 'movimientos' | 'ajustes';

const MENU: Array<{ id: Exclude<Pantalla, 'ajustes'>; icono: string; texto: string }> = [
  { id: 'inicio', icono: '🏠', texto: 'Inicio' },
  { id: 'importar', icono: '📋', texto: 'Importar' },
  { id: 'agregar', icono: '➕', texto: 'Agregar' },
  { id: 'resumen', icono: '📊', texto: 'Resumen' },
  { id: 'movimientos', icono: '📄', texto: 'Movimientos' },
];

const TITULOS: Record<Pantalla, string> = {
  inicio: 'Mi Moto Maxim',
  importar: 'Importar',
  agregar: 'Agregar',
  resumen: 'Resumen',
  movimientos: 'Movimientos',
  ajustes: 'Ajustes',
};

export function App() {
  const [pantalla, setPantalla] = useState<Pantalla>('inicio');
  const [filtro, setFiltro] = useState<FiltroMovimientos>(FILTRO_VACIO);
  const movimientos = useMovimientos();
  const ajustes = useAjustes();

  function ir(p: Pantalla) {
    setPantalla(p);
    window.scrollTo(0, 0);
  }

  return (
    <div className="app">
      <header className="cabecera">
        <h1>{TITULOS[pantalla]}</h1>
        <button
          type="button"
          className="icono"
          aria-label="Ajustes"
          aria-pressed={pantalla === 'ajustes'}
          onClick={() => ir(pantalla === 'ajustes' ? 'inicio' : 'ajustes')}
        >
          ⚙️
        </button>
      </header>

      <main className="contenido">
        {!movimientos || !ajustes ? (
          <p className="sub centrado">Cargando…</p>
        ) : (
          <>
            {pantalla === 'inicio' && (
              <Inicio
                movimientos={movimientos}
                ajustes={ajustes}
                irA={(destino, f) => {
                  if (f) setFiltro({ ...FILTRO_VACIO, ...f });
                  ir(destino);
                }}
              />
            )}
            {pantalla === 'importar' && <Importar ajustes={ajustes} movimientos={movimientos} />}
            {pantalla === 'agregar' && <Agregar ajustes={ajustes} movimientos={movimientos} />}
            {pantalla === 'resumen' && (
              <Resumen
                movimientos={movimientos}
                ajustes={ajustes}
                diasSinTanquear={ajustes.diasSinTanquear}
              />
            )}
            {pantalla === 'movimientos' && (
              <Movimientos movimientos={movimientos} filtro={filtro} setFiltro={setFiltro} />
            )}
            {pantalla === 'ajustes' && (
              <PantallaAjustes ajustes={ajustes} movimientos={movimientos} />
            )}
          </>
        )}
      </main>

      <nav className="menu" aria-label="Menú principal">
        {MENU.map((m) => (
          <button
            key={m.id}
            type="button"
            className={pantalla === m.id ? 'activo' : ''}
            aria-current={pantalla === m.id ? 'page' : undefined}
            onClick={() => ir(m.id)}
          >
            <span aria-hidden="true">{m.icono}</span>
            {m.texto}
          </button>
        ))}
      </nav>
    </div>
  );
}
