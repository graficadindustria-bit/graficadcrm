# Cotizador de Graficad

Secciones propias de Graficad, aparte de lo del curso:

- **Cotizador** (menú Trabajo): un formulario y dos documentos.
  - **Para el cliente:** descripción y precios. Se envía al chat de WhatsApp del cliente con un botón.
  - **Para el taller (orden de corte):** material, lámina, metros de corte, minutos, máquina y piezas.
- **Catálogo y tarifas** (menú Administrar): tarifas de corte y precios de lámina que usa el cotizador.
- Botón **Cotizar** en la cabecera de cada chat: abre el cotizador con ese cliente.

Todo el código nuevo está en `client/src/features/graficad/` y la base en `database/graficad/`.

## Instalar (una sola vez)

1. En Supabase, abrí **SQL Editor**, pegá todo `database/graficad/01-cotizador.sql` y apretá **Run**.
2. Entrá al CRM como dueño, abrí **Catálogo y tarifas**, revisá los valores y apretá **Guardar**.

Sin el paso 1, el cotizador igual calcula y copia, pero no guarda ni envía.

## Cómo calcula

| Material | Corte |
| --- | --- |
| Acrílico, PET, PAI | minutos de láser × Bs 3 (minutos de RDWorks, o estimados con la velocidad del material) |
| Foam, MDF, melamina | metros × espesor en mm (5 mm = Bs 5 el metro) |
| Alucobond, acero dorado | metros × Bs 18 |
| Metal negro o galvanizado | metros × Bs 15 a 30 según espesor |
| Grabado relleno | minutos × Bs 5 |

Se suman la lámina (costo de la tabla de Mundo Insumos, sin margen; en Catálogo y tarifas, el botón «Costos de Mundo Insumos» lo pone sin tocar lo demás), diseño, armado, instalación y otros. CNC router resta 5 % al corte y con factura se agrega 16 %.

## PDF para el cliente

Con **Enviar en PDF** marcado, el cotizador arma un PDF con el formato de las proformas de Graficad: franja naranja con el logo de Graficad y la frase, cliente y fecha, cada ítem con su imagen de referencia, el total y el pie con términos y contacto. Se manda un saludo corto y el PDF como documento. **Descargar PDF** lo baja sin enviarlo. La frase, el contacto y los términos por defecto se editan en **Catálogo y tarifas → PDF de la cotización**.

## Vista de la plancha

En cada ítem, **Piezas a cortar (cm)** recibe las medidas de las piezas (ancho × alto × cantidad). El cotizador las acomoda en la lámina elegida (entera 122 × 244, media 122 × 122, cuarta 122 × 60) para ocupar el menor espacio: algoritmo MaxRects, con rotación de 90° y una separación entre piezas que se configura en **Catálogo y tarifas**. Muestra cuántas láminas hacen falta, el aprovechamiento y el perímetro de corte, con botones para pasar esos valores al ítem. La vista también sale en la orden de corte. Las piezas se toman como rectángulos (su caja exterior).

## Desde qué número sale

En **Catálogo y tarifas → Enviar cotizaciones desde** se elige la línea corporativa. Si no se elige ninguna, la cotización sale por la línea donde escribió el cliente. En el cotizador, **Enviar desde** permite cambiarla para una cotización puntual.

## Qué hace con el embudo

- Al **enviar** la cotización, el contacto pasa a la etapa que tenga "negoci" en el nombre (En Negociación) y se crea una oportunidad "COT-0001 · Cliente" con el monto. Si se reenvía, se actualiza esa misma oportunidad.
- **Pagó anticipo** pasa el contacto a la etapa de venta ganada y cierra la oportunidad como ganada; **Rechazada** la pasa a venta perdida.
- Si la base todavía no tiene la tabla `oportunidades` (versión 6 del curso), el monto se anota directo en el contacto.

## Archivo de corte (DXF, SVG o PLT)

En cada ítem, **Archivo de corte** lee el diseño en el navegador y completa solo:

