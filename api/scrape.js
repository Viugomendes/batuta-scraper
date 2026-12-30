const axios = require('axios');
const cheerio = require('cheerio');

module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Solo se permiten peticiones GET' });
  }

  const url = req.query.url;

  // Solo aceptamos URLs de páginas de Cifra Club
  if (!url || !/^https:\/\/(www\.)?cifraclub\.com\.br\//.test(url)) {
    return res.status(400).json({ error: 'Se requiere una URL válida de Cifra Club' });
  }

  try {
    // Descargamos la página con las mismas cabeceras que envía un navegador real
    const { data } = await axios.get(url, {
      timeout: 15000,
      maxRedirects: 5,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9,es;q=0.8,en;q=0.7',
        'Referer': 'https://www.cifraclub.com.br/',
        'Upgrade-Insecure-Requests': '1'
      }
    });

    const $ = cheerio.load(data);

    // 1. Título y artista desde <title>: "Tempo Perdido - Legião Urbana - Cifra Club"
    const titleText = $('title').text();
    let title = '', artist = '';
    const partes = titleText.split(/\s+-\s+/);
    if (partes.length >= 2) {
      title = partes[0].trim();
      artist = partes[1].trim();
    }
    // Respaldo por si el <title> viene distinto
    if (!title) title = $('h1').first().text().trim();
    if (!artist) artist = $('h2').first().text().trim();

    // 2. La cifra: probamos varios contenedores (la cifra siempre va dentro de un <pre>)
    let cifraEl = $('.cifra_cnt pre').first();
    if (!cifraEl.length) cifraEl = $('.cifra_cnt').first();
    if (!cifraEl.length) cifraEl = $('pre').first();

    let texto = cifraEl.text()
      .replace(/[\u200b-\u200d\ufeff]/g, '') // espacios invisibles que mete la web
      .replace(/Pular para o conteúdo/gi, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    // 3. Tono (Tom): primero dentro de la cifra, luego en toda la página
    let tom = '';
    const tomMatch = texto.match(/Tom:\s*([A-G](?:#|b)?m?)/);
    if (tomMatch) tom = tomMatch[1];
    if (!tom) {
      const t2 = $('body').text().match(/Tom:\s*([A-G](?:#|b)?m?)/);
      if (t2) tom = t2[1];
    }

    // Si descargamos la página pero no encontramos cifra, avisamos con detalle
    if (!texto) {
      return res.status(502).json({
        error: 'La página se descargó pero no se encontró la cifra',
        debug: { titleText, numeroDePres: $('pre').length }
      });
    }

    res.status(200).json({
      title,
      artist,
      tom: tom || 'Original',
      texto,
      enlace: url
    });

  } catch (error) {
    // Ahora sí: si falla, vemos el motivo exacto
    res.status(502).json({
      error: 'No se pudo descargar la página de Cifra Club',
      status: error.response ? error.response.status : null,
      code: error.code || null,
      message: error.message
    });
  }
};