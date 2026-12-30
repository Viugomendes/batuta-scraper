const axios = require('axios');
const cheerio = require('cheerio');

const JINA = 'https://r.jina.ai/';

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') return res.status(204).end();

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Solo se permiten peticiones GET' });
  }

  const url = req.query.url;
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    return res.status(400).json({ error: 'Se requiere una URL de lista (repertorio) de Cifra Club' });
  }

  if (
    typeof url !== 'string' ||
    parsedUrl.protocol !== 'https:' ||
    !['cifraclub.com', 'www.cifraclub.com', 'cifraclub.com.br', 'www.cifraclub.com.br'].includes(parsedUrl.hostname.toLowerCase()) ||
    !/^\/(?:@[^/]+\/repertorio\/\d+|musico\/\d+\/repertorio\/\d+)/i.test(parsedUrl.pathname)
  ) {
    return res.status(400).json({ error: 'Se requiere una URL de lista (repertorio) de Cifra Club' });
  }

  try {
    const headers = {
      'X-Return-Format': 'html',
      'X-Respond-With': 'html',
      'X-Timeout': '25'
    };
    if (process.env.JINA_KEY) headers.Authorization = 'Bearer ' + process.env.JINA_KEY;

    const { data } = await axios.get(JINA + url, { headers, timeout: 28000 });
    const cuerpo = String(data || '');
    if (!cuerpo.trim() || !/<(?:!doctype\s+html|html)(?:[\s>])/i.test(cuerpo)) {
      return res.status(502).json({
        error: 'Jina no devolvió la página de la lista',
        debug: { inicio: cuerpo.slice(0, 200) }
      });
    }

    const $ = cheerio.load(cuerpo);
    $('script, style, noscript, iframe, svg').remove();
    const limpia = texto => String(texto || '')
      .replace(/add to friends/gi, '')
      .replace(/•\s*\d+\s*m[uú]sicas/gi, '')
      .replace(/opções/gi, '')
      .replace(/salvar\s+compartilhar/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    const esUsuario = texto => /add to friends|•\s*\d+\s*m[uú]sicas/i.test(texto);
    const NAV = /^(menu principal|todos artistas|m[uú]sicas|em alta|estilos|novidades|videos|ferramentas|afinador|metr[oó]nomo|dicion[aá]rio|comunidade|entrar|enviar|pedir|assinaturas|sobre|baixe|idioma|apar[eê]ncia|siga|mais m[uú]sica|studio sol|fechado|fechar an[uú]ncio)$/i;
    let nombre = '';
    for (const el of $('h1, h2, h3, h4').toArray()) {
      const texto = $(el).text();
      const t = limpia(texto);
      if (!t || t.length < 2 || t.length > 60 || NAV.test(t)) continue;
      const vecinos = [$(el).next().text(), $(el).parent().next().text()];
      const siguiente = vecinos.join(' ');
      const seguidoSoloPorCantidad = vecinos.some(vecino =>
        /•\s*\d+\s*m[uú]sicas/i.test(vecino) && !limpia(vecino)
      );
      if (
        esUsuario(texto) ||
        /add to friends/i.test(siguiente) ||
        seguidoSoloPorCantidad
      ) continue;
      nombre = t;
      break;
    }
    if (!nombre) nombre = limpia($('h1').first().text()).slice(0, 60);

    return res.status(200).json({ nombre, html: $.html(), enlace: url });
  } catch (error) {
    return res.status(502).json({
      error: 'No se pudo leer la lista a través de Jina',
      status: error.response ? error.response.status : null,
      code: error.code || null,
      message: error.message
    });
  }
};