- **Metros de corte**: el largo de todas las líneas del archivo.
- **Minutos**: corte a la velocidad del material + traslados del cabezal entre figuras (a 200 mm/s) + ~0,3 s por figura. Es una estimación: si RDWorks da otro número, se escribe en «Minutos RDWorks» y manda ese.
- **Piezas**: cada contorno cerrado que no es agujero de otro, con su ancho y alto. Van a «Piezas a cortar» y a la vista de la plancha.
- **Lámina y cantidad**: prueba cuarta, media y entera y elige la más barata donde entran las piezas (por su rectángulo, así que es un cálculo conservador).

El archivo queda guardado en `media/cotizaciones/{empresa}/archivos/` y la orden de corte tiene el enlace para descargarlo.

Formatos: DXF de texto (el que importa RDWorks), SVG o PLT, exportados desde Corel o Illustrator con el texto convertido a curvas. CDR, AI y RLD no se pueden leer. Si el DXF no dice su unidad se toma en mm; el selector «El archivo está en» la corrige.

## Foto del cliente

**Subir foto del cliente** hace el vector desde una foto JPG o PNG, en el navegador:

1. Se escriben la **observación** (qué se quiere de la imagen, obligatoria) y el ancho real en cm. Si el diseño está en una pared, chueco o junto a otras cosas, **Elegir el diseño y ponerlo de frente** y se tocan las 4 esquinas. Lo que el cliente encerró con marcador se toma solo.
2. **Mejorar y vectorizar** muestra el contorno en rojo sobre la foto.
3. Se elige: cortar todo, solo la silueta, grabar y recortar, o solo grabar.
4. **Usar en la cotización** genera el DXF y lo carga igual que un archivo de corte (metros, minutos, piezas y lámina). La foto mejorada queda como imagen de referencia.

Los minutos de grabado son una estimación a 100 mm/s con pasadas cada 0,1 mm, hasta confirmarlo en la máquina. El vectorizador (`imagenVector.js`) es el mismo de la app Cotizador (`graficad-web/cotizador/imagen.js`).

Las **partes tenues** (colores muy claros o contornos de línea fina) se agregan solas si el fondo es liso, con un aviso. Un contorno fino vacío se toma como una pieza y se corta una sola vez. Se pueden quitar con «Incluir partes tenues o de línea fina».

El 22/12/2026 se probó con 97 imágenes de trabajos ya hechos, contra el vector final de cada uno: 32 salen bien (en 21 se compararon los metros, con menos de 4 % de diferencia), 27 con diferencias y 38 son fotos.

- **Bloqueo**: con una foto sin limpiar, o si el borde se confunde con el fondo, no hay metros ni archivo de corte. Hay que elegir el diseño o pasar por ChatGPT.
- **¿Qué es?** (la observación lo elige sola, se puede cambiar): logo o letras; solo el borde; piezas separadas por color (una capa del DXF por pieza, y se marca cuáles se cortan); producto armado (panel, base y soportes sueltos, los dibuja ChatGPT); vinilo esmerilado.
- **Esmerilado**: metros de rollo según el vidrio y el ancho del rollo × precio por metro, más corte y colocación por m². También se puede marcar a mano en el ítem.
- Antes de usar el vector hay que marcar que se revisó el contorno. Los círculos naranjas señalan bordes dudosos.
- **Aviso de imagen muy chica**: menos de 800 px de lado mayor.
- **Lo que todavía no hace**: separar en piezas los colores que se tocan, y ver un nombre blanco sobre fondo blanco.

### Mejorar la foto con ChatGPT

**Sin costo extra**, con el ChatGPT de cada uno: descargar la foto (se copian las indicaciones), pegarlas en ChatGPT y subir la imagen que devuelve. El vector se dibuja sobre la foto original para ver si algo cambió, y avisa si la proporción se movió más de 3 %. «Recordar para todos los trabajos» suma la corrección a las indicaciones siguientes, también en el celular (se guarda con las tarifas; solo supervisor y dueño).

