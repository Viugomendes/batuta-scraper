const axios = require('axios');
const cheerio = require('cheerio');

// Jina Reader convierte la página de Cifra Club a HTML legible
const JINA = 'https://r.jina.ai/';

// La respuesta HTML conserva los bloques de la cifra y las posiciones de los acordes
function deHtml(html, url) {
  const $ = cheerio.load(html);

  // Título y artista: "Tempo Perdido - Legião Urbana - Cifra Club"
  const partes = $('title').text().split(/\s+-\s+/);
  let title = partes[0] ? partes[0].trim() : '';
  let artist = partes[1] ? partes[1].trim() : '';
  if (!title) title = $('h1').first().text().trim();
  if (!artist) artist = $('h2').first().text().trim();

  // La cifra (conserva los espacios exactos de los acordes sobre la letra)
  let cifraEl = $('.cifra_cnt pre').first();
  if (!cifraEl.length) cifraEl = $('.cifra_cnt').first();
  if (!cifraEl.length) cifraEl = $('pre').first();

  const lineasHtml = [];
  let tieneFilasDiv = cifraEl.children().length > 0;
  cifraEl.children().each((_, node) => {
    if (node.name !== 'div') tieneFilasDiv = false;
    lineasHtml.push($(node).text());
  });
  const textoOriginal = tieneFilasDiv ? lineasHtml.join('\n') : cifraEl.text();
  const texto = textoOriginal
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/Pular para o conteúdo/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!texto) return null;

  // Tono
  let tom = '';
  const t1 = texto.match(/Tom:\s*([A-G](?:#|b)?m?)/);
  if (t1) tom = t1[1];
  if (!tom) {
    const t2 = $('body').text().match(/Tom:\s*([A-G](?:#|b)?m?)/);
    if (t2) tom = t2[1];
  }

  return { title, artist, tom, texto, enlace: url, fuente: 'html' };
}

// Respaldo: si Jina devuelve markdown, reconstruimos las líneas de la cifra
function deMarkdown(md, url) {
  const txt = md
    .replace(/\u200b/g, '\n')          // cada línea original empieza con este carácter invisible
    .replace(/\*\*/g, '')             // negritas de los acordes
    .replace(/\\([\[\]_*])/g, '$1');  // corchetes escapados

  const L = txt.split('\n').map(l => l.trimEnd());

  const lineaTitulo = L.find(l => /^Title:/i.test(l)) || '';
  const partes = lineaTitulo.replace(/^Title:\s*/i, '').split(/\s+-\s+/);
  const title = partes[0] ? partes[0].trim() : '';
  const artist = partes[1] ? partes[1].trim() : '';

  const ini = L.findIndex(l => /^\s*\[(Intro|Primeira|Segunda|Terceira|Tab|Solo|Refr)/i.test(l));
  if (ini < 0) return null;
  let fin = L.findIndex((l, i) => i > ini && /^(Informa|Composi|Músicas relacionadas|Essa informa|Envio por|Coment)/i.test(l.trim()));
  if (fin < 0) fin = L.length;

  const texto = L.slice(ini, fin).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!texto) return null;

  const tomM = txt.match(/Tom:\s*([A-G](?:#|b)?m?)/);
  return { title, artist, tom: tomM ? tomM[1] : '', texto, enlace: url, fuente: 'markdown' };
}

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
  if (typeof url !== 'string') {
    return res.status(400).json({ error: 'Se requiere una URL válida de Cifra Club' });
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    return res.status(400).json({ error: 'Se requiere una URL válida de Cifra Club' });
  }

  if (
    parsedUrl.protocol !== 'https:' ||
    !['cifraclub.com.br', 'www.cifraclub.com.br'].includes(parsedUrl.hostname.toLowerCase())
  ) {
    return res.status(400).json({ error: 'Se requiere una URL válida de Cifra Club' });
  }

  try {
    // Pedimos HTML para conservar las etiquetas y posiciones de los acordes
    const headers = {
      'X-Return-Format': 'html',
      'X-Timeout': '25'
    };
    // Clave opcional de Jina (solo si algún día hace falta, ver notas)
    if (process.env.JINA_KEY) headers.Authorization = 'Bearer ' + process.env.JINA_KEY;

    const { data } = await axios.get(JINA + parsedUrl.toString(), { headers, timeout: 28000 });
    const cuerpo = String(data || '');

    let out = null;
    if (/<html|<!DOCTYPE|<pre/i.test(cuerpo)) out = deHtml(cuerpo, url);
    if (!out) out = deMarkdown(cuerpo, url);

    if (!out) {
      return res.status(502).json({
        error: 'Jina respondió pero no se encontró la cifra',
        debug: { inicio: cuerpo.slice(0, 200) }
      });
    }

    if (!out.tom) out.tom = 'Original';
    return res.status(200).json(out);

  } catch (error) {
    return res.status(502).json({
      error: 'No se pudo leer la página a través de Jina',
      status: error.response ? error.response.status : null,
      code: error.code || null,
      message: error.message
    });
  }
};