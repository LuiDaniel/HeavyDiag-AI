# Sistema de diseño — HeavyDiag AI

**Idea:** un instrumento de cabina de maquinaria. Paneles grafito, señal ámbar, lecturas claras. Tranquilo bajo presión.
**Inspiración:** principios de diseño de Apple (respuesta inmediata, materiales translúcidos, movimiento con resortes, jerarquía tipográfica) aplicados al tema industrial oscuro definido en el kit.

## Colores

| Token | Oscuro (predeterminado) | Claro | Uso |
|---|---|---|---|
| `--bg` | `#11151A` | `#F3F4F6` | Fondo de la ventana |
| `--side` | `#191E25` | `#E9ECEF` | Barra lateral, barra de título, barra de estado |
| `--panel` | `#222932` | `#FFFFFF` | Tarjetas, paneles |
| `--panel-2` / `--panel-3` | `#2A323D` / `#333C48` | `#F1F3F5` / `#E4E7EB` | Botones, campos, hover |
| `--ink` | `#E8EDF2` | `#151A20` | Texto principal |
| `--ink-2` / `--ink-3` | `#A9B3BF` / `#717C89` | `#4E5865` / `#808A96` | Texto secundario / terciario |
| `--accent` | `#F2BD2B` | `#D89B06` | Acción principal, selección, foco |
| `--ok` | `#5BCF97` | `#1E9E63` | Validado, realizado, en línea |
| `--warn` | `#F5A04B` | `#C86F12` | Provisional, pendiente, seguridad |
| `--err` | `#F0625C` | `#D23F3A` | Error |
| `--info` | `#76B8F6` | `#2B7FD0` | Revisión, información |

Cada color de estado tiene su versión suave (`*-soft`, 13 % de opacidad) para fondos de etiquetas.
**Regla:** el ámbar es solo para la acción principal y la selección. Nunca dos botones ámbar juntos.

## Tipografía
- **Inter** (con `Segoe UI Variable` como respaldo en Windows), tamaño óptico automático.
- **JetBrains Mono / Cascadia Mono** para hashes, PIN, rutas y códigos.

| Rol | Tamaño | Peso | Interletrado | Interlineado |
|---|---|---|---|---|
| Título de pantalla | 28 px (26 en celular) | 700 | −0,025 em | 1,1 |
| Título destacado (hero) | 30–34 px | 700 | −0,03 em | 1,05–1,08 |
| Sección | 16 px | 650 | −0,01 em | 1,3 |
| Cuerpo | 14 px | 400–550 | 0 | 1,5 |
| Etiqueta / meta | 12–12,5 px | 500–600 | 0 | 1,4 |

Interletrado negativo en títulos grandes, neutro en texto pequeño (regla de Apple: el tracking depende del tamaño).

## Espaciado y forma
- Retícula de 4 px. Separación entre tarjetas: 14 px. Relleno de tarjeta: 18 px.
- Radios: 8 (botón pequeño) · 9 (botón) · 12 · 16 (tarjeta) · 22 (hero, hojas).
- Objetivos táctiles en celular ≥ 44 px.

## Componentes
| Componente | Notas |
|---|---|
| **Botón** | `primary` (ámbar), normal, `ghost`, `sm`, `icon`. Se encoge a 97 % al presionar (respuesta en pointer-down). |
| **Etiqueta de estado** | Validado · Provisional · Revisión pendiente · Sin clasificar · Abierto · No resuelto · Verificado. |
| **Etiqueta “Pendiente”** | Borde punteado naranja: marca funciones que aún no existen (regla del kit). |
| **Chip de estado** | Red y IA en la barra de título; muestran el estado **real** (`navigator.onLine`, modo IA elegido). |
| **Tarjeta de máquina** | Ilustración SVG de excavadora + alias + modelo + horómetro. |
| **Resultado de búsqueda** | Icono de archivo, título, estado, modelos, fragmento con coincidencias resaltadas, botón “Abrir pág. N”. |
| **Ítem de cola** | Tubería de 5 pasos (validar · SHA-256 · extraer · clasificar · indexar) con estados en curso/hecho/fallo. |
| **Paso de diagnóstico** | Tarjeta con estado; el paso actual tiene halo ámbar. Bloque de seguridad y medición bloqueada hasta confirmar. |
| **“Sin valor esperado”** | Caja con borde punteado: explica que no hay evidencia y no muestra un número. |
| **Interruptor** | Estilo iOS, verde al activarse, con rebote suave. |
| **Paleta de búsqueda** | Material translúcido (`backdrop-filter: blur(24px)`), aparece desde arriba con escala 0,97 → 1. |
| **Hoja** | Modal centrado en escritorio; hoja inferior deslizable en celular. |
| **Aviso (toast)** | Material translúcido, entra con un pequeño rebote, sale en 250 ms. |

## Movimiento
- **Resorte críticamente amortiguado** (damping 1,0, respuesta 0,35 s) para abrir/cerrar hojas: sin rebote.
- **Rebote leve** (damping 0,85) solo cuando el gesto trae impulso (soltar una hoja arrastrada).
- **Proyección de impulso** al soltar la hoja: `posición + (v/1000)·0,998/(1−0,998)`; si la proyección pasa el 45 % de la altura, se cierra.
- **Rubber-band** al arrastrar la hoja hacia arriba más allá del tope.
- Cambio de pantalla: fundido + 6 px de desplazamiento, 420 ms.
- `prefers-reduced-motion`: se reemplazan desplazamientos por fundidos cortos.
- `prefers-reduced-transparency`: materiales opacos.

## Adaptabilidad
| Ancho de ventana | Distribución |
|---|---|
| > 1240 px | Barra lateral completa; Diagnóstico en 3 columnas (290 · flexible · 320). |
| 1060–1240 px | Columnas laterales más estrechas. |
| 760–1060 px | Diagnóstico con pestañas Contexto/Pasos/Evidencia; Asistente sin panel lateral. |
| ≤ 760 px (celular) | Barra de pestañas inferior (Inicio, Máquinas, Diagnóstico, Biblioteca, Más), barra superior translúcida, hojas inferiores, listas horizontales deslizables. |

La barra lateral se puede contraer a 64 px (solo iconos).

## Iconografía
Iconos lineales propios de 24 px, trazo 1,75, extremos redondeados (`prototipo/icons.js`). La excavadora es una ilustración SVG con color por modelo.

## Accesibilidad
- Contraste AA en texto principal y secundario sobre fondos oscuros y claros.
- Foco visible (contorno ámbar de 2 px).
- Navegación completa con teclado: Ctrl K o `/` abre la búsqueda; ↑ ↓ Enter; Esc cierra.
- Etiquetas `aria` en controles de ventana, interruptores y diálogos.