**Automático, con costo por imagen** (apagado): aparece solo si el servidor tiene `OPENAI_API_KEY` y `ANTHROPIC_API_KEY`. Sin probar todavía con claves reales. Claude (`ANTHROPIC_API_KEY`, también obligatoria) ubica en la foto lo que pide la observación y la app lo pone de frente, ChatGPT lo redibuja, Claude compara con la original y el programa de siempre traza y mide. Las claves van en los secretos del repositorio. Tope: 40 imágenes por día (`IA_IMAGENES_POR_DIA`).

## Enlace con el cotizador del celular

El cotizador del celular vive en `graficad-web/cotizador`. Para unirlo al CRM: **Cotizador → Conectar celular**, copiar el enlace, abrirlo en el teléfono y entrar con el usuario del CRM.

- Las cotizaciones se guardan primero en el teléfono y suben a `graficad_cotizaciones` cuando hay internet, con `datos.celular`. No hace falta tocar la base.
- Acá se ven con la marca «Celular» y su número original. No se editan; se corrigen en el teléfono.
- «Pagó anticipo» y «Rechazada» vuelven al teléfono. Si los dos cambiaron el estado, vale el del CRM.
- El enlace lleva la dirección y la clave pública de Supabase, que ya están en la página del CRM. Los permisos los hace cumplir la base.
- Las fotos y diseños adjuntos suben a `media/cotizaciones/<empresa>/celular/` y se ven en el detalle. Si una foto falla, la cotización sube igual y la foto se reintenta.

### Cambios del vectorizado (v0.20, 23/12/2026)

- **Rectas rectas, curvas suaves** (`disenar`): en los letreros, cada contorno se dibuja con la menor cantidad de rectas exactas y curvas suaves que siguen la foto. Solo hay esquina donde el borde dobla de golpe. `ovalo`: círculos y óvalos exactos, corridos hasta el borde que se ve en la foto (v0.21). `paralelas`: lados casi paralelos quedan paralelos. `poligono` ya no copia escalones de sombra (cruce de la X).
- **Solo la cara** (`soloCara`): si el letrero muestra el canto de las letras hacia un mismo lado, se mide su ancho y se quita. No se aplica en metal con reflejos.
- **Letras de fuente**: cada letra se acomoda (corrida, ancho, inclinación) sobre la foto, y la familia confirmada en un renglón sirve para el otro.
- Coincidencia del contorno con un borde de la foto (a 2,5 px o menos): Recanto y Cambas 100 %, YBZ 96,5 %, Next 95,9 %, Vanity 83,5 %. Meta: 99 %.
- Pendiente: Vanity (la fuente es parecida, no la original), dibujo de Next (punta de la gota, gancho y nervadura de la hoja) y corte en la banda de la corona YBZ.

### Cambios del vectorizado (v0.19, 23/12/2026)

- **Letras reconocidas** (`reconocerLetras`): en los letreros, cada renglón de 4 letras o más se compara con 86 estilos de letra de `letras.json` (Google Fonts, licencia libre OFL/Apache). Si todo el renglón se parece lo suficiente, se pone con la forma exacta de esa fuente. Las letras grandes solo se cambian cuando la fuente calza encima o la confirma otro renglón. La pantalla avisa qué fuente se usó y deja volver a las letras de la foto (`fuente: false`).
- **Barras, guiones y letras de palo seco** (`poligono`): rectas y esquinas exactas.
- **Letras chicas sin fuente conocida** (`letrasFinas`): el borde se mide en la foto ampliada, letra por letra.
- Una figura más oscura que el muro ya no se pierde al marcar las esquinas un poco distinto.
- Pendiente: con otro encuadre, a Next le quedan sombras alrededor de la molécula; la raya verde sigue ondulada; BORSA no coincide con ninguna fuente y se sigue trazando de la foto.

### Cambios del vectorizado (v0.18, 23/12/2026)
- **Letreros de metal:** las figuras salen con el borde parejo, sin las rayitas del canto, y las bolitas que se tocan se separan. Las letras conservan sus esquinas.
- **Líneas grabadas en fotos chicas:** cada línea se sigue por el medio y sale con un solo grosor.

