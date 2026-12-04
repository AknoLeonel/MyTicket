import "server-only";

/**
 * Baixa (uma vez, em cache) um subconjunto da fonte Unbounded do Google Fonts
 * para as imagens geradas (OG/ícones). Se a rede falhar (build offline), retorna
 * null e a imagem usa a fonte padrão do next/og — nunca quebra o build.
 */
export async function loadDisplayFont(text: string, weight = 900): Promise<ArrayBuffer | null> {
  "use cache";
  try {
    const family = `Unbounded:wght@${weight}`;
    const cssUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}&text=${encodeURIComponent(text)}`;
    const css = await (await fetch(cssUrl)).text();
    // Sem user-agent de navegador, o Google responde com TTF (formato aceito pelo Satori).
    const src = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
    if (!src) return null;
    const res = await fetch(src);
    return res.ok ? await res.arrayBuffer() : null;
  } catch {
    return null;
  }
}
