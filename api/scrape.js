const axios = require('axios');
const cheerio = require('cheerio');

module.exports = async (req, res) => {
  // Solo permitir peticiones GET
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Solo se permiten peticiones GET' });
  }

  const url = req.query.url;

  if (typeof url !== 'string') {
    return res.status(400).json({ error: 'Se requiere una URL válida de Cifra Club' });
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    return res.status(400).json({ error: 'Se requiere una URL válida de Cifra Club' });
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  if (
    parsedUrl.protocol !== 'https:' ||
    (hostname !== 'cifraclub.com.br' && !hostname.endsWith('.cifraclub.com.br'))
  ) {
    return res.status(400).json({ error: 'Se requiere una URL válida de Cifra Club' });
  }

  try {
    // Descargar la página con un User-Agent realista
    const { data } = await axios.get(parsedUrl.toString(), {
      headers: {
        'User-Agent': 'BatutaBot/1.0 (+https://viugomendes.github.io/batuta)'
      },
      timeout: 10000
    });

    const $ = cheerio.load(data);

    // 1. Título y Artista desde la etiqueta <title>
    // Ejemplo: "Tempo Perdido - Legião Urbana - Cifra Club"
    const titleText = $('title').text();
    let title = '';
    let artist = '';
    if (titleText) {
      const parts = titleText.split(' - ');
      title = parts[0]?.trim() || '';
      artist = parts[1]?.replace(/\s*-\s*Cifra Club.*$/i, '').trim() || '';
    }

    // 2. Tono (Tom)
    let tom = 'Original';
    const cifraText = $('.cifra_cnt').text();
    const tomMatch = cifraText.match(/Tom:\s*([A-G][#b]?m?)/i);
    if (tomMatch) {
      tom = tomMatch[1].trim();
    }

    // 3. Letra y acordes en texto plano
    let texto = $('.cifra_cnt').text().trim();

    // Limpieza de textos residuales
    texto = texto
      .replace(/Pular para o conteúdo/gi, '')
      .replace(/Composição:.*$/gim, '')
      .replace(/Essa informação está errada\?.*$/gim, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    // Devolver en el formato que espera Batuta
    res.status(200).json({
      title,
      artist,
      tom,
      texto,
      enlace: url
    });

  } catch (error) {
    console.error('Error al hacer scraping:', error.message);
    res.status(500).json({ error: 'No se pudo obtener la información de la canción' });
  }
};
