// Lo que se le pide a ChatGPT para mejorar la foto de un cliente. Las mismas
// reglas están en server/src/graficad/imagen-ia.ts (opción automática) y en
// graficad-web/cotizador/app.js (celular): si cambia una, cambiar las otras.
export function indicacionesChatGPT(pedido: string, recordadas: string[] = []) {
  return [
    'Mejora la calidad de esta imagen de un cliente para poder vectorizarla y cortarla en láser. Devuélveme solo la imagen.',
    '',
    'Reglas:',
    '- Mejora la calidad, no el diseño: mismas letras, formas, proporciones, posiciones y separaciones.',
    '- No cambies la tipografía por otra parecida ni inventes lo que no se ve.',
    '- Rectas exactas, esquinas filosas y curvas suaves, sin escalones ni manchas.',
    '- Colores planos sobre fondo blanco liso, sin sombras, brillos ni texturas.',
    '- No cortes nada en los bordes y no agregues marcos, textos ni adornos.',
    '- La mayor resolución posible y la misma proporción de la imagen.',
    ...recordadas.map((r) => `- ${r}`),
    ...(pedido.trim() ? ['', `Para esta imagen: ${pedido.trim()}`] : []),
  ].join('\n');
}
