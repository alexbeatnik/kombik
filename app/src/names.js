/** Назва без знаків, яких не любить Windows. Порожня стає запасною. */
export const cleanName = (text, spare) => String(text).replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 60).trim() || spare;
