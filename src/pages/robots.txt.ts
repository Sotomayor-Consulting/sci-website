// https://docs.astro.build/en/guides/integrations-guide/sitemap/#usage
import type { APIRoute } from "astro";

const robotsTxt = `
# ============================================
# Señales de contenido (estándar Cloudflare)
# search=yes   -> permitir en índices de búsqueda
# ai-input=yes -> permitir como input para respuestas IA (RAG, grounding)
# ai-train=no  -> bloquear entrenamiento de modelos
# ============================================
User-agent: *
Content-Signal: search=yes, ai-input=yes, ai-train=no
Allow: /

# ============================================
# Agentes IA: permitidos para búsqueda y respuestas
# (para que puedan recomendar el sitio)
# ============================================
User-agent: OAI-SearchBot
Allow: /

User-agent: ChatGPT-User
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: Claude-SearchBot
Allow: /

User-agent: Claude-User
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Perplexity-User
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: Applebot-Extended
Allow: /

User-agent: Amazonbot
Allow: /

User-agent: meta-externalagent
Allow: /

User-agent: Bytespider
Allow: /

# ============================================
# Entrenamiento de modelos: bloqueado
# No afecta a las recomendaciones. Si quieres
# permitir entrenamiento, comenta estos bloques
# y cambia ai-train=no a ai-train=yes arriba.
# ============================================
User-agent: GPTBot
Disallow: /

User-agent: CCBot
Disallow: /

User-agent: cohere-ai
Disallow: /

User-agent: MistralAI-Training
Disallow: /

# ============================================
# Buscadores clásicos: permitidos
# ============================================
User-agent: Googlebot
Allow: /
Crawl-delay: 10

User-agent: Bingbot
Allow: /
Crawl-delay: 10

User-agent: Yandex
Allow: /
Crawl-delay: 2

User-agent: archive.org_bot
Allow: /
Crawl-delay: 2

Sitemap: ${new URL("sitemap-index.xml", import.meta.env.SITE).href}
`.trim();

export const GET: APIRoute = () => {
  return new Response(robotsTxt, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
};