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

Se suman la lámina (costo de la tabla de Mundo Insumos; en Catálogo y tarifas, el botón «Costos de Mundo Insumos» lo pone sin tocar lo demás), la utilidad, el doblado, la pintura, diseño, armado, instalación y otros.

- **Utilidad:** se suma sobre la lámina a precio de compra y sobre el diseño. Según lo que suman los dos: hasta Bs 200, 150 %; hasta Bs 1.000, 100 %; más, 70 % (se cambia en Catálogo y tarifas). Al pasar un límite nunca se cobra menos que el tope del tamaño anterior (de Bs 201 a 250 de costo se cobra 500; de Bs 1.001 a 1.176, 2.000). En cada cotización se puede escribir otro porcentaje; vacío vuelve al automático. El cliente no la ve aparte. No se aplica al corte (las tarifas ya son el precio al cliente) ni, por confirmar, a grabado, doblado o pintura. Las cotizaciones guardadas antes no la suman.
- **Armado, instalación y traslado:** van dentro de la utilidad. Sus campos quedan para cobrarlos aparte cuando haga falta.
- **Doblado:** Bs 10 cada uno, sin importar el tamaño.
- **Pintura:** monto escrito a mano en cada cotización, según la complejidad.

- **Lona impresa:** botón «Agregar lona impresa». Bs 30 el m² con la impresión incluida; es el precio final, sin utilidad.
- **Doblado** es solo de acrílico.

Sin cargar todavía: los demás precios de impresión. Pintura y grabado se definirán viendo cotizaciones reales.

 CNC router resta 5 % al corte y con factura se agrega 16 %.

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

1. Se escribe el ancho real en cm. Si la foto está chueca, **Poner de frente** y se tocan las 4 esquinas.
2. **Mejorar y vectorizar** muestra el contorno en rojo sobre la foto.
3. Se elige: cortar todo, solo la silueta, grabar y recortar, o solo grabar.
4. **Usar en la cotización** genera el DXF y lo carga igual que un archivo de corte (metros, minutos, piezas y lámina). La foto mejorada queda como imagen de referencia.

Los minutos de grabado son una estimación a 100 mm/s con pasadas cada 0,1 mm, hasta confirmarlo en la máquina. El vectorizador (`imagenVector.js`) es el mismo de la app Cotizador (`graficad-web/cotizador/imagen.js`).

Las **partes tenues** (colores muy claros o contornos de línea fina) se agregan solas si el fondo es liso, con un aviso. Un contorno fino vacío se toma como una pieza y se corta una sola vez. Se pueden quitar con «Incluir partes tenues o de línea fina».

### Mejorar la foto con ChatGPT

**Sin costo extra**, con el ChatGPT de cada uno: descargar la foto (se copian las indicaciones), pegarlas en ChatGPT y subir la imagen que devuelve. El vector se dibuja sobre la foto original para ver si algo cambió, y avisa si la proporción se movió más de 3 %. «Recordar para todos los trabajos» suma la corrección a las indicaciones siguientes, también en el celular (se guarda con las tarifas; solo supervisor y dueño).

**Automático, con costo por imagen** (apagado): aparece solo si el servidor tiene `OPENAI_API_KEY`. ChatGPT mejora, Claude (`ANTHROPIC_API_KEY`) compara con la original y el programa de siempre traza y mide. Las claves van en los secretos del repositorio. Tope: 40 imágenes por día (`IA_IMAGENES_POR_DIA`).

## Enlace con el cotizador del celular

El cotizador del celular vive en `graficad-web/cotizador`. Para unirlo al CRM: **Cotizador → Conectar celular**, copiar el enlace, abrirlo en el teléfono y entrar con el usuario del CRM.

- Las cotizaciones se guardan primero en el teléfono y suben a `graficad_cotizaciones` cuando hay internet, con `datos.celular`. No hace falta tocar la base.
- Acá se ven con la marca «Celular» y su número original. No se editan; se corrigen en el teléfono.
- «Pagó anticipo» y «Rechazada» vuelven al teléfono. Si los dos cambiaron el estado, vale el del CRM.
- El enlace lleva la dirección y la clave pública de Supabase, que ya están en la página del CRM. Los permisos los hace cumplir la base.
- Las fotos y diseños adjuntos suben a `media/cotizaciones/<empresa>/celular/` y se ven en el detalle. Si una foto falla, la cotización sube igual y la foto se reintenta.