### Cambios del vectorizado (v0.17, 23/12/2026)
- **Piezas tapadas:** el borde escondido (la guirnalda detrás del nombre y el listón) sigue el dibujo que se ve en el resto.
- **Letreros de metal:** las hojas con brillo salen enteras y cada color sale como pieza. Una molécula se reconoce por sus bolas y sale aparte.
- **Líneas grabadas:** no entran las rayas largas que llegan a la orilla de la foto (mesa, estante).
- **Placa transparente:** con la foto de frente se reconoce sola. Salen el borde (rectas exactas), la base y el grabado; el borde y la base se cobran como corte y el grabado como grabado. El fondo de la base es supuesto y no lleva ranura.

### Cambios del vectorizado (v0.16, 22/12/2026)

- **De frente solo**: se tocan 4 puntos alrededor del diseño y se endereza con sus propias líneas. Si no queda derecho, hay un botón para usar las 4 esquinas exactas.
- **Letras o logo en una pared**: salen las letras y figuras sin el muro.
- **Dibujo de líneas grabado** (lámparas): da las líneas de grabado; el contorno de corte de la lámina no está incluido.
- **Pieza en una foto**: se toca el material de la pieza y se marca lo que no va.
- **Piezas encimadas**: la de abajo se completa donde la tapa otra. Cada pieza lleva nombre y baja en su propio SVG y DXF (ZIP).
- **Falta ChatGPT** cuando hay brillo, reflejos, texto muy chico o foto oscura (Vanity, Next, Orientate, Sánchez). Si hay algo detrás de un acrílico, puede salir en el vector.

### Cambios del vectorizado (v0.22, 23/12/2026, en borrador, sin publicar)
Pedido del usuario: mejorar la imagen antes de vectorizar, separar sombra y canto del logo, y dibujos (corona YBZ, alas de Vanity) con criterio de diseñador.
- **Primero se mejora la imagen** (`limpiarDibujos`): en las figuras grandes de metal se separan cara, canto, ranura y sombra por color, y recién ahí se busca el borde. La pestaña «Mejorada» del celular muestra esa imagen (`imagenLimpia`).
- **Dibujo de diseñador** (`dibujosExactos`): puntas filosas, pocas curvas suaves y círculos exactos. Si la figura es pareja, se dibuja una mitad y la otra es su reflejo.
- **Esquinas marcadas distinto**: se probó corriendo un poco las 4 esquinas. Vanity (8 variantes) y YBZ (6) salen enteros. Ninguna figura se pierde al redibujarla: si lo nuevo no la cubre, queda como estaba.
- **«Logo o letras»** pasa solo a letrero también cuando el resultado común sale dudoso (YBZ).
- Coincidencia con un borde de la foto a 2,5 px o menos: YBZ 97,1 %, Next 95,0 %, Vanity 80,9 %. Meta: 99 %. En la corona la simetría pesa más que copiar la foto torcida.
- Pendiente: llama de Next (punta, gancho, corte gris/azul); letra original de Vanity; una mancha chica bajo la corona y un resto en la banda, cada uno en 1 de 6 variantes de esquinas.

## v0.23 — de frente del todo, curvas leves y separación uniforme (23/12/2026)

- `Imagen.nivelar`: segunda pasada para poner la foto de frente. Mide si los renglones de letras crecen o se inclinan de un lado a otro y lo corrige. Si ya está derecha no toca nada. Mientras trabaja, el botón de vectorizar espera.
- Figuras parejas (corona): el dibujo se asienta sobre el borde de la cara en los dos lados a la vez, sin tomar el canto. Un costado casi recto con una curva leve se dibuja con su curva hasta la bola.
- Cintas: cuatro esquinas, bordes largos en arco limpio y puntas rectas. El cuerpo de al lado copia su curva, para que la franja quede del mismo ancho.
- `emparejar`: donde dos bordes van juntos, la separación es uniforme hasta la esquina.
- Las puntas agudas se completan aunque la foto las redondee.
- Pruebas: celular y CRM sin fallas, 97 imágenes sin cambios, letras de Next idénticas. Coincidencia a 2,5 px o menos: YBZ 97,1 %, Next 94,8 %, Vanity 82,5 %.
- Pendiente: llama de Next; letra original de Vanity.

## v0.24 — el contorno se asienta sobre el borde real de la foto (24/12/2026)

- `alBorde`: después de diseñar cada figura, mueve sus puntos y manijas hasta el borde que se ve en la foto. Las rectas siguen rectas, los empalmes suaves y las bolas redondas.
- Figuras parejas (corona): cada lado sigue su propio borde, no el espejo del otro. La cinta llega a sus dos puntas. Del lado del canto manda la cara; del otro lado, donde empieza el fondo.
- Una curva larga se parte en dos solo si así sigue mejor el borde y no aparecen ondas ni quiebres. `sinOlas` quita las olas chicas que deja un reflejo.
- Ranuras en sombra (nervadura del ala de Vanity): se reconoce el borde aunque adentro esté más oscuro que la cara.
- Letras reconocidas: si la fuente es la misma, conserva su dibujo y solo ajusta el grosor; si es parecida, se acomoda más. Si sale una arruga, se repite más firme.
- `ubicar`: corregido un corrimiento de unos píxeles del contorno al ponerlo encima de la foto.
- Pruebas: celular y CRM sin fallas, 97 imágenes sin cambios. Coincidencia a 2,5 px o menos: YBZ 99,3 %, Next 97,8 %, Vanity 93,2 %.
- Pendiente: llama de Next; letra original de Vanity; con esquinas muy mal marcadas, la nervadura del ala puede salir algo más gruesa en la punta.

## v0.25 — las letras conservan su dibujo y la llama de Next queda limpia (24/12/2026)

Correcciones de GRAFICAD sobre la lámina de letras de la v0.24 (la U de FUELS, la O y la B del lema de Next, la I de MÉDICO) y la llama de Next.

- **Letra reconocida, dibujo de fuente:** ningún borde se mueve por su cuenta. En letras grandes solo se ajusta el grosor, igual para todo el renglón, y cada letra se corre o se estira entera (`ajustarRenglon`). En textos chicos la fuente queda tal cual.
- **Letras sueltas** (las de las bolas de la molécula): se reconoce cuál es y se dibuja con la fuente; las iguales salen del mismo tamaño (`letrasSueltas`).
- **Figuras con degradado:** la cinta de azul a gris es una sola pieza, el canto queda afuera y las puntas claras vuelven a la cara (`puentes`, en `calcar`).
- **Quiebres cortos** causados por manchas de la foto: se quitan (`sinEscalon`).
- Coincidencia con la foto (a 2,5 px o menos): corona 99,3 %, Next 97,4 % (antes 97,8 %), Vanity 91,5 % (antes 93,2 %). Baja un poco porque ya no se deforma la letra para seguir la foto; en Vanity la fuente reconocida no es idéntica (se nota en las puntas de la T).
- Pruebas: celular y CRM sin fallos; las 97 imágenes de siempre, sin diferencias.

## v0.26 — solo la cara de la letra, puntas finas y una sola línea entre dos colores (24/12/2026)

Correcciones de GRAFICAD sobre las láminas de la v0.25 (la U de FUELS, la llama y la esfera de Next).

- **Letra corpórea:** la sombra que queda entre el costado y la pared ya no se toma como borde (`soloCara`). Cada letra puede apartarse un poco del grosor del renglón, igual en todos sus brazos, y en E, F y H la barra del medio sube o baja entera (`ajustarRenglon`).
- **Dos colores pegados** (gris y azul): se dibuja el contorno de los dos juntos y una sola línea compartida (`carasUnidas`). Las puntas que la foto dejó romas se afinan (`puntasFinas`).
- **Lo que pasa por detrás no se dibuja:** en el dibujo completo (corte y líneas) no aparece el borde tapado por la pieza de adelante (`aLaVista`). El archivo de cada pieza suelta y el DXF siguen con la pieza entera.
- Coincidencia con la foto (a 2,5 px o menos): corona 99,3 %, Next 98,5 % (antes 97,4 %), Vanity 92,3 % (antes 91,5 %).
- Pruebas: celular y CRM sin fallos; las 97 imágenes de siempre, sin diferencias.
- Pendiente: letra original de Vanity.
